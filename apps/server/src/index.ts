import { Hono } from "hono";
import { assertIdentityConfig } from "./identity/config.js";

assertIdentityConfig(process.env);
export const app = new Hono();
app.get("/live", (context) => context.json({ status: "ok" }));
