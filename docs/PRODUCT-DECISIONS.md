# HOKKAM — Product Decisions, Roadmap Addendum and Preview Bug Register

**Owner:** Mehdi

**Last updated:** 2026-12-30, approximately 05:58 Tehran time
**Intended repository location:** `D:\HOKKAM\hokkam\docs\PRODUCT-DECISIONS.md`

This document captures decisions reached with the owner during the development and manual preview of HOKKAM. It is a living reference, not a claim that the listed features are already implemented. Approved decisions below must be mirrored in the repository's existing roadmap, architecture/feature specifications and acceptance criteria, and the current repository's actual rules and milestone dependencies must be checked before implementation. When an older draft conflicts with a newer decision here, the newer owner-approved decision wins. Items marked proposed, deferred, or unresolved must not be silently treated as implemented or finalized.

## 1. Development workflow and current status

The owner wants HOKKAM developed all the way to a complete, playable and tested game, with continuous follow-through rather than waiting for them to supply every next instruction. Work must proceed through explicit milestones based on the project's actual roadmap and AGENTS.md, README.md, docs/index.md, and verification harness. An agent should confirm the acceptance criteria and actual evidence for the preceding milestone before starting its next eligible milestone. It should work through reversible blockers, avoid duplicate instructions and preserve existing architecture and gameplay rules.

The owner has explicitly authorized commits and pushes for **HOKKAM** only. Each commit should be a coherent, reviewed and tested change, pushed to the intended verified existing GitHub remote/branch. Do not include unrelated modifications, credentials, or secrets; do not force-push, change repository visibility, or deploy. Do not run destructive operations against live services. The authorization does not apply to the owner's Invex repositories.

Reported progress from the existing Codex session:

- M02 — Settlement and recovery was reported as the next eligible milestone at an earlier checkpoint. Subsequent reports moved on to U02; the detailed M02 acceptance evidence was not supplied here.
- U02 — Game and result UI was reported complete and pushed as commit `e14460e` to `origin/master`, with a clean working tree. The report claims a playable responsive card table, legal move and turn indicators, trump and scores, private hand protection, reconnect/recovery and authoritative round/match results.
- Reported verification for U02: 12 harness and 47 unit tests; 26 integration tests; 9 browser E2E tests; four-client gameplay passed. The owner provided the repository evidence location `harness/evidence/U02.md`, desktop screenshot `harness/screenshots/U02-desktop.png`, and mobile screenshot `harness/screenshots/U02-mobile.png`. These are owner-reported results, not independently re-verified by this document.
- Real-device Telegram testing remains outstanding. No deployment was performed.
- R01 — History and leaderboard was reported as the next eligible milestone, with no pending owner gates. The owner also requires the five manual-preview defects in Section 2 to be corrected as part of the work around R01. The U02 automated pass does not invalidate these manual findings.

**Latest milestone report (owner-supplied, 05:58 Tehran):** B01–B05 were reported corrected and browser-tested, and R01 completed with private match history, round details and competitive leaderboard. Private matches and refunds are excluded from rankings. Reported checks: 12 harness tests, 47 unit tests, 27 integration tests, 11 browser E2E tests, and four-client gameplay passed. Commit `e240a8e` contains U02 corrections and commit `46a98fd` contains R01; both reported successfully pushed to `origin/master`. Evidence: `harness/evidence/R01.md` and updated `harness/screenshots/U02-desktop.png`, `harness/screenshots/U02-mobile.png`. Real Telegram device testing is outstanding; no deployment or live migration occurred. The report says `docs/PRODUCT-DECISIONS.md` was present but remained untracked and excluded. These results are reported evidence; check the actual repository and harness outputs when accessible.

**Next eligible milestone: S01 — Security and abuse review.** No pending owner gates were reported. Before/alongside S01, synchronize this latest file with the existing untracked local document and merge rather than overwrite any owner/Codex edits. Integrate the decisions into existing roadmap/specs and commit the docs separately after checking their contents and consistency. For S01, follow the existing documented scope and add evidence for authorization on account/game/room and admin actions, hidden-card information boundaries, server-authoritative legal moves, joining/private-table restrictions, duplicate/replay and settlement/refund idempotency, competitive eligibility, disconnect/reconnect, rate limits and abuse handling as applicable. Use local synthetic tests, no live migration or deployment. Record concrete findings and verified fixes and rerun the relevant regression suite; do not assume a passed review guarantees future features.

R01 history is based on authoritative completed match and round results, with appropriate eligibility filtering, deterministic ranking/tie handling, pagination/indexing if required, privacy, and no duplicate updates from retries or reconnection. Private-table outcomes and refunds must not affect competitive ranks, as described later.

Once R01 is complete, synchronize this entire product-decision document into the existing repository roadmap and specs before moving through further milestones. Add clear milestone IDs and dependencies without replacing the established roadmap arbitrarily. Keep AGENTS.md a concise entry point referencing authoritative documents and harness verification commands. The collection feature and full visual redesign have outstanding design decisions; they are not permission to invent monetization, scope or artwork. This document should be updated in place whenever the owner makes a new decision, and every change should preserve earlier still-relevant requirements and mark superseded ones accurately.

## 2. Manual-preview bug register (U02 / R01)

The owner tested the initial playable preview and reported the following concrete issues. The R01 report at 05:58 Tehran states that all five were corrected and browser-tested in commit e240a8e; the issues are retained below as permanent regression criteria. The owner has not independently re-confirmed each corrected screenshot in this conversation. Do not silently drop a manual finding because an earlier test suite passed.

### B01 — Card sorting

The owner's latest explicit display order is spades (پیک), hearts (دل),
clubs (گشنیز), then diamonds (خشت), in the existing left-to-right hand
orientation. Preserve canonical ascending ranks within each suit. This is
presentation only and does not change game strength or legal moves.

**Observed:** Cards in the player's hand are not arranged in a sensible order by suit and rank.

**Expected:** Arrange the hand in clearly separated suit groups, with ranks in a consistent order within each group. Use the established rule engine's rank order (not a string or lexicographic sort). The display should remain stable when a card is played, when another turn begins and after reconnect. Sorting is UI presentation only: never alter authoritative card identifiers or game state, and never leak opponent cards.

