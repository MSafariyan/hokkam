import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";

type Executor = Pick<PostgresJsDatabase, "execute">;

export interface WalletRequest {
  readonly reference: string;
  readonly fingerprint: string;
  readonly draft: {
    readonly businessKey: string;
    readonly kind: string;
    readonly postings: readonly {
      readonly account: string;
      readonly delta: number;
    }[];
  };
  readonly validate: (balances: ReadonlyMap<string, number>) => void;
}

export class LedgerError extends Error {}

function databaseCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return;
  if ("constraint_name" in error && error.constraint_name === "one_active_hold")
    return "ACTIVE_HOLD";
  if ("code" in error && typeof error.code === "string") return error.code;
  if ("cause" in error) return databaseCode(error.cause);
}

// SQL errors can include bound parameters. Keep only a standard SQLSTATE.
function sanitizedFailure(code: string | undefined) {
  return new Error("TEMPORARY_UNAVAILABLE", {
    cause: code && /^[0-9A-Z]{5}$/.test(code) ? code : undefined,
  });
}

type Transaction = Parameters<
  Parameters<PostgresJsDatabase["transaction"]>[0]
>[0];

// Only retry transactions that PostgreSQL explicitly aborted.
export async function transact<T>(
  db: PostgresJsDatabase,
  work: (tx: Transaction) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.transaction(work);
    } catch (error) {
      const code = databaseCode(error);
      if (attempt < 3 && (code === "40001" || code === "40P01")) continue;
      if (error instanceof LedgerError) throw error;
      if (code === "ACTIVE_HOLD") throw new LedgerError("ALREADY_IN_MATCH");
      throw sanitizedFailure(code);
    }
  }
}

export async function append(tx: Executor, request: WalletRequest) {
  const {
    reference,
    fingerprint,
    draft: { businessKey, kind, postings },
  } = request;
  // The unique insert waits for a competing writer to commit or roll back.
  const [header] = await tx.execute<{ id: string }>(sql`
    INSERT INTO wallet_journals (business_key,kind,reference,fingerprint)
    VALUES (${businessKey},${kind},${reference},${fingerprint})
    ON CONFLICT (business_key) DO NOTHING RETURNING id`);
  if (!header) {
    const [prior] = await tx.execute<{ id: string }>(sql`
      SELECT id FROM wallet_journals WHERE business_key=${businessKey}
        AND fingerprint=${fingerprint} AND kind=${kind} AND reference=${reference}`);
    if (!prior) throw new LedgerError("IDEMPOTENCY_CONFLICT");
    return { journalId: prior.id };
  }
  const balances = new Map<string, number>();
  for (const key of postings.map((p) => p.account).sort()) {
    await tx.execute(
      sql`INSERT INTO wallet_accounts (id) VALUES (${key}) ON CONFLICT DO NOTHING`,
    );
    await tx.execute(
      sql`SELECT id FROM wallet_accounts WHERE id=${key} FOR UPDATE`,
    );
    const [row] = await tx.execute<{ balance: string }>(sql`
      SELECT balance::text FROM wallet_reconciliation WHERE id=${key} AND balance=posted`);
    if (!row) throw new LedgerError("RECONCILIATION_FAILED");
    const balance = BigInt(row.balance);
    if (
      balance < BigInt(Number.MIN_SAFE_INTEGER) ||
      balance > BigInt(Number.MAX_SAFE_INTEGER)
    )
      throw new LedgerError("OVERFLOW");
    balances.set(key, Number(balance));
  }
  request.validate(balances);
  await tx.execute(sql`INSERT INTO wallet_postings (journal_id,account_id,delta) VALUES
    ${sql.join(
      postings.map((p) => sql`(${header.id},${p.account},${p.delta})`),
      sql`,`,
    )}`);
  return { journalId: header.id };
}

export async function reconcile(db: Executor) {
  const rows = await db.execute<{
    id: string;
    balance: string;
    posted: string;
  }>(sql`
    SELECT id,balance::text,posted::text FROM wallet_reconciliation
    WHERE balance<>posted ORDER BY id`);
  return Array.from(rows);
}
