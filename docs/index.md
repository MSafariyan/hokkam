# Documentation map
Status: baseline design, not verified application behavior.

| Source | Read when |
|---|---|
| [product.md](product.md) and [../config/product.json](../config/product.json) | scope, approved coin amounts, user journeys |
| [architecture.md](architecture.md) | package boundaries, stack, persistence |
| [domains/identity.md](domains/identity.md) | auth and user lifecycle |
| [domains/wallet.md](domains/wallet.md) | wallet invariants, rewards, settlement |
| [domains/game.md](domains/game.md) | game rules and state machine |
| [domains/lobby.md](domains/lobby.md) | reservations, matchmaking, reconnect |
| [contracts.md](contracts.md) | HTTP and realtime semantics |
| [data.md](data.md) | schema, transactions and retention |
| [ux.md](ux.md) | RTL UI and interaction |
| [roadmap.md](roadmap.md) | future proposals awaiting owner review |
| [telegram-local.md](telegram-local.md) | local Telegram setup and device checks |
| [security.md](security.md) | threat model |
| [operations.md](operations.md) | testing, local setup, release, observability |
| [release-runbook.md](release-runbook.md) | local readiness drill, release gates and rollback |
| [adr/0001-foundation.md](adr/0001-foundation.md) | architecture decisions |
| [../harness/decisions.json](../harness/decisions.json) | unresolved owner gates |
| [../harness/QUALITY.md](../harness/QUALITY.md) | required gates |

External reference material (not product authority): [Telegram Mini Apps](https://core.telegram.org/bots/webapps), [Colyseus state synchronization](https://docs.colyseus.io/state), [Hokm rules](https://www.pagat.com/whist/hokm.html), [OpenAI harness engineering](https://openai.com/index/harness-engineering/), [Codex workflow guidance](https://developers.openai.com/cookbook/examples/codex/iterating-development-workflows-with-codex). Verify package API compatibility when implementing.

## Owner decisions and future features

- [Product decisions](PRODUCT-DECISIONS.md)
- [Feature specifications](features.md)
- [Design system](design-system.md)
- [Bug register](bug-register.md)
- [Milestone roadmap](roadmap.md)
