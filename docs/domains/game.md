# Hokm game engine
Status: classic four-player ruleset v1 approved under D02. No UI/DB/time/network access from engine. Distinguish match (series for pot), hand (up to 13 tricks, ends at 7), trick (4 plays). Seats 0..3 ordered counterclockwise, team = seat parity, partners opposite. 52 unique cards, suits S/H/D/C; ranks 2..A, A high, no jokers. Stable card IDs e.g. AS, TH.

## Approved ruleset v1
First Hakem selected by revealing a shuffled selection deck in seat order until first ace; independently reshuffle for play. Deal 5 to Hakem, choose trump, then deal remaining players 5 and all 4+4 in sequence beginning at Hakem. Hakem leads first trick; subsequent trick winner leads. Follow led suit if possible; if void any card (no forced trump). Highest trump wins if any, else highest led suit; off-suit nontrump never wins. Four cards per trick. End hand immediately when a team reaches seven tricks. Score normal +1; sweep by Hakem team +2 (kot), opposing sweep +3 (hakem-kot). First team reaching >=7 match points wins; no need to finish remaining hands. If Hakem team won, same Hakem; else next seat in play order becomes Hakem. No optional redeal, signaling, spectator or alternate variant in v1. D02 approved selection, deal and scoring behavior.

## State machine
WAITING (lobby owns) → STARTING (reservation commitment) → SELECTING_HAKEM → INITIAL_DEAL → SELECTING_TRUMP → DEALING_REST → PLAYING_TRICK → TRICK_COMPLETED → PLAYING_TRICK or HAND_COMPLETED → INITIAL_DEAL (new hand) or MATCH_COMPLETED → SETTLEMENT_PENDING (if async) → SETTLED. Cancellation only via application policy; engine cannot mint/refund coins. Internal transient transitions may occur atomically, with events emitted in order. Never accept a command in illegal phase. Match terminal state immutable.

## Interfaces (design, not code)
`applyCommand(state, command, context) -> {state, events} | DomainError`; `legalMoves(state, seat)`; `projectPublic(state)`; `projectPrivate(state, seat)`; `createMatch(input, rng)`; `resolveTrick(cards, leadSuit, trump)`.
Commands: SELECT_TRUMP (Hakem only), PLAY_CARD (active seat, owned card, follows suit), internal deadline action (policy D03). State: matchId, rulesetVersion, version, seats, hakem, trump, leader, activeSeat, phase, handIndex, matchPoints, handTricks, currentTrick, hands/deck/discard (private). Version increments once per accepted externally visible command; rejected commands leave state unchanged. Idempotency at application boundary. RNG injected; unbiased crypto Fisher-Yates adapter in production, deterministic seeded fixture only in tests. No seed publication while active. Public projection contains card counts, played cards, turn/deadline, scores, never hidden cards. Private projection contains only authorized player's own hand/legal actions.

## Invariants and acceptance
Every physical card belongs to exactly one zone in a hand (including unplayed deck, completed tricks and discarded cards); card conservation and unique IDs. Initial deal 5 then 13 each. Four distinct seats, parity teams. Follow suit; trump beats led; ace high; off-suit ignored. Wrong player/card/phase/stale version rejected without mutation. 7–0 sweep scoring, 7–6 normal, >=7 match finish, Hakem rotation, no actions after terminal. Replay same initial seed/commands gives identical state. Property tests generate legal and invalid moves; simulate >=1000 seeded matches, assert termination/card conservation/no leakage. Seed failures reproducible. D03-approved timeout/forfeit behavior belongs to application orchestration.

## G01 implementation

The pure package exposes versioned classic rules, a uniform-integer RNG
interface, Fisher–Yates shuffle, Hakem selection, staged deal, legal card
selection, trick resolution and hand scoring. The caller supplies randomness.
The server must provide a cryptographically secure unbiased adapter for live
matches. G02 owns the match state machine and public/private projections.

## G02 implementation

The engine advances SELECTING_TRUMP and PLAYING_TRICK atomically, and ends
in MATCH_COMPLETED. Each accepted command increments the version once.
The caller supplies server time, turn duration and uniform randomness.
Deadline enforcement and settlement belong to the application layer.

Use projectPublic for the explicit public allowlist and projectPrivate with
the authenticated player ID for the seat-only view. Never serialize MatchState
or the full command result to a client. The terminal projection reports
settlement pending until the application supplies a ledger-confirmed status.
The application must persist the resulting state and secure any randomness
used for the next hand before acknowledging the command.
