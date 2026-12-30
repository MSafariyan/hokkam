# Wallet & economy

M02 settles terminal games under the snapshot lock in the same transaction
as the journal and immutable settlement record. Win and refund use the same
business key. Replays return the committed command receipt. A reconciliation
discrepancy blocks posting to the affected account.
## Approved
100 welcome once; 15 per eligible rolling 24h manual claim, no catchup; entry tiers in config; no fees; winner split equally; coins nonredeemable. First claim becomes eligible 86400 seconds after registration (D01 approved). Use server UTC clock, integer values; reject fractional, negative, overflow or client-calculated amounts.

## Model
Append-only balanced journal with transaction header (idempotency key UNIQUE, kind, reference, request fingerprint, UTC time) and postings (account, signed integer delta). Accounts: player available, per-match per-player reserved, match escrow, system issuance (may be negative). All other accounts nonnegative. Every journal sums zero; balance cache (if used) updated atomically and reconciles to sum of postings. Never edit/delete old entries; reversal is a new journal. A player can have at most one active reservation/match per lobby policy. Use DB locks in stable sorted order; retry serialization/deadlock safely; unique business keys independent of transport command IDs.

| Operation | Posting pattern | Business key |
|---|---|---|
| welcome | issuance −100, available +100 | welcome:player |
| claim | issuance −15, available +15 | claim:player:claimSequence |
| reserve | available −E, reserved +E | reserve:match:player |
| release | reserved −E, available +E | release:match:player |
| start | each reserved −E, escrow +4E | start:match |
| win | escrow −4E, each winner +2E | settle:match |
| cancel after start | escrow −4E, each participant +E | settle:match |

A lock on player reward state controls eligibility; `now >= lastClaimAt + 86400s`; persist lastClaimAt and next claim sequence atomically. No missed rewards accumulated. Retried same command returns prior result; a new request before eligibility returns nextEligibleAt without changes. No client can specify amount, recipients, or winner. Match result reference validated from durable match state. Terminal settlement is mutually exclusive win/refund via one unique match settlement record and key; differing duplicate intent = conflict, not a second payment. Do not refund a completed match. No administrative balance editing endpoint in MVP.

## Scenarios
25-coin table: four balances 100→75 available/25 reserved; start clears reserved, pot 100. Win: two balances 125, two 75, pot 0. Cancel before start: release reserves to 100. Cancel after start: refund escrow to 100. Crash after commit before response: retry same key returns prior result. Two concurrent claims: exactly one credit. Two concurrent joins with 5 available: at most one debit. Insufficient balance: no partial journal. Sum of all player+escrow balances equals issuance net. Reconciliation discrepancy is critical incident; halt affected settlement, preserve evidence, never repair by blind balance overwrite.

## W01 calculation boundary
Pass the trusted product config to `createWallet` and call the resulting calculator with a server-derived operation and read-only balance map. Supply every touched account, including zero balances. Keys are `issuance`, `available:<player>`, `reserved:<match>:<player>` and `escrow:<match>`. IDs are nonempty opaque strings without colons, whitespace or control characters. Amounts and balances must be safe integers. The engine uses bigint arithmetic and rejects unsafe results.

A match carries two ordered teams from the authoritative roster. A win uses the winning team's zero-based index. A refund means an already authorized post-start cancellation. Both produce the same settlement business key. The caller must verify the durable outcome before calculation and enforce mutual exclusion when committing. No timeout or abandonment policy is implied.

The result is a frozen journal draft with kind, business key and balanced postings. The caller must attach the reference, fingerprint and UTC time, enforce uniqueness and apply all postings atomically against locked balances. A retry must resolve an existing receipt before recalculating against changed balances. Claim requires a positive server-issued sequence and prior eligibility validation. D01 approves the first claim 24 hours after registration.

Run `npm run test:wallet` for the wallet tests and branch threshold. Root verification runs these checks too.

## W02 persistence
The server prepares an immutable W01 draft from canonical config and verified intent. The draft is unvalidated until the transaction checks locked balances. Never accept drafts, player IDs or fingerprints from a client. A SHA-256 fingerprint covers the deterministic draft including operation, key and ordered postings. Identical business intent returns the committed journal ID, even after balances have changed. A different fingerprint for the same key conflicts. This receipt is independent of later transport command IDs.

The PostgreSQL adapter inserts a unique header, creates and locks touched accounts in sorted key order, checks their cached balances against posting sums, validates the draft and inserts all postings. Only aborted serialization and deadlock transactions are retried, up to three attempts total. For verified onboarding this runs inside the player and session transaction. Future match operations must acquire the authoritative match lock first and share the transaction with seat and result updates. Standalone post is an internal persistence primitive, never a user endpoint.

Run npm run integration against disposable Compose. The reconciliation method returns mismatched account IDs with exact cached and journal totals as decimal strings. A mismatch blocks new writes touching that account. Investigate and preserve evidence, never silently rewrite balances. Scanning the full issuance history on new grants needs load testing before launch.
