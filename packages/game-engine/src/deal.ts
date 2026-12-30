import {
  isCardId,
  isSeat,
  nextSeat,
  shuffleDeck,
  type CardId,
  type Four,
  type RandomBelow,
  type Seat,
} from "./cards.js";
import { CLASSIC_V1 as rules } from "./rules.js";

export function selectHakem(randomBelow: RandomBelow): Seat {
  const selection = shuffleDeck(randomBelow);
  const index = selection.findIndex((card) => card[0] === "A");
  return (index % 4) as Seat;
}

export type InitialDeal = {
  readonly hakem: Seat;
  readonly hands: Four<readonly CardId[]>;
  readonly stock: readonly CardId[];
};

export function initialDeal(
  hakem: Seat,
  randomBelow: RandomBelow,
): InitialDeal {
  if (!isSeat(hakem)) throw new RangeError("INVALID_SEAT");
  const deck = shuffleDeck(randomBelow);
  const hands: [CardId[], CardId[], CardId[], CardId[]] = [[], [], [], []];
  hands[hakem] = deck.slice(0, rules.initialDeal);
  return { hakem, hands, stock: deck.slice(rules.initialDeal) };
}

export function completeDeal(initial: InitialDeal): Four<readonly CardId[]> {
  if (
    !isSeat(initial.hakem) ||
    initial.hands.length !== 4 ||
    initial.stock.length !== 52 - rules.initialDeal ||
    initial.hands.some(
      (hand, seat) =>
        hand.length !== (seat === initial.hakem ? rules.initialDeal : 0),
    )
  )
    throw new RangeError("INVALID_DEAL");
  const all = [...initial.hands.flat(), ...initial.stock];
  if (all.some((card) => !isCardId(card)) || new Set(all).size !== 52)
    throw new RangeError("INVALID_DEAL");
  const hands: [CardId[], CardId[], CardId[], CardId[]] = [
    [...initial.hands[0]],
    [...initial.hands[1]],
    [...initial.hands[2]],
    [...initial.hands[3]],
  ];
  let cursor = 0;
  function give(seat: Seat, count: number) {
    hands[seat].push(...initial.stock.slice(cursor, cursor + count));
    cursor += count;
  }
  let seat = nextSeat(initial.hakem);
  for (let i = 0; i < 3; i++, seat = nextSeat(seat))
    give(seat, rules.initialDeal);
  for (const count of rules.remainingDealBatches) {
    seat = initial.hakem;
    for (let i = 0; i < 4; i++, seat = nextSeat(seat)) give(seat, count);
  }
  return hands;
}

export function scoreHand(hakemTricks: number, opposingTricks: number) {
  if (
    !Number.isInteger(hakemTricks) ||
    !Number.isInteger(opposingTricks) ||
    hakemTricks < 0 ||
    opposingTricks < 0 ||
    hakemTricks + opposingTricks > 13
  )
    throw new RangeError("INVALID_SCORE");
  // Validate terminal hand scores, including the early end at seven tricks.
  if (hakemTricks === rules.tricksToWin && opposingTricks < rules.tricksToWin)
    return {
      winner: "hakem" as const,
      points:
        opposingTricks === 0 ? rules.hakemSweepPoints : rules.normalPoints,
    };
  if (opposingTricks === rules.tricksToWin && hakemTricks < rules.tricksToWin)
    return {
      winner: "opponents" as const,
      points:
        hakemTricks === 0 ? rules.opponentSweepPoints : rules.normalPoints,
    };
  throw new RangeError("HAND_NOT_COMPLETE");
}
