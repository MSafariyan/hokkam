# Contracts (v1 design)
Implement runtime schemas in packages/contracts and generate/derive typed clients. oRPC naming below denotes logical procedures, not fixed URL routing. Use opaque IDs; UTC ISO timestamps; safe integer JSON numbers for coins, integer version; no raw persistence entities. Keep schema version and backward compatibility explicit.

| Procedure | Input | Output |
|---|---|---|
| auth.exchangeTelegram | initData | session credential, expiry, player summary |
| player.me | none | playerId, displayName, avatar |
| wallet.get | none | available, reserved, nextEligibleAt |
| wallet.claim | commandId | credited amount, new balance, nextEligibleAt |
| lobby.listTables | none | tier, entry, pot, queue availability |
| lobby.join | tier, commandId | match/queue id, status |
| lobby.createPrivate | tier, commandId | roomId, invite token/link |
| lobby.joinPrivate | inviteToken, commandId | roomId, status |
| lobby.leave | roomId, commandId | authoritative status |
| game.history | cursor, limit | player's matches, result, net delta |
| ranking.list | cursor, limit | public approved fields, rank |

WS adapter authenticates session at join. Client sends `{protocolVersion:1,commandId,matchId,expectedVersion,type,payload}`; selectTrump payload `{suit}`, playCard `{cardId}`. Actor/seat from auth context. ACK `{commandId,version,outcome}`; error `{commandId,code,currentVersion?,retryable}`. Public snapshot fields matchId, phase, version, seat public profiles/card counts, leader, activeSeat, hakem, trump, trick, scores, deadline, settlement status. Private snapshot sent only to that seat: matchId, version, ownCards, legalCardIds. A reconnect full snapshot replaces local state; client applies ordered versions, requests full resync on gaps. No deck, other hands, private events or seed in shared Colyseus schema. Prefer direct per-client private messages; test actual serialized output for each seat. No user-controlled recipient.

Errors: UNAUTHENTICATED, FORBIDDEN, INVALID_INPUT, NOT_FOUND, INSUFFICIENT_COINS, CLAIM_NOT_READY, ROOM_FULL, ALREADY_IN_MATCH, WRONG_PHASE, NOT_YOUR_TURN, ILLEGAL_CARD, STALE_VERSION, IDEMPOTENCY_CONFLICT, RATE_LIMITED, TEMPORARY_UNAVAILABLE. Stable machine codes localized client-side. For stale/retryable errors reconcile snapshot; never blindly replay with modified payload under same ID. Idempotency key scope authenticated player+operation+commandId; compare canonical request fingerprint, lookup accepted duplicate before stale-version rejection. Business uniqueness separate. Bound message size and request rates; logs redacted.
