# Future product proposals

## Administration panel

Status: proposed for owner review. Outside the current MVP.

Potential capabilities include service health, aggregate player activity, match and
wallet reconciliation monitoring, and support case investigation. Any ability to
change balances, suspend accounts or intervene in matches needs explicit policy
and an auditable server-authorized workflow.

Before implementation, the owner should decide the panel audience, role and
permission model, authentication, access to personal data, retention, and
which interventions are permitted. Preserve append-only ledger invariants and
record privileged actions in an audit trail. No admin access or endpoints are
approved by this proposal.

## Owner-approved roadmap extension

The full decision record is [PRODUCT-DECISIONS](PRODUCT-DECISIONS.md).
The earlier administration proposal above is superseded by the owner's
required admin and support features in that record. Permission policies,
reward caps and other unresolved details still require owner approval.

Section 12 of the owner record sets the priority after P01. The table maps
the feature labels to executable harness IDs. Pending owner decisions block
their dependent work. Existing completed milestones and dependencies remain
unchanged.

| ID | Dependencies | Acceptance |
|---|---|---|
| S01 | M02, U02, R01 | Security review, actual WS capture, authorization, privacy, abuse and ledger regression evidence. |
| P01 | S01 | Production readiness review under the existing scope. Deployment requires separate authorization. |
| V01 (DS01 / logo foundation) | S01, U02 | Token specification, RTL gallery, accessible contrast, licensed fonts, concept 01 logo and icon, immersive table and lobby navigation/wallet foundation per B06–B25. Feature destinations remain gated by their own milestones. |
| F01 | S01, U02 | D12 free private tables, durable non-economic outcomes, legacy settlement preservation and isolated regression checks. |
| A01 (ADM01) | V01, F01 | Server-authorized admin roles and auditable management, ban/unban and manual rewards; D06 remains pending. |
| P02 (PROF01) | A01, R01 | Darbar profile and Hall of Honors integration point. |
| T01 (SUP01) | A01 | Chaparkhaneh tickets, staff queue, privacy and retry tests; D07 remains pending. |
| V02 (ART01) | V01, U02 | Coherent final visual art across screens. |
| H01 (ACH01) | P02, T01, V02 | Full achievement catalogue and Hall of Honors; D08 remains pending. |
| Q01 (PZ01) | P02, T01, V02, M02 | Valid tactical scenarios, grading, explanations and separate progress. |
| C01 (DD01) | P02, T01, V02, M02, R01 | Equivalent legal deals, deterministic bots and separate ranking; D09 remains pending. |
| M03 (music) | P02, T01, V02 | Authorized owner-provided audio with independent controls; D10 remains pending. |
| C02 (COL01) | P02, V01 | Collection remains deferred pending D11. |

The existing P01 gate covers the MVP. Future feature launch readiness requires
its own verification. See [feature specifications](features.md),
[design system](design-system.md) and [bug register](bug-register.md).

## Deferred owner backlog

These placeholders have no implementation authorization or priority change.
See [the owner decisions](PRODUCT-DECISIONS.md#deferred-product-backlog--owner-confirmation)
for open decisions.

- VIP subscription, benefits and pricing.
- Alliance/clan, including the undecided historical name and roles.
- Player levels and progress from eligible wins and points.
- Unique referrals, attribution, abuse prevention and possible rewards.
- Daily, weekly and all-time leaderboard scoring without achievement points.
- Separate VIP leaderboard with eligibility and scoring still undecided.
- In-app Store and payment gateway, with scope, products, provider and pricing deferred.