**Acceptance:** A mixed hand appears consistently ordered by suit and rank; playing and reconnecting preserve correct ordering of remaining cards. Test all suits and ranks, including face cards and Ace.

### B02 — Square table and played-card attribution

**Observed:** All four played cards appear horizontally beside each other in the middle; the owner of each card is unclear.

**Expected:** The play area is square, with four player positions at its sides. From the local player's perspective, the local seat is at the bottom, teammate opposite at the top and opponents left and right. A played card must sit in the appropriate zone in front of the player who played it, near the center. This relationship remains unambiguous even before all four cards have been played. The player zone and any card animation must follow the seat-relative mapping rather than chronological arrival order. The layout must fit mobile and desktop without overlap or clipping.

**Acceptance:** With four distinct cards played in one trick, each is visibly tied to the correct player on every client's view. Verify positions after different turn orders, reconnect and responsive viewport changes. Capture desktop and mobile screenshots.

### B03 — Hakem indicator

**Observed:** The Hakem symbol is too small and difficult to recognize.

**Expected:** Show an actual prominent crown/clear ruler marker above the Hakem player's avatar. It should be obvious immediately, without relying on a tiny symbol or color alone. The icon must remain readable at mobile size, remain anchored to the correct avatar, and move when the authoritative Hakem changes.

**Acceptance:** All four perspectives identify the current Hakem correctly before and after a change and reconnect. Verify the icon visually on mobile and desktop. Do not confuse the in-game Hakem crown with the special Shahanshah profile reward.

### B04 — Teammate seating (highest priority)

**Observed:** Sometimes the player labelled as the teammate is seated to the right instead of facing the local player.

**Expected:** A player's teammate **always sits directly opposite** them. Both other seats belong to opponents. The agent must first determine whether the issue lies in the authoritative team assignment, the seat map, or client rotation/perspective mapping. Fix the underlying cause rather than hiding it by moving a label. All views must be consistent with the same team and game state.

**Acceptance:** Verify each of the four possible local-player perspectives, team grouping, seat rotation, selected Hakem, turn order, played-card attribution, reconnect, and the final team score. Include a test that would reproduce the original teammate-on-right bug. This is a correctness issue, not merely aesthetic.

### B05 — Scoreboard

**Observed:** The visual design of the scoreboard is unattractive and needs work.

**Expected:** Give the scoreboard a clear visual hierarchy that identifies the two teams, current match/round score and relevant trick progress. Make it compact and readable during gameplay, with a consistent visual relationship to seat and team assignment. Game state and final scores remain server-authoritative; the UI does not independently calculate settlement or results. The current MVP visual style can remain otherwise unchanged until the later design-system and art direction milestones.

**Acceptance:** Both team scores and their labels remain correct throughout play, on all seat perspectives, after reconnect and on small screens. Provide screenshots and regression evidence. The full art overhaul is separate; this issue still requires an improved, usable scoreboard now.

### B06 — Remove redundant seat subtitles (owner preview)

**Observed:** The visible line below each player name repeats teammate/opponent
and card count. The card fan already communicates the remaining count. The
teammate is always opposite the local player and the two side seats are opponents.

**Expected:** Remove the visible role/count subtitle. Keep player names,
face-down card fans, Hakem and active-turn markers, and existing reconnect
feedback. Preserve role and count for assistive technology using public
authoritative seat information. Do not change team assignment, seat rotation,
game rules or private-card projections.

**Acceptance:** On mobile and desktop, all four local perspectives show names
without the redundant line. Other players' fans reflect public card counts
without revealing card identities. Screen readers can identify seat role and
count. The teammate remains opposite, opponents stay on the sides, and Hakem,
turn and reconnect indicators remain correct. Verify after plays, rotation and
reconnect with four-client browser tests and refreshed screenshots.

### B07 — Standalone Hakem crown

**Observed:** The Hakem indicator includes a visible word and framed badge.

**Expected:** Show a clearly visible standalone gold crown directly above the
authoritative Hakem avatar. Remove the visible word, container, border and
extra decoration. Keep an accessible nonvisual Hakem label.

**Acceptance:** Verify the correct avatar in all four perspectives, on mobile
and desktop, after Hakem changes and reconnect. The crown must not overlap
cards, other players or the trump indicator.

### B08 — Fixed trump indicator

**Expected:** Show the authoritative selected trump suit as a clear symbol in
the physical upper-left corner of the table, including in RTL. Show a neutral
pending state before selection and an accessible description in both states.
Keep the indicator independent of player seats and the Hakem crown.

**Acceptance:** Verify fixed physical placement, selected suit and pending
state across all perspectives, rotation, reconnect and mobile/desktop.
Check that it does not obscure cards, seats or the crown.

### B09 — Remove the visible hand heading

**Expected:** Remove the redundant visible «کارت‌های شما» title above the local
hand and reclaim its vertical space. Retain the accessible hand label,
private card interaction, legal/illegal states and canonical card ordering.

**Acceptance:** On mobile and desktop the hand starts without a visible title,
remains named for assistive technology, and preserves selection, legal moves
and order after play and reconnect. No private card data is added to the wire.

### B10 — Remove redundant game titles

**Expected:** Remove the visible «میز حکام» and «بازی چهار نفره» headings
and reclaim their space. Preserve a nonvisual game-table heading, essential
connection and game-state feedback, and the result panel's meaningful content.

**Acceptance:** Verify mobile and desktop game views, including reconnect and
results. No redundant titles remain visible. Seat, trump, crown, hand and
private interaction behavior remain unchanged.

### B11 — Physical trick collections

The owner wants one compact face-down four-card packet per won trick, side by
side in separate team collection areas on the actual table. The packets should
be countable at a glance. Replace redundant textual trick totals while retaining
match scores, round context and accessible team counts. Derive counts from
authoritative current-hand state, never hidden identities. Animate collection
when a new trick is observed if motion is enabled. Reconnect restores the
counts and a new hand resets them. Verify all perspectives, multiple tricks,
mobile and desktop, with no overlap with cards, seats or trump.

The owner subsequently confirmed a compact Persian numeric count beside each
team label and its packets, including zero. It must match the authoritative
current-round count and the number of packets in each perspective.

### B12 — Active avatar countdown

