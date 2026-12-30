import { randomUUID } from "node:crypto";
import { fork } from "node:child_process";
import { applyCommand, cardSuit, legalCards } from "@hokkam/game-engine";
import { afterAll, beforeAll, expect, test } from "vitest";
import { identityService } from "../../apps/server/src/identity/sessions.js";
import { lobbyService } from "../../apps/server/src/lobby.js";
import { matchService } from "../../apps/server/src/match-service.js";
import { isolatedDatabase } from "../fixtures/postgres.js";
import { epoch, launch, testToken, user } from "../fixtures/telegram.js";

const fixture = isolatedDatabase();
const db = fixture.connect();
const identity = identityService(db, testToken, () => epoch * 1000);
const lobby = lobbyService(db, identity, Buffer.alloc(32, 9), {
  publicTtlMs: 120000,
  privateTtlMs: 1800000,
});
const now = Date.now();
const service = matchService(db, () => now);
let nextPlayer = 8100;
beforeAll(async () => {
  fixture.create();
  await db.migrate();
}, 60000);
afterAll(async () => {
  await db.close();
});

// Build a reachable pre-terminal position using the actual game engine.
async function nearTerminal() {
  const ids: string[] = [];
  const tokens: string[] = [];
  for (let i = 0; i < 4; i++) {
    const session = await identity.exchange(
      launch({ user: JSON.stringify({ ...user, id: nextPlayer++ }) }),
    );
    ids.push(session.player.playerId);
    tokens.push(session.token);
  }
  let matchId = "";
  for (const token of tokens)
    matchId = (
      await lobby.execute(token, randomUUID(), { kind: "join", tier: 5 })
    ).roomId;
  await service.load(matchId, ids[0]!);
  const generations = ids.map(() => randomUUID());
  for (let i = 0; i < 4; i++)
    await service.connection(matchId, ids[i]!, generations[i]!, "connect");
  let state = await service.load(matchId, ids[0]!);
  let seed = 1;
  const context = {
    nowMs: now,
    turnDurationMs: 30000,
    randomBelow: (max: number) => (seed = (seed * 48271) % 2147483647) % max,
  };
  for (let n = 0; n < 2000; n++) {
    const seat = state.activeSeat!;
    const lead = state.trick[0] ? cardSuit(state.trick[0].card) : null;
    const command =
      state.phase === "SELECTING_TRUMP"
        ? { type: "SELECT_TRUMP", expectedVersion: state.version, suit: "S" }
        : {
            type: "PLAY_CARD",
            expectedVersion: state.version,
            card: [...legalCards(state.hands[seat], lead)].sort()[0]!,
          };
    const result = applyCommand(state, seat, command, context);
    if (!result.ok) throw new Error(result.code);
    if (result.state.phase === "MATCH_COMPLETED") {
      // Install only the reachable engine state in this isolated test database.
      const json = JSON.stringify(state).replaceAll("'", "''");
      fixture.query(
        `UPDATE game_snapshots SET state='${json}'::jsonb,version=${state.version} WHERE match_id='${matchId}'`,
      );
      const cmd = {
        protocolVersion: 1 as const,
        commandId: randomUUID(),
        matchId,
        expectedVersion: state.version,
        ...(command.type === "SELECT_TRUMP"
          ? { type: "selectTrump" as const, payload: { suit: "S" } }
          : { type: "playCard" as const, payload: { cardId: command.card! } }),
      };
      return {
        matchId,
        actor: state.players[seat].playerId,
        generation: generations[ids.indexOf(state.players[seat].playerId)]!,
        cmd,
        ids,
        winner: result.state.winnerTeam!,
        state,
      };
    }
    state = result.state;
  }
  throw new Error("Match did not terminate");
}
function balance(account: string) {
  return Number(
    fixture.query(`SELECT balance FROM wallet_accounts WHERE id='${account}'`),
  );
}
function settlements(matchId: string) {
  return Number(
    fixture.query(
      `SELECT count(*) FROM match_settlements WHERE match_id='${matchId}'`,
    ),
  );
}
test("terminal rollback, concurrent duplicate and replay after lost response", async () => {
  const m = await nearTerminal();
  fixture.query(`CREATE FUNCTION fail_settlement() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$;
    CREATE TRIGGER fail_settlement BEFORE INSERT ON match_settlements FOR EACH ROW EXECUTE FUNCTION fail_settlement()`);
  try {
    await expect(
      service.command(m.matchId, m.actor, m.generation, m.cmd),
    ).rejects.toThrow("TEMPORARY_UNAVAILABLE");
    expect(settlements(m.matchId)).toBe(0);
    expect(balance("escrow:" + m.matchId)).toBe(20);
    expect((await service.load(m.matchId, m.actor)).version).toBe(
      m.state.version,
    );
  } finally {
    fixture.query(
      "DROP TRIGGER fail_settlement ON match_settlements; DROP FUNCTION fail_settlement()",
    );
  }
  const secondDb = fixture.connect();
  try {
    const restarted = matchService(secondDb, () => now);
    const results = await Promise.all([
      service.command(m.matchId, m.actor, m.generation, m.cmd),
      restarted.command(m.matchId, m.actor, m.generation, m.cmd),
    ]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && r.duplicate)).toHaveLength(1);
    // The caller can lose the response after commit and safely replay it.
    const replay = await restarted.command(
      m.matchId,
      m.actor,
      m.generation,
      m.cmd,
    );
    expect(replay).toMatchObject({
      ok: true,
      duplicate: true,
      version: m.state.version + 1,
    });
    expect(settlements(m.matchId)).toBe(1);
    expect(balance("escrow:" + m.matchId)).toBe(0);
    for (let i = 0; i < 4; i++)
      expect(balance("available:" + m.state.players[i]!.playerId)).toBe(
        i % 2 === m.winner ? 105 : 95,
      );
    expect(await db.reconcile()).toEqual([]);
  } finally {
    await secondDb.close();
  }
}, 60000);
test("refund racing a win produces exactly one terminal ledger effect", async () => {
  const m = await nearTerminal();
  await Promise.allSettled([
    service.command(m.matchId, m.actor, m.generation, m.cmd),
    service.refundUnrecoverable(m.matchId),
  ]);
  expect(settlements(m.matchId)).toBe(1);
  expect(balance("escrow:" + m.matchId)).toBe(0);
  const outcome = fixture.query(
    `SELECT outcome FROM match_settlements WHERE match_id='${m.matchId}'`,
  );
  expect(["WIN", "REFUND"]).toContain(outcome);
  for (let i = 0; i < 4; i++)
    expect(balance("available:" + m.state.players[i]!.playerId)).toBe(
      outcome === "REFUND" ? 100 : i % 2 === m.winner ? 105 : 95,
    );
  await service.refundUnrecoverable(m.matchId);
  expect(settlements(m.matchId)).toBe(1);
  expect(await db.reconcile()).toEqual([]);
}, 60000);

