import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { isolatedDatabase } from "../fixtures/postgres.js";
import { epoch, launch, testToken, user } from "../fixtures/telegram.js";
import { identityService } from "../../apps/server/src/identity/sessions.js";
import { lobbyService } from "../../apps/server/src/lobby.js";
import { rewardService } from "../../apps/server/src/rewards.js";
import { lobbyRoutes } from "../../apps/server/src/lobby-routes.js";

const { connect, create } = isolatedDatabase();
const db = connect();
const auth = identityService(db, testToken, () => epoch * 1000);
const lobby = lobbyService(db, auth, Buffer.alloc(32, 9), {
  publicTtlMs: 120000,
  privateTtlMs: 1800000,
});
const app = lobbyRoutes(lobby, rewardService(db, auth), {
  bot: "hokkam_bot",
  app: "game",
});
let first: string;
let second: string;
beforeAll(async () => {
  create();
  await db.migrate();
  first = (
    await auth.exchange(launch({ user: JSON.stringify({ ...user, id: 9001 }) }))
  ).token;
  second = (
    await auth.exchange(launch({ user: JSON.stringify({ ...user, id: 9002 }) }))
  ).token;
}, 30000);
afterAll(async () => {
  await db.close();
});

const get = (path: string, token: string) =>
  app.request(path, { headers: { authorization: "Bearer " + token } });
const command = (token: string, id: string, intent: unknown) =>
  app.request("/lobby/command", {
    method: "POST",
    headers: {
      authorization: "Bearer " + token,
      "content-type": "application/json",
    },
    body: JSON.stringify({ commandId: id, intent }),
  });

test("authenticated lobby views, private invite privacy and ledger reconciliation", async () => {
  expect((await app.request("/wallet")).status).toBe(401);
  expect(await (await get("/wallet", first)).json()).toMatchObject({
    available: 100,
    reserved: 0,
  });
  const tables = (await (
    await get("/lobby/tables", first)
  ).json()) as unknown[];
  expect(tables).toHaveLength(5);
  const id = randomUUID();
  const createRoom = await command(first, id, { kind: "create", tier: 25 });
  expect(createRoom.status).toBe(200);
  expect(
    await (await command(first, id, { kind: "create", tier: 25 })).json(),
  ).toEqual(await createRoom.json());
  const owner = (await (await get("/lobby/current", first)).json()) as {
    inviteToken: string;
    inviteLink: string;
    roomId: string;
  };
  expect(owner.inviteLink).toContain(
    "https://t.me/hokkam_bot/game?startapp=invite_",
  );
  expect(
    (
      await command(second, randomUUID(), {
        kind: "invite",
        inviteToken: owner.inviteToken,
      })
    ).status,
  ).toBe(200);
  const member = (await (await get("/lobby/current", second)).json()) as Record<
    string,
    unknown
  >;
  expect(member).toMatchObject({
    roomId: owner.roomId,
    players: 2,
    owner: false,
  });
  expect(member).not.toHaveProperty("inviteToken");
  expect(member).not.toHaveProperty("inviteLink");
  expect(
    (
      await command(first, randomUUID(), {
        kind: "leave",
        roomId: owner.roomId,
      })
    ).status,
  ).toBe(200);
  expect(await (await get("/lobby/current", second)).json()).toBeNull();
  expect(await (await get("/wallet", second)).json()).toMatchObject({
    available: 100,
    reserved: 0,
  });
  expect(await db.reconcile()).toEqual([]);
});

test("invalid commands and early claims never mutate balances", async () => {
  expect(
    (await command(first, randomUUID(), { kind: "join", tier: -5 })).status,
  ).toBe(400);
  const response = await app.request("/wallet/claim", {
    method: "POST",
    headers: {
      authorization: "Bearer " + first,
      "content-type": "application/json",
    },
    body: JSON.stringify({ commandId: randomUUID(), amount: 9999 }),
  });
  expect(response.status).toBe(409);
  expect(await (await get("/wallet", first)).json()).toMatchObject({
    available: 100,
  });
  expect(await db.reconcile()).toEqual([]);
});

test("public queue departure preserves the other player and their reservation", async () => {
  const firstJoin = await command(first, randomUUID(), {
    kind: "join",
    tier: 5,
  });
  expect(firstJoin.status).toBe(200);
  expect(
    (await command(second, randomUUID(), { kind: "join", tier: 5 })).status,
  ).toBe(200);
  const room = (await (await get("/lobby/current", first)).json()) as {
    roomId: string;
  };
  expect(
    (await command(first, randomUUID(), { kind: "leave", roomId: room.roomId }))
      .status,
  ).toBe(200);
  expect(await (await get("/lobby/current", second)).json()).toMatchObject({
    roomId: room.roomId,
    players: 1,
  });
  expect(await (await get("/wallet", second)).json()).toMatchObject({
    available: 95,
    reserved: 5,
  });
  expect(
    (
      await command(second, randomUUID(), {
        kind: "leave",
        roomId: room.roomId,
      })
    ).status,
  ).toBe(200);
  expect(await db.reconcile()).toEqual([]);
});

test("claim HTTP retry returns the committed credit once", async () => {
  const future = lobbyRoutes(
    lobby,
    rewardService(db, auth, () => Date.now() + 86400001),
  );
  const request = () =>
    future.request("/wallet/claim", {
      method: "POST",
      headers: {
        authorization: "Bearer " + first,
        "content-type": "application/json",
      },
      body: JSON.stringify({ commandId: id }),
    });
  const id = randomUUID();
  const response = await request();
  expect(response.status).toBe(200);
  const result: unknown = await response.json();
  expect(result).toMatchObject({ available: 115, credited: 15 });
  expect(await (await request()).json()).toEqual(result);
  expect(await db.reconcile()).toEqual([]);
});
