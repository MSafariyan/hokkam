import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { LedgerError, transact } from "./wallet.js";

type Participant = {
  playerId: string;
  displayName: string;
  avatar: string | null;
};
type Versioned = { version: number };
// The caller supplies domain decisions. The database owns serialization and
// commits the snapshot, event batch and receipt together.
export function loadMatch<S extends Versioned>(
  db: PostgresJsDatabase,
  matchId: string,
  actor: string,
  initialize: (
    players: [Participant, Participant, Participant, Participant],
  ) => S,
) {
  return transact(db, async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${matchId}, 0))`,
    );
    const roster = Array.from(
      await tx.execute<Participant>(sql`
      SELECT p.id AS "playerId",p.display_name AS "displayName",p.avatar
      FROM lobby_seats s JOIN lobby_rooms r ON r.id=s.room_id
      JOIN players p ON p.id=s.player_id
      WHERE r.id=${matchId} AND
      ((r.status='STARTING' AND s.active) OR
       (r.status IN ('COMPLETED','CANCELLED') AND EXISTS
        (SELECT FROM game_snapshots g WHERE g.match_id=r.id))) ORDER BY s.seat`),
    );
    if (roster.length !== 4 || !roster.some((p) => p.playerId === actor))
      throw new LedgerError("FORBIDDEN");
    const [existing] = await tx.execute<{ state: S }>(
      sql`SELECT state FROM game_snapshots WHERE match_id=${matchId}`,
    );
    if (existing) return existing.state;
    const state = initialize([roster[0]!, roster[1]!, roster[2]!, roster[3]!]);
    if (state.version !== 0) throw new Error("INVALID_INITIAL_VERSION");
    await tx.execute(sql`INSERT INTO game_snapshots(match_id,version,state)
      VALUES (${matchId},0,${JSON.stringify(state)}::jsonb)`);
    await tx.execute(sql`INSERT INTO game_events(match_id,version,events)
      VALUES (${matchId},0,'[{"type":"HAND_STARTED","handIndex":0}]'::jsonb)`);
    return state;
  });
}
