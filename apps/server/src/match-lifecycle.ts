import { matchTimeoutPolicy, turnDurationMs } from "@hokkam/config";
import {
  applyCommand,
  cardSuit,
  legalCards,
  SUITS,
  type MatchContext,
  type MatchEvent,
  type MatchState,
  type Seat,
} from "@hokkam/game-engine";

type Connection = { generation: string | null; disconnectedAt: number | null };
export type MatchRuntime = {
  connections: [Connection, Connection, Connection, Connection];
  misses: [number, number, number, number];
  pausedRemaining: number | null;
  lastTick: number;
};
export type LifecycleAction =
  | { kind: "tick" | "recover" }
  | { kind: "connect" | "disconnect"; seat: Seat; generation: string };
export type Transition = {
  state: MatchState;
  runtime: MatchRuntime;
  events: readonly (MatchEvent | { type: "LIFECYCLE"; reason: string })[];
  terminal?: "WIN" | "REFUND";
};

function initial(now: number, state: MatchState): MatchRuntime {
  const connection = (): Connection => ({
    generation: null,
    disconnectedAt: now,
  });
  return {
    connections: [connection(), connection(), connection(), connection()],
    misses: [0, 0, 0, 0],
    pausedRemaining: Math.max(
      0,
      (state.deadlineAtMs ?? now + turnDurationMs) - now,
    ),
    lastTick: now,
  };
}

// The caller supplies time and randomness. All changes are committed under the
// snapshot lock. Multiple disconnected seats pause the turn clock.
export function lifecycle(
  state: MatchState,
  saved: MatchRuntime | null,
  action: LifecycleAction,
  context: MatchContext,
): Transition {
  const now = context.nowMs;
  const runtime: MatchRuntime = saved
    ? structuredClone(saved)
    : initial(now, state);
  let next = state;
  const events: Transition["events"][number][] = [];
  const bump = (reason: string) => {
    if (next.version === state.version)
      next = { ...next, version: state.version + 1 };
    events.push({ type: "LIFECYCLE", reason });
  };
  if (state.phase === "MATCH_COMPLETED") return { state, runtime, events };
  // A restarted process or a stalled scheduler grants a fresh reconnect window.
  // Never interpret server downtime as a player timeout.
  const schedulerStallMs = 5_000;
  if (!saved) {
    next = { ...next, deadlineAtMs: null };
    bump("PAUSED");
  }
  if (
    action.kind === "recover" ||
    (saved && now - saved.lastTick > schedulerStallMs)
  ) {
    const remaining =
      runtime.pausedRemaining ??
      Math.max(0, (state.deadlineAtMs ?? now) - runtime.lastTick);
    runtime.connections = runtime.connections.map(() => ({
      generation: null,
      disconnectedAt: now,
    })) as MatchRuntime["connections"];
    runtime.pausedRemaining = remaining;
    next = { ...next, deadlineAtMs: null };
    bump("SERVER_RECOVERY");
  }
  runtime.lastTick = now;
  if (action.kind === "disconnect") {
    const current = runtime.connections[action.seat];
    if (current.generation === action.generation)
      runtime.connections[action.seat] = {
        generation: null,
        disconnectedAt: now,
      };
  }
  // Evaluate expired windows before accepting a late reconnect.
  const expired = runtime.connections
    .map((c, seat) =>
      c.disconnectedAt !== null &&
      now - c.disconnectedAt >= matchTimeoutPolicy.reconnectMs
        ? seat
        : -1,
    )
    .filter((seat) => seat >= 0);
  const pending = runtime.connections.some(
    (c) =>
      c.disconnectedAt !== null &&
      now - c.disconnectedAt < matchTimeoutPolicy.reconnectMs,
  );
  const finish = (winner: 0 | 1 | null): Transition => {
    next = {
      ...next,
      phase: "MATCH_COMPLETED",
      activeSeat: null,
      deadlineAtMs: null,
      winnerTeam: winner,
    };
    bump(winner === null ? "REFUND" : "TEAM_FORFEIT");
    return {
      state: next,
      runtime,
      events,
      terminal: winner === null ? "REFUND" : "WIN",
    };
  };
  if (expired.length && !pending) {
    const teams = new Set(expired.map((seat) => seat % 2));
    return finish(teams.size === 2 ? null : ((1 - (expired[0]! % 2)) as 0 | 1));
  }
  if (action.kind === "connect" && !expired.includes(action.seat))
    runtime.connections[action.seat] = {
      generation: action.generation,
      disconnectedAt: null,
    };
  const disconnected = runtime.connections.filter(
    (c) => c.disconnectedAt !== null,
  ).length;
  if (disconnected >= 2 && runtime.pausedRemaining === null) {
    runtime.pausedRemaining = Math.max(0, (next.deadlineAtMs ?? now) - now);
    next = { ...next, deadlineAtMs: null };
    bump("PAUSED");
  } else if (disconnected < 2 && runtime.pausedRemaining !== null) {
    next = { ...next, deadlineAtMs: now + runtime.pausedRemaining };
    runtime.pausedRemaining = null;
    bump("RESUMED");
  }
  if (
    next.version === state.version &&
    next.deadlineAtMs !== null &&
    now >= next.deadlineAtMs &&
    next.activeSeat !== null
  ) {
    const seat = next.activeSeat;
    runtime.misses[seat]++;
    if (runtime.misses[seat] >= matchTimeoutPolicy.consecutiveMisses)
      return finish((1 - (seat % 2)) as 0 | 1);
    const suit = SUITS[0];
    const lead = next.trick[0] ? cardSuit(next.trick[0].card) : null;
    const card = [...legalCards(next.hands[seat], lead)].sort()[0];
    const command =
      next.phase === "SELECTING_TRUMP"
        ? { type: "SELECT_TRUMP", expectedVersion: next.version, suit }
        : { type: "PLAY_CARD", expectedVersion: next.version, card };
    const result = applyCommand(next, seat, command, context);
    if (!result.ok) throw new Error("INVALID_FALLBACK");
    next = result.state;
    events.push(...result.events, {
      type: "LIFECYCLE",
      reason: "TIMEOUT_FALLBACK",
    });
    return {
      state: next,
      runtime,
      events,
      ...(next.phase === "MATCH_COMPLETED" ? { terminal: "WIN" as const } : {}),
    };
  }
  return { state: next, runtime, events };
}
