# Operations and verification
Follow the root README for local commands. F00 supplies npm workspaces, strict TS, lint, formatting, build, Vitest, Playwright and local Docker Compose (Postgres/Redis), `.env.example` with names only. Pin versions via lockfile and compatible images; document exact commands in README. CI should start isolated DB/Redis for integration; no production credentials. Test migration fresh + upgrade. Local mock Telegram identity explicitly gated and documented.

Test pyramid: pure unit + property tests, DB transactional integration with real Postgres, WS projection/concurrency/reconnect, E2E four independent clients (no shared session), Telegram device smoke, load and chaos test. Use fake clock and seeded RNG only test side. Test process kill after commit before ACK, Redis loss, reconnect during hand, duplicate terminal event, backup restore. Report actual command, exit code, relevant output. Never substitute mock DB for lock/concurrency evidence.

Observability: structured redacted logs with requestId/matchId/commandId (not tokens/cards), metrics auth errors, queue wait, active rooms, accepted/rejected commands, command latency, reconnect, settlement age/failures, ledger drift, DB lock waits. Health liveness/readiness distinguish dependency failure. Proposed initial performance acceptance (not measured): 100 concurrent players / 25 rooms, p95 accepted command ACK <250ms under controlled same-region test, zero ledger drift/leak/duplicate payout. Record workload and machine; do not treat as production SLA. Define alert for any drift or old pending settlement. Graceful shutdown stops new matches, persists state and rehydrates active rooms. Backup/restore runbook tested with synthetic data; retention D04. Production rollout requires owner authorization, HTTPS/WSS, BotFather configured, staging device check, rollback plan and security review. No deployment from bootstrap.

S01 adds an allowlisted technical event store with a 30-day pruning job.
Configure platform stdout, proxy and infrastructure logs for the same retention
and prevent request bodies, authorization headers and private cards from being
recorded. The application cannot enforce retention in external collectors.
The internal repeated-public-partner query is a review signal only. Restrict
database access to authorized operators and investigate context before action.
