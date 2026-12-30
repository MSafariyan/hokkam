# Architecture

M01 runs the Colyseus adapter on the HTTP server. A canonical room ID maps
to the lobby ID. The initial deployment uses one backend process with local
Colyseus matchmaking. Scaling room fanout across processes requires shared
matchmaking/presence infrastructure. Postgres remains the mutation authority.
Modular monolith, TypeScript end-to-end. One backend deployable initially (Hono/oRPC HTTP, Colyseus room adapter, grammY bot adapter; separate entrypoints only if justified), React/Vite/Tailwind/Motion/Zustand mini-app, PostgreSQL/Drizzle, Redis, Vitest/Playwright. npm workspaces selected as bootstrap default; verify compatible versions and commit lockfile in F00. No microservices, Kafka or Kubernetes for MVP.

```text
Telegram WebView → apps/mini-app → HTTP/WS → apps/server
Telegram Bot API → apps/server bot adapter
apps/server → packages/{game-engine,wallet-engine,contracts,database,config}
packages/database → Postgres
apps/server → Redis (ephemeral queue, rate limits, presence)
```

## Ownership and dependency graph
- `packages/game-engine`: pure domain, imports no other internal workspace except type-only shared primitives if explicitly added by ADR; no Node/Web/DB APIs. Input command + state + injected RNG/clock → new state/events or typed error. No wallet access.
- `packages/wallet-engine`: pure money rules and posting calculations; no DB or game engine dependencies. Application orchestrator invokes both engines; transaction persistence in server/database.
- `packages/contracts`: runtime schemas and public/private DTOs; no imports from engines, database or apps. NEVER export raw engine state as a DTO.
- `packages/config`: typed adapter over root canonical product JSON; no dependencies on internal workspaces.
- `packages/database`: migrations, Drizzle schema, transaction primitives; no app imports; no game/wallet business decisions.
- `apps/server`: auth, application use-cases, lobby, match settlement, room adapter, repositories, bot. Organize by feature; within feature domain/application/infra/transport boundaries. Use composition root for wiring.
- `apps/mini-app`: contracts/config only; no server or persistence import. Presentation state is not authoritative. Telegram adapter and mock SDK in dev only.

## Durability and concurrency
Postgres is source of truth for wallet, match, command idempotency, game snapshots/events. Single authoritative mutation stream per match with DB compare-and-swap on version (lock or conditional UPDATE), transactionally persist accepted command and new snapshot/event. Publish only after commit. Redis can be flushed without losing money or committed game state. On room process loss, reload persisted state and deadlines; no in-memory-only terminal results. Prevent split-brain with DB CAS and single active room mapping; a stale writer must reload or reject. Durable settlement occurs in same transaction as terminal game outcome where feasible; otherwise transactional outbox with retry/reconciliation and `SETTLEMENT_PENDING` UI. Never publish paid until ledger commit. Use at-least-once delivery with dedupe, not exactly-once transport.

## Dependency enforcement
F00 adds real TypeScript import-graph rules and CI. Engines must be checked for framework/IO imports including aliases, re-exports and dynamic imports; test fixtures may use test tooling only. The initial harness is not an import parser. Architectural exceptions require ADR and tests.
