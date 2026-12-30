import { expect, test } from "vitest";
import {
  applyCommand,
  assertCardConservation,
  createMatch,
  legalCards,
  cardSuit,
  projectPublic,
  projectPrivate,
  SUITS,
  standardDeck,
  type Four,
  type Player,
  type MatchContext,
  type MatchState,
  type Seat,
  type Suit,
  type CardId,
} from "../../packages/game-engine/src/index.js";

const players: Four<Player> = [
  { playerId: "private-id-0", displayName: "بازیکن صفر", avatar: null },
  { playerId: "private-id-1", displayName: "بازیکن یک", avatar: null },
  { playerId: "private-id-2", displayName: "بازیکن دو", avatar: null },
  { playerId: "private-id-3", displayName: "بازیکن سه", avatar: null },
];
function context(seed: number): MatchContext {
  let value = seed >>> 0;
  return {
    nowMs: 1000,
    turnDurationMs: 30000,
    randomBelow: (upper) => {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      return Math.floor((value / 4294967296) * upper);
    },
  };
}
function opening(ctx: MatchContext) {
  return createMatch({ matchId: "match-1", players }, ctx);
}

test("commands validate actor, version, phase and card without mutating state", () => {
  const ctx = context(9);
  const state = opening(ctx);
  const before = JSON.stringify(state);
  const actor = state.hakem;
  expect(Object.isFrozen(state.hands[actor])).toBe(true);
  expect(
    applyCommand(
      state,
      actor,
      { type: "SELECT_TRUMP", expectedVersion: 9, suit: "S" },
      ctx,
    ),
  ).toEqual({ ok: false, code: "STALE_VERSION", version: 0 });
  expect(
    applyCommand(
      state,
      ((actor + 1) % 4) as Seat,
      { type: "SELECT_TRUMP", expectedVersion: 0, suit: "S" },
      ctx,
    ),
  ).toEqual({ ok: false, code: "NOT_YOUR_TURN", version: 0 });
  expect(
    applyCommand(
      state,
      actor,
      { type: "SELECT_TRUMP", expectedVersion: 0, suit: "X" },
      ctx,
    ),
  ).toMatchObject({ ok: false, code: "INVALID_INPUT" });
  expect(
    applyCommand(
      state,
      actor,
      { type: "PLAY_CARD", expectedVersion: 0, card: "AS" },
      ctx,
    ),
  ).toMatchObject({ ok: false, code: "WRONG_PHASE" });
  expect(JSON.stringify(state)).toBe(before);
  const result = applyCommand(
    state,
    actor,
    { type: "SELECT_TRUMP", expectedVersion: 0, suit: "H" },
    ctx,
  );
  if (!result.ok) throw new Error(result.code);
  expect(result.state.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
  expect(result.state.deadlineAtMs).toBe(31000);
  expect(result.state.version).toBe(1);
  expect(
    applyCommand(
      result.state,
      actor,
      { type: "PLAY_CARD", expectedVersion: 1, card: "XX" },
      ctx,
    ),
  ).toMatchObject({ ok: false, code: "ILLEGAL_CARD" });
  expect(JSON.stringify(state)).toBe(before);
  expect(() =>
    createMatch(
      {
        matchId: "m",
        players: [players[0], players[0], players[2], players[3]],
      },
      ctx,
    ),
  ).toThrow("INVALID_PLAYERS");
});

function finalTrick(
  winner: 0 | 1,
  points: readonly [number, number],
): MatchState {
  const ctx = context(11);
  const base = opening(ctx);
  const started = applyCommand(
    base,
    base.hakem,
    { type: "SELECT_TRUMP", expectedVersion: 0, suit: "H" },
    ctx,
  );
  if (!started.ok) throw new Error(started.code);
  const spades: CardId[] =
    winner === 0 ? ["AS", "KS", "QS", "JS"] : ["KS", "AS", "QS", "JS"];
  const rest = standardDeck().filter((card) => !spades.includes(card));
  const completedTricks = Array.from({ length: 6 }, (_, i) =>
    ([0, 1, 2, 3] as const).map((seat, j) => ({
      seat,
      card: rest[i * 4 + j]!,
    })),
  );
  return {
    ...started.state,
    hakem: 0,
    leader: 0,
    activeSeat: 3,
    trump: "H",
    matchPoints: points,
    handTricks: winner === 0 ? [6, 0] : [0, 6],
    completedTricks,
    trick: ([0, 1, 2] as const).map((seat) => ({ seat, card: spades[seat]! })),
    hands: [
      rest.slice(24, 30),
      rest.slice(30, 36),
      rest.slice(36, 42),
      [...rest.slice(42, 48), "JS"],
    ],
  };
}

test("sweeps score 2 or 3, rotate Hakem and finish at or above seven", () => {
  for (const winner of [0, 1] as const) {
    const state = finalTrick(winner, winner === 0 ? [6, 0] : [0, 6]);
    assertCardConservation(state);
    const result = applyCommand(
      state,
      3,
      { type: "PLAY_CARD", expectedVersion: state.version, card: "JS" },
      context(5),
    );
    if (!result.ok) throw new Error(result.code);
    expect(result.state.phase).toBe("MATCH_COMPLETED");
    expect(result.state.winnerTeam).toBe(winner);
    expect(result.state.matchPoints[winner]).toBe(winner === 0 ? 8 : 9);
    expect(result.events).toContainEqual(
      expect.objectContaining({
        type: "HAND_COMPLETED",
        points: winner === 0 ? 2 : 3,
      }),
    );
    const continued = applyCommand(
      finalTrick(winner, [0, 0]),
      3,
      { type: "PLAY_CARD", expectedVersion: state.version, card: "JS" },
      context(5),
    );
    if (!continued.ok) throw new Error(continued.code);
    expect(continued.state.phase).toBe("SELECTING_TRUMP");
    expect(continued.state.hakem).toBe(winner === 0 ? 0 : 1);
    expect(continued.state.hands.map((hand) => hand.length)).toEqual(
      winner === 0 ? [5, 0, 0, 0] : [0, 5, 0, 0],
    );
  }
});

function privacy(state: MatchState) {
  const publicView = projectPublic(state);
  const publicJson = JSON.stringify(publicView);
  for (const player of players) {
    expect(publicJson).not.toContain(player.playerId);
    const view = projectPrivate(state, player.playerId);
    if (!view) throw new Error("Missing participant");
    expect(view.ownCards).toEqual(state.hands[view.seat]);
    expect(view.legalCardIds.every((c) => view.ownCards.includes(c))).toBe(
      true,
    );
    const privateJson = JSON.stringify(view);
    for (const other of players) {
      const otherView = projectPrivate(state, other.playerId)!;
      if (otherView.seat === view.seat) continue;
      for (const card of state.hands[otherView.seat]) {
        expect(privateJson).not.toContain('"' + card + '"');
        expect(publicJson).not.toContain('"' + card + '"');
      }
    }
    for (const card of state.stock) {
      expect(privateJson).not.toContain('"' + card + '"');
      expect(publicJson).not.toContain('"' + card + '"');
    }
  }
  expect(projectPrivate(state, "not-a-participant")).toBeNull();
}

function simulate(seed: number, inspect: boolean) {
  const base = context(seed);
  let state = opening(base);
  let steps = 0;
  let hands = 0;
  const winners: number[] = [];
  while (state.phase !== "MATCH_COMPLETED") {
    if (++steps > 1000) throw new Error("Match failed to terminate");
    if (state.phase === "SELECTING_TRUMP") {
      hands++;
      if (inspect || seed < 5) privacy(state);
    }
    const actor = state.activeSeat;
    if (actor === null) throw new Error("Missing active seat");
    const ctx = { ...base, nowMs: 1000 + steps * 10 };
    let command: unknown;
    if (state.phase === "SELECTING_TRUMP") {
      command = {
        type: "SELECT_TRUMP",
        expectedVersion: state.version,
        suit: SUITS[base.randomBelow(4)] as Suit,
      };
    } else {
      const lead = state.trick[0] ? cardSuit(state.trick[0].card) : null;
      const legal = legalCards(state.hands[actor], lead);
      const card = legal[base.randomBelow(legal.length)];
      command = { type: "PLAY_CARD", expectedVersion: state.version, card };
    }
    const result = applyCommand(state, actor, command, ctx);
    if (!result.ok) throw new Error(result.code);
    if (result.state.version !== state.version + 1)
      throw new Error("Version drift");
    for (const event of result.events) {
      if (event.type === "HAND_COMPLETED") winners.push(event.winnerTeam);
    }
    state = result.state;
    assertCardConservation(state);
    if (inspect && state.trick.length === 1) privacy(state);
  }
  if (
    state.winnerTeam === null ||
    state.matchPoints[state.winnerTeam] < 7 ||
    state.deadlineAtMs !== null
  )
    throw new Error("Invalid terminal state");
  const terminal = applyCommand(
    state,
    state.hakem,
    { type: "SELECT_TRUMP", expectedVersion: state.version, suit: "S" },
    base,
  );
  if (terminal.ok || terminal.code !== "WRONG_PHASE")
    throw new Error("Terminal accepted command");
  return { state, hands, winners };
}

test("public and private projections reveal only permitted fields throughout a match", () => {
  const first = simulate(42, true);
  expect(simulate(42, false)).toEqual(first);
  privacy(first.state);
  const publicView = projectPublic(first.state);
  expect(publicView.settlement).toBe("PENDING");
  expect(publicView).not.toHaveProperty("hands");
  expect(publicView).not.toHaveProperty("stock");
  expect(publicView).not.toHaveProperty("players");
}, 120000);

test("1000 seeded state-machine matches conserve cards and terminate", () => {
  let hands = 0;
  for (let seed = 0; seed < 1000; seed++) {
    const match = simulate(seed, false);
    hands += match.hands;
    if (!Object.isFrozen(match.state))
      throw new Error("Terminal state is mutable");
  }
  expect(hands).toBeGreaterThanOrEqual(1000);
}, 120000);
