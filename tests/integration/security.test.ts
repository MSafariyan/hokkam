import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { identityService } from "../../apps/server/src/identity/sessions.js";
import { lobbyService } from "../../apps/server/src/lobby.js";
import { lobbyRoutes } from "../../apps/server/src/lobby-routes.js";
import { rewardService } from "../../apps/server/src/rewards.js";
import { isolatedDatabase } from "../fixtures/postgres.js";
import { epoch, launch, testToken, user } from "../fixtures/telegram.js";

const fixture = isolatedDatabase();
const db = fixture.connect();
const identity = identityService(db, testToken, () => epoch * 1000);
const lobby = lobbyService(
  db,
  identity,
  Buffer.alloc(32, 9),
  { publicTtlMs: 120000, privateTtlMs: 1800000 },
  Date.now,
  (p) => [p[0]!, p[2]!, p[1]!, p[3]!],
);
const routes = lobbyRoutes(lobby, rewardService(db, identity));
beforeAll(async () => {
  fixture.create();
  await db.migrate();
}, 60000);
afterAll(async () => {
  await db.close();
});

test("public teams use server ordering; forged selection and replay cannot change seats", async () => {
  const players: Awaited<ReturnType<typeof identity.exchange>>[] = [];
  for (let i = 0; i < 4; i++)
    players.push(
      await identity.exchange(
        launch({ user: JSON.stringify({ ...user, id: 12000 + i }) }),
      ),
    );
  const commandIds = players.map(() => randomUUID());
  let room = "";
  for (const [i, p] of players.entries())
    room = (
      await lobby.execute(p.token, commandIds[i], { kind: "join", tier: 5 })
    ).roomId;
  const seats = () =>
    fixture.query(
      `SELECT string_agg(player_id::text,',' ORDER BY seat) FROM lobby_seats WHERE room_id='${room}'`,
    );
  const expected = [0, 2, 1, 3]
    .map((i) => players[i]!.player.playerId)
    .join(",");
  expect(seats()).toBe(expected);
  await lobby.execute(players[3]!.token, commandIds[3], {
    kind: "join",
    tier: 5,
  });
  expect(seats()).toBe(expected);
  const response = await routes.request("/lobby/command", {
    method: "POST",
    headers: {
      authorization: "Bearer " + players[0]!.token,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      commandId: randomUUID(),
      intent: { kind: "join", tier: 5, partnerId: players[1]!.player.playerId },
    }),
  });
  expect(response.status).toBe(400);
  expect(await db.reconcile()).toEqual([]);
});

test("technical log retention preserves recent events and rejects invalid signal thresholds", async () => {
  fixture.query(
    "INSERT INTO technical_logs(event,created_at) VALUES ('LEDGER_DRIFT',now()-interval '31 days'),('LEDGER_DRIFT',now()-interval '29 days')",
  );
  await db.pruneTechnicalLogs();
  expect(fixture.query("SELECT count(*) FROM technical_logs")).toBe("1");
  await expect(db.repeatedPublicPartners(1)).rejects.toThrow("INVALID_INPUT");
  expect(Array.from(await db.repeatedPublicPartners(2))).toEqual([]);
});
