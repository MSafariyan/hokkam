# Design system

V01 implements the local DS01 foundation. The authoritative visual direction and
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

## Implementation

The runtime tokens live in `apps/mini-app/src/tokens.css`. Primitive colors,
spacing and radii feed semantic roles and component roles for buttons,
panels, fields, cards, scores and seats. The light theme overrides semantic
roles. The existing lobby, history, results and game use these shared styles.
The standalone RTL gallery is available locally at `/design-system.html` and
is included in the build. It demonstrates controls, focus, disabled/loading
and error states, dialogs, status badges, cards, seating, scores and visual
placeholders for future features. Placeholder examples do not grant access or
implement those features.

Original SVGs are in `apps/mini-app/public/brand/`. The mark and rounded-square
icon follow the approved two-card H, spade, heart and simple gold crown
description. The owner supplied the concept board in
`docs/brand-reference/HOKKAM-logo-concepts.png`. Final owner visual review remains open.

Estedad and Lalezar font files and their license texts are absent from the
repository. The CSS names the approved families with system fallbacks. No
remote font requests or unverified font files are included. Once the owner
provides authorized assets, retain the licenses, add local `@font-face`
definitions and verify Persian shaping, weights and device rendering.

V01 acceptance includes contrast, keyboard focus, responsive gallery and
licensed font loading. ART01/V02 covers subsequent full visual art direction.

### Table and lobby refinements

The owner decisions in [B06–B19](PRODUCT-DECISIONS.md) govern the current
presentation. Keep the center clear for current plays, place separate
face-down four-card packets at team edges, and show the active deadline as a
ring around its avatar. The server supplies counts, trump, turns and deadlines.
The local hand is a single overlapping, keyboard-operable row. Respect reduced
motion. A measured game-room signal icon communicates connection quality.

Center the single logo mark in the lobby header. The compact available-balance
button opens the wallet view, which also shows reserved coins. The safe-area-aware bottom navigation keeps Home centered
and reserves the other destinations until their dependent milestones ship.
Gameplay hides the navigation. The owner rejected the first logo rendering.
The revised SVG follows the detailed description, with direct comparison still
pending final owner visual approval against the supplied concept board.
