import { createHash, randomInt } from "node:crypto";
import { turnDurationMs } from "@hokkam/config";
import type { PlayCommand } from "@hokkam/contracts";
import { LedgerError, type IdentityDatabase } from "@hokkam/database";
import {
  applyCommand,
  createMatch,
  type MatchState,
  type Seat,
} from "@hokkam/game-engine";
import {
  lifecycle,
  type LifecycleAction,
  type MatchRuntime,
  type Transition,
} from "./match-lifecycle.js";
import { prepareWallet } from "./wallet.js";

const context = (nowMs: number) => ({
  nowMs,
  turnDurationMs,
  randomBelow: (max: number) => randomInt(max),
});
type Db = Pick<
  IdentityDatabase,
  "loadMatch" | "changeMatch" | "startingMatches" | "gameDetails"
>;

function settlement(
  state: MatchState,
  tier: number | null,
  outcome: "WIN" | "REFUND",
) {
  const teams = [
    [state.players[0].playerId, state.players[2].playerId],
    [state.players[1].playerId, state.players[3].playerId],
  ] as const;
  if (outcome === "WIN" && state.winnerTeam === null)
    throw new Error("INVALID_WINNER");
  const base =
    tier === null ? null : { matchId: state.matchId, entry: tier, teams };
  return {
    outcome,
    winningTeam: outcome === "WIN" ? state.winnerTeam : null,
    request:
      base === null
        ? null
        : prepareWallet(
            outcome === "WIN"
              ? { ...base, kind: "win", winningTeam: state.winnerTeam! }
              : { ...base, kind: "refund" },
          ),
  };
}

export function matchService(db: Db, clock = Date.now) {
  const load = (matchId: string, playerId: string) =>
    db.loadMatch<MatchState>(matchId, playerId, (players) =>
      createMatch({ matchId, players }, context(clock())),
    );
  function finishChange(
    state: MatchState,
    runtime: MatchRuntime,
    events: Transition["events"],
    tier: number | null,
    terminal?: "WIN" | "REFUND",
  ) {
    return {
      state,
      runtime,
      events,
      ...(terminal ? { settlement: settlement(state, tier, terminal) } : {}),
    };
  }
  async function step(matchId: string, action: LifecycleAction) {
    return db.changeMatch<MatchState, MatchRuntime>(
      matchId,
      null,
      (state, saved, tier) => {
        if (state.phase === "MATCH_COMPLETED") {
          // M01 could persist a terminal game before settlement was available.
          if (!saved && state.winnerTeam !== null) {
            const transition = lifecycle(
              state,
              saved,
              { kind: "tick" },
              context(clock()),
            );
            return finishChange(
              { ...state, version: state.version + 1 },
              transition.runtime,
              [{ type: "LIFECYCLE", reason: "SETTLEMENT_RECOVERY" }],
              tier,
              "WIN",
            );
          }
          return {
            state,
            runtime:
              saved ??
              lifecycle(state, null, { kind: "tick" }, context(clock()))
                .runtime,
          };
        }
        const next = lifecycle(state, saved, action, context(clock()));
        return finishChange(
          next.state,
          next.runtime,
          next.events,
          tier,
          next.terminal,
        );
      },
    );
  }
  async function command(
    matchId: string,
    actor: string,
    generation: string,
    cmd: PlayCommand,
  ) {
    // Resolve expired turns before accepting a command. The locked check below
    // closes the race with the next deadline.
    await step(matchId, { kind: "tick" });
    const fingerprint = createHash("sha256")
      .update(JSON.stringify(cmd))
      .digest("hex");
    return db.changeMatch<MatchState, MatchRuntime>(
      matchId,
      { actor, id: cmd.commandId, fingerprint },
      (state, runtime, tier) => {
        const reject = (error: string) => ({ error, version: state.version });
        const seat = state.players.findIndex(
          (p) => p.playerId === actor,
        ) as Seat;
        if (
          seat < 0 ||
          !runtime ||
          runtime.connections[seat].generation !== generation
        )
          return reject("FORBIDDEN");
        if (runtime.pausedRemaining !== null) return reject("WRONG_PHASE");
        const now = clock();
        if (state.deadlineAtMs !== null && now >= state.deadlineAtMs)
          return reject("STALE_VERSION");
        const result = applyCommand(
          state,
          seat,
          cmd.type === "selectTrump"
            ? {
                type: "SELECT_TRUMP",
                expectedVersion: cmd.expectedVersion,
                suit: cmd.payload.suit,
              }
            : {
                type: "PLAY_CARD",
                expectedVersion: cmd.expectedVersion,
                card: cmd.payload.cardId,
              },
          context(now),
        );
        if (!result.ok) return reject(result.code);
        const updated = structuredClone(runtime);
        updated.misses[seat] = 0;
        updated.lastTick = now;
        return finishChange(
          result.state,
          updated,
          result.events,
          tier,
          result.state.phase === "MATCH_COMPLETED" ? "WIN" : undefined,
        );
      },
    );
  }
  async function sweep(recover = false) {
    const matches = await db.startingMatches();
    for (const { matchId, playerId } of matches) {
      await load(matchId, playerId);
      await step(matchId, { kind: recover ? "recover" : "tick" });
    }
  }
  async function connection(
    matchId: string,
    actor: string,
    generation: string,
    kind: "connect" | "disconnect",
  ) {
    return db.changeMatch<MatchState, MatchRuntime>(
      matchId,
      null,
      (state, saved, tier) => {
        const seat = state.players.findIndex((p) => p.playerId === actor);
        if (seat < 0) throw new LedgerError("FORBIDDEN");
        const next = lifecycle(
          state,
          saved,
          { kind, seat: seat as Seat, generation },
          context(clock()),
        );
        return finishChange(
          next.state,
          next.runtime,
          next.events,
          tier,
          next.terminal,
        );
      },
    );
  }
  // Internal recovery path only. Call after an operator has established that
  // durable play cannot be recovered. Transient database errors never invoke it.
  async function refundUnrecoverable(matchId: string) {
    return db.changeMatch<MatchState, MatchRuntime>(
      matchId,
      null,
      (state, saved, tier) => {
        if (
          state.phase === "MATCH_COMPLETED" &&
          !saved &&
          state.winnerTeam !== null
        ) {
          const runtime = lifecycle(
            state,
            null,
            { kind: "tick" },
            context(clock()),
          ).runtime;
          return finishChange(
            { ...state, version: state.version + 1 },
            runtime,
            [{ type: "LIFECYCLE", reason: "SETTLEMENT_RECOVERY" }],
            tier,
            "WIN",
          );
        }
        if (state.phase === "MATCH_COMPLETED")
          return {
            state,
            runtime:
              saved ??
              lifecycle(state, null, { kind: "tick" }, context(clock()))
                .runtime,
          };
        const runtime = lifecycle(
          state,
          saved,
          { kind: "recover" },
          context(clock()),
        ).runtime;
        const terminal: MatchState = {
          ...state,
          version: state.version + 1,
          phase: "MATCH_COMPLETED",
          activeSeat: null,
          deadlineAtMs: null,
          winnerTeam: null,
        };
        return finishChange(
          terminal,
          runtime,
          [{ type: "LIFECYCLE", reason: "UNRECOVERABLE_OUTAGE" }],
          tier,
          "REFUND",
        );
      },
    );
  }
  return {
    load,
    step,
    command,
    sweep,
    connection,
    refundUnrecoverable,
    details: (state: MatchState, actor: string) =>
      db.gameDetails(
        state.matchId,
        actor,
        state.version,
        state.phase === "MATCH_COMPLETED",
      ),
  };
}
