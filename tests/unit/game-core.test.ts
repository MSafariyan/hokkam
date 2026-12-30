import { expect, test } from "vitest";
import policy from "../../config/policies.json" with { type: "json" };
import {
  CLASSIC_V1,
  SUITS,
  standardDeck,
  shuffleDeck,
  selectHakem,
  initialDeal,
  completeDeal,
  scoreHand,
  legalCards,
  tryPlayCard,
  resolveTrick,
  cardSuit,
  cardStrength,
  isCardId,
  nextSeat,
  type CardId,
  type Seat,
  type Play,
  type Suit,
} from "../../packages/game-engine/src/index.js";

function seeded(seed: number) {
  let state = seed >>> 0;
  return (upper: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * upper);
  };
}

test("classic rules match the approved policy and all 52 cards are unique", () => {
  const { decision, ...rules } = policy.game;
  expect(decision).toBe("D02");
  expect(CLASSIC_V1).toEqual(rules);
  const deck = standardDeck();
  expect(deck).toHaveLength(52);
  expect(new Set(deck).size).toBe(52);
  expect(deck.every(isCardId)).toBe(true);
  expect(shuffleDeck(seeded(5))).toEqual(shuffleDeck(seeded(5)));
  expect(() => shuffleDeck(() => 100)).toThrow("INVALID_RANDOM");
  expect(cardStrength("AS")).toBeGreaterThan(cardStrength("KS"));
  expect(isCardId("1S")).toBe(false);
});

test("five-card opening and thirteen-card completion preserve the deck", () => {
  for (const hakem of [0, 1, 2, 3] as const) {
    const start = initialDeal(hakem, seeded(123));
    expect(start.hands.map((h) => h.length)).toEqual(
      [0, 1, 2, 3].map((s) => (s === hakem ? 5 : 0)),
    );
    expect(start.stock).toHaveLength(47);
    const hands = completeDeal(start);
    expect(hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(hands.flat()).size).toBe(52);
    expect(start.stock).toHaveLength(47);
    expect(() =>
      completeDeal({ ...start, stock: start.stock.slice(1) }),
    ).toThrow("INVALID_DEAL");
    expect(() =>
      completeDeal({
        ...start,
        stock: [...start.stock.slice(1), start.hands[hakem][0]!],
      }),
    ).toThrow("INVALID_DEAL");
  }
});

test("deal batches begin in the approved seat order", () => {
  const start = initialDeal(2, seeded(42));
  const hands = completeDeal(start);
  expect(hands[2].slice(0, 5)).toEqual(start.hands[2]);
  expect(hands[3].slice(0, 5)).toEqual(start.stock.slice(0, 5));
  expect(hands[0].slice(0, 5)).toEqual(start.stock.slice(5, 10));
  expect(hands[1].slice(0, 5)).toEqual(start.stock.slice(10, 15));
  expect(hands[2].slice(5, 9)).toEqual(start.stock.slice(15, 19));
  expect(hands[2].slice(9, 13)).toEqual(start.stock.slice(31, 35));
});

test("follow suit, void discard and illegal actions never mutate input", () => {
  const hand: readonly CardId[] = ["AS", "2S", "KH"];
  expect(legalCards(hand, null)).toEqual(hand);
  expect(legalCards(hand, "S")).toEqual(["AS", "2S"]);
  expect(legalCards(hand, "D")).toEqual(hand);
  expect(tryPlayCard(hand, "KH", "S")).toEqual({
    ok: false,
    code: "MUST_FOLLOW_SUIT",
  });
  expect(tryPlayCard(hand, "AC", null)).toEqual({
    ok: false,
    code: "CARD_NOT_OWNED",
  });
  expect(tryPlayCard(hand, "KH", "D")).toEqual({
    ok: true,
    card: "KH",
    hand: ["AS", "2S"],
  });
  expect(hand).toEqual(["AS", "2S", "KH"]);
  expect(tryPlayCard(["AS", "AS"], "AS", null)).toEqual({
    ok: false,
    code: "INVALID_HAND",
  });
  expect(() => legalCards(["AS", "AS"], null)).toThrow("INVALID_HAND");
});

