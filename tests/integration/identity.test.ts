import { isolatedDatabase } from "../fixtures/postgres.js";
import { afterAll, beforeAll, expect, test } from "vitest";

import { identityService } from "../../apps/server/src/identity/sessions.js";
import { epoch, launch, testToken, user } from "../fixtures/telegram.js";

const { connect, query, create } = isolatedDatabase();
const db = connect();
const service = identityService(db, testToken, () => epoch * 1000);
beforeAll(async () => {
  create();
  await db.migrate();
}, 30000);
afterAll(async () => {
  await db.close();
});

test("concurrent launches serialize, replay rolls back profile updates and migration reruns preserve data", async () => {
  const raw = launch();
  const results = await Promise.allSettled([
    service.exchange(raw),
    service.exchange(raw),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(results.find((r) => r.status === "rejected")?.reason.message).toBe(
    "UNAUTHENTICATED",
  );
  const launches = await Promise.all(
    Array.from({ length: 4 }, (_, n) =>
      service.exchange(launch({ query_id: String(n) })),
    ),
  );
  expect(new Set(launches.map((x) => x.player.playerId)).size).toBe(1);
  await service.exchange(
    launch({ user: JSON.stringify({ ...user, first_name: "Updated" }) }),
  );
  await db.migrate();
  await expect(
    service.exchange(raw.split("&").reverse().join("&")),
  ).rejects.toThrow("UNAUTHENTICATED");
  expect(
    query(
      "SELECT telegram_id,display_name FROM players WHERE telegram_id=" +
        user.id,
    ),
  ).toBe(user.id + "|Updated");
  expect(
    query(
      "SELECT count(*) FROM player_sessions s JOIN players p ON p.id=s.player_id WHERE p.telegram_id=" +
        user.id,
    ),
  ).toBe("6");
}, 30000);

test("session actor comes only from a live opaque credential", async () => {
  let now = epoch * 1000;
  const auth = identityService(db, testToken, () => now);
  const issued = await auth.exchange(
    launch({ user: JSON.stringify({ ...user, id: 22 }) }),
  );
  const other = await auth.exchange(
    launch({ user: JSON.stringify({ ...user, id: 23 }) }),
  );
  expect(issued.player.playerId).not.toBe(other.player.playerId);
  expect(issued.expiresAt.getTime()).toBe(now + 900000);
  const impersonation = await auth.exchange(
    launch({
      user: JSON.stringify({
        ...user,
        id: 22,
        playerId: other.player.playerId,
      }),
      actor: other.player.playerId,
    }),
  );
  expect(await auth.authenticate(impersonation.token)).toEqual({
    playerId: issued.player.playerId,
  });
  for (const forged of [
    { token: issued.token, playerId: other.player.playerId },
    null,
    {},
    issued.player.playerId,
    "0".repeat(64),
    launch(),
  ]) {
    await expect(auth.authenticate(forged)).rejects.toThrow("UNAUTHENTICATED");
  }
  now += 899999;
  expect(await auth.authenticate(issued.token)).toEqual({
    playerId: issued.player.playerId,
  });
  now++;
  await expect(auth.authenticate(issued.token)).rejects.toThrow(
    "UNAUTHENTICATED",
  );
});

test("invalid signatures do not persist players and concurrent exchange limits hold", async () => {
  const profile = JSON.stringify({ ...user, id: 33 });
  await expect(
    service.exchange(launch({ user: profile }).replace("launch", "fake")),
  ).rejects.toThrow("UNAUTHENTICATED");
  expect(query("SELECT count(*) FROM players WHERE telegram_id=33")).toBe("0");
  const attempts = await Promise.allSettled(
    Array.from({ length: 11 }, (_, n) =>
      service.exchange(launch({ query_id: String(n), user: profile })),
    ),
  );
  expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(10);
  expect(attempts.find((a) => a.status === "rejected")?.reason.message).toBe(
    "RATE_LIMITED",
  );
}, 30000);
