# Data design (logical, migrations in implementation)
PostgreSQL authoritative; use bigint for coin postings (serialize as a JSON safe integer, reject out-of-range bigint values before conversion and validate with Number.isSafeInteger on input), timestamptz UTC, foreign keys, check constraints and unique indexes. Do not use floats for money. Prefer UUID internal keys, Telegram ID unique external. Each migration tested on fresh and upgrade DB; no destructive migration without approval.

| Table | Keys/invariants |
|---|---|
| players | id PK, telegram_id unique, display fields, created_at |
| wallet_accounts | id PK, owner/type/scope unique (ensure null handling), balance check nonnegative except issuance |
| wallet_journals | id PK, business_key unique, kind, fingerprint, reference, created_at |
| wallet_postings | journal_id/account_id, signed delta !=0; journal balanced via transaction mechanism |
| daily_reward_state | player_id PK, last_claim_at, claim_sequence |
| matches | id PK, tier/entry snapshot, phase, version, ruleset, outcome, timestamps |
| match_participants | unique match+seat, match+player; active-player uniqueness via participation state/constraint |
| game_snapshots | match_id PK, version, private state restricted to server |
| game_events | unique match+sequence, command reference; private payload restricted |
| command_receipts | unique actor+operation+command_id, fingerprint, response/version |
| match_settlements | match_id PK, outcome WIN/REFUND, journal_id unique |
| invites | token hash unique, match_id, expiry, revoked_at |
| outbox | id PK, aggregate/version, type, status, retries, next_attempt_at |

Transactions: onboarding + welcome; daily eligibility + claim; join/leave + postings; start + escrow; play + receipt + snapshot/events; terminal + settlement or outbox; settle + result exactly once. Stable lock order (match then player/accounts sorted by ID where applicable; onboarding/claim never lock match). Revisit with concurrency tests. Outbox consumer idempotent and recoverable; no message before commit. Redis keys have TTL, no permanent balances. History derived from settled match and ledger. Do not expose private state in analytics. Retention D04 owner gate; local fixtures synthetic, backup encrypted, access least privilege. PII export/delete policy must reconcile with ledger integrity; pseudonymization approach pending review.
