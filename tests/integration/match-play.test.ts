import { fork, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { Client, type Room } from "@colyseus/sdk";
import { afterAll, beforeAll, expect, test } from "vitest";
import { identityService } from "../../apps/server/src/identity/sessions.js";
import { lobbyService } from "../../apps/server/src/lobby.js";
import { isolatedDatabase } from "../fixtures/postgres.js";
import { epoch, launch, testToken, user } from "../fixtures/telegram.js";

const fixture = isolatedDatabase();
const db = fixture.connect();
const identity = identityService(db, testToken, () => epoch * 1000);
const lobby = lobbyService(db, identity, Buffer.alloc(32, 9), {
  publicTtlMs: 120000,
  privateTtlMs: 1800000,
});
let worker: ChildProcess | undefined;
let endpoint = "";
let matchId = "";
const tokens: string[] = [];
const rooms: Room[] = [];

async function start() {
  worker = fork(new URL("../fixtures/match-server.mjs", import.meta.url), [], {
    env: { ...process.env, TEST_DATABASE_URL: fixture.url },
    stdio: ["ignore", "ignore", "pipe", "ipc"],
  });
  const port = await new Promise<number>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Worker startup timeout")),
      15000,
    );
    worker!.once("message", (m: { port: number }) => {
      clearTimeout(timer);
      resolve(m.port);
    });
    worker!.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error("Worker exited " + code));
    });
    worker!.once("error", reject);
  });
  endpoint = "ws://127.0.0.1:" + port;
}
async function crash() {
  const current = worker;
  if (!current || current.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    current.once("exit", () => resolve());
    current.kill("SIGKILL");
  });
  worker = undefined;
}
async function join(token: string) {
  const client = new Client(endpoint);
  client.auth.token = token;
  const room = await client.joinOrCreate("match", { matchId });
  rooms.push(room);
  return room;
}
function receive(
  room: Room,
  type: string,
  predicate: (v: Record<string, unknown>) => boolean = () => true,
) {
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const timer = setTimeout(() => {
      off();
      reject(new Error("Timed out waiting for " + type));
    }, 7000);
    const off = room.onMessage(type, (v: Record<string, unknown>) => {
      if (!predicate(v)) return;
      clearTimeout(timer);
      off();
      resolve(v);
    });
  });
}
async function snapshot(room: Room) {
  const response = receive(room, "snapshot");
  room.send("resync");
  return (await response) as {
    public: {
      version: number;
      activeSeat: number;
      phase: string;
      seats: unknown[];
    };
    private: {
      seat: number;
      ownCards: string[];
      legalCardIds: string[];
      canSelectTrump: boolean;
    };
  };
}
beforeAll(async () => {
  fixture.create();
  await db.migrate();
  for (let i = 0; i < 5; i++) {
    const session = await identity.exchange(
      launch({ user: JSON.stringify({ ...user, id: 7100 + i }) }),
    );
    tokens.push(session.token);
  }
  for (const token of tokens.slice(0, 4)) {
    const result = await lobby.execute(token, randomUUID(), {
      kind: "join",
      tier: 5,
    });
    matchId = result.roomId;
  }
  await start();
}, 60000);
afterAll(async () => {
  await Promise.allSettled(rooms.map((r) => r.leave()));
  await crash();
  await db.close();
});