Replace the detached visible seconds text with a circular progress arc around
the current active avatar, including the local player. Start green and move
toward red as the arc depletes against the approved 30-second server deadline.
Move it only when authoritative state advances, including timeout handling.
Restore from the deadline on reconnect, preserve accessible remaining time and
reduced motion, and avoid the crown. Verify all seats, expiry and reconnect.
The existing server timeout applies a legal fallback and consecutive-miss
forfeit policy; the client must never advance the turn itself.

### B13 — Quiet hand container

Remove all redundant visible descriptive or instructional text from the hand
container. Keep cards, rank/suit and legal/selected visual states, and essential
contextual actions. Preserve the accessible hand name and indispensable error
and control feedback through appropriate accessible channels. Verify desktop,
mobile, legal/illegal selection and reconnect without exposing private data.

### B14 — Compact table information

Remove the redundant large information panel after moving trump, countdown
and won-trick packets onto the table. Place a small waiting caption near the
active avatar, retain accessible status announcements, and keep match scores
and round context in a compact scoreboard. Verify responsive screenshots and
authoritative state changes without overlap.

### B15 — Measured connection indicator

Replace the visible connected text with a compact antique-gold signal icon.
The owner prefers an original, subtly crown-inspired vector with recognizable
signal arcs, provided it remains distinct from the Hakem crown. Use active
arc count for quality and show «سیگنال ضعیف» for sustained poor quality.
Distinguish initial measurement and disconnected/reconnecting states.

Engineering thresholds use game-room round-trip time, not physical Wi-Fi:
up to 180 ms four levels, up to 450 ms three, up to 1000 ms two, and above
1000 ms or a 4-second timeout one. Measure at connection and every 10 seconds
through the existing room ping. Require two consecutive matching samples to
change levels after initial healthy measurement. Announce quality accessibly.
Verify latency, lost responses, recovery, reconnect and mobile readability.

### B16 — Larger table and physical hand

Prioritize the square play area over redundant headers and boxes. Reserve the
center for current played cards; place won-trick packets at team edges.
Show the local hand as one overlapping row at readable card size, with every
rank and suit visible. Adapt spacing to width and count, with an optional
subtle arc. Raise focused or selected cards and support deliberate touch and
keyboard play. Verify all 13 cards on narrow mobile and desktop, varying counts,
RTL, legal and illegal interaction, and no private-hand exposure. Preserve
safe areas and avoid accidental touch plays.

### B17 — Correct the logo and simplify the lobby header

The owner rejected the first V01 SVG as substantially different from concept
01. The left-column reference has thick antique-gold outlines around two filled
midnight-navy tall cards tilted outward symmetrically, a small filled spade at
upper left and heart at upper right, and a bold solid three-point crown with a
fleur-like center connecting the cards at mid-height as the H crossbar. The
legs extend below it with open negative space. Use subtly rounded corners,
without a floating crown or extra decoration. Center one symbol horizontally
in the lobby header, without visible Latin or Persian words. Remove the greeting
and «باشگاه بازی» row. Preserve accessible branding. Compare desktop/mobile
against the owner reference before approving fidelity. The owner supplied
`docs/brand-reference/HOKKAM-logo-concepts.png` for direct comparison. The revised
SVG follows the left column, with final owner visual approval pending.

### B18 — Persistent lobby navigation

The owner approved five fixed bottom destinations in RTL order with خانه always
centered, flanked by دربار, تالار افتخارات, چاپارخانه and تنظیمات. Use icons
and short Persian labels, gold/navy active and focus states, and safe-area
padding without obscuring content. Keep gameplay immersive. Unimplemented
destinations are clearly disabled/upcoming until their approved milestones
provide real views. Darbar depends on P02, Honors on H01 and support on T01.
The foundation does not implement those features. Verify mobile/desktop,
keyboard focus, ordering and game visibility.

### B19 — Compact balances and wallet view

Directly below the centered logo, replace the oversized wallet card with two
compact fixed boxes for available and reserved coins from authoritative wallet
state. Either box opens the real wallet view, including existing daily reward
controls. Provide back/home navigation, touch affordance, accessible labels,
loading/error and large-balance handling. Do not add purchases, cash-out or
change economy semantics. Verify both entry points and reward reconciliation.

The owner later superseded the two-box landing layout. Show only the available
balance as a compact clickable header control. Reserved coins remain separate
in the wallet detail and authoritative accounting. Do not add them to available.
The final approved control is a pill with only the amount and a gold in-game
coin icon. Its accessible name identifies available coins. Place it physically
right below the centered logo, with the player's actual display name and safe
initials avatar physically left. Leave the middle open. The profile opens
Darbar. Do not show a progress bar before the future level milestone exists.

### B20 — Dedicated play entry views

The landing page has two primary entries. «بارگاه شاهان» opens automatic
public matchmaking with tier selection. «محفل خصوصی» opens invitation-only
creation and joining. Preserve return through Home. Label the first four public
tiers in ascending price order نوآیین، هماورد، سالار، شهریار, with prices visible.
The fifth retains its numeric label until the owner supplies a name. Do not
change configured public prices or payouts.

### B21 — History in Darbar and remove redundant player-count labels

Remove the standalone history/ranking button from the landing page. Keep R01
reachable through the minimal Darbar entry until the profile milestone ships.
Remove the redundant «۴ نفره» / «چهار نفره» mode subtitle in lobby and game
headers. Keep actual queue occupancy and player counts. Verify both navigation
and absence of the redundant labels in mobile and desktop previews.

### B22 — Compact scoreboard and signal placement

Remove the visible scoreboard title and round text. Keep both actual team
match scores and preserve round metadata for assistive technology. Place the
measured gold signal icon outside the scoreboard, physically above its left
edge in RTL and LTR, without a border or card. Keep the weak warning visible
and preserve safe-area spacing. Verify mobile and desktop.

### B23 — Legal card outline and backlight

The owner clarified that playable cards keep normal rank and suit colors.
Only cards legal in the authoritative current turn receive an antique-gold
outline and subtle backlight. Other cards have no glow and remain inactive,
with readable faces. Keep focus and selected states distinct, avoid distracting
animation and respect reduced motion. Follow-suit, trump selection, waiting,
reconnect and narrow overlapping hands must preserve this distinction. Use
accessible disabled semantics and retain clear rejection feedback.

