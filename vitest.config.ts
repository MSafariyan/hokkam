import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["packages/wallet-engine/src/**/*.ts"],
      thresholds: { branches: 90 },
    },
  },
});
