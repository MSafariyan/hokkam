import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";

export type TechnicalEvent =
  | "LOBBY_SWEEP_FAILED"
  | "LEDGER_DRIFT"
  | "LEDGER_UNAVAILABLE"
  | "MATCH_SWEEP_FAILED";

export async function technicalLog(
  db: PostgresJsDatabase,
  event: TechnicalEvent,
) {
  await db.execute(sql`INSERT INTO technical_logs(event) VALUES (${event})`);
}

export async function pruneTechnicalLogs(db: PostgresJsDatabase) {
  return db.execute(
    sql`DELETE FROM technical_logs WHERE created_at < now() - interval '30 days'`,
  );
}

// Internal review signal only. Never use this as an automatic penalty.
export async function repeatedPublicPartners(
  db: PostgresJsDatabase,
  minimum: number,
) {
  if (!Number.isSafeInteger(minimum) || minimum < 2)
    throw new Error("INVALID_INPUT");
  return db.execute<{ first: string; second: string; matches: string }>(sql`
    SELECT least(a.player_id,b.player_id)::text AS first,
      greatest(a.player_id,b.player_id)::text AS second,count(*)::text AS matches
    FROM match_settlements s JOIN lobby_rooms r ON r.id=s.match_id
    JOIN game_snapshots g ON g.match_id=r.id
    JOIN lobby_seats a ON a.room_id=r.id
    JOIN lobby_seats b ON b.room_id=r.id AND a.seat<b.seat AND a.seat%2=b.seat%2
    WHERE NOT r.private AND r.status='COMPLETED' AND s.outcome='WIN'
      AND s.winning_team IN (0,1) AND g.state->>'phase'='MATCH_COMPLETED'
      AND (g.state->>'winnerTeam')::int=s.winning_team
      AND (SELECT count(*) FROM lobby_seats x WHERE x.room_id=r.id)=4
    GROUP BY least(a.player_id,b.player_id),greatest(a.player_id,b.player_id)
    HAVING count(*) >= ${minimum}
    ORDER BY count(*) DESC,first,second`);
}