### B24 — Single-screen primary views

The owner prioritizes a stable, non-scrolling landing lobby and active game on
standard phones where physically feasible. Use compact header and controls,
available-height table sizing, safe areas and persistent lobby navigation.
Never clip content, hide controls, prevent zoom or make text/cards unreadable.
Detail views, large accessibility text and very small screens may scroll.
Verify 360×740, 390×844, shorter phones and desktop with keyboard navigation.

Reserve the open center of the lobby header for a future subtle crown-like VIP
membership symbol. Show it only for verified entitled members after the VIP
milestone. Leave the space blank for everyone now. No subscription, entitlement
or level progress is implemented by this design slot.

### B25 — Logo as the daily claim control

When the existing 24-hour reward is eligible, illuminate the centered logo
with a restrained gold glow and make it an accessible claim button. Use the
existing idempotent server claim, with loading, success, error and refreshed
available balance. When unavailable or claimed, show the normal logo without
an action. Never grant automatically. Retain the existing amount and cooldown.
The wallet may show the countdown. Verify eligibility, double taps, retries,
lost responses, reconnect and reduced motion without adding a bulky lobby card.

## 3. Competition integrity and private tables

### D12 — Approved free private games

The owner explicitly approved private games as entirely casual, invitation-only
and free. People may invite anyone to their own table. No fee, reservation,
debit, payout, reward, competitive ranking or rank-sensitive achievement applies.
The rationale is that private games allow easy collusion. Public «بارگاه شاهان»
matchmaking retains automatic seating and the existing economy and ranking.
This supersedes earlier private-tier/funds requirements below. Preserve legacy
paid-private records and their original settlement semantics. Verify zero-balance
creation and joining, unchanged wallets through completion, forfeits, refund,
expiry and retries, private exclusion from ranking, and public behavior.
F01 owns the isolated server and persistence change before A01. No live migration
is authorized. The new result record is a non-economic game outcome, not a ledger
entry. See [F01](../harness/tasks/F01.md).

The owner rejected the earlier idea of permanent competitive teammates because two players sitting next to each other can communicate their cards and collude. The central product rule is that **only private tables (میز خصوصی) allow people to choose other players or their teammate**. Public/competitive tables use automatic matchmaking. Intentional partner selection, friend pairing or a bypass through APIs or joining controls is not permitted for those tables.

Private/friendly games are a separate context and must not affect competitive leaderboard ratings or rank-sensitive rewards/achievements. The actual eligibility of noncompetitive achievements must be explicitly defined rather than accidentally accepting private matches. Reduce repeated deliberate competitive pairing where practical and protect all hidden hands; potentially suspicious signals should be reviewed rather than treating a shared IP address or a repeated pair as conclusive proof of cheating. The server, not merely the UI, enforces table type, eligibility, pairing and card privacy. Test attempts to bypass these controls.

The previously proposed «هم‌پیمان» achievement (five wins with the same teammate) is specifically flagged for review because it may create an incentive for repeat pairing/collusion. Do not finalize this criterion for ranked games until a safe alternative is agreed with the owner. Do not create permanent teams or chosen teammates in ranked gameplay.

## 4. Admin panel

The owner requires a dedicated secure administrator panel, in addition to a functioning player-facing game. It should support management of players/users, games or rooms, relevant reports, and administration roles/permissions. Features must use the project's actual architecture and existing identity model. An administrator is not a privileged player client: all actions must be authenticated, authorized on the server and auditable.

### 4.1 Ban and Unban

The owner wants to be able to ban and unban individual players. An administrator should select the target player, enter a reason, and perform the action through an explicitly authorized operation. The system stores who performed the action, when, the target and reason; unbanning changes current eligibility but must not erase moderation history. Enforce the ban at the server's game/session and room boundaries; banned players must not be able to start or join a new game/room by bypassing the visual controls. Define handling of in-progress sessions according to the actual game rules, and test both active-ban and unban cases. Repeated or retried actions must be handled consistently, with permission checks and audit history. Do not apply test bans to real players.

### 4.2 Manual rewards

The owner wants the ability to grant rewards manually to a player. The administrator selects a player, supported reward type, amount and reason. The reward must be applied using the existing in-game economy with strict server-side input validation and specific authorization; quantity and supported types must be validated. Any balance/reward modification is atomic and idempotent, with durable history recording target, type, amount, responsible admin, reason and time. Retries should never grant twice, and failures should leave state and ledger consistent. Test unauthorized actions, invalid/negative amounts, duplicate requests, rollback and auditing.

Do not introduce cash-out, real-money gambling, betting, or new monetization features based on this requirement. The exact reward types and caps must follow the existing game economy and owner decisions. Development and verification must use synthetic players and local fixtures only.

### 4.3 چاپارخانه (Chaparkhaneh) — support ticketing

The owner explicitly selected **چاپارخانه** as the name of HOKKAM's player support area and then explicitly added a full ticketing system as a separate required development milestone. The name evokes the Iranian postal relay system and should be a memorable part of the game's identity. In the navigation, make the function obvious: for example «چاپارخانه | پشتیبانی»; do not make players guess the meaning of a thematic label. This is a real in-app support workflow, not only a cosmetic menu or an external contact link.

A player should be able to open a support request with a subject, category and clear description, see a list of their own requests, view the status and chronological conversation of each request, and read and reply to support responses as appropriate. Proposed UI labels are «ارسال درخواست»، «درخواست‌های من» and «پاسخ چاپار». Use the project's existing identity, notification and data models where practical. An initial explicit ticket state machine could be Open, Waiting for Support, Waiting for Player, Resolved and Closed; settle exact state names and reopening policy against the existing product and owner review. A closed or resolved ticket must not disappear. Avoid creating duplicate requests on retries or losing messages if connectivity is interrupted.

The admin panel includes a support queue where only staff with a designated support permission can view, classify, assign if relevant, respond to, and resolve tickets. Store ticket identity, owner, status, created/updated time, subject/category and messages, with actor identities and timestamps. Keep player-visible responses separate from any private staff notes if the latter are later supported. Both client and server must enforce that players can access only their own tickets; authorized staff may access only appropriate support records. Validate and sanitize message content, protect personal information, avoid exposing private game hands or sensitive details in unrelated contexts, and keep administrative replies/status transitions auditable. Do not send actual support messages to real players during testing.

