# MVP release readiness and rollback

This runbook records preparation only. Deployment, staging access, credentials,
live migrations and release approval require explicit owner authorization.
Future roadmap features have their own acceptance gates.

## Local verification

Run `npm ci`, `npm run verify` and `npm audit`. Start disposable Compose
services, run integration, browser, game and history checks as described in
README.md. For the readiness drill, set `COMPOSE_PROJECT_NAME=hokkam-p01-local`,
start Compose with `docker compose up -d --wait`, then run
`npm run readiness:local`. Stop that project with `docker compose down`.
The drill requires Docker and synthetic fixtures. It boots the actual server,
opens 100 sockets across 25 rooms, samples 25 simultaneous accepted commands,
restarts the server, interrupts Redis and the disposable database connection,
and restores a PostgreSQL dump into a second disposable database. Set
`P01_REPORT_PATH` to record a local aggregate JSON report if desired.

## Before any authorized rollout

- Verify the exact commit, locked dependencies, current advisories and all gates.
- Configure HTTPS/WSS, trusted proxy boundaries, request limits and private
  database access. Coordinate rate limits across instances before scaling.
- Supply secrets through the approved secret store. Keep invite keys stable.
  Never place credentials in source, client builds, logs or command history.
- Restrict DB roles and access to private snapshots and immutable ledgers.
  Establish encrypted backups, retention and an independently tested restore.
- Restrict or disable `LOCAL_READINESS_METRICS` on public ingress. Monitor
  readiness, ledger drift, recovery failures, command latency and auth errors
  using redacted operational telemetry. Configure external log retention.
- Review schema changes and backup/restore compatibility. Obtain authorization
  before any migration. Confirm no drift and verify /live and /ready.
- With authorized staging configuration, perform Android and iOS Telegram
  launch, invite, expiry, reconnect and close/reopen smoke tests. Record results.
- Obtain owner sign-off for release and rollback ownership.

## Incident and rollback

Remove unhealthy instances from ingress and stop new matches. Preserve durable
state and redacted evidence. Investigate readiness and ledger reconciliation
before resuming. Roll back application code to the last verified compatible
version only after checking schema compatibility. Do not reverse ledger entries
or restore over a live database. If a restore is necessary, obtain owner approval,
restore to an isolated target, verify reconciliation and game state, and plan
the cutover separately. Recheck readiness and obtain owner approval to resume.
