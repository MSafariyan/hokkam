import { randomUUID } from "node:crypto";
import type { MatchState } from "@hokkam/game-engine";
import { afterAll, beforeAll, expect, test } from "vitest";
import { identityService } from "../../apps/server/src/identity/sessions.js";
import { lobbyService } from "../../apps/server/src/lobby.js";
import { matchService } from "../../apps/server/src/match-service.js";
import { prepareWallet } from "../../apps/server/src/wallet.js";
import {
  historyRoutes,
  historyService,
} from "../../apps/server/src/history.js";
import { isolatedDatabase } from "../fixtures/postgres.js";
import { epoch, launch, testToken, user } from "../fixtures/telegram.js";

const fixture = isolatedDatabase();
const db = fixture.connect();
const identity = identityService(db, testToken, () => epoch * 1000);
const lobby = lobbyService(
  db,
  identity,
  Buffer.alloc(32, 9),
  {
    publicTtlMs: 120000,
    privateTtlMs: 1800000,
  },
  Date.now,
  (players) => players,
);
const matches = matchService(db);
const service = historyService(db, identity);
const routes = historyRoutes(service);
let nextId = 9600;
beforeAll(async () => {
  fixture.create();
  await db.migrate();
}, 60000);
afterAll(async () => {
  await db.close();
});
async function players() {
  const result = [];
  for (let i = 0; i < 4; i++)
    result.push(
      await identity.exchange(
        launch({
          user: JSON.stringify({
            ...user,
            id: nextId++,
            first_name: "بازیکن " + nextId,
          }),
        }),
      ),
    );
  return result;
}
// Install a synthetic terminal projection through the real atomic settlement
// writer. Full legal play and replay are covered by game:e2e and settlement.
async function finish(
  group: Awaited<ReturnType<typeof players>>,
  winner: 0 | 1,
  privateRoom = false,
  refund = false,
) {
  let id = "";
  if (privateRoom) {
    const room = await lobby.execute(group[0]!.token, randomUUID(), {
      kind: "create",
    });
    if (!("inviteToken" in room)) throw new Error("missing invite");
    id = room.roomId;
    for (const p of group.slice(1))
      await lobby.execute(p.token, randomUUID(), {
        kind: "invite",
        inviteToken: room.inviteToken,
      });
  } else {
    for (const p of group)
      id = (
        await lobby.execute(p.token, randomUUID(), { kind: "join", tier: 5 })
      ).roomId;
  }
  const state = await matches.load(id, group[0]!.player.playerId);
  if (refund) {
    await matches.refundUnrecoverable(id);
    return id;
  }
  const teams = [
    [state.players[0].playerId, state.players[2].playerId],
    [state.players[1].playerId, state.players[3].playerId],
  ] as const;
  await db.changeMatch<MatchState, Record<string, never>>(id, null, () => ({
    state: {
      ...state,
      version: state.version + 1,
      phase: "MATCH_COMPLETED",
      activeSeat: null,
      deadlineAtMs: null,
      winnerTeam: winner,
      matchPoints: winner === 0 ? [7, 2] : [2, 7],
    },
    runtime: {},
    events: [
      {
        type: "HAND_COMPLETED",
        winnerTeam: winner,
        points: 1,
        matchPoints: winner === 0 ? [7, 2] : [2, 7],
      },
      { type: "MATCH_COMPLETED", winnerTeam: winner },
    ],
    settlement: {
      outcome: "WIN",
      winningTeam: winner,
      request: privateRoom
        ? null
        : prepareWallet({
            kind: "win",
            matchId: id,
            entry: 5,
            teams,
            winningTeam: winner,
          }),
    },
  }));
  return id;
}
function request(path: string, token?: string) {
  return routes.request("http://local" + path, {
    headers: token ? { authorization: "Bearer " + token } : {},
  });
}
test("settled history and competitive rankings respect membership, modes, ties and pagination", async () => {
  const groups = [];
  for (let i = 0; i < 6; i++) groups.push(await players());
  const first = groups[0]!;
  const pending = (
    await lobby.execute(first[0]!.token, randomUUID(), {
      kind: "join",
      tier: 5,
    })
  ).roomId;
  expect((await service.history(first[0]!.token, null)).items).toEqual([]);
  await lobby.execute(first[0]!.token, randomUUID(), {
    kind: "leave",
    roomId: pending,
  });
  let firstId = "";
  for (const [index, group] of groups.entries()) {
    for (let i = 0; i < 10; i++) {
      const id = await finish(group, (i % 2) as 0 | 1);
      if (index === 0 && i === 0) firstId = id;
    }
  }
  const privateId = await finish(first, 0, true);
  const refundId = await finish(first, 0, false, true);
  for (let i = 0; i < 10; i++) await finish(first, 0);
  await finish(groups[1]!, 0); // Equal wins with a different win rate.
  const ineligible = await players();
  for (let i = 0; i < 9; i++) await finish(ineligible, 0);
  await finish(ineligible, 0, true); // Private play cannot meet the threshold.
  const history = await service.history(first[0]!.token, null);
  expect(history.items).toHaveLength(20);
  expect(history.nextCursor).toBeTruthy();
  const more = await service.history(first[0]!.token, history.nextCursor);
  expect(more.items).toHaveLength(2);
  expect(
    new Set([...history.items, ...more.items].map((m) => m.matchId)).size,
  ).toBe(22);
  expect(history.items.find((m) => m.matchId === privateId)?.mode).toBe(
    "private",
  );
  expect(history.items.find((m) => m.matchId === refundId)?.outcome).toBe(
    "REFUND",
  );
  const detail = await service.detail(first[0]!.token, firstId);
  expect(detail.rounds).toHaveLength(1);
  expect(detail.players).toHaveLength(4);
  expect(detail.netDelta).toBe(5);
  expect(
    (await request("/history/" + firstId, groups[1]![0]!.token)).status,
  ).toBe(404);
  expect((await request("/history")).status).toBe(401);
  expect((await request("/history?cursor=bad", first[0]!.token)).status).toBe(
    400,
  );
  const page = await service.ranking(first[0]!.token, null);
  expect(page.items).toHaveLength(20);
  const second = await service.ranking(first[0]!.token, page.nextCursor);
  expect(second.items).toHaveLength(4);
  const all = [...page.items, ...second.items];
  expect(all.map((r) => r.rank)).toEqual(
    Array.from({ length: 24 }, (_, i) => i + 1),
  );
  expect(all[0]!.wins).toBe(15);
  expect(all.slice(4).every((r) => r.wins === 5)).toBe(true);
  const indexOf = (name: string) =>
    all.findIndex((r) => r.displayName === name);
  expect(indexOf(groups[2]![0]!.player.displayName)).toBeLessThan(
    indexOf(groups[1]![1]!.player.displayName),
  );
  expect(Object.keys(all[0]!).sort()).toEqual(["displayName", "rank", "wins"]);
  expect(JSON.stringify(detail)).not.toMatch(
    /ownCards|hands|stock|telegram|token/i,
  );
  expect(await db.reconcile()).toEqual([]);
  const signals = Array.from(await db.repeatedPublicPartners(2));
  const pair = [first[0]!.player.playerId, first[2]!.player.playerId].sort();
  expect(
    signals.find((s) => s.first === pair[0] && s.second === pair[1])?.matches,
  ).toBe("20");
  // Repeated terminal recovery cannot create another ranking contribution.
  await matches.refundUnrecoverable(firstId);
  expect((await service.ranking(first[0]!.token, null)).items).toEqual(
    page.items,
  );
  await finish(first, 0);
  expect(
    (await service.ranking(first[0]!.token, page.nextCursor)).items,
  ).toEqual(second.items);
  expect(
    (await service.history(first[0]!.token, history.nextCursor)).items,
  ).toEqual(more.items);
}, 180000);
