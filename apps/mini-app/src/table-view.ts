import type { GameSeat } from "@hokkam/contracts";

// Engine seats advance counterclockwise and partners share parity.
export function seatPosition(seat: GameSeat, viewer: GameSeat) {
  return (["bottom", "right", "top", "left"] as const)[
    (seat - viewer + 4) % 4
  ]!;
}
export function sameTeam(a: GameSeat, b: GameSeat) {
  return a % 2 === b % 2;
}
export function orderedHand(cards: readonly string[]) {
  const suits = "SHCD",
    ranks = "23456789TJQKA";
  return [...cards].sort(
    (a, b) =>
      suits.indexOf(a[1]!) - suits.indexOf(b[1]!) ||
      ranks.indexOf(a[0]!) - ranks.indexOf(b[0]!),
  );
}
