import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/mock-e2e",
  use: {
    baseURL: "http://127.0.0.1:4174",
    ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
  },
  webServer: {
    command: "vite apps/mini-app --host 127.0.0.1 --port 4174 --strictPort",
    url: "http://127.0.0.1:4174",
  },
});
