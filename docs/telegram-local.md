# Telegram integration

## Local UI

Run `npm run dev --workspace @hokkam/mini-app` after installing dependencies.
Open the Vite URL with `?mock=1` for a local-only simulated profile. Add
`&start=invite_` followed by 64 lowercase hexadecimal characters to preview
invite routing. Mock mode is compiled out of production builds and cannot
authenticate against the server. The lobby is available in the mock preview.

## Signed launch

Build with `npm run build`. For a local test database, apply the database
workspace migrations using `openIdentityDatabase(url).migrate()` and close the
connection afterward. Supply `DATABASE_URL` and `TELEGRAM_BOT_TOKEN` through
the local server environment, then run `node apps/server/dist/serve.js`.
The listener binds to loopback on port 3000 by default. Vite proxies the auth
and player routes there. Never put the bot token in a Vite variable, source
file, URL, screenshot or log. Use synthetic signed fixtures for automated tests.

To enable lobby and wallet HTTP routes, also provide
`LOBBY_INVITE_SECRET` as 64 hexadecimal characters from a secure random
source. Keep it stable across restarts so existing invitations remain valid.
Optional `TELEGRAM_BOT_USERNAME` and `TELEGRAM_APP_SHORT_NAME` enable
shareable Telegram direct links. Without them the owner can copy an invite
code. Vite proxies wallet and lobby routes to the local listener.

Add `&claim=ready` to the mock URL to preview an eligible claim. The
development mock keeps its state in memory and resets on reload.

For a manual Telegram check, the owner must configure an HTTPS Mini App URL
and bot in BotFather. Use the bot's configured Mini App direct link for
`startapp=invite_<token>` links. For the optional /start webhook adapter,
configure `TELEGRAM_MINI_APP_URL` and `TELEGRAM_WEBHOOK_SECRET` on the server
and register the HTTPS webhook with Telegram using the matching secret token.
This repository does not provision hosting or register webhooks.

Sessions live in browser memory and expire after 15 minutes. A consumed launch
cannot be redeemed again. After expiry, a lost response or a WebView reload,
close and reopen the Mini App to obtain fresh signed data. A fresh launch does
not repeat the welcome grant. Invite routing only selects a screen. Joining
still requires server-side validation of the invite, funds and room capacity.

## Device checklist

On Android and iOS Telegram, verify launch, profile, invite direct link,
expiry, close/reopen and refresh behavior. These checks require a configured
bot and an HTTPS endpoint and are separate from local automated checks.
