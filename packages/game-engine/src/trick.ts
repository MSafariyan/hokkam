import {
  cardStrength,
  cardSuit,
  isCardId,
  isSeat,
  isSuit,
  nextSeat,
  type CardId,
  type Seat,
  type Suit,
} from "./cards.js";

export type Play = { readonly seat: Seat; readonly card: CardId };

function validHand(hand: readonly CardId[]) {
  return (
    hand.every(isCardId) &&
    new Set(hand).size === hand.length &&
    hand.length <= 13
  );
}
export function legalCards(
  hand: readonly CardId[],
  lead: Suit | null,
): readonly CardId[] {
  if (!validHand(hand) || (lead !== null && !isSuit(lead)))
    throw new RangeError("INVALID_HAND");
  if (lead === null) return [...hand];
  const following = hand.filter((card) => cardSuit(card) === lead);
  return following.length ? following : [...hand];
}

// Rejected actions leave the input hand untouched.
export function tryPlayCard(
  hand: readonly CardId[],
  card: unknown,
  lead: Suit | null,
):
  | { ok: true; hand: readonly CardId[]; card: CardId }
  | {
      ok: false;
      code: "INVALID_HAND" | "CARD_NOT_OWNED" | "MUST_FOLLOW_SUIT";
    } {
  if (!validHand(hand) || (lead !== null && !isSuit(lead)))
    return { ok: false, code: "INVALID_HAND" };
  if (!isCardId(card) || !hand.includes(card))
    return { ok: false, code: "CARD_NOT_OWNED" };
  if (!legalCards(hand, lead).includes(card))
    return { ok: false, code: "MUST_FOLLOW_SUIT" };
  return { ok: true, card, hand: hand.filter((value) => value !== card) };
}

export function resolveTrick(
  plays: readonly Play[],
  lead: Suit,
  trump: Suit,
): Seat {
  if (plays.length !== 4 || !isSuit(lead) || !isSuit(trump))
    throw new RangeError("INVALID_TRICK");
  const first = plays[0];
  if (
    !first ||
    !isSeat(first.seat) ||
    !isCardId(first.card) ||
    cardSuit(first.card) !== lead
  )
    throw new RangeError("INVALID_TRICK");
  let winner = first;
  let expected = first.seat;
  const seen = new Set<CardId>();
  const weight = (card: CardId) => {
    const suit = cardSuit(card);
    return (suit === trump ? 26 : suit === lead ? 13 : 0) + cardStrength(card);
  };
  for (const play of plays) {
    if (
      !isSeat(play.seat) ||
      play.seat !== expected ||
      !isCardId(play.card) ||
      seen.has(play.card)
    )
      throw new RangeError("INVALID_TRICK");
    seen.add(play.card);
    if (weight(play.card) > weight(winner.card)) winner = play;
    expected = nextSeat(expected);
  }
  return winner.seat;
}
