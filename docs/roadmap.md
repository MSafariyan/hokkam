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

The IDs below reserve future milestones. They become executable only when
added to the harness with approved specifications and gates. Existing
milestones and their dependencies remain unchanged.

| ID | Dependencies | Acceptance |
|---|---|---|
| S01 | M02, U02, R01 | Security review, actual WS capture, authorization, privacy, abuse and ledger regression evidence. |
| P01 | S01 | Production readiness review under the existing scope. Deployment requires separate authorization. |
| DS01 | S01 | Token specification and RTL component gallery, accessible contrast, focus, reduced motion and licensed fonts. |
| ADM01 | S01, DS01 | Server-authorized admin roles and auditable player/room management, ban/unban and manual rewards; owner gates for permission policy and reward caps. |
| SUP01 | ADM01 | Chaparkhaneh player tickets and authorized staff queue, replies, state transitions, privacy and retry tests. |
| PROF01 | R01, DS01 | Darbar profile with private-by-default authorized statistics and Hall of Honors integration point. |
| ACH01 | R01, PROF01 | Canonical achievement events, idempotent awards and Hall of Honors gallery; unresolved A10, A16 and mode eligibility require owner decisions. |
| PZ01 | M02, DS01 | Valid tactical scenarios, deterministic equivalent-solution grading, explanations and separate progress. |
| DD01 | M02, R01, DS01 | Equivalent legal deals, deterministic bots, resumable single official attempt, separate ranking and privacy until closure. |
| ART01 | DS01, U02 | Reviewed original logo assets and coherent navy, gold, burgundy and ivory artwork across screens. |
| COL01 | DS01, PROF01 | Deferred until the owner defines items, acquisition, rarity and economy rules. |

The existing P01 gate covers the MVP. Future feature launch readiness requires
its own verification. See [feature specifications](features.md),
[design system](design-system.md) and [bug register](bug-register.md).
