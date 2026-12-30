import { defineConfig } from "vite";

export default defineConfig({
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
