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

## S01 review

| Finding | Assessment and remediation |
|---|---|
| Public join order determined partners | High fairness risk. New public rooms now assign seats with a server CSPRNG shuffle inside the existing lobby transaction. Private rooms retain invitation ordering. Existing matches are unchanged. |
| Extra lobby properties accepted | Medium. Reject unknown command and envelope properties, including chosen seat/partner fields. The authenticated actor remains server-derived. |
| Reconnecting reset session rate counters | Medium. Add bounded player-level command and authentication limits shared across rooms, plus global and direct-address HTTP limits. Forwarded address headers are ignored. |
| Technical log retention lacked enforcement | Medium. Store only allowlisted event codes and timestamps in the technical log, and prune records older than 30 days at startup and hourly. No player records, audit records or wallet journals are pruned. Infrastructure stdout retention remains an operations responsibility. |
| Repeated competitive pairing lacked a review signal | Medium. Add an internal read-only query for repeated eligible public partners. It excludes private games and refunds and never automatically penalizes a player. |
| Identity and replay | Reviewed signed Telegram launch verification, timestamp bounds, unique launch digest, hashed expiring sessions and server-derived actors. Synthetic tamper/replay and authorization checks cover the existing controls. |
| Hidden cards and game authority | Reviewed per-player projections, server command validation, version checks, receipts and generation checks. Actual four-socket frames are checked for opponent cards, stock, tokens and identity fields. |
| Settlement and rankings | Reviewed transaction locks, immutable journals and settlements, duplicate/conflict handling, refund exclusion and eligible completed public results. Synthetic rollback, concurrency, replay and reconciliation tests cover these paths. |
| Input, permissions and secrets | Reviewed bounded bodies and WebSocket payloads, strict command parsers, membership checks, invite tokens and redacted event reporting. No production credentials were used. |
| Dependencies | Offline npm audit returned zero findings from available cache. Advisory freshness and production infrastructure require a separate authorized pre-launch review. |

Remaining operational risks include multi-instance rate-limit coordination, proxy
configuration, external log retention, off-platform collusion and independent
device testing. A repeated pair alone is insufficient evidence of abuse.