test("four authenticated sockets, private wire, idempotency, CAS and crash recovery", async () => {
  await expect(join(tokens[4]!)).rejects.toThrow();
  await expect(join("0".repeat(64))).rejects.toThrow();
  const peers = await Promise.all(tokens.slice(0, 4).map(join));
  const frames: Buffer[][] = peers.map(() => []);
  peers.forEach((room, i) => {
    const original = room.connection.events.onmessage!;
    room.connection.events.onmessage = (event) => {
      frames[i]!.push(Buffer.from(event.data as ArrayBuffer));
      original(event);
    };
  });
  const initial = await Promise.all(peers.map(snapshot));
  const stored = JSON.parse(
    fixture.query("SELECT state::text FROM game_snapshots"),
  ) as { stock: string[] };
  expect(new Set(initial.map((s) => s.private.seat)).size).toBe(4);
  for (let i = 0; i < 4; i++) {
    const own = initial[i]!;
    for (const token of tokens)
      expect(
        frames[i]!.some((frame) => frame.includes(Buffer.from(token))),
      ).toBe(false);
    for (const field of ["telegramId", "initData", "token", "launchHash"])
      expect(
        frames[i]!.some((frame) => frame.includes(Buffer.from(field))),
      ).toBe(false);
    expect(own.public.version).toBe(initial[0]!.public.version);
    expect(own.private.ownCards).toHaveLength(
      own.private.canSelectTrump ? 5 : 0,
    );
    expect(Object.keys(own.public)).not.toContain("hands");
    expect(Object.keys(own.public)).not.toContain("stock");
    for (const other of initial.filter((_, n) => n !== i)) {
      for (const card of other.private.ownCards)
        expect(
          frames[i]!.some((frame) => frame.includes(Buffer.from(card))),
        ).toBe(false);
    }
    for (const card of stored.stock)
      expect(
        frames[i]!.some((frame) => frame.includes(Buffer.from(card))),
      ).toBe(false);
  }
  const active = initial.findIndex((s) => s.private.canSelectTrump);
  const command = {
    protocolVersion: 1,
    commandId: randomUUID(),
    matchId,
    expectedVersion: initial[0]!.public.version,
    type: "selectTrump",
    payload: { suit: "S" },
  };
  const forged = receive(peers[active]!, "error");
  peers[active]!.send("command", {
    ...command,
    seat: initial[active]!.private.seat,
  });
  expect(await forged).toMatchObject({ code: "INVALID_INPUT" });
  const wrong = receive(peers[(active + 1) % 4]!, "error");
  peers[(active + 1) % 4]!.send("command", command);
  expect(await wrong).toMatchObject({ code: "NOT_YOUR_TURN" });
  const ack = receive(peers[active]!, "ack");
  peers[active]!.send("command", command);
  const acceptedVersion = command.expectedVersion + 1;
  expect(await ack).toMatchObject({
    commandId: command.commandId,
    version: acceptedVersion,
  });
  const duplicate = receive(peers[active]!, "ack");
  peers[active]!.send("command", command);
  expect(await duplicate).toMatchObject({ version: acceptedVersion });
  const conflict = receive(peers[active]!, "error");
  peers[active]!.send("command", { ...command, payload: { suit: "H" } });
  expect(await conflict).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  const stale = receive(peers[active]!, "error");
  peers[active]!.send("command", { ...command, commandId: randomUUID() });
  expect(await stale).toMatchObject({
    code: "STALE_VERSION",
    currentVersion: acceptedVersion,
  });
  frames.forEach((f) => {
    f.length = 0;
  });
  const before = await Promise.all(peers.map(snapshot));
  expect(before.every((s) => s.public.version === acceptedVersion)).toBe(true);
  for (let i = 0; i < 4; i++) {
    expect(before[i]!.private.ownCards).toHaveLength(13);
    for (const other of before.filter((_, n) => n !== i)) {
      for (const card of other.private.ownCards)
        expect(
          frames[i]!.some((frame) => frame.includes(Buffer.from(card))),
        ).toBe(false);
    }
  }
  await crash();
  await start();
  const restored = await Promise.all(tokens.slice(0, 4).map(join));
  const after = await Promise.all(restored.map(snapshot));
  expect(after.map((s) => s.private.ownCards)).toEqual(
    before.map((s) => s.private.ownCards),
  );
  expect(after.map((s) => s.private.seat)).toEqual(
    before.map((s) => s.private.seat),
  );
  const retry = receive(restored[active]!, "ack");
  restored[active]!.send("command", command);
  expect(await retry).toMatchObject({ version: acceptedVersion });
  expect(fixture.query("SELECT count(*) FROM game_command_receipts")).toBe("1");
  expect(
    Number(fixture.query("SELECT count(*) FROM game_events")),
  ).toBeGreaterThanOrEqual(2);
  const replacement = await join(tokens[0]!);
  const reconnected = await snapshot(replacement);
  expect(reconnected.private.seat).toBe(after[0]!.private.seat);
  expect(reconnected.private.ownCards).toEqual(after[0]!.private.ownCards);
  restored[0] = replacement;
  const turn = after.findIndex((s) => s.private.legalCardIds.length > 0);
  expect(turn).toBeGreaterThanOrEqual(0);
  const played = receive(restored[turn]!, "ack");
  restored[turn]!.send("command", {
    protocolVersion: 1,
    commandId: randomUUID(),
    matchId,
    expectedVersion: after[turn]!.public.version,
    type: "playCard",
    payload: { cardId: after[turn]!.private.legalCardIds[0] },
  });
  expect(await played).toMatchObject({
    version: after[turn]!.public.version + 1,
  });
  expect(fixture.query("SELECT count(*) FROM game_command_receipts")).toBe("2");
}, 60000);
