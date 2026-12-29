import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { append, LedgerError, transact, type WalletRequest } from "./wallet.js";

export interface RewardResponse {
  available: number;
  reserved: number;
  nextEligibleAt: string;
  credited: number;
}

export function rewards(
  db: PostgresJsDatabase,
  playerId: string,
  now: number,
  delay: number,
  firstDelay: number,
  commandId?: string,
  prepare?: (sequence: number) => WalletRequest,
) {
  return transact(db, async (tx) => {
    const [player] = await tx.execute<{ created_ms: string }>(
      sql`SELECT floor(extract(epoch from created_at)*1000)::text AS created_ms FROM players WHERE id=${playerId} FOR UPDATE`,
    );
    if (!player) throw new LedgerError("UNAUTHENTICATED");
    if (commandId) {
      const [prior] = await tx.execute<{ response: RewardResponse }>(
        sql`SELECT response FROM daily_claim_receipts WHERE player_id=${playerId} AND command_id=${commandId}`,
      );
      if (prior) return prior.response;
    }
    const [state] = await tx.execute<{ claim_ms: string; sequence: string }>(
      sql`SELECT floor(extract(epoch from last_claim_at)*1000)::text AS claim_ms,sequence::text FROM daily_reward_state WHERE player_id=${playerId}`,
    );
    const next = state
      ? Number(state.claim_ms) + delay
      : Number(player.created_ms) + firstDelay;
    const [amounts] = await tx.execute<{
      available: string;
      reserved: string;
    }>(sql`
      SELECT coalesce(sum(balance) FILTER(WHERE id LIKE 'available:%'),0)::text AS available,
      coalesce(sum(balance) FILTER(WHERE id LIKE 'reserved:%'),0)::text AS reserved
      FROM wallet_accounts WHERE player_id=${playerId}`);
    const safe = (s: string) => {
      const n = Number(s);
      if (!Number.isSafeInteger(n) || n < 0) throw new LedgerError("OVERFLOW");
      return n;
    };
    let response: RewardResponse = {
      available: safe(amounts?.available ?? "0"),
      reserved: safe(amounts?.reserved ?? "0"),
      nextEligibleAt: new Date(next).toISOString(),
      credited: 0,
    };
    if (!commandId) return response;
    if (now < next) throw new LedgerError("CLAIM_NOT_READY");
    if (!prepare) throw new LedgerError("INVALID_INPUT");
    const seq = Number(state?.sequence ?? 0) + 1;
    if (!Number.isSafeInteger(seq)) throw new LedgerError("OVERFLOW");
    const request = prepare(seq);
    await append(tx, request);
    const credit = request.draft.postings.find(
      (p) => p.account === "available:" + playerId,
    )?.delta;
    if (
      credit === undefined ||
      !Number.isSafeInteger(response.available + credit)
    )
      throw new LedgerError("OVERFLOW");
    response = {
      ...response,
      available: response.available + credit,
      credited: credit,
      nextEligibleAt: new Date(now + delay).toISOString(),
    };
    await tx.execute(
      sql`INSERT INTO daily_reward_state(player_id,last_claim_at,sequence) VALUES (${playerId},${new Date(now).toISOString()}::timestamptz,${seq}) ON CONFLICT(player_id) DO UPDATE SET last_claim_at=excluded.last_claim_at,sequence=excluded.sequence`,
    );
    await tx.execute(
      sql`INSERT INTO daily_claim_receipts(player_id,command_id,response) VALUES (${playerId},${commandId},${JSON.stringify(response)}::jsonb)`,
    );
    return response;
  });
}
