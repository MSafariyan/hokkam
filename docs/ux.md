# UX and brand
Persian RTL primary, Latin technical IDs/cards remain LTR; mobile-first Telegram WebView, dark/light Telegram theme handling and safe-area insets. Brand tokens proposed: forest #10271D, gold #D3AF5B, cream #F3E6C6, accent red #A34138. No font files bundled; use licensed Persian font or system fallback. Name حکام / HOKKAM. Visual style classic royal, restrained.

Screens: launch/loading/auth-error; lobby with available/reserved balance, daily claim countdown and five entry tiers; private invite/join; waiting room 0–4; game table 4 seats, teammate opposite, own cards, trump, turn, scores, time; reconnect overlay; result pending/settled/refunded, history, leaderboard, settings. Table cards show entry, total pot and payout per winner; avoid ambiguity net vs gross. Claim uses server nextEligibleAt; timer display only. Do not optimistically change balance; loading and retry states. Empty balance shows claim eligibility, no upsell. Card actions accessible by keyboard/tap, valid moves highlighted, invalid moves explained, no hidden info. Reduced motion, contrast and readable Persian digits, 44px tap targets where feasible. Do not animate away authoritative updates; reconnect snapshot resets pending animation. No unapproved public chat or purchases.

Acceptance: 360×640 and larger viewports; Android/iOS Telegram manual test, desktop mock; RTL labels, safe areas, scroll, no clipping; four browser contexts play and reconnect; screenshot artifacts for UI changes; accessibility smoke test. UI design is a specification, not final artwork.

U02 renders the authenticated seat's hand, legal actions, turn and trump,
team scores and the latest completed round. Other seats show public counts
only. A disconnected table clears its display until a fresh snapshot arrives.
Results distinguish pending settlement from confirmed ledger credit and net
change. Browser evidence is recorded in harness/evidence/U02.md.

## R01 presentation

The lobby links to participant history and the competitive leaderboard.
History details show team membership, completed rounds, final scores and
ledger net change. The leaderboard exposes display name, rank and wins.
Private and refunded games are excluded from competitive standings.
