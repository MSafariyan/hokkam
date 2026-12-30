# Identity
Validate raw Telegram `initData` server-side per official Telegram algorithm: build sorted data-check string per current docs, derive HMAC secret from bot token using WebAppData, compare hashes in constant time; reject malformed/duplicate fields, missing user/auth_date/hash, future or stale auth_date (proposed security defaults: 5 min age, 30 s skew; test and document). Never trust initDataUnsafe. Use verified Telegram user ID as stable external identity (store as decimal string or bigint, not 32-bit). Upsert player and grant welcome exactly once in same DB transaction with unique external ID and grant key. Display name/avatar mutable and sanitized.

Issue scoped short-lived session credentials; validate on HTTP and WS handshake/reconnect, recheck room membership for actions. Proposed TTL 15 min and re-auth on expiration, no auth in query logs; verify WebView refresh usability in I02. Protect against stolen initData/replay using short age and server-side exchange dedupe/rate limiting; repeated legitimate exchanges must not mint welcome coins. Dev identity bypass explicitly local/test only and fail startup if enabled in production. No bot secrets or raw initData in client storage or logs. Invitations are opaque tokens, not authorization.

Acceptance: official-style signed fixture, tamper, stale, future, duplicates, concurrent first launch, expiry, forged actor and production bypass rejection.

## I01 implementation

The server uses [Telegram's bot-token validation procedure](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app). Only hash is removed. The signature field, when present, is part of the signed input. The technical defaults are 16 KiB maximum input, 300 seconds maximum age, 30 seconds future skew, 10 successful exchanges per player per rolling minute and a 900 second session. These limits are reviewable engineering defaults.

Use identityService.exchange with the raw query string. A signed launch can be redeemed once. Field reordering or re-encoding does not create a new launch. Retrying a consumed launch requires fresh Telegram data, including after a lost response. Validate refresh behavior on a device before release. Tests use signed synthetic data. A truthy DEV_IDENTITY_BYPASS fails startup in all environments.

The opaque credential authorizes only a player identity. Pass the token to identityService.authenticate for each HTTP request and WS join or reconnect. Ignore actor claims in payloads. Separate room authorization remains required. Do not log credentials, launch strings or database parameters.

W02 adds a one-time welcome journal inside the transaction that upserts the player and issues a session. A fresh verified launch for an existing player reuses the welcome journal, including after a lost response. A player from the identity-only schema receives the grant on the first verified exchange after migration.

I02 mounts the exchange and player profile routes in the configured server
listener. The client keeps the credential in memory and requests a fresh
Telegram launch after expiry. Only the verified start parameter selects an
invite screen. See [local setup and device checks](../telegram-local.md).
