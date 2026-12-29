# Threat model and guardrails
Assets: bot secret/session tokens, identity, hidden cards, coin balances, match fairness, availability. Trust boundaries: Telegram → backend; browser → HTTP/WS; room → DB; logs/monitoring; CI secrets.

| Threat | Control / verification |
|---|---|
| spoofed Telegram identity | HMAC validation, time bound, constant-time compare, signed fixtures |
| IDOR/seat impersonation | session actor, membership on every mutation/reconnect, cross-user tests |
| hidden card leak | projection allowlists, per-seat private messages, inspect actual WS payloads |
| coin duplication | balanced journal, row locks, uniqueness, rollback/retry/concurrency tests |
| invalid move/replay | pure rules, version CAS, receipt fingerprint, duplicate tests |
| biased shuffle | CSPRNG unbiased shuffle; no exposed seed; deterministic test RNG only |
| collusion/multiaccount | rate limits, anomaly metrics, review evidence; cannot prevent off-platform collusion completely; no automatic punitive action without policy |
| spam / DoS | size/rate/connection caps, backpressure, bounded queues, safe timeouts |
| XSS/invite abuse | sanitize names, CSP, avoid raw HTML, opaque expiring tokens, HTTPS/WSS |
| supply chain | lockfile, dependency review, audit, CI secret scanning; no blind upgrade |
| log leaks | redact auth/hidden data, synthetic fixtures, least privilege |

No payments/cash-out. Avoid presenting coins as having cash value. Platform/regulatory review before public launch; no claim of legal compliance. Production bypass disabled; protect bot webhook with configured secret where used. No live secrets in repo or samples. Abuse incident: freeze affected operation, preserve logs, reconcile, document corrective posting if authorized; never manually rewrite history.
