import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";

export async function currentLobby(db: PostgresJsDatabase, playerId: string) {
  const [room] = await db.execute<{
    roomId: string;
    status: "OPEN" | "STARTING";
    tier: number;
    players: number;
    private: boolean;
    owner: boolean;
    expiresMs: string;
  }>(sql`
    SELECT r.id AS "roomId", r.status, r.tier, r.private,
      floor(extract(epoch from r.expires_at)*1000)::text AS "expiresMs",
      r.owner_id=${playerId}::uuid AS owner,
      (SELECT count(*)::int FROM lobby_seats s WHERE s.room_id=r.id AND s.active) AS players
    FROM lobby_seats mine JOIN lobby_rooms r ON r.id=mine.room_id
    WHERE mine.player_id=${playerId} AND mine.active AND r.status IN ('OPEN','STARTING')
  `);
  return room;
}

export async function publicQueueCounts(db: PostgresJsDatabase) {
  return Array.from(
    await db.execute<{ tier: number; waiting: number }>(sql`
    SELECT r.tier, count(s.player_id)::int AS waiting
    FROM lobby_rooms r JOIN lobby_seats s ON s.room_id=r.id AND s.active
    WHERE NOT r.private AND r.status='OPEN' AND r.expires_at>now()
    GROUP BY r.tier
  `),
  );
}
