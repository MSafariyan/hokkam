import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { append, LedgerError, transact, type WalletRequest } from "./wallet.js";

type Versioned = { version: number };
type Settlement = {
  outcome: "WIN" | "REFUND";
  winningTeam: 0 | 1 | null;
  request: WalletRequest | null;
};
type Receipt = { actor: string; id: string; fingerprint: string };
type Change<S, R> =
  | {
      state: S;
      runtime: R;
      events?: readonly unknown[];
      settlement?: Settlement;
    }
  | { error: string; version: number };

// All runtime, game and ledger writers acquire the same snapshot lock.
export function changeMatch<S extends Versioned, R>(
  db: PostgresJsDatabase,
  matchId: string,
  receipt: Receipt | null,
  change: (state: S, runtime: R | null, tier: number | null) => Change<S, R>,
) {
  return transact(db, async (tx) => {
    const [row] = await tx.execute<{
      state: S;
      runtime: R | null;
      version: number;
      tier: number | null;
    }>(
      sql`SELECT s.state,s.runtime,s.version,r.tier FROM game_snapshots s
      JOIN lobby_rooms r ON r.id=s.match_id WHERE s.match_id=${matchId} FOR UPDATE OF s`,
    );
    if (!row) throw new LedgerError("NOT_FOUND");
    if (receipt) {
      const [member] = await tx.execute(sql`SELECT player_id FROM lobby_seats
        WHERE room_id=${matchId} AND player_id=${receipt.actor}`);
      if (!member) throw new LedgerError("FORBIDDEN");
      const [prior] = await tx.execute<{
        fingerprint: string;
        version: number;
      }>(sql`
        SELECT fingerprint,version FROM game_command_receipts WHERE match_id=${matchId}
        AND player_id=${receipt.actor} AND command_id=${receipt.id}`);
      if (prior) {
        if (prior.fingerprint !== receipt.fingerprint)
          throw new LedgerError("IDEMPOTENCY_CONFLICT");
        return {
          ok: true as const,
          duplicate: true,
          version: prior.version,
          state: row.state,
        };
      }
    }
    const next = change(row.state, row.runtime, row.tier);
    if ("error" in next)
      return { ok: false as const, code: next.error, version: next.version };
    const advanced = next.state.version === row.version + 1;
    if (
      (!advanced && next.state.version !== row.version) ||
      (advanced && !next.events?.length) ||
      (receipt && !advanced) ||
      (next.settlement && !advanced)
    )
      throw new Error("INVALID_VERSION");
    const updated = await tx.execute(sql`UPDATE game_snapshots SET
      state=${JSON.stringify(next.state)}::jsonb,runtime=${JSON.stringify(next.runtime)}::jsonb,
      version=${next.state.version},updated_at=now()
      WHERE match_id=${matchId} AND version=${row.version} RETURNING version`);
    if (!updated.length) throw new LedgerError("STALE_VERSION");
    if (advanced)
      await tx.execute(sql`INSERT INTO game_events(match_id,version,events)
      VALUES (${matchId},${next.state.version},${JSON.stringify(next.events)}::jsonb)`);
    if (receipt)
      await tx.execute(sql`INSERT INTO game_command_receipts
      (match_id,player_id,command_id,fingerprint,version)
      VALUES (${matchId},${receipt.actor},${receipt.id},${receipt.fingerprint},${next.state.version})`);
    if (next.settlement) {
      const { outcome, winningTeam, request } = next.settlement;
      if (row.tier === null) {
        if (request !== null) throw new Error("INVALID_CASUAL_SETTLEMENT");
        await tx.execute(sql`INSERT INTO casual_match_results(match_id,outcome,winning_team)
          VALUES (${matchId},${outcome},${winningTeam})`);
      } else {
        if (!request) throw new Error("MISSING_WALLET_SETTLEMENT");
        const { journalId } = await append(tx, request);
        await tx.execute(sql`INSERT INTO match_settlements(match_id,outcome,winning_team,journal_id)
          VALUES (${matchId},${outcome},${winningTeam},${journalId})`);
      }
      await tx.execute(sql`UPDATE lobby_rooms SET status=${outcome === "WIN" ? "COMPLETED" : "CANCELLED"}
        WHERE id=${matchId}`);
      await tx.execute(
        sql`UPDATE lobby_seats SET active=false WHERE room_id=${matchId}`,
      );
    }
    return {
      ok: true as const,
      duplicate: false,
      version: next.state.version,
      state: next.state,
    };
  });
}

export async function startingMatches(db: PostgresJsDatabase) {
  return Array.from(
    await db.execute<{ matchId: string; playerId: string }>(sql`
    SELECT DISTINCT ON (r.id) r.id AS "matchId",s.player_id AS "playerId"
    FROM lobby_rooms r JOIN lobby_seats s ON s.room_id=r.id AND s.active
    WHERE r.status='STARTING' ORDER BY r.id,s.seat`),
  );
}
