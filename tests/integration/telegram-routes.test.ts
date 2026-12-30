import { afterAll, beforeAll, expect, test } from "vitest";
import { isolatedDatabase } from "../fixtures/postgres.js";
import { launch, epoch, testToken } from "../fixtures/telegram.js";
import { identityService } from "../../apps/server/src/identity/sessions.js";
import { identityRoutes } from "../../apps/server/src/identity/routes.js";

const { connect, create } = isolatedDatabase();
const db = connect();
const app = identityRoutes(identityService(db, testToken, () => epoch * 1000));
beforeAll(async () => {
  create();
  await db.migrate();
}, 30000);
afterAll(async () => {
  await db.close();
});

test("HTTP signed exchange, replay rejection and bearer authentication", async () => {
  const initData = launch({ start_param: "invite_" + "a".repeat(64) });
  const exchange = (data: string) =>
    app.request("/auth/exchangeTelegram", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ initData: data }),
    });
  const response = await exchange(initData);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const issued = (await response.json()) as {
    token: string;
    startParam: string;
    player: { playerId: string };
  };
  expect(issued.startParam).toBe("invite_" + "a".repeat(64));
  expect((await exchange(initData)).status).toBe(401);
  expect((await exchange(initData.replace("invite_", "forged_"))).status).toBe(
    401,
  );
  expect((await app.request("/player/me")).status).toBe(401);
  const me = await app.request("/player/me", {
    headers: { authorization: "Bearer " + issued.token },
  });
  expect(await me.json()).toMatchObject({
    playerId: issued.player.playerId,
    displayName: "مهدی",
    avatar: null,
  });
  expect(
    (
      await app.request("/auth/exchangeTelegram", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "x".repeat(20001),
      })
    ).status,
  ).toBe(400);
});
