# HOKKAM | حکام

Foundation for a Persian Telegram Mini App. Telegram launch exchange and a local mock are available. Session issuance and the one-time welcome grant share a PostgreSQL transaction. Gameplay remains a separate task.

## Local setup

Use Node 24 (or Node 22.13+ on the 22 line), npm 11.21.3, Git and Docker Compose v2+. From the repository root run

```sh
npm ci
npm run verify
npm run task:next
```

Verify runs harness integrity, ESLint, Prettier, strict typechecking, import boundaries, Vitest and builds. Use `npm run format` to format new sources. Run `npm run boundaries` separately to inspect forbidden imports. Project builds emit to each workspace's dist directory.

## Service and browser checks

See [Telegram setup](docs/telegram-local.md) for local mock, signed launch and
manual device checks. Run `npm run e2e:mock` for the development mock browser test.

After verify, run

```sh
docker compose up -d --wait
npm run integration
npx playwright install chromium --only-shell
npm run e2e
docker compose down
```

For installed Edge on Windows, skip the Chromium download and run `$env:PW_CHANNEL='msedge'; npm run e2e` in PowerShell. Playwright starts its own loopback preview on port 4173.

Compose uses disposable memory-backed data and synthetic local settings. Stopping the containers discards their data. Inspect random loopback ports with `docker compose port postgres 5432` and `docker compose port redis 6379`. Integration probes both services and runs identity and wallet tests against fresh databases created in the Compose PostgreSQL container. It checks the wallet migration on both fresh databases and existing identity data. Stop Compose after testing to discard the temporary databases. No .env file, Telegram credentials or mock identity required.

## Repository guide

- [Agent instructions](AGENTS.md) and [documentation](docs/index.md)
- [Task registry](harness/tasks.json) and [owner gates](harness/decisions.json)
- [Workflow](harness/WORKFLOW.md) and [quality gates](harness/QUALITY.md)
- [F00 evidence](harness/evidence/F00.md) and [identity design](docs/domains/identity.md)

Local checks do not establish GitHub CI or production readiness.
