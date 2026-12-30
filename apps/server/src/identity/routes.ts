import { Hono } from "hono";
import type { identityService } from "./sessions.js";

export function identityRoutes(service: ReturnType<typeof identityService>) {
  const routes = new Hono();
  routes.post("/auth/exchangeTelegram", async (c) => {
    c.header("Cache-Control", "no-store");
    try {
      if (!c.req.header("content-type")?.startsWith("application/json")) {
        return c.json({ code: "INVALID_INPUT" }, 400);
      }
      const reader = c.req.raw.body?.getReader();
      if (!reader) return c.json({ code: "INVALID_INPUT" }, 400);
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 20000) {
          await reader.cancel();
          return c.json({ code: "INVALID_INPUT" }, 400);
        }
        chunks.push(part.value);
      }
      let body: unknown;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return c.json({ code: "INVALID_INPUT" }, 400);
      }
      if (!body || typeof body !== "object" || !("initData" in body))
        return c.json({ code: "INVALID_INPUT" }, 400);
      return c.json(await service.exchange(body.initData));
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (code === "UNAUTHENTICATED") return c.json({ code }, 401);
      if (code === "RATE_LIMITED") return c.json({ code }, 429);
      return c.json({ code: "TEMPORARY_UNAVAILABLE" }, 503);
    }
  });
  routes.get("/player/me", async (c) => {
    c.header("Cache-Control", "no-store");
    try {
      const auth = c.req.header("authorization") ?? "";
      const actor = await service.me(
        auth.startsWith("Bearer ") ? auth.slice(7) : null,
      );
      return c.json(actor);
    } catch (error) {
      const unavailable =
        error instanceof Error && error.message === "TEMPORARY_UNAVAILABLE";
      return unavailable
        ? c.json({ code: "TEMPORARY_UNAVAILABLE" }, 503)
        : c.json({ code: "UNAUTHENTICATED" }, 401);
    }
  });
  return routes;
}
