import js from "@eslint/js";
import ts from "typescript-eslint";
import globals from "globals";

export default [
  { ignores: ["**/dist/**", "coverage/**", "test-results/**"] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { files: ["**/*.mjs"], languageOptions: { globals: globals.node } },
  {
    files: ["packages/*-engine/src/**/*.ts"],
    ignores: ["**/*.test.ts", "**/*.spec.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        "Date",
        "process",
        "globalThis",
        "fetch",
        "performance",
        "crypto",
        "window",
        "document",
        "setTimeout",
        "setInterval",
      ],
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random" },
      ],
    },
  },
];
