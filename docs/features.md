# Feature specifications

The normative detail and owner status are in
[PRODUCT-DECISIONS](PRODUCT-DECISIONS.md). This index connects each feature
to the roadmap and preserves the original criteria and unresolved decisions.

## ADM01 — Administration

See sections 4, 4.1 and 4.2. Provide separate server-authorized roles,
player and room management, reports, audited ban/unban with reasons and
manual in-game rewards. Enforce bans at session and room boundaries.
Test denied access, active bans, unban, duplicate actions, invalid rewards,
rollback and immutable audit records. Define permissions, in-progress ban
handling and reward types/caps with the owner before implementing them.

## SUP01 — چاپارخانه | پشتیبانی

See section 4.3. Players create subject/category/description tickets, list
only their own requests, read chronological messages and reply. Authorized
staff manage the queue, classify, respond and resolve. Preserve closed
history, audit transitions, validate safe text and deduplicate retries.
Test cross-player and unprivileged access, reconnect, RTL and notifications
where implemented. State names and reopening policy await review.

## PROF01 — دربار

See section 5.1. Show the player's avatar, name, eligible statistics and
earned honors. Link the independent تالار افتخارات gallery. Respect
privacy and show the exclusive profile crown only after a server award.
Test empty and populated profiles on mobile and desktop.

## ACH01 — Achievements and Hall of Honors

Section 5 contains the complete A01–A20 catalogue and artwork references.
Use stable IDs, canonical events, unique awards, progress, unlock dates,
rarity and locked/earned states. Test individual and team credit, streak
reset, invalid and abandoned games, private-mode exclusion, replay,
concurrency, rollback and hidden-card privacy. A10 is deferred for a safe
replacement. A16 needs a meaningful pre-match ranking threshold. Exact
competitive/noncompetitive eligibility remains an owner decision.
Shahanshah uses the Khosrow Parviz crown and a versioned prerequisite
catalogue, excluding itself. It is separate from the table's Hakem badge.


## PZ01 — معمای حکم

See section 6. Provide valid tactical scenarios, deterministic grading
including equivalent solutions, explanations and a daily puzzle plus
archive/practice where compatible. Persist progress; replay does not affect
competitive standings. Test legality, solvability, resets, recovery and privacy.

## DD01 — نبرد هم‌دست

See section 7. Independent one-human/three-bot tables share a legal deck,
starting seat and bot policy version. Resume one official attempt per day.
Use transparent scoring and sufficient comparable observations for percentile
claims. Keep rankings separate, protect deals until closure and make
post-closure practice/replay non-ranking. Test determinism and anti-boosting.

## COL01 — Collection

See section 8. Deferred placeholder. Item types, acquisition, rarity and
economy integration need owner decisions. No paid randomness, advantages or
monetization are approved.

## ART01 — Visual identity

See section 9 and [design system](design-system.md). Preserve the original
simple-crown H made of two navy cards with gold spade/heart and HOKKAM
wordmark, including the rounded-square app icon. Source reference is the
owner's HOKKAM-logo-concepts.png, left column. Produce reviewed original
vector and raster assets. The separate Shahanshah crown remains Khosrow II.

## Competition integrity

See section 3. Only private tables may support player or teammate selection.
Public matchmaking is automatic and rejects client-selected partners.
Private results cannot affect competitive ranks or rank-sensitive awards.
Review suspicious pairing signals without treating shared IP or repetition
as proof. A10 remains unresolved.

## Initial achievement catalogue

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
