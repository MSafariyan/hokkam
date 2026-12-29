import { defineConfig } from "@playwright/test";

const url = "http://127.0.0.1:4173";
export default defineConfig({
  testDir: "./tests/e2e",
  use: {
    baseURL: url,
    ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
  },
  webServer: {
    command:
      "vite preview apps/mini-app --host 127.0.0.1 --port 4173 --strictPort",
    url,
  },
});
