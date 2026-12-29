import { resolve } from "node:path";
import { expect, test } from "vitest";
import { violations } from "../../scripts/boundaries.mjs";

const engine = resolve("packages/game-engine/src/fixture.ts");
test.each([
  'import "node:fs"',
  'export * from "@hokkam/database"',
  'import("hono")',
  "import(moduleName)",
  'type T = import("node:http").Server',
  'const db = require("../../database/src/index.js")',
  'import "vitest"',
])("rejects %s", (source) => {
  expect(violations(engine, source)).toHaveLength(1);
});

test("resolves a TypeScript alias across workspace boundaries", () => {
  expect(
    violations(
      resolve("apps/mini-app/src/fixture.ts"),
      'export * from "alias"',
      {
        baseUrl: process.cwd(),
        paths: { alias: ["packages/database/src/index.ts"] },
      },
    ),
  ).toHaveLength(1);
});
test("only engine tests can use Vitest and they still cannot use IO", () => {
  expect(
    violations(
      engine.replace(".ts", ".test.ts"),
      'import "vitest"; import "node:fs"',
    ),
  ).toEqual([expect.stringContaining("node:fs")]);
});
test("allows local modules and limits the client to public packages", () => {
  expect(violations(engine, 'import "./index.js"')).toEqual([]);
  const client = resolve("apps/mini-app/src/fixture.ts");
  expect(
    violations(client, 'import "@hokkam/contracts"; import "@hokkam/server"'),
  ).toEqual([expect.stringContaining("@hokkam/server")]);
});
