# Contracts (v1 design)

M01 exposes the Colyseus room `match`. Join with the session bearer token
and lowercase `matchId` using `joinOrCreate`. Rejoin with a fresh authenticated
join after a process restart. Send `command` with protocolVersion 1, commandId,
matchId, expectedVersion, and either `selectTrump` with `{suit}` or
`playCard` with `{cardId}`. Unknown fields are rejected. The server sends
`ack`, `error`, and `snapshot` messages. Each snapshot contains a public
projection and only the receiving player's private projection. Send `resync`
to request a full snapshot. Reuse the identical command and ID after an
uncertain response. The accepted version in an ACK can precede the latest
snapshot version.

U01 uses `GET /wallet`, `POST /wallet/claim`, `GET /lobby/tables`,
`GET /lobby/current` and `POST /lobby/command`. Commands carry a UUID
`commandId`; lobby commands also carry a validated `intent`. Wallet reads
include `serverNow` for the display countdown. The current-room projection
contains an invite only for the private room owner. Reuse the same command ID
after an uncertain response.
Implement runtime schemas in packages/contracts and generate/derive typed clients. oRPC naming below denotes logical procedures, not fixed URL routing. Use opaque IDs; UTC ISO timestamps; safe integer JSON numbers for coins, integer version; no raw persistence entities. Keep schema version and backward compatibility explicit.

| Procedure | Input | Output |
|---|---|---|
| auth.exchangeTelegram | initData | session credential, expiry, player summary |
| player.me | none | playerId, displayName, avatar |
| wallet.get | none | available, reserved, nextEligibleAt |
| wallet.claim | commandId | credited amount, new balance, nextEligibleAt |
| lobby.listTables | none | tier, entry, pot, queue availability |
| lobby.join | tier, commandId | match/queue id, status |
| lobby.createPrivate | commandId | free roomId, invite token/link |
| lobby.joinPrivate | inviteToken, commandId | roomId, status |
| lobby.leave | roomId, commandId | authoritative status |
| game.history | cursor, limit | player's matches, result, net delta |
| ranking.list | cursor, limit | public approved fields, rank |

WS adapter authenticates session at join. Client sends `{protocolVersion:1,commandId,matchId,expectedVersion,type,payload}`; selectTrump payload `{suit}`, playCard `{cardId}`. Actor/seat from auth context. ACK `{commandId,version,outcome}`; error `{commandId,code,currentVersion?,retryable}`. Public snapshot fields matchId, phase, version, seat public profiles/card counts, leader, activeSeat, hakem, trump, trick, scores, deadline, settlement status. Private snapshot sent only to that seat: matchId, version, ownCards, legalCardIds. A reconnect full snapshot replaces local state; client applies ordered versions, requests full resync on gaps. No deck, other hands, private events or seed in shared Colyseus schema. Prefer direct per-client private messages; test actual serialized output for each seat. No user-controlled recipient.

Errors: UNAUTHENTICATED, FORBIDDEN, INVALID_INPUT, NOT_FOUND, INSUFFICIENT_COINS, CLAIM_NOT_READY, ROOM_FULL, ALREADY_IN_MATCH, WRONG_PHASE, NOT_YOUR_TURN, ILLEGAL_CARD, STALE_VERSION, IDEMPOTENCY_CONFLICT, RATE_LIMITED, TEMPORARY_UNAVAILABLE. Stable machine codes localized client-side. For stale/retryable errors reconcile snapshot; never blindly replay with modified payload under same ID. Idempotency key scope authenticated player+operation+commandId; compare canonical request fingerprint, lookup accepted duplicate before stale-version rejection. Business uniqueness separate. Bound message size and request rates; logs redacted.

Game snapshots include optional per-recipient details. The latest round comes
from committed hand events through the snapshot version. Settlement details
appear only when a committed settlement is available. Credit and net delta
are server projections. Clients display these values and retain the original
command ID across uncertain delivery and reconnection.

## R01 history and ranking

Authenticated GET /history returns a participant-only page of settled matches.
GET /history/:id returns that participant's match, public seat labels and
completed round scores. GET /leaderboard returns rank, display name and wins.
Both lists use nextCursor for subsequent pages. The server preserves the
PostgreSQL visibility snapshot across pages so later settlements cannot
shift existing results. Cursor data never includes player IDs. Results
are derived from immutable settlement records and the ledger, or from the
non-economic casual result record for free private games.

Competitive standings include completed public wins and losses only.
Private and refunded games do not contribute. Public matchmaking assigns
seats automatically. No practice mode exists in the current MVP.
