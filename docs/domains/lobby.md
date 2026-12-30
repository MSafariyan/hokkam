# Lobby, matchmaking and lifecycle

## D12 / F01 — Free private tables

New private rooms are invitation-only and free. Creation and joining require no
balance. No reservation, debit, payout, reward or competitive ranking is made.
Public queues retain their configured prices and automatic seating. Existing
paid private rooms retain their original tier and ledger settlement; new joins
to those legacy rooms are rejected. They can complete, cancel or expire using
their original accounting rules.

New private rooms use a null entry, constrained to private rooms. Terminal
outcomes are stored in the append-only `casual_match_results` table in the same
transaction as the terminal snapshot and seat release. This is a game result
record, not a wallet journal. History is participant-only and includes both
legacy and new results. Ranking and public pairing signals continue to require
public paid results. Migration 0008 is local-testable and preserves existing rows.

## M02 implementation

The server persists connection generations, missed-turn counts, paused
remaining time and the last scheduler tick with the game snapshot. A new
authenticated connection supersedes the previous generation for the same seat.
Multiple disconnected seats pause the turn clock. Reconnection within the
60-second window resumes it when fewer than two seats remain disconnected.
Expired windows for both teams refund the match. Otherwise the abandoning
team forfeits after outstanding reconnect windows resolve.

The deterministic fallback selects the first suit in engine order for trump
and the lexicographically first legal card for play. A manual move resets that
seat's consecutive misses. Three misses forfeit the team. A process restart
or scheduler stall over five seconds resets connection windows and preserves
remaining turn time, avoiding penalties for server downtime. A verified
unrecoverable match can be refunded through the internal recovery service.
Transient database failures do not trigger refunds.

Settlement, the terminal snapshot, journal and release of active seats commit
in one transaction. A unique settlement record and the wallet's
`settle:<match>` key prevent competing win/refund payments. Startup and
periodic reconciliation report discrepancies; wallet writes check affected
accounts before posting.
Public queues use entry tiers and atomic balance reservation. Private rooms use
opaque invitation tokens with a TTL and require no funds. Both enforce four
distinct authenticated players, active participation uniqueness and capacity.
Public seating is automatic. Private invitation order determines the existing
seat assignment. Owner can cancel prestart; there are no in-game host privileges.

State: OPEN → FULL/STARTING → ACTIVE → COMPLETED/CANCELLED. Serialize seat filling/start under DB lock/version. Only full room can start. Prestart leave/expiry releases exactly one reservation; start vs leave race resolves under same transaction. No stale reservation after abandoned room; periodic expiry scan; TTL proposal 120s for waiting public queue, configurable. D03 governs active timeout, forfeiture and refunds.

Connection lifecycle: attach authenticated session to existing seat; never trust seat ID from client. New connection supersedes old one by generation/version; old connection cannot mutate. Reconnect receives public state + own private snapshot and authoritative version/deadline; retry unacknowledged command by commandId. Do not give away cards or settle because browser closed. Durable deadlines survive restart. Distinguish transient disconnect from intentional leave. D03 approves 30-second turns, a 60-second reconnect window and deterministic legal fallback. Three consecutive missed turns forfeit the team; a single abandoning player forfeits for their team. Pause multiple disconnects during the reconnect window. Refund if both teams abandon. Recover outages from durable state and refund if recovery is impossible. System outages must not penalize players.

## L01 implementation
PostgreSQL stores queue rooms, seats and command receipts. A transaction advisory lock serializes mutations. Fourth join commits escrow and marks the room STARTING. Private tokens use an injected stable server key and are stored as hashes. The caller supplies public and private expiry durations. Run expireLobby periodically to release abandoned prestart reservations. Active-game initialization and timeout policy remain separate. Previously released players enter a new room because reservation keys are unique.

U01 adds authenticated lobby projections and HTTP commands. Public queue
departure releases only the departing player's reservation. Private owners
can close their room and release all reservations. The local listener sweeps
expired rooms periodically. STARTING remains a waiting screen until game
initialization is available.
