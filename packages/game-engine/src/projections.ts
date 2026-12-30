import { cardSuit, type Seat } from "./cards.js";
import type { MatchState } from "./match.js";
import { legalCards } from "./trick.js";

// Explicit allowlists keep private engine state out of the wire representation.
export function projectPublic(state: MatchState) {
  const publicTrick = (trick: MatchState["trick"]) =>
    trick.map(({ seat, card }) => ({ seat, card }));
  const last = state.completedTricks.at(-1);
  return {
    matchId: state.matchId,
    ruleset: state.ruleset,
    version: state.version,
    phase: state.phase,
    handIndex: state.handIndex,
    seats: state.players.map((player, seat) => ({
      seat: seat as Seat,
      displayName: player.displayName,
      avatar: player.avatar,
      cardCount: state.hands[seat]!.length,
    })),
    hakem: state.hakem,
    leader: state.leader,
    activeSeat: state.activeSeat,
    trump: state.trump,
    deadlineAtMs: state.deadlineAtMs,
    matchPoints: [...state.matchPoints],
    handTricks: [...state.handTricks],
    trick: publicTrick(state.trick),
    lastTrick: last ? publicTrick(last) : [],
    winnerTeam: state.winnerTeam,
    settlement:
      state.phase === "MATCH_COMPLETED"
        ? ("PENDING" as const)
        : ("NOT_STARTED" as const),
  };
}

// playerId must come from the authenticated session, never a client seat claim.
export function projectPrivate(state: MatchState, playerId: string) {
  const index = state.players.findIndex(
    (player) => player.playerId === playerId,
  );
  if (index < 0) return null;
  const seat = index as Seat;
  const ownCards = [...state.hands[seat]];
  const canPlay = state.phase === "PLAYING_TRICK" && state.activeSeat === seat;
  const lead = state.trick[0] ? cardSuit(state.trick[0].card) : null;
  return {
    matchId: state.matchId,
    version: state.version,
    seat,
    ownCards,
    legalCardIds: canPlay ? [...legalCards(ownCards, lead)] : [],
    canSelectTrump: state.phase === "SELECTING_TRUMP" && state.hakem === seat,
  };
}
