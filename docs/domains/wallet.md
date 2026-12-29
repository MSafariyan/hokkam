# Wallet & economy
## Approved
100 welcome once; 15 per eligible rolling 24h manual claim, no catchup; entry tiers in config; no fees; winner split equally; coins nonredeemable. First claim timing D01 is pending. Use server UTC clock, integer values; reject fractional, negative, overflow or client-calculated amounts.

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
