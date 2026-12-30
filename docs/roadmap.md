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
