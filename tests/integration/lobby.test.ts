import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { isolatedDatabase } from "../fixtures/postgres.js";
import { epoch, launch, testToken, user } from "../fixtures/telegram.js";
import { identityService } from "../../apps/server/src/identity/sessions.js";
import { lobbyService } from "../../apps/server/src/lobby.js";
import { prepareWallet } from "../../apps/server/src/wallet.js";

const { connect, create, query } = isolatedDatabase();
const db = connect();
const auth = identityService(db, testToken, () => epoch * 1000);
let now = Date.now();
const lobby = lobbyService(
  db,
  {
    authenticate: async (token) => {
      if (typeof token !== "string" || !ids.includes(token))
        throw new Error("UNAUTHENTICATED");
      return { playerId: token };
    },
  },
  Buffer.alloc(32, 7),
  { publicTtlMs: 120000, privateTtlMs: 1800000 },
  () => now,
);
const ids: string[] = [];
beforeAll(async () => {
  create();
  await db.migrate();
  for (let i = 0; i < 10; i++) {
    const result = await auth.exchange(
      launch({ user: JSON.stringify({ ...user, id: 700 + i }) }),
    );
    ids.push(result.player.playerId);
  }
}, 30000);
afterAll(async () => {
  await db.close();
});

test("free private room fills once without escrow and rejects a fifth player", async () => {
  const created = await lobby.execute(ids[0], randomUUID(), {
    kind: "create",
  });
  if (!("inviteToken" in created)) throw new Error("Missing invite");
  const joins = await Promise.allSettled(
    ids.slice(1, 5).map((id) =>
      lobby.execute(id, randomUUID(), {
        kind: "invite",
        inviteToken: created.inviteToken,
      }),
    ),
  );
  expect(joins.filter((x) => x.status === "fulfilled")).toHaveLength(3);
  expect(
    query(`SELECT status FROM lobby_rooms WHERE id='${created.roomId}'`),
  ).toBe("STARTING");
  expect(
    query(
      `SELECT count(*) FROM wallet_journals WHERE business_key LIKE '%${created.roomId}%'`,
    ),
  ).toBe("0");
  for (const id of ids.slice(0, 4))
    expect(
      query(`SELECT balance FROM wallet_accounts WHERE id='available:${id}'`),
    ).toBe("100");
  expect(await db.reconcile()).toEqual([]);
}, 30000);

test("expired private invitations release funds even after restart", async () => {
  const command = randomUUID();
  const room = await lobby.execute(ids[5], command, {
    kind: "create",
  });
  const retry = await lobby.execute(ids[5], command, {
    kind: "create",
  });
  expect(retry).toEqual(room);
  if (!("inviteToken" in room)) throw new Error("Missing invite");
  now += 1800001;
  await expect(
    lobby.execute(ids[6], randomUUID(), {
      kind: "invite",
      inviteToken: room.inviteToken,
    }),
  ).rejects.toThrow("NOT_FOUND");
  await db.expireLobby(now, prepareWallet);
  expect(
    query(`SELECT balance FROM wallet_accounts WHERE id='available:${ids[5]}'`),
  ).toBe("100");
  expect(await db.reconcile()).toEqual([]);
}, 30000);

test("public join and leave race preserves reservations and deduplicates commands", async () => {
  const first = await lobby.execute(ids[6], randomUUID(), {
    kind: "join",
    tier: 5,
  });
  const command = randomUUID();
  const second = await lobby.execute(ids[7], command, {
    kind: "join",
    tier: 5,
  });
  expect(second.roomId).toBe(first.roomId);
  expect(
    await lobby.execute(ids[7], command, { kind: "join", tier: 5 }),
  ).toEqual(second);
  const race = await Promise.allSettled([
    lobby.execute(ids[7], randomUUID(), {
      kind: "leave",
      roomId: first.roomId,
    }),
    lobby.execute(ids[8], randomUUID(), { kind: "join", tier: 5 }),
  ]);
  expect(race.every((r) => r.status === "fulfilled")).toBe(true);
  expect(await db.reconcile()).toEqual([]);
}, 30000);

test("durable queue survives a new connection and owner cancellation releases entries", async () => {
  const room = await lobby.execute(ids[5], randomUUID(), {
    kind: "create",
  });
  if (!("inviteToken" in room)) throw new Error("Missing invite");
  await lobby.execute(ids[7], randomUUID(), {
    kind: "invite",
    inviteToken: room.inviteToken,
  });
  const other = connect();
  try {
    const restarted = lobbyService(
      other,
      { authenticate: async (token) => ({ playerId: String(token) }) },
      Buffer.alloc(32, 7),
      { publicTtlMs: 120000, privateTtlMs: 1800000 },
      () => now,
    );
    expect(
      await restarted.execute(ids[5], randomUUID(), {
        kind: "leave",
        roomId: room.roomId,
      }),
    ).toMatchObject({ status: "CANCELLED" });
  } finally {
    await other.close();
  }
  for (const id of [ids[5], ids[7]])
    expect(
      query(`SELECT balance FROM wallet_accounts WHERE id='available:${id}'`),
    ).toBe("100");
  expect(await db.reconcile()).toEqual([]);
}, 30000);
