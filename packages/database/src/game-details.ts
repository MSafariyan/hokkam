import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { LedgerError } from "./wallet.js";

// Read only the requesting participant's confirmed credit.
export async function gameDetails(
  db: PostgresJsDatabase,
  matchId: string,
  actor: string,
  version: number,
  terminal: boolean,
) {
  const [row] = await db.execute<{
    round: {
      winnerTeam: 0 | 1;
      points: number;
      matchPoints: [number, number];
    } | null;
    round_count: number;
    outcome: "WIN" | "REFUND" | null;
    winning_team: 0 | 1 | null;
    credit: string;
    tier: number | null;
  }>(sql`SELECT r.tier, latest.event AS round,
      (SELECT count(*)::int FROM game_events e WHERE e.match_id=r.id AND e.version<=${version}
        AND e.events @> '[{"type":"HAND_COMPLETED"}]'::jsonb) AS round_count,
      s.outcome,s.winning_team,coalesce(p.delta,0)::text AS credit
    FROM lobby_rooms r JOIN lobby_seats seat ON seat.room_id=r.id AND seat.player_id=${actor}
    LEFT JOIN (
      SELECT match_id,outcome,winning_team,journal_id FROM match_settlements
      UNION ALL SELECT match_id,outcome,winning_team,NULL::uuid FROM casual_match_results
    ) s ON s.match_id=r.id AND ${terminal}
    LEFT JOIN wallet_postings p ON p.journal_id=s.journal_id AND p.account_id='available:' || seat.player_id::text
    LEFT JOIN LATERAL (
      SELECT item AS event FROM game_events e, jsonb_array_elements(e.events) WITH ORDINALITY a(item,n)
      WHERE e.match_id=r.id AND e.version<=${version} AND item->>'type'='HAND_COMPLETED'
      ORDER BY e.version DESC,a.n DESC LIMIT 1
    ) latest ON true WHERE r.id=${matchId}`);
  if (!row) throw new LedgerError("FORBIDDEN");
  const credit = Number(row.credit);
  if (!Number.isSafeInteger(credit) || credit < 0)
    throw new LedgerError("OVERFLOW");
  return {
    round: row.round
      ? {
          number: row.round_count,
          winnerTeam: row.round.winnerTeam,
          points: row.round.points,
          matchPoints: row.round.matchPoints,
        }
      : null,
    settlement: row.outcome
      ? {
          status: "SETTLED" as const,
          ...(row.tier === null ? { casual: true as const } : {}),
          outcome: row.outcome,
          winningTeam: row.winning_team,
          credited: credit,
          netDelta: credit - (row.tier ?? 0),
        }
      : null,
  };
}
