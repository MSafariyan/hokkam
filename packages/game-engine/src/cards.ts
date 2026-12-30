export const SUITS = ["S", "H", "D", "C"] as const;
export const RANKS = [
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "T",
  "J",
  "Q",
  "K",
  "A",
] as const;
export type Suit = (typeof SUITS)[number];
export type Rank = (typeof RANKS)[number];
export type CardId = `${Rank}${Suit}`;
export type Seat = 0 | 1 | 2 | 3;
export type Four<T> = readonly [T, T, T, T];

export function isSuit(value: unknown): value is Suit {
  return typeof value === "string" && SUITS.some((suit) => suit === value);
}
export function isCardId(value: unknown): value is CardId {
  return (
    typeof value === "string" &&
    value.length === 2 &&
    RANKS.some((rank) => rank === value[0]) &&
    isSuit(value[1])
  );
}
export function isSeat(value: unknown): value is Seat {
  return value === 0 || value === 1 || value === 2 || value === 3;
}
export function nextSeat(seat: Seat): Seat {
  if (!isSeat(seat)) throw new RangeError("INVALID_SEAT");
  return ((seat + 1) % 4) as Seat;
}
export function cardSuit(card: CardId): Suit {
  if (!isCardId(card)) throw new RangeError("INVALID_CARD");
  return card[1] as Suit;
}
export function cardStrength(card: CardId): number {
  if (!isCardId(card)) throw new RangeError("INVALID_CARD");
  return RANKS.findIndex((rank) => rank === card[0]);
}
export function standardDeck(): readonly CardId[] {
  return SUITS.flatMap((suit) => RANKS.map((rank) => (rank + suit) as CardId));
}

// The caller supplies a uniform integer in [0, exclusiveUpperBound).
export type RandomBelow = (exclusiveUpperBound: number) => number;
export function shuffleDeck(randomBelow: RandomBelow): readonly CardId[] {
  const deck = [...standardDeck()];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    if (!Number.isInteger(j) || j < 0 || j > i)
      throw new RangeError("INVALID_RANDOM");
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}
