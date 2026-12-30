# HOKKAM agent instructions

## Mission and source of truth
Build a four-human-player Persian Hokm Telegram Mini App using nonredeemable virtual coins only. Read [product](docs/product.md) and [documentation index](docs/index.md). This root file is a map, not a duplicate specification. Check more specific AGENTS.md files before changing code.

- Explicit owner decisions and approved product/config are normative; ADRs define architecture; domain specs define behavior; contracts define wire boundaries; tests verify these, not override them. If contradictory, stop the affected work and document the conflict. Pending decisions cannot be silently promoted.
- Task state is in [harness/tasks.json](harness/tasks.json); owner gates in [harness/decisions.json](harness/decisions.json). Select one ready task using `npm run task:next`. Use [workflow](harness/WORKFLOW.md) and scoped specs. Do not read every doc for every small change.
- Run `npm run verify` before and after changes; additionally run the actual task-specific commands. Verify covers the harness and workspace gates. Run service and browser checks separately. Do not fake successful tests, weaken assertions, or mark incomplete work done.

## Non-negotiable engineering rules
- Server authoritative: authenticated actor comes from session, never request body; hidden cards/deck never cross the public wire; per-seat projection for private data. Clients submit intent only.
- Wallet: integer coins, append-only journal, atomic balanced postings, nonnegative spendable/reserved balances, durable idempotency, exact-once business effect across retries. No real money, deposits, cash-out, transfer or fees.
- Domain code pure and deterministic with injected clock/randomness; production shuffle uses crypto RNG. No DB, framework, network, environment or UI dependencies in game/wallet engines.
- Postgres is durable truth; Redis is ephemeral optimization only. Rooms are adapters, not independent sources of durable game or wallet state.
- Strict TypeScript; runtime validation at trust boundaries; no unreviewed `any`, magic product numbers or duplicated contract shapes. Dependency direction in docs/architecture.md.
- Never expose bot token, raw initData, session token, card hands or RNG seed in logs. No production deployment, external writes, git push, destructive migrations or secret access without owner authorization.
- Keep changes small, update tests/docs together, preserve unrelated work. Prefer reproducible fixtures, test isolation and evidence. Record discovered recurring failure modes in guardrails or scoped instructions.

## Commands available now
`npm ci`, `npm run verify`, `npm run task:next`, `npm run task:status`, `npm run harness:test`. See README.md for integration and E2E setup and package.json for individual gates.

## Completion
Report task ID, what changed, actual checks + exit results, gaps, next eligible task. Maintain evidence under harness/evidence and update status only after acceptance. Never imply app is implemented because this harness passes.

- Owner decisions and deferred scope live in [PRODUCT-DECISIONS](docs/PRODUCT-DECISIONS.md).
  Follow the [roadmap](docs/roadmap.md), [feature specs](docs/features.md) and
  [bug register](docs/bug-register.md) for milestone mapping and evidence.
