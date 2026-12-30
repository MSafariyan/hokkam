import { randomUUID } from "node:crypto";
import {
  applyCommand,
  cardSuit,
  legalCards,
  type MatchState,
} from "@hokkam/game-engine";
import { afterAll, beforeAll, expect, test } from "vitest";
import { lobbyService } from "../../apps/server/src/lobby.js";
import { matchService } from "../../apps/server/src/match-service.js";
import { prepareWallet } from "../../apps/server/src/wallet.js";
import { isolatedDatabase } from "../fixtures/postgres.js";

const fixture = isolatedDatabase();
const db = fixture.connect();
let now = Date.now();
let sequence = 990000;
const actors = new Set<string>();
const lobby = lobbyService(
  db,
  {
    authenticate: async (token) => {
      if (typeof token !== "string" || !actors.has(token))
        throw new Error("UNAUTHENTICATED");
      return { playerId: token };
    },
  },
  Buffer.alloc(32, 8),
  { publicTtlMs: 120000, privateTtlMs: 1800000 },
  () => now,
);
const matches = matchService(db, () => now);
beforeAll(async () => {
  fixture.create();
  await db.migrate();
}, 60000);
afterAll(async () => {
  await db.close();
});

function players(): string[] {
  return Array.from({ length: 4 }, () => {
    const id = randomUUID();
    fixture.query(
      `INSERT INTO players(id,telegram_id,display_name) VALUES ('${id}',${sequence++},'آزمایشی')`,
    );
    actors.add(id);
    return id;
  });
}
function journals() {
  return fixture.query("SELECT count(*) FROM wallet_journals");
}
async function room(ids: string[]) {
  const command = randomUUID();
  const created = await lobby.execute(ids[0], command, { kind: "create" });
  expect(await lobby.execute(ids[0], command, { kind: "create" })).toEqual(
    created,
  );
  if (!("inviteToken" in created)) throw new Error("Missing invite");
  for (const id of ids.slice(1)) {
    const join = randomUUID();
    const result = await lobby.execute(id, join, {
      kind: "invite",
      inviteToken: created.inviteToken,
    });
    expect(
      await lobby.execute(id, join, {
        kind: "invite",
        inviteToken: created.inviteToken,
      }),
    ).toEqual(result);
  }
  return created.roomId;
}
function count(table: string, id: string) {
  return fixture.query(`SELECT count(*) FROM ${table} WHERE match_id='${id}'`);
}

test("zero balance private rooms cancel, expire and reject invalid invites without ledger writes", async () => {
  const ids = players();
  const before = journals();
  const created = await lobby.execute(ids[0], randomUUID(), { kind: "create" });
  if (!("inviteToken" in created)) throw new Error("Missing invite");
  await lobby.execute(ids[1], randomUUID(), {
    kind: "invite",
    inviteToken: created.inviteToken,
  });
  await expect(
    lobby.execute(ids[2], randomUUID(), {
      kind: "invite",
      inviteToken: "0".repeat(64),
    }),
  ).rejects.toThrow("NOT_FOUND");
  const cancel = randomUUID();
  const result = await lobby.execute(ids[0], cancel, {
    kind: "leave",
    roomId: created.roomId,
  });
  expect(
    await lobby.execute(ids[0], cancel, {
      kind: "leave",
      roomId: created.roomId,
    }),
  ).toEqual(result);
  const expiring = await lobby.execute(ids[2], randomUUID(), {
    kind: "create",
  });
  now += 1800001;
  await db.expireLobby(now, prepareWallet);
  expect(
    fixture.query(
      `SELECT status FROM lobby_rooms WHERE id='${expiring.roomId}'`,
    ),
  ).toBe("CANCELLED");
  expect(journals()).toBe(before);
});

