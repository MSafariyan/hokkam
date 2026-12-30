import { relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const allowed = {
  server: ["game-engine", "wallet-engine", "contracts", "database", "config"],
  "mini-app": ["contracts", "config"],
  contracts: ["config"],
  database: ["config"],
  config: [],
  "game-engine": [],
  "wallet-engine": [],
};

const root = process.cwd();
const configs = new Map();
function optionsFor(file) {
  const configPath = ts.findConfigFile(resolve(file, ".."), ts.sys.fileExists);
  if (!configs.has(configPath))
    configs.set(
      configPath,
      ts.getParsedCommandLineOfConfigFile(
        configPath,
        {},
        {
          ...ts.sys,
          onUnRecoverableConfigFileDiagnostic(d) {
            throw new Error(String(d.messageText));
          },
        },
      ).options,
    );
  return configs.get(configPath);
}
const localPath = (file) => relative(root, file).split(sep).join("/");
const workspace = (path) => /^(?:apps|packages)\/([^/]+)\//.exec(path)?.[1];
const testFile = (path) =>
  /(?:^|\/)(?:tests?|__tests__)\/|\.(?:spec|test)\./.test(path);

export function violations(file, source, options = optionsFor(file)) {
  const path = localPath(file);
  const from = workspace(path);
  const errors = [];
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);

  function check(node) {
    const reject = (reason) => {
      const { line } = tree.getLineAndCharacterOfPosition(node.getStart());
      errors.push(`${path}:${line + 1} forbidden import: ${reason}`);
    };
    if (!ts.isStringLiteralLike(node)) return reject("nonliteral module");
    const name = node.text;
    const resolved = ts.resolveModuleName(
      name,
      file,
      options,
      ts.sys,
    ).resolvedModule;
    const target = resolved && localPath(resolved.resolvedFileName);
    const internal = target && !target.includes("node_modules/");
    const to =
      (internal && workspace(target)) || /^@hokkam\/([^/]+)/.exec(name)?.[1];
    if (to) {
      if (to !== from && !allowed[from]?.includes(to)) return reject(name);
      if (target && testFile(target) && !testFile(path)) return reject(name);
      return;
    }
    if (internal || /^[.#/]/.test(name)) {
      if (
        from === "config" &&
        ["config/product.json", "config/policies.json"].includes(target)
      )
        return;
      return reject(name);
    }
    if (from.endsWith("-engine") && !(testFile(path) && name === "vitest"))
      reject(name);
  }

  function visit(node) {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier
    )
      check(node.moduleSpecifier);
    if (ts.isExternalModuleReference(node)) check(node.expression);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
      check(node.argument.literal);
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        node.expression.getText(tree) === "require")
    ) {
      check(node.arguments[0] ?? node);
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return errors;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = ts.sys.readDirectory(
    root,
    [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"],
    ["**/node_modules", "**/dist", "**/coverage"],
    ["apps/**/*", "packages/**/*"],
  );
  const errors = files.flatMap((file) =>
    violations(resolve(file), ts.sys.readFile(file)),
  );
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else console.log(`Import boundaries passed for ${files.length} files.`);
}
