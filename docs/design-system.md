# Design system

DS01 is a separate milestone. The authoritative visual direction and
references are in [PRODUCT-DECISIONS sections 9–10](PRODUCT-DECISIONS.md).

## Tokens

| Brand role | Value |
|---|---|
| Midnight navy | #101F36 |
| Antique gold | #C6A15B |
| Royal burgundy table | #581D2E |
| Ivory cards | #FBF3E4 |

| Semantic role | Value |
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

Map primitives to semantic roles and then component tokens. Page code
consumes roles. Test actual backgrounds for WCAG AA 4.5:1 ordinary text,
3:1 large text and relevant non-text controls. Gold on ivory is unsuitable
for ordinary text. Strengthen borders and focus indicators where needed.

## Typography and components

Self-host licensed Estedad for Persian body, labels and numbers. Reserve
Lalezar for selected dramatic headings. Keep licenses, RTL shaping,
fallbacks and device checks. Vazirmatn is an alternative considered earlier.

Use a 4px spacing grid, consistent radii and reduced-motion support.
The RTL component gallery covers buttons, inputs, avatars and seat states,
cards and legal moves, square table and card attribution, scoreboard,
achievement states and exclusive crown, dialogs, toasts, profile, history,
leaderboard and admin views. Include focus, hover, pressed, disabled,
loading and error states. Supplement colors with text and shapes.

DS01 acceptance includes contrast, keyboard focus, responsive gallery and
licensed font loading. ART01 follows DS01 and requires visual owner review.
The existing MVP styling remains until these milestones are implemented.
