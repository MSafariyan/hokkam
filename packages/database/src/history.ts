import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { LedgerError } from "./wallet.js";

type PageWindow = { snapshot: string; offset: number; limit: number };
export async function historyWindow(db: PostgresJsDatabase) {
  const [row] = await db.execute<{ snapshot: string }>(
    sql`SELECT pg_current_snapshot()::text AS snapshot`,
  );
  return row!.snapshot;
}
type HistoryRow = {
  matchId: string;
  settledAt: string;
  private: boolean;
  outcome: "WIN" | "REFUND";
  winningTeam: 0 | 1 | null;
  seat: 0 | 1 | 2 | 3;
  players: { seat: 0 | 1 | 2 | 3; displayName: string }[];
  matchPoints: [number, number];
  credit: string;
  tier: number | null;
};
function project(row: HistoryRow) {
  const credit = Number(row.credit);
  if (!Number.isSafeInteger(credit) || credit < 0)
    throw new LedgerError("OVERFLOW");
  return {
    matchId: row.matchId,
    settledAt: new Date(row.settledAt).toISOString(),
    mode: row.private ? ("private" as const) : ("competitive" as const),
    ...(row.tier === null ? { casual: true as const } : {}),
    outcome: row.outcome,
    winningTeam: row.winningTeam,
    seat: row.seat,
    players: row.players,
    matchPoints: row.matchPoints,
    netDelta: credit - (row.tier ?? 0),
  };
}
// The membership predicate is part of the query, including for detail reads.
export async function matchHistory(
  db: PostgresJsDatabase,
  actor: string,
  window: PageWindow,
  matchId?: string,
) {
  const rows = await db.execute<HistoryRow>(sql`
    WITH results AS (
      SELECT s.match_id,s.outcome,s.winning_team,s.journal_id,j.created_at,j.writer
      FROM match_settlements s JOIN wallet_journals j ON j.id=s.journal_id
      UNION ALL
      SELECT match_id,outcome,winning_team,NULL::uuid,created_at,writer FROM casual_match_results
    )
    SELECT r.id AS "matchId", s.created_at::text AS "settledAt", r.private,
      s.outcome,s.winning_team AS "winningTeam", mine.seat,
      g.state->'matchPoints' AS "matchPoints", r.tier, coalesce(p.delta,0)::text AS credit,
      (SELECT jsonb_agg(jsonb_build_object('seat',n-1,'displayName',p->>'displayName') ORDER BY n)
       FROM jsonb_array_elements(g.state->'players') WITH ORDINALITY a(p,n)) AS players
    FROM lobby_seats mine JOIN lobby_rooms r ON r.id=mine.room_id
    JOIN results s ON s.match_id=r.id
    JOIN game_snapshots g ON g.match_id=r.id
    LEFT JOIN wallet_postings p ON p.journal_id=s.journal_id AND p.account_id='available:' || mine.player_id::text
    WHERE mine.player_id=${actor} AND r.status IN ('COMPLETED','CANCELLED')
      AND pg_visible_in_snapshot(s.writer,${window.snapshot}::pg_snapshot)
      AND (${matchId ?? null}::uuid IS NULL OR r.id=${matchId ?? null}::uuid)
    ORDER BY s.created_at DESC,r.id DESC LIMIT ${window.limit} OFFSET ${window.offset}`);
  return Array.from(rows, project);
}
export async function historyDetail(
  db: PostgresJsDatabase,
  actor: string,
  matchId: string,
  snapshot: string,
) {
  const [match] = await matchHistory(
    db,
    actor,
    { snapshot, offset: 0, limit: 1 },
    matchId,
  );
  if (!match) return null;
  const rounds = await db.execute<{
    winnerTeam: 0 | 1;
    points: number;
    matchPoints: [number, number];
  }>(sql`
    SELECT (item->>'winnerTeam')::int AS "winnerTeam",(item->>'points')::int AS points,
      item->'matchPoints' AS "matchPoints"
    FROM game_events e, jsonb_array_elements(e.events) WITH ORDINALITY a(item,n)
    WHERE e.match_id=${matchId} AND item->>'type'='HAND_COMPLETED'
    ORDER BY e.version,a.n`);
  return {
    ...match,
    rounds: Array.from(rounds, (r, i) => ({ ...r, number: i + 1 })),
  };
}
export async function leaderboard(db: PostgresJsDatabase, window: PageWindow) {
  const rows = await db.execute<{
    rank: string;
    displayName: string;
    wins: string;
  }>(sql`
    WITH eligible AS (
      SELECT ls.player_id, count(*) AS played,
        count(*) FILTER (WHERE ls.seat % 2=s.winning_team) AS wins
      FROM match_settlements s JOIN lobby_rooms r ON r.id=s.match_id
      JOIN wallet_journals j ON j.id=s.journal_id
      JOIN game_snapshots g ON g.match_id=r.id
      JOIN lobby_seats ls ON ls.room_id=r.id
      WHERE NOT r.private AND r.status='COMPLETED' AND s.outcome='WIN'
        AND s.winning_team IN (0,1) AND g.state->>'phase'='MATCH_COMPLETED'
        AND (g.state->>'winnerTeam')::int=s.winning_team
        AND pg_visible_in_snapshot(j.writer,${window.snapshot}::pg_snapshot)
        AND (SELECT count(*) FROM lobby_seats x WHERE x.room_id=r.id)=4
      GROUP BY ls.player_id HAVING count(*)>=10
    ), ranked AS (
      SELECT player_id,wins,row_number() OVER (
        ORDER BY wins DESC, (wins::numeric/played) DESC,player_id ASC) AS rank
      FROM eligible
    )
    SELECT ranked.rank::text AS rank,p.display_name AS "displayName",ranked.wins::text AS wins
    FROM ranked JOIN players p ON p.id=ranked.player_id
    ORDER BY ranked.rank LIMIT ${window.limit} OFFSET ${window.offset}`);
  return Array.from(rows, (r) => ({
    rank: Number(r.rank),
    displayName: r.displayName,
    wins: Number(r.wins),
  }));
}