test("process interruption after commit and before application ACK replays safely", async () => {
  const m = await nearTerminal();
  const child = fork(
    new URL("../fixtures/settlement-worker.mjs", import.meta.url),
    [],
    {
      env: { ...process.env, TEST_DATABASE_URL: fixture.url },
      stdio: ["ignore", "ignore", "pipe", "ipc"],
    },
  );
  try {
    const committed = await new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Worker timeout")),
        15000,
      );
      child.once("message", (message) => {
        clearTimeout(timer);
        resolve(message);
      });
      child.once("exit", () => {
        clearTimeout(timer);
        reject(new Error("Worker exited"));
      });
      child.send({ ...m, now });
    });
    expect(committed).toEqual({ committed: true });
  } finally {
    await new Promise<void>((resolve) => {
      if (child.exitCode !== null) {
        resolve();
        return;
      }
      child.once("exit", () => resolve());
      child.kill("SIGKILL");
    });
  }
  const recoveredDb = fixture.connect();
  try {
    const replay = await matchService(recoveredDb, () => now).command(
      m.matchId,
      m.actor,
      m.generation,
      m.cmd,
    );
    expect(replay).toMatchObject({
      ok: true,
      duplicate: true,
      version: m.state.version + 1,
    });
    expect(settlements(m.matchId)).toBe(1);
    expect(balance("escrow:" + m.matchId)).toBe(0);
    expect(await recoveredDb.reconcile()).toEqual([]);
  } finally {
    await recoveredDb.close();
  }
}, 60000);

test("superseded connections cannot move and concurrent timeout workers settle once", async () => {
  const m = await nearTerminal();
  const replacement = randomUUID();
  await service.connection(m.matchId, m.actor, replacement, "connect");
  expect(
    await service.command(m.matchId, m.actor, m.generation, m.cmd),
  ).toMatchObject({ ok: false, code: "FORBIDDEN" });
  const seat = m.state.activeSeat!;
  const json = JSON.stringify({ ...m.state, deadlineAtMs: now }).replaceAll(
    "'",
    "''",
  );
  fixture.query(`UPDATE game_snapshots SET state='${json}'::jsonb,
    runtime=jsonb_set(jsonb_set(runtime,'{misses,${seat}}','2'),'{lastTick}', '${now - 1000}')
    WHERE match_id='${m.matchId}'`);
  const otherDb = fixture.connect();
  try {
    await Promise.all([
      service.step(m.matchId, { kind: "tick" }),
      matchService(otherDb, () => now).step(m.matchId, { kind: "tick" }),
    ]);
    expect(settlements(m.matchId)).toBe(1);
    expect(balance("escrow:" + m.matchId)).toBe(0);
    expect(
      fixture.query(
        `SELECT winning_team FROM match_settlements WHERE match_id='${m.matchId}'`,
      ),
    ).toBe(String(1 - (seat % 2)));
    expect(await db.reconcile()).toEqual([]);
  } finally {
    await otherDb.close();
  }
}, 60000);
