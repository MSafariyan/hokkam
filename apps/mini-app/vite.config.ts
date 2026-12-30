import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        app: fileURLToPath(new URL("./index.html", import.meta.url)),
        design: fileURLToPath(new URL("./design-system.html", import.meta.url)),
      },
    },
  },
  server: {
    proxy: {
      ...Object.fromEntries(
        [
          "/auth",
          "/player",
          "/wallet",
          "/lobby",
          "/matchmake",
          "/history",
          "/leaderboard",
        ].map((path) => [path, "http://127.0.0.1:3000"]),
      ),
      "^/[a-zA-Z0-9_-]+/[0-9a-f-]{36}": {
        target: "http://127.0.0.1:3000",
        ws: true,
      },
    },
  },
});