test("free completion is atomic, replay safe, private and absent from rankings", async () => {
  const ids = players();
  const before = journals();
  const matchId = await room(ids);
  await matches.load(matchId, ids[0]!);
  const generations: string[] = ids.map(() => randomUUID());
  for (let i = 0; i < 4; i++)
    await matches.connection(matchId, ids[i]!, generations[i]!, "connect");
  let state = await matches.load(matchId, ids[0]!);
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
        ? {
            type: "SELECT_TRUMP" as const,
            expectedVersion: state.version,
            suit: "S" as const,
          }
        : {
            type: "PLAY_CARD" as const,
            expectedVersion: state.version,
            card: [...legalCards(state.hands[seat], lead)].sort()[0]!,
          };
    const next = applyCommand(state, seat, command, context);
    if (!next.ok) throw new Error(next.code);
    if (next.state.phase === "MATCH_COMPLETED") {
      const json = JSON.stringify(state).replaceAll("'", "''");
      fixture.query(
        `UPDATE game_snapshots SET state='${json}'::jsonb,version=${state.version} WHERE match_id='${matchId}'`,
      );
      const actor = state.players[seat].playerId;
      const cmd = {
        protocolVersion: 1 as const,
        commandId: randomUUID(),
        matchId,
        expectedVersion: state.version,
        ...(command.type === "SELECT_TRUMP"
          ? { type: "selectTrump" as const, payload: { suit: "S" } }
          : { type: "playCard" as const, payload: { cardId: command.card } }),
      };
      fixture.query(`CREATE FUNCTION fail_casual() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test'; END $$;
        CREATE TRIGGER fail_casual BEFORE INSERT ON casual_match_results FOR EACH ROW EXECUTE FUNCTION fail_casual()`);
      try {
        await expect(
          matches.command(
            matchId,
            actor,
            generations[ids.indexOf(actor)]!,
            cmd,
          ),
        ).rejects.toThrow("TEMPORARY_UNAVAILABLE");
        expect(count("casual_match_results", matchId)).toBe("0");
        expect((await matches.load(matchId, actor)).version).toBe(
          state.version,
        );
      } finally {
        fixture.query(
          "DROP TRIGGER fail_casual ON casual_match_results; DROP FUNCTION fail_casual()",
        );
      }
      const other = fixture.connect();
      try {
        await Promise.all([
          matches.command(
            matchId,
            actor,
            generations[ids.indexOf(actor)]!,
            cmd,
          ),
          matchService(other, () => now).command(
            matchId,
            actor,
            generations[ids.indexOf(actor)]!,
            cmd,
          ),
        ]);
      } finally {
        await other.close();
      }
      expect(count("casual_match_results", matchId)).toBe("1");
      expect(count("match_settlements", matchId)).toBe("0");
      expect(journals()).toBe(before);
      const window = {
        snapshot: await db.historyWindow(),
        offset: 0,
        limit: 20,
      };
      expect((await db.matchHistory(ids[0]!, window))[0]).toMatchObject({
        matchId,
        mode: "private",
        casual: true,
        netDelta: 0,
      });
      expect(await db.matchHistory(randomUUID(), window)).toEqual([]);
      expect(await db.leaderboard(window)).toEqual([]);
      expect(await db.repeatedPublicPartners(2)).toHaveLength(0);
      expect(
        await db.gameDetails(matchId, actor, next.state.version, true),
      ).toMatchObject({
        settlement: { casual: true, credited: 0, netDelta: 0 },
      });
      return;
    }
    state = next.state as MatchState;
  }
  throw new Error("Match did not terminate");
}, 60000);

test("free refund and forfeit recovery never touch wallets", async () => {
  const before = journals();
  const refundIds = players();
  const refund = await room(refundIds);
  await matches.load(refund, refundIds[0]!);
  await Promise.all([
    matches.refundUnrecoverable(refund),
    matches.refundUnrecoverable(refund),
  ]);
  expect(count("casual_match_results", refund)).toBe("1");
  expect(
    fixture.query(
      `SELECT outcome FROM casual_match_results WHERE match_id='${refund}'`,
    ),
  ).toBe("REFUND");
  const ids = players();
  const forfeit = await room(ids);
  await matches.load(forfeit, ids[0]!);
  for (const id of ids)
    await matches.connection(forfeit, id, randomUUID(), "connect");
  const activeSeat = (await matches.load(forfeit, ids[0]!)).activeSeat;
  if (activeSeat === null) throw new Error("Missing active seat");
  // Simulate the persisted third missed turn without waiting on wall time.
  fixture.query(`UPDATE game_snapshots SET state=jsonb_set(state,'{deadlineAtMs}','${now}'),
    runtime=jsonb_set(runtime,'{misses,${activeSeat}}','2') WHERE match_id='${forfeit}'`);
  await Promise.all([
    matches.step(forfeit, { kind: "tick" }),
    matches.step(forfeit, { kind: "tick" }),
  ]);
  expect(count("casual_match_results", forfeit)).toBe("1");
  expect(
    fixture.query(
      `SELECT outcome FROM casual_match_results WHERE match_id='${forfeit}'`,
    ),
  ).toBe("WIN");
  expect(journals()).toBe(before);
  expect(await db.reconcile()).toEqual([]);
}, 60000);

test("legacy paid private matches retain their original refund accounting", async () => {
  const ids = players();
  for (const playerId of ids)
    await db.post(prepareWallet({ kind: "welcome", playerId }));
  const matchId = randomUUID();
  fixture.query(`INSERT INTO lobby_rooms(id,owner_id,tier,private,status,expires_at)
    VALUES ('${matchId}','${ids[0]}',5,true,'STARTING',now()+interval '1 hour')`);
  for (const [seat, playerId] of ids.entries()) {
    fixture.query(
      `INSERT INTO lobby_seats(room_id,seat,player_id) VALUES ('${matchId}',${seat},'${playerId}')`,
    );
    await db.post(
      prepareWallet({ kind: "reserve", matchId, playerId, entry: 5 }),
    );
  }
  await db.post(
    prepareWallet({
      kind: "start",
      matchId,
      entry: 5,
      teams: [
        [ids[0]!, ids[2]!],
        [ids[1]!, ids[3]!],
      ],
    }),
  );
  await matches.load(matchId, ids[0]!);
  await matches.refundUnrecoverable(matchId);
  expect(count("match_settlements", matchId)).toBe("1");
  expect(count("casual_match_results", matchId)).toBe("0");
  for (const id of ids)
    expect(
      fixture.query(
        `SELECT balance FROM wallet_accounts WHERE id='available:${id}'`,
      ),
    ).toBe("100");
  expect(await db.reconcile()).toEqual([]);
}, 60000);
