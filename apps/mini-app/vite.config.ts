import { defineConfig } from "vite";

export default defineConfig({
  server: { proxy: Object.fromEntries(["/auth", "/player", "/wallet", "/lobby"].map((path) => [path, "http://127.0.0.1:3000"])) },
});
