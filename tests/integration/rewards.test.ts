import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { isolatedDatabase } from "../fixtures/postgres.js";
import { epoch, launch, testToken, user } from "../fixtures/telegram.js";
import { identityService } from "../../apps/server/src/identity/sessions.js";
import { rewardService } from "../../apps/server/src/rewards.js";

const { connect, create, query } = isolatedDatabase();
const db = connect();
let now = Date.now();
const auth = identityService(db, testToken, () => epoch * 1000);
let playerId: string;
const service = rewardService(
  db,
  {
    authenticate: async (token) => {
      if (token !== "test-session") throw new Error("UNAUTHENTICATED");
      return { playerId };
    },
  },
  () => now,
);
beforeAll(async () => {
  create();
  await db.migrate();
  const result = await auth.exchange(
    launch({ user: JSON.stringify({ ...user, id: 601 }) }),
  );
  playerId = result.player.playerId;
  now = Date.parse(
    query(`SELECT created_at FROM players WHERE id='${playerId}'`),
  );
}, 30000);
afterAll(async () => {
  await db.close();
});

test("first eligibility, concurrent credit and durable retry", async () => {
  const command = randomUUID();
  expect((await service.get("test-session")).available).toBe(100);
  now += 86399000;
  await expect(service.claim("test-session", command)).rejects.toThrow(
    "CLAIM_NOT_READY",
  );
  now += 1000;
  const commands = Array.from({ length: 8 }, () => randomUUID());
  const results = await Promise.allSettled(
    commands.map((id) => service.claim("test-session", id)),
  );
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const index = results.findIndex((r) => r.status === "fulfilled");
  const success = results[index];
  if (success?.status !== "fulfilled") throw new Error("Missing claim");
  expect(success.value).toMatchObject({ available: 115, credited: 15 });
  const other = connect();
  try {
    const restarted = rewardService(
      other,
      { authenticate: async () => ({ playerId }) },
      () => now,
    );
    expect(await restarted.claim("test-session", commands[index])).toEqual(
      success.value,
    );
  } finally {
    await other.close();
  }
  expect(await db.reconcile()).toEqual([]);
}, 30000);

test("missed days do not accumulate and tokens are required", async () => {
  now += 3 * 86400000;
  expect(await service.claim("test-session", randomUUID())).toMatchObject({
    available: 130,
    credited: 15,
  });
  await expect(service.claim("forged", randomUUID())).rejects.toThrow(
    "UNAUTHENTICATED",
  );
  await expect(service.claim("test-session", "bad")).rejects.toThrow(
    "INVALID_INPUT",
  );
  expect(await db.reconcile()).toEqual([]);
});
