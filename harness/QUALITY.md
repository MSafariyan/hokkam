# Quality gates
| Gate | Status at delivery | Evidence required |
|---|---|---|
| G0 harness integrity | implemented | npm run verify: JSON/config/task DAG/evidence/link checks + harness tests |
| G1 build/lint/types/import boundaries | implemented F00 | clean lockfile install, strict typecheck, lint, test, build and deliberate forbidden import regression |
| G2 domain correctness | planned W01/G01/G02 | unit/property tests, deterministic match simulation, no mutation on invalid action |
| G3 durability | planned W02/L01/M01/M02 | real Postgres transactional/race/crash tests and Redis loss |
| G4 security | planned I01/M01/S01 | auth fixture, adversarial inputs, actual per-seat wire capture, secret scan |
| G5 experience | planned U01/U02 | four-client E2E, RTL screenshots, Telegram device smoke |
| G6 production readiness | planned P01 | load report, restore and recovery drill, no drift, approved policy, staged deployment checklist |

Do not confuse G0 with application validation. No skipped required gate counts as pass. Require >=90% branch coverage and invariant/property tests per engine when W01 and G01 introduce executable rules. Empty F00 modules have no branches to measure. Release candidate requires all task acceptance, pending decisions resolved, no high/critical open security findings, no unknown wallet discrepancy, no untested migration, owner approval before external deployment.
