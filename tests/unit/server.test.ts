import { expect, test } from "vitest";
import { app } from "../../apps/server/src/index.js";

test("liveness exposes only process status", async () => {
  const response = await app.request("/live");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});