Acceptance criteria: create a ticket, see it in the owner's list, receive a staff reply through the admin panel, reply or close according to the state machine, view history after resolution, and survive duplicate requests/reconnect without duplicate records or lost messages. Verify access restrictions (cross-player ticket IDs, unprivileged staff, direct API calls), state transition validation, safe input rendering, audit history, desktop/mobile RTL and notification behavior if implemented. Use synthetic local test users. Add this as its own milestone with clear dependencies on player identity and admin authorization; do not assume that the admin panel or support system is complete until verified.

## 5. Achievement system

Achievements are a separate required development milestone, not merely decorative static images. The owner approved the current 20-item initial catalogue and explicitly said that these are enough for now. Names should feel distinctive, Iranian, sometimes humorous, and connected to real gameplay events. The owner does not want indiscriminate use of Iranian monarch names because it dilutes their special meaning. Only Nader Shah and Bahram Gur are approved monarch-name achievements; Shahanshah is a special title.

The game server evaluates achievement eligibility from canonical completed gameplay and state transition events. Client notifications and UI do not grant achievements. Use stable machine identifiers independent of display names, idempotent unique award records, optional progress counters, unlock timestamps and rarity, and a gallery that visibly distinguishes locked/unlocked states. Do not leak hidden household/opponent cards to calculate or display progress. Clearly define whether an achievement is earned individually or by both members of a winning team and what modes are valid. Competitive achievements must not be farmable through private, abandoned, invalid, repeated or collusive games.

The initial conditions are listed in detail below. Unless otherwise explicitly described, counts are cumulative over eligible valid games; the game engine's actual rules and terminology for match, round/hand and trick must be verified. Do not conflate a trick with a hand, or a won hand with a won match. If a proposed condition conflicts with the established variant, flag it for the owner rather than silently rewriting the rules.

| ID | Display name | Unlock criterion |
|---|---|---|
| A01 | نخستین فتح | Win the first eligible completed match. |
| A02 | نوخاسته | Complete 10 valid matches. |
| A03 | میدان‌دیده | Complete 100 valid matches. |
| A04 | نام‌آور | Win 50 valid matches. |
| A05 | فرمانروا | Earn 10 victories while the player is Hakem, according to the existing rules. |
| A06 | هفت‌خوان | Achieve the first ordinary kot (کُت); a 7–0 hand only if consistent with actual rules. Count ordinary kot separately from Hakem kot. |
| A07 | لبهٔ تیغ | Win a close hand 7–6, if this outcome is valid in the chosen variant. |
| A08 | از گور برخاسته | Win a hand after trailing 0–4. This is the owner's renamed version of the previous «از خاکستر» idea. |
| A09 | سه‌گانه | Win 3 eligible matches consecutively. |
| A10 | هم‌پیمان | Originally five wins with the same teammate. **Needs revision because of the owner's anti-collusion decision.** Do not grant ranked progress on unsafe repeated pairing or implement until the replacement is agreed. |
| A11 | پیمان‌ساز | Win with five distinct teammates using eligible matchmaking. |
| A12 | بی‌امان | Achieve three ordinary kot. |
| A13 | فتح‌الفتوح | Achieve 15 valid حاکم‌کُت. Must use the authoritative Hakem kot event, not ordinary kot. This is a specific owner requirement; legendary rarity. |
| A14 | نادرشاه | Win **15 consecutive** eligible matches. This supersedes the earlier idea of 100 total wins. Use chronological authoritative results and reset after a valid loss; invalid/abandoned-game handling follows the explicit eligibility rules. This is a rare special monarch achievement. |
| A15 | شاهنشاه | Unlock all other required active achievements, excluding Shahanshah itself. Highest/Mythic achievement. The crown reward is described below. |
| A16 | بهرام گور — تاج میان دو شیر | Win a legitimate ranked match against two opponents both meaningfully higher ranked than both players of the winning team, using pre-match authoritative rankings. Use an explicit meaningful threshold based on the eventual ranking system; do not invent one. If ranking is not yet available, implement this criterion once the ranking milestone exists. A crown between two lions is the icon, inspired by the Shahnameh narrative of Bahram's accession. |
| A17 | شه‌بخش | The player plays the last decisive card whose consequence is that their teammate becomes Hakem of the next hand. Recognize the canonical transition, not merely the last player to act. The actor earns the achievement, not automatically the new Hakem. |
| A18 | کریم | Legally cut the Ace of Hearts (A♥) with a trump when hearts is not trump and the player may legally cut the lead suit. Award to the player who performs the actual play based on canonical trick events. Humorous optional badge description: «کریم، تو مسلمون نیستی؟». |
| A19 | مشت خالی | Win a trick with a non-trump numeric rank below 7: 2, 3, 4, 5 or 6. Ace is not a low numeric rank for this rule. Playing such a card alone is insufficient; it must actually win the trick. |
| A20 | بی‌تاج | A player's original full 13-card hand has no card of the selected trump suit and their team wins that same hand. Determine using the initial server-side hand, not after spending trumps during a game. Only qualifying player(s) earn it. |

### Shahanshah crown and achievements artwork

The owner explicitly wants a stylized **crown of Khosrow Parviz (Sasanian Khosrow II)** displayed beside or above the profile avatar only for players who have earned Shahanshah. The icon should have recognizable ancient Persian character instead of being a generic European crown. Use historical coin/relief references and original simplified art: Khosrow II's coin imagery shows characteristic wings, crescent and star. This is an exclusive persistent earned profile emblem, not something granted by setting a client flag or purchasing it. The proposed behavior is not to revoke a previously earned Shahanshah badge simply because new achievements are added; track the eligible catalogue version at unlock. Exclude the meta-achievement from its own prerequisites to avoid circular evaluation.

