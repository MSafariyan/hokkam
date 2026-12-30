# Data design (logical, migrations in implementation)

M02 migration 0005 adds durable runtime metadata and immutable
`match_settlements` records referencing the unique wallet journal. Game
snapshot locking serializes commands, timeout transitions and settlement.
Terminal state, settlement, wallet postings and inactive seats commit together.

M01 migration 0004 stores private game snapshots, immutable versioned event
batches and immutable command receipts. The snapshot row is locked for each
mutation and updated with a version predicate. Snapshot, events and receipt
commit together. Match initialization is serialized by a transaction advisory
lock and restricted to the four active STARTING lobby members. Restrict access
to snapshot and event tables to the server role.

D04 approves indefinite retention of player data, personal data, private cards,
full game records, audit records and the wallet ledger. Account deletion uses a
soft-delete flag and retains personal data. Technical logs retain 30 days.
The ledger remains immutable. Restrict access to private records.
PostgreSQL authoritative; use bigint for coin postings (serialize as a JSON safe integer, reject out-of-range bigint values before conversion and validate with Number.isSafeInteger on input), timestamptz UTC, foreign keys, check constraints and unique indexes. Do not use floats for money. Prefer UUID internal keys, Telegram ID unique external. Each migration tested on fresh and upgrade DB; no destructive migration without approval.

| Table | Keys/invariants |
|---|---|
| players | id PK, telegram_id unique, display fields, created_at |
| player_sessions | SHA-256 token digest PK, unique digest of verified launch hash, player FK, issue and expiry timestamps |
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

Transactions: onboarding + welcome; daily eligibility + claim; join/leave + postings; start + escrow; play + receipt + snapshot/events; terminal + settlement or outbox; settle + result exactly once. Stable lock order (match then player/accounts sorted by ID where applicable; onboarding/claim never lock match). Revisit with concurrency tests. Outbox consumer idempotent and recoverable; no message before commit. Redis keys have TTL, no permanent balances. History derived from settled match and ledger. Do not expose private state in analytics. D04 approves public display name and optional avatar, server-only Telegram ID, private hands, participant-only history and immutable ledger records. Use soft deletion for accounts and retain personal data indefinitely. Retain private cards, full game records, audit records and the wallet ledger indefinitely with restricted access. Exclude tokens, raw Telegram data and private cards from logs. Retain technical logs for 30 days. Local fixtures are synthetic, backups encrypted and access least privilege.

I01 introduces the initial Drizzle migration under packages/database/migrations. The player upsert on unique bigint telegram_id serializes competing exchanges. Session insert and rate-limit failures roll back the entire upsert. No raw credentials or launch payloads are stored. Profile retention is indefinite under D04. Session credentials expire normally; their expiry does not authorize deleting personal data.

The W02 Drizzle migration 0001_wallet uses canonical account keys as primary keys, generated player foreign keys and a partial unique index for active reservations. Coin values are bounded to the safe integer range. Only issuance can be negative. PostgreSQL triggers apply posting deltas, enforce journal balance at commit, reject history edits and prevent new postings on committed journals. The writer transaction ID is a database guard, separate from application business keys. The wallet_reconciliation view compares each cache with its posting sum including zero-balance accounts. Restrict runtime database privileges before release, especially direct writes to cached balances.

## R01 persistence

Migration 0006 adds indexes for participant history, journal time and
completed public rooms. History reads committed settlement records,
public player labels from the stored match snapshot, and completed hand
events. Ranking groups eligible public results at read time and orders
by wins, win rate and internal player ID. PostgreSQL transaction visibility
is preserved across pages with a snapshot cursor. No ranking writes are
performed on replay or reconnect.
