import { Hono } from "hono";

export const app = new Hono();
app.get("/live", (context) => context.json({ status: "ok" }));