Historical reference: [British Museum, Khosrow II coin dated circa 626 CE](https://islamicworld.britishmuseum.org/collection/COC235218/). Bahram Gur narrative reference: [Encyclopaedia Iranica — Bahram V](https://www.iranicaonline.org/articles/bahram-the-name-of-six-sasanian-kings/bahram-v/). The two-lion crown motif is inspired by a literary story, not asserted as established historical fact.

Achievement tests need to cover single award, repeated events, streak reset, team/individual credit, invalid and abandoned games, mode eligibility, replay, concurrency/rollback, hidden cards, rank criteria, gallery persistence, and access to exclusive avatar rewards. Where prizes are used, reuse the existing in-game reward model, not a separate untracked grant.

### 5.1 دربار (Darbar) and تالار افتخارات (Hall of Honors)

The owner has chosen a distinctive name for the player profile: **دربار** (royal court). This is the player's personal profile and identity screen, not an administrator-only panel. It is the home for the player's avatar, display name, eligible statistics and visible profile honors. Use دربار consistently as the Persian-facing profile label while retaining stable internal route/type identifiers where appropriate. Respect profile privacy and never expose sensitive or hidden game information.

Within دربار, add an independent **تالار افتخارات** (Hall of Honors) section devoted to achievement display. This is a designed visual gallery, not a flat generic list of text. Show earned and locked achievements, clearly identified rarity, criteria, progress where relevant, and unlock dates. The player's collected achievements and progress are read from authoritative server data. The highest achievement, شاهنشاه, has a distinctive place of honor at the top of the hall when earned, with its Khosrow Parviz crown also shown by the profile avatar. Locked achievements must not display a crown as already earned; accessible descriptions and state labels supplement color. The hall uses the approved midnight navy/antique gold identity, with a visual design refined in the later art direction milestone. Keep the terms «دربار» and «تالار افتخارات» in UI copy, roadmap and design-system component documentation.

Acceptance: navigate to دربار, open تالار افتخارات, verify locked/unlocked badges and progress for the correct player, only show an earned Shahanshah crown if authorized, test empty/new and completed profiles, privacy, RTL, mobile/desktop rendering and available accessibility states. The admin panel remains a separate authorized interface.

## 6. Mode: معمای حکم (Hokkam Puzzle)

The owner approved a standalone tactical puzzle mode inspired by successful puzzle systems in card games. This mode is intended for short, meaningful play even when a player has only a couple of minutes available. Examples include choosing the best card, understanding when a cut is legal, setting up a kot, salvaging a nearly lost hand, and solving the correct sequence of plays over the last few tricks.

Create a progression from approachable to advanced puzzles. Each curated scenario begins with an explicit valid card distribution, turn and trump state consistent with what the player is intended to know. A puzzle must be solvable under the same canonical rules engine as normal HOKKAM. Deterministic grading and scenario definitions should accept equivalent correct solutions where appropriate; do not mark a valid alternative wrong simply because it differs from a single scripted solution. Clearly explain why a choice was correct/incorrect after the attempt and do not disclose hidden solutions or opponent cards unfairly before solving.

Provide a daily tactical puzzle and an archive/practice experience, if compatible with the existing product. Persist progress and puzzle completion; make practice replay safe and separate from competitive match ranking. Provide distinct puzzle stats; avoid implying achievements or rankings based on nonexistent data. Consider controlled admin puzzle curation if it fits the admin design. Test scenario validity and solvability, legal moves, grading, equivalent answers, repeat attempts/reset, save/recovery, response explanations, privacy and responsive UI.

Reference inspiration: [Hearthstone Puzzle Lab](https://hearthstone.blizzard.com/en-us/news/22013470/access-granted-to-the-puzzle-lab).

## 7. Mode: نبرد هم‌دست (Duplicate Deal Challenge)

The owner liked this idea specifically because people enjoy comparing their own performance to others, and approved it as a feature. It is **not** a game where two people at the same table hold duplicated cards. Instead, each participant plays at an independent table with one human and three bots. Compared participants receive equivalent legal setups: the same permutation of a normal 52-card deck, seat and starting game conditions; each individual table contains one copy of each card. Hampering or assisting any individual through hidden special deals would invalidate fair comparison.

Use the same bot policy/version and deterministic initial seed for comparable participants. Different human decisions may naturally lead to different subsequent bot responses; these are legitimate consequences of the moves under the same policy. Define the precise scoring algorithm transparently using the existing game/rank model. A player can compare performance relative to others on the same challenge, for example a percentile such as «با همین کارت‌ها بهتر از ۸۴٪ بازیکنان بازی کردی» when actual sufficient valid observations support it. Never fabricate a percentage or compare incompatible cohorts.

The proposed daily format is one official attempt per player, resumable to its original authoritative state, with a separate competition leaderboard. Prevent repeat official attempts, sharing of answers/hidden deals and boosting; use rotations or comparable cohorts if needed. Do not publish hidden cards, solutions or other participants' detailed records until the competition closes. After closure, provide an anonymized or appropriately consented replay of an exemplary performance if feasible. Practice and replay after closure should not modify official rankings. The mode has no fixed human teammates and does not require real-money entry, wagers or cash prizes.

Test identical/legal deal generation, deterministic bots under equivalent states, eligibility, scoring, recovery, duplicate attempts, privacy, anti-boosting, leaderboard correctness and insufficient-sample behavior. Keep the leaderboard separate from the competitive multiplayer rating and private-table results.

Reference inspiration: [Bridge Base Online challenges](https://news.bridgebase.com/what-are-challenges/) and [robot duplicate tournaments](https://news.bridgebase.com/bbo-robot-duplicate/). The separately brainstormed Conquest mode was not selected as a required feature; do not add it by default.

## 8. Collection — future backlog

The owner requested a collection feature, but explicitly said its detailed design should be decided later. Record it as a future milestone/deferred feature, not fully approved mechanics. Potential categories for later discussion are decorative card faces/backs, tables, frames, profile items or other cosmetic rewards. The actual item types, inventory rules, acquisition routes, rarity, rewards and economy integration are not yet specified. Do not introduce paid items, gambling, cash-out, randomized paid rewards or gameplay advantages based on this placeholder. Wait for further decisions before implementation.

## 9. Visual identity and logo

The owner says the current preview is visually unattractive, but it is enough to start and prove the gameplay. Do not waste the current functional milestones on an unrequested full redesign. Schedule a dedicated art direction and visual-polish milestone **after** the initial system is playable and after establishing its design system. At that stage the owner wants thoughtful illustration, a coherent game personality, and exploration of the cards, table, UI chrome, avatars/profile, achievement visuals and motion.

### 9.1 Approved logo direction

Three concepts were explored: (01) two cards forming an H with a crown, (02) a circular Persian coin-like seal, and (03) a Persian «حکم» wordmark. The owner ultimately chose **the original concept 01**, specifically the first column in the three-concept reference sheet, with two dark navy playing cards forming an H, a gold spade and heart, the **original simple golden crown** in the crossbar, and the word HOKKAM. A rounded-square navy app icon with a gold version of the mark is part of that direction. The variants replacing the crown with either Khosrow Parviz's winged Sasanian crown or an Achaemenid crenellated crown were explored but the owner preferred the original simple crown. This does not change the separate Khosrow Parviz crown reward for Shahanshah.

The original draft is saved as `HOKKAM-logo-concepts.png` in the owner's ChatGPT Library. The left column of that board and its corresponding app icon is the current reference. Do not substitute another design based on the older crown experiments. During the art phase produce standalone clean vector/raster assets and correct small-size app icon variants from the approved direction, and iterate on the final construction. The logo should be recognizable, clean and modern without leaning into a casino look.

### 9.2 Approved brand palette

Midnight navy (سرمه‌ای شب) and antique gold (طلایی کهنه) are the confirmed **primary brand identity**. Royal burgundy for the table and ivory cards are the liked complementary scheme. Keep surfaces and decorative accents restrained rather than glossy. Deep emerald/royal green and lapis were considered, not selected as the primary brand. Color decisions should preserve accessibility and readability during long play.

| Brand token | Color | Role |
|---|---|---|
| Brand Primary | #101F36 | Midnight navy, main identity/background |
| Brand Secondary | #C6A15B | Antique gold, logo, details, borders and crown |
| Brand Tertiary | #581D2E | Deep royal burgundy, table surface |
| Brand Neutral | #FBF3E4 | Warm ivory, card face/readable light foreground |

## 10. Design System (approved separate milestone)

The owner approved creating a standardized design system before the full visual redesign, not merely changing CSS hex codes per screen. Organize this as primitive tokens (raw color scales and values) → semantic tokens (meaning and use in a theme) → component tokens (roles/states used by the reusable component). Page-level code should consume semantic/component roles rather than arbitrary colors, sizes, or one-off hardcoded styles. A brand-primary color does not need to be the main action color: here the primary brand is navy, while the main button is gold to stand out on navy.

Publish a single authoritative token specification and component gallery in the existing frontend technology. Define accessible contrast, supported interaction states, responsive dimensions, spacing, typography, radii, icons, elevation and motion. The proposed starting semantic color tokens agreed in the discussion are:

| Semantic token | Hex |
|---|---|
| background | #101F36 |
| surface | #192C47 |
| surface-elevated | #233B58 |
| text-primary | #FBF3E4 |
| text-secondary | #B9C5D6 |
| border | #667A93 |
| action-primary | #C6A15B |
| on-action-primary | #101F36 |
| action-hover | #D6B777 |
| action-pressed | #B18B46 |
| success | #75D4A7 |
| warning | #F2C16D |
| error | #FF939C |
| info | #92BCEF |
| game-table | #581D2E |
| card-face | #FBF3E4 |

Use contrast testing on actual component backgrounds. The computed gold on navy contrast is approximately 6.8:1 and ivory on navy 14.98:1. Gold on ivory is only 2.2:1 and therefore must not be used for ordinary text. The proposed border token has approximately 3.2:1 contrast on surface but only 2.6:1 on elevated surface; adjust functional borders or focus indicators when required. WCAG AA targets 4.5:1 for ordinary text, 3:1 for large text and relevant non-text controls/graphics. Do not rely on color alone to indicate turn, error or another state; include text, shape or icon when needed. Re-check all actual states including hover/pressed/focus, disabled where applicable and mobile layout. Reference [W3C contrast minimum](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html) and [W3C non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast).

### 10.1 Typography

The owner approved **Estedad (استعداد)** as the primary Persian UI typeface for body copy, labels, buttons, numbers, player names, and ordinary game information. Its multiple weights and variable distribution allow consistent typography. **Lalezar (لاله‌زار)** is the secondary display family, reserved for selected dramatic headings such as victory/results and special achievements. Do not use it for lengthy instructions, dense stats or small control labels. Vazirmatn was evaluated as a readable alternative, not selected as the primary font.

Self-host verified licensed font assets in the actual project rather than relying on an external CDN or remote font request during gameplay. Retain appropriate license texts and notices. Use WOFF2 where appropriate, sensible fallback, Persian/RTL shaping and digit handling, tabular numeric presentation where supported, and verify loading and layout behavior on actual device types. Sources: [Estedad](https://github.com/aminabedi68/Estedad), [Lalezar](https://github.com/BornaIz/Lalezar), [Vazirmatn alternative](https://github.com/rastikerdar/vazirmatn).

### 10.2 Components and system behavior

Use a 4px spacing grid and consistent sizing/radius scale (for example 8px/16px spacing and 12px medium radius, refine according to the existing frontend and touch requirements). Define typography levels, icon sizing, focus styling and short motion transitions with reduced-motion support. Use a component gallery that demonstrates normal and edge states, in Persian/RTL, across mobile and desktop. The component system should include at least:

- Buttons (primary gold with navy text, secondary/outline, danger, ghost; hover, focus, active, disabled/loading).
- Inputs (default, focus, error, disabled), selection and confirmation controls.
- Player avatar/seat (normal, active turn, Hakem, disconnected), using visible markers and correct relative seat map.
- Playing card (normal, playable, selected, illegal/disabled, face-down). Hidden cards stay hidden by construction; selected/legal status should be clear.
- Square game table, central played-card slots per player, responsive seating and clear card ownership.
- Scoreboard with correct team mapping, scores and round/match progress.
- Achievement badge (locked, unlocked, progress, rarity, exclusive profile crown), without data leakage or unsupported rewards.
- Dialogs and toasts with consistent info, success, warning and error treatment.
- Profile, leaderboard, history and admin views using the same token and component foundations.

Each component should be driven by authoritative application state, have documented variants and test cases, and avoid duplicating styling in individual page modules. The design system should make later changes easy without compromising existing functional tests.

## 11. Open decisions and exclusions

The collection's content/acquisition details are deliberately deferred. Exact redesign artwork, typography sizing refinements, animation details and final vector asset preparation need visual review. The anti-collusion-safe replacement for A10 «هم‌پیمان» remains pending. The meaningful ranking gap for Bahram Gur must be defined once the actual ranking model is verified. Exact competitive versus noncompetitive achievement eligibility must be finalized. U02 corrections and R01 are reported complete and pushed; independent verification and real Telegram device testing remain outstanding. S01 and roadmap synchronization are next. Do not invent details, assume a successful push without checking, or mark unresolved scope as complete.

Other palace-themed labels were brainstormed but remain unapproved as of this writing: «آپادانا» for the main lobby, «خزانه» for collection/in-game assets, and «دیوان» for the admin panel. Only «دربار», «تالار افتخارات» and «چاپارخانه» have been explicitly selected so far. The owner explicitly chose to keep the settings label as the ordinary, clear «تنظیمات» for now; proposals such as «آیین دربار», «فرمان‌خانه» and «تدبیر» are not selected. Do not force historical labels onto every menu.

The owner expects this document to evolve rather than lose detail. For new feedback record the exact requested behavior, its reason, current versus expected behavior when it is a bug, and realistic acceptance criteria. Preserve all prior approved requirements unless the owner changes them. Implement one eligible stage at a time through the existing roadmap and verification harness.

## 12. Owner-approved implementation priority (2026-12-30)

This section supersedes earlier sequencing recommendations, not the detailed requirements or acceptance criteria elsewhere in this document. P01 is in progress; complete and verify the current milestone without starting a live deployment or migration. Immediately afterward, prioritize the visual foundation: the original selected concept 01 logo and app icon, typography (Estedad and Lalezar), midnight-navy and antique-gold brand palette, and reusable accessible Design System, including semantic tokens, component states and responsive RTL verification. This is a foundation for subsequent UI work, not an optional late-stage polish task.

The very next feature milestone after the Design System must be the secure Admin Panel, including role-based permission enforcement, player management, ban/unban with reason and auditable history, and authorized manual in-game rewards with atomic/idempotent ledger entries. Basic player profile (Darbar) and support ticketing (Chaparkhaneh) follow as core work, subject to confirmed dependencies and outstanding owner decisions.

The full Achievement system and Hall of Honors, background music, Hokkam Puzzle, and duplicate-deal challenge (Nabard-e Hamdast) belong to the very last/lowest priority group; they must not interrupt the core delivery or visual foundation and Admin Panel. All their existing detailed requirements remain preserved for later implementation. Collection remains deferred until its scope is decided. Update the actual harness roadmap to reflect this order after P01 and before selecting the next feature milestone.

### S01 evidence and P01 status

S01 completed: documentation sync d17bee7 and security review e54c093 pushed to origin/master. Reported checks: 12 harness, 49 unit, 29 integration, 9 browser E2E, four-client/history gameplay, build/lint/types passed; offline dependency audit reported zero findings. Real Telegram device tests, fresh online dependency audit, and production infrastructure checks remain pending. P01 has started; no deployment or live migration authorized.

### Deferred background music decision

Owner initially selected Civilization VI Persia Industrial (https://www.youtube.com/watch?v=uLj1zqDS-3M) and Civilization VII Persia Antiquity (https://www.youtube.com/watch?v=a0iph_JOf_4) as mood references, then specifically selected the Morgh-e Sahar / Civilization V Darius Peace Theme (https://www.youtube.com/watch?v=4cwOD8KvG-E). The owner will provide audio files. Do not fetch or reconstruct protected tracks; use only owner-provided authorized audio with appropriate game-use rights. The original demo has not been selected. When this late milestone is eligible, implement independent volume/mute, seamless supported looping and mobile/autoplay/reconnection behavior without interfering with gameplay; verify asset provenance and rights.
### Owner approval for V01 local development

On 2026-12-30 Mehdi explicitly answered Yes to starting the Design System
while production release remains blocked until Telegram Android/iOS smoke
tests and owner sign-off. V01 now depends on completed S01 and U02. P01
remains blocked with all release gates intact. This approval covers local
V01 work only and authorizes no deployment, live migration or external assets.

## Deferred product backlog — owner confirmation

These items are recorded for future planning only. They do not change the
current milestone order. V01, F01 and the secure admin panel remain first.
Each item needs a separate specification and owner approval of unresolved rules.

### VIP subscription

A future subscription may offer benefits. Pricing, entitlement duration,
benefits, renewal and cancellation remain undecided. No paid gameplay advantage
has been approved. Do not implement payments or grant entitlements now.
Reserve the open center of the lobby header for a subtle crown-like membership
symbol only after real VIP entitlement exists. Leave it blank today.

### Alliance and clan

Players may eventually form alliances or clans. The historical name is explicitly
undecided. Membership, roles, permissions, limits and competition mechanics
need owner decisions. Public matchmaking must remain automatic and prevent
chosen competitive partners or collusion opportunities.

### Player levels

A future level and progress bar should reflect real wins and earned points.
Formula, thresholds and labels remain open. Private casual games must not
inflate competitive progression. Use authoritative eligible results.

### Referrals

Each player may receive a unique referral code or link to share with friends.
Track attributable valid invitations and counts. Rewards for high counts are
a possibility, with criteria and amounts undecided. Define self-referral,
duplicate and abuse prevention before implementation. No live payouts are
authorized.

### Leaderboard periods and scoring

A future redesign may include daily, weekly and all-time standings. Fixed points
per win and other valid scoring factors remain for owner review. Achievements
never grant ranking points. Private games and refunds remain excluded.

### VIP leaderboard

A separate VIP-only leaderboard is a future possibility. Eligibility, periods
and scoring remain undecided. This is a leaderboard feature. No VIP achievement
feature has been approved.

### In-app Store and payment gateway

A future in-app Store and payment process were mentioned for planning only.
Products, provider, pricing, entitlement, compliance and payment flow remain
undecided. No payment, cash-out, real-money wagering or monetization is approved
for implementation now.