test("trump beats led suit, ace high, off-suit cannot win", () => {
  const plays: Play[] = [
    { seat: 2, card: "KS" },
    { seat: 3, card: "AS" },
    { seat: 0, card: "2H" },
    { seat: 1, card: "AC" },
  ];
  expect(resolveTrick(plays, "S", "H")).toBe(0);
  expect(resolveTrick(plays, "S", "D")).toBe(3);
  expect(() => resolveTrick(plays.slice(1), "S", "H")).toThrow("INVALID_TRICK");
  expect(() => resolveTrick(plays, "H", "S")).toThrow("INVALID_TRICK");
  expect(() =>
    resolveTrick([...plays.slice(0, 3), { seat: 1, card: "AS" }], "S", "H"),
  ).toThrow("INVALID_TRICK");
  expect(() =>
    resolveTrick([...plays.slice(0, 3), { seat: 2, card: "AC" }], "S", "H"),
  ).toThrow("INVALID_TRICK");
});

test("hand scoring handles kot, hakem-kot and normal wins", () => {
  expect(scoreHand(7, 0)).toEqual({ winner: "hakem", points: 2 });
  expect(scoreHand(0, 7)).toEqual({ winner: "opponents", points: 3 });
  expect(scoreHand(7, 6)).toEqual({ winner: "hakem", points: 1 });
  expect(scoreHand(6, 7)).toEqual({ winner: "opponents", points: 1 });
  expect(() => scoreHand(6, 6)).toThrow("HAND_NOT_COMPLETE");
  expect(() => scoreHand(7, 7)).toThrow("INVALID_SCORE");
});

test("1000 seeded matches terminate with conserved cards and valid scores", () => {
  for (let seed = 0; seed < 1000; seed++) {
    const random = seeded(seed);
    let hakem = selectHakem(random);
    const points: [number, number] = [0, 0];
    let handsPlayed = 0;
    while (Math.max(...points) < CLASSIC_V1.matchTarget) {
      if (++handsPlayed > 13) throw new Error("Match failed to terminate");
      const opening = initialDeal(hakem, random);
      const hands = completeDeal(opening).map((hand) => [...hand]);
      const trump: Suit = SUITS[random(4)]!;
      const tricks: [number, number] = [0, 0];
      const played = new Set<CardId>();
      let leader: Seat = hakem;
      while (Math.max(...tricks) < CLASSIC_V1.tricksToWin) {
        const trick: Play[] = [];
        let seat = leader;
        let lead: Suit | null = null;
        for (let i = 0; i < 4; i++, seat = nextSeat(seat)) {
          const legal = legalCards(hands[seat]!, lead);
          const card = legal[random(legal.length)]!;
          const result = tryPlayCard(hands[seat]!, card, lead);
          if (!result.ok || played.has(card))
            throw new Error("Illegal or repeated card");
          hands[seat] = [...result.hand];
          played.add(card);
          trick.push({ seat, card });
          lead ??= cardSuit(card);
        }
        leader = resolveTrick(trick, lead!, trump);
        const team = leader % 2 === hakem % 2 ? 0 : 1;
        tricks[team]++;
      }
      const remaining = hands.flat();
      if (
        new Set([...remaining, ...played]).size !== 52 ||
        remaining.length + played.size !== 52
      )
        throw new Error("Card conservation failed");
      const score = scoreHand(...tricks);
      const winner = score.winner === "hakem" ? hakem % 2 : 1 - (hakem % 2);
      if (winner === 0) points[0] += score.points;
      else points[1] += score.points;
      if (score.winner === "opponents") hakem = nextSeat(hakem);
    }
    if (Math.max(...points) < 7) throw new Error("Invalid terminal score");
  }
}, 120000);
