import { expect, test } from "vitest";
import { createMatch, type MatchState, type Seat } from "@hokkam/game-engine";
import {
  lifecycle,
  type MatchRuntime,
} from "../../apps/server/src/match-lifecycle.js";

const ctx = (nowMs: number) => ({
  nowMs,
  turnDurationMs: 30_000,
  randomBelow: () => 0,
});
function setup() {
  let state = createMatch(
    {
      matchId: "test",
      players: [
        { playerId: "a", displayName: "A", avatar: null },
        { playerId: "b", displayName: "B", avatar: null },
        { playerId: "c", displayName: "C", avatar: null },
        { playerId: "d", displayName: "D", avatar: null },
      ],
    },
    ctx(0),
  );
  let runtime: MatchRuntime | null = null;
  function step(
    kind: "tick" | "recover" | "connect" | "disconnect",
    now: number,
    seat: Seat = 0,
  ) {
    const result = lifecycle(
      state,
      runtime,
      kind === "tick" || kind === "recover"
        ? { kind }
        : { kind, seat, generation: String(seat) },
      ctx(now),
    );
    state = result.state;
    runtime = result.runtime;
    return result;
  }
  step("tick", 0);
  for (const seat of [0, 1, 2, 3] as const) step("connect", 0, seat);
  return {
    step,
    get state(): MatchState {
      return state;
    },
    get runtime() {
      return runtime!;
    },
  };
}
test("fallback is deterministic, legal and three consecutive misses forfeit", () => {
  const game = setup();
  const start = game.state;
  const runtime = game.runtime;
  const a = lifecycle(
    start,
    { ...runtime, lastTick: 29_000 },
    { kind: "tick" },
    ctx(30_000),
  );
  const b = lifecycle(
    start,
    { ...runtime, lastTick: 29_000 },
    { kind: "tick" },
    ctx(30_000),
  );
  expect(a).toEqual(b);
  expect(a.state.phase).toBe("PLAYING_TRICK");
  expect(a.runtime.misses[start.activeSeat!]).toBe(1);
  const forfeited = lifecycle(
    start,
    { ...runtime, misses: [2, 2, 2, 2], lastTick: 29_000 },
    { kind: "tick" },
    ctx(30_000),
  );
  expect(forfeited.terminal).toBe("WIN");
  expect(forfeited.state.winnerTeam).toBe(1 - (start.activeSeat! % 2));
});
test("multiple disconnects pause, reconnect resumes, expired teams settle", () => {
  const game = setup();
  game.step("disconnect", 1000, 0);
  game.step("disconnect", 2000, 1);
  expect(game.state.deadlineAtMs).toBeNull();
  game.step("connect", 3000, 0);
  expect(game.state.deadlineAtMs).toBe(31_000);
  const single = lifecycle(
    game.state,
    { ...game.runtime, lastTick: 61_000 },
    { kind: "tick" },
    ctx(62_000),
  );
  expect(single.terminal).toBe("WIN");
  expect(single.state.winnerTeam).toBe(0);
  const both = setup();
  both.step("disconnect", 1000, 0);
  both.step("disconnect", 1000, 1);
  const refund = lifecycle(
    both.state,
    { ...both.runtime, lastTick: 60_000 },
    { kind: "tick" },
    ctx(61_000),
  );
  expect(refund.terminal).toBe("REFUND");
  expect(refund.state.winnerTeam).toBeNull();
});
test("outage resets connection windows without penalizing players", () => {
  const game = setup();
  const recovered = lifecycle(
    game.state,
    game.runtime,
    { kind: "recover" },
    ctx(600_000),
  );
  expect(recovered.terminal).toBeUndefined();
  expect(recovered.state.deadlineAtMs).toBeNull();
  expect(
    recovered.runtime.connections.every((c) => c.disconnectedAt === 600_000),
  ).toBe(true);
  expect(recovered.runtime.misses).toEqual([0, 0, 0, 0]);
});
