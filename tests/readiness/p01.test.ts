import { execFileSync, fork, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { writeFileSync } from "node:fs";
import { cpus, totalmem, platform, release } from "node:os";
import { Client, type Room } from "@colyseus/sdk";
import { expect, test } from "vitest";
import { identityService } from "../../apps/server/src/identity/sessions.js";
import { lobbyService } from "../../apps/server/src/lobby.js";
import { isolatedDatabase } from "../fixtures/postgres.js";
import { launch, testToken, user } from "../fixtures/telegram.js";

type Snapshot = {
  public: { version: number };
  private: { seat: number; ownCards: string[]; canSelectTrump: boolean };
};
function message<T>(room: Room, name: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off();
      reject(new Error("Message timeout: " + name));
    }, 30000);
    const off = room.onMessage(name, (value: T) => {
      clearTimeout(timer);
      off();
      resolve(value);
    });
  });
}
async function snapshot(room: Room) {
  const response = message<Snapshot>(room, "snapshot");
  room.send("resync");
  return response;
}
const compose = (...args: string[]) =>
  execFileSync("docker", ["compose", ...args], {
    encoding: "utf8",
    maxBuffer: 100_000_000,
  }).trim();

test("local readiness: real boot, 100 sockets, recovery, Redis loss and restore", async () => {
  if (process.env.COMPOSE_PROJECT_NAME !== "hokkam-p01-local")
    throw new Error("Use the isolated hokkam-p01-local Compose project");
  const fixture = isolatedDatabase();
  const db = fixture.connect();
  let child: ChildProcess | undefined;
  const rooms: Room[] = [];
  async function stop() {
    const current = child;
    if (!current || current.exitCode !== null) return;
    await new Promise<void>((resolve) => {
      current.once("exit", () => resolve());
      current.kill("SIGKILL");
    });
    child = undefined;
  }
  async function boot() {
    child = fork(
      new URL("../../apps/server/dist/serve.js", import.meta.url),
      [],
      {
        execArgv: [],
        env: {
          PATH: process.env.PATH,
          SystemRoot: process.env.SystemRoot,
          DATABASE_URL: fixture.url,
          TELEGRAM_BOT_TOKEN: testToken,
          LOBBY_INVITE_SECRET: "09".repeat(32),
          LOCAL_READINESS_METRICS: "1",
          PORT: "0",
        },
        stdio: ["ignore", "ignore", "pipe", "ipc"],
      },
    );
    child.stderr?.resume();
    return await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Boot timeout")), 90000);
      child!.once("message", (m: { port: number }) => {
        clearTimeout(timer);
        resolve(m.port);
      });
      child!.once("exit", () => {
        clearTimeout(timer);
        reject(new Error("Boot failed"));
      });
    });
  }
  async function join(port: number, token: string, matchId: string) {
    const client = new Client("ws://127.0.0.1:" + port);
    client.auth.token = token;
    const room = await client.joinOrCreate("match", { matchId });
    rooms.push(room);
    return room;
  }
  try {
    fixture.create();
    await db.migrate();
    const identity = identityService(db, testToken);
    const lobby = lobbyService(db, identity, Buffer.alloc(32, 9), {
      publicTtlMs: 120000,
      privateTtlMs: 1800000,
    });
    const groups: { tokens: string[]; matchId: string }[] = [];
    for (let g = 0; g < 25; g++) {
      const tokens: string[] = [];
      let matchId = "";
      for (let i = 0; i < 4; i++) {
        const session = await identity.exchange(
          launch({
            auth_date: String(Math.floor(Date.now() / 1000)),
            user: JSON.stringify({ ...user, id: 15000 + g * 4 + i }),
            query_id: randomUUID(),
          }),
        );
        tokens.push(session.token);
        matchId = (
          await lobby.execute(session.token, randomUUID(), {
            kind: "join",
            tier: 5,
          })
        ).roomId;
      }
      groups.push({ tokens, matchId });
    }
    const port = await boot();
    const base = "http://127.0.0.1:" + port;
    expect((await fetch(base + "/live")).status).toBe(200);
    expect((await fetch(base + "/ready")).status).toBe(200);
    const connected: Room[][] = [];
    // Stagger room creation to avoid testing a matchmaking creation race.
    for (let start = 0; start < groups.length; start += 5) {
      await Promise.all(
        groups.slice(start, start + 5).map(async (g, offset) => {
          const first = await join(port, g.tokens[0]!, g.matchId);
          const rest = await Promise.all(
            g.tokens.slice(1).map((t) => join(port, t, g.matchId)),
          );
          connected[start + offset] = [first, ...rest];
        }),
      );
    }
    const initial = await Promise.all(
      connected.map((r) => Promise.all(r.map(snapshot))),
    );
    const latencies: number[] = [];
    await Promise.all(
      connected.map(async (peers, g) => {
        const index = initial[g]!.findIndex((s) => s.private.canSelectTrump);
        expect(index).toBeGreaterThanOrEqual(0);
        const room = peers[index]!;
        const ack = message<{ version: number }>(room, "ack");
        const start = performance.now();
        room.send("command", {
          protocolVersion: 1,
          commandId: randomUUID(),
          matchId: groups[g]!.matchId,
          expectedVersion: initial[g]![index]!.public.version,
          type: "selectTrump",
          payload: { suit: "S" },
        });
        expect((await ack).version).toBeGreaterThan(
          initial[g]![index]!.public.version,
        );
        latencies.push(performance.now() - start);
      }),
    );
    const before = await Promise.all(connected[0]!.map(snapshot));
    const sorted = [...latencies].sort((a, b) => a - b);
    const metrics = await (await fetch(base + "/metrics")).json();
    const report = {
      rooms: 25,
      sockets: 100,
      acceptedAcks: sorted.length,
      p50Ms: Math.round(sorted[Math.ceil(sorted.length * 0.5) - 1]!),
      p95Ms: Math.round(sorted[Math.ceil(sorted.length * 0.95) - 1]!),
      maxMs: Math.round(sorted[sorted.length - 1]!),
      metrics,
      environment: {
        platform: platform(),
        release: release(),
        cpus: cpus().length,
        memoryGiB: Math.round(totalmem() / 2 ** 30),
        node: process.version,
      },
    };
    await stop();
    const restoredPort = await boot();
    expect(
      (await fetch("http://127.0.0.1:" + restoredPort + "/ready")).status,
    ).toBe(200);
    const reconnected = await Promise.all(
      groups[0]!.tokens.map((t) => join(restoredPort, t, groups[0]!.matchId)),
    );
    const after = await Promise.all(reconnected.map(snapshot));
    expect(after.map((s) => s.private.ownCards)).toEqual(
      before.map((s) => s.private.ownCards),
    );
    expect(after.map((s) => s.private.seat)).toEqual(
      before.map((s) => s.private.seat),
    );
    compose("stop", "redis");
    try {
      expect(
        (await fetch("http://127.0.0.1:" + restoredPort + "/ready")).status,
      ).toBe(200);
      expect((await snapshot(reconnected[0]!)).private.ownCards).toEqual(
        before[0]!.private.ownCards,
      );
    } finally {
      compose("start", "redis");
    }
    const sourceName = new URL(fixture.url).pathname.slice(1);
    if (!/^test_[a-f0-9]{32}$/.test(sourceName))
      throw new Error("Invalid test database");
    const admin = (sql: string) =>
      compose(
        "exec",
        "-T",
        "postgres",
        "psql",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "hokkam",
        "-d",
        "hokkam",
        "-Atc",
        sql,
      );
    admin(`ALTER DATABASE ${sourceName} ALLOW_CONNECTIONS false`);
    try {
      admin(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${sourceName}'`,
      );
      expect(
        (await fetch("http://127.0.0.1:" + restoredPort + "/ready")).status,
      ).toBe(503);
    } finally {
      admin(`ALTER DATABASE ${sourceName} ALLOW_CONNECTIONS true`);
    }
    await expect
      .poll(
        async () =>
          (await fetch("http://127.0.0.1:" + restoredPort + "/ready")).status,
        { timeout: 15000 },
      )
      .toBe(200);
    await stop();
    expect(await db.reconcile()).toEqual([]);
    const target = isolatedDatabase();
    target.create();
    const targetName = new URL(target.url).pathname.slice(1);
    const dump = execFileSync(
      "docker",
      [
        "compose",
        "exec",
        "-T",
        "postgres",
        "pg_dump",
        "-U",
        "hokkam",
        "-d",
        sourceName,
      ],
      { maxBuffer: 100_000_000 },
    );
    execFileSync(
      "docker",
      [
        "compose",
        "exec",
        "-T",
        "postgres",
        "psql",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "hokkam",
        "-d",
        targetName,
      ],
      { input: dump, maxBuffer: 100_000_000 },
    );
    const restoredDb = target.connect();
    try {
      expect(await restoredDb.readiness()).toBe(true);
      expect(await restoredDb.reconcile()).toEqual([]);
      const fingerprint =
        "SELECT md5(string_agg(match_id::text||state::text,',' ORDER BY match_id)) FROM game_snapshots";
      expect(target.query(fingerprint)).toBe(fixture.query(fingerprint));
      expect(target.query("SELECT count(*) FROM wallet_journals")).toBe(
        fixture.query("SELECT count(*) FROM wallet_journals"),
      );
    } finally {
      await restoredDb.close();
    }
    if (process.env.P01_REPORT_PATH)
      writeFileSync(
        process.env.P01_REPORT_PATH,
        JSON.stringify(
          {
            ...report,
            recovery: "passed",
            redisLoss: "passed",
            postgresOutage: "passed",
            restore: "passed",
            reconciliation: "passed",
          },
          null,
          2,
        ) + "\n",
      );
  } finally {
    await stop();
    await db.close();
  }
}, 600000);
