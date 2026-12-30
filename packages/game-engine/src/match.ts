import {
  cardSuit,
  isCardId,
  isSeat,
  isSuit,
  nextSeat,
  type CardId,
  type Four,
  type RandomBelow,
  type Seat,
  type Suit,
} from "./cards.js";
import { completeDeal, initialDeal, scoreHand, selectHakem } from "./deal.js";
import { CLASSIC_V1 } from "./rules.js";
import { resolveTrick, tryPlayCard, type Play } from "./trick.js";

export type Team = 0 | 1;
export type Player = {
  readonly playerId: string;
  readonly displayName: string;
  readonly avatar: string | null;
};
export type Phase = "SELECTING_TRUMP" | "PLAYING_TRICK" | "MATCH_COMPLETED";
export type MatchState = {
  readonly matchId: string;
  readonly ruleset: "classic-v1";
  readonly players: Four<Player>;
  readonly version: number;
  readonly phase: Phase;
  readonly handIndex: number;
  readonly hakem: Seat;
  readonly leader: Seat;
  readonly activeSeat: Seat | null;
  readonly trump: Suit | null;
  readonly deadlineAtMs: number | null;
  readonly matchPoints: readonly [number, number];
  readonly handTricks: readonly [number, number];
  readonly hands: Four<readonly CardId[]>;
  readonly stock: readonly CardId[];
  readonly trick: readonly Play[];
  readonly completedTricks: readonly (readonly Play[])[];
  readonly winnerTeam: Team | null;
};
export type MatchContext = {
  readonly nowMs: number;
  readonly turnDurationMs: number;
  readonly randomBelow: RandomBelow;
};
export type MatchCommand =
  | {
      readonly type: "SELECT_TRUMP";
      readonly expectedVersion: number;
      readonly suit: Suit;
    }
  | {
      readonly type: "PLAY_CARD";
      readonly expectedVersion: number;
      readonly card: CardId;
    };
export type MatchEvent =
  | { type: "HAND_STARTED"; handIndex: number; hakem: Seat }
  | { type: "TRUMP_SELECTED"; suit: Suit }
  | { type: "CARD_PLAYED"; seat: Seat; card: CardId }
  | { type: "TRICK_COMPLETED"; winner: Seat }
  | {
      type: "HAND_COMPLETED";
      winnerTeam: Team;
      points: number;
      matchPoints: readonly [number, number];
    }
  | { type: "MATCH_COMPLETED"; winnerTeam: Team };
export type MatchResult =
  | { ok: true; state: MatchState; events: readonly MatchEvent[] }
  | {
      ok: false;
      code:
        | "INVALID_INPUT"
        | "STALE_VERSION"
        | "WRONG_PHASE"
        | "NOT_YOUR_TURN"
        | "ILLEGAL_CARD";
      version: number;
    };

function freeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function deadline(context: MatchContext) {
  const { nowMs, turnDurationMs } = context;
  if (
    !Number.isSafeInteger(nowMs) ||
    nowMs < 0 ||
    !Number.isSafeInteger(turnDurationMs) ||
    turnDurationMs <= 0 ||
    !Number.isSafeInteger(nowMs + turnDurationMs)
  )
    throw new RangeError("INVALID_CONTEXT");
  return nowMs + turnDurationMs;
}
function teamOf(seat: Seat): Team {
  return (seat % 2) as Team;
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}
function copyPlayers(players: Four<Player>): Four<Player> {
  if (
    !Array.isArray(players) ||
    players.length !== 4 ||
    players.some(
      (p) =>
        !p ||
        typeof p.playerId !== "string" ||
        !p.playerId ||
        p.playerId.length > 128 ||
        /\s/.test(p.playerId) ||
        typeof p.displayName !== "string" ||
        !p.displayName.trim() ||
        p.displayName.length > 128 ||
        (p.avatar !== null &&
          (typeof p.avatar !== "string" || p.avatar.length > 2048)),
    ) ||
    new Set(players.map((p) => p.playerId)).size !== 4
  )
    throw new RangeError("INVALID_PLAYERS");
  const copy = (p: Player): Player => ({
    playerId: p.playerId,
    displayName: p.displayName,
    avatar: p.avatar,
  });
  return [
    copy(players[0]),
    copy(players[1]),
    copy(players[2]),
    copy(players[3]),
  ];
}

export function createMatch(
  input: { matchId: string; players: Four<Player> },
  context: MatchContext,
): MatchState {
  if (
    typeof input.matchId !== "string" ||
    !input.matchId ||
    input.matchId.length > 128 ||
    /\s/.test(input.matchId)
  )
    throw new RangeError("INVALID_MATCH");
  const players = copyPlayers(input.players);
  const deadlineAtMs = deadline(context);
  const hakem = selectHakem(context.randomBelow);
  const opening = initialDeal(hakem, context.randomBelow);
  const state: MatchState = {
    matchId: input.matchId,
    ruleset: CLASSIC_V1.ruleset,
    players,
    version: 0,
    phase: "SELECTING_TRUMP",
    handIndex: 0,
    hakem,
    leader: hakem,
    activeSeat: hakem,
    trump: null,
    deadlineAtMs,
    matchPoints: [0, 0],
    handTricks: [0, 0],
    hands: opening.hands,
    stock: opening.stock,
    trick: [],
    completedTricks: [],
    winnerTeam: null,
  };
  assertCardConservation(state);
  return freeze(state);
}

export function assertCardConservation(state: MatchState) {
  const cards = [
    ...state.hands.flat(),
    ...state.stock,
    ...state.trick.map((p) => p.card),
    ...state.completedTricks.flatMap((trick) => trick.map((p) => p.card)),
  ];
  if (
    cards.length !== 52 ||
    cards.some((c) => !isCardId(c)) ||
    new Set(cards).size !== 52
  )
    throw new RangeError("CARD_CONSERVATION");
}

export function applyCommand(
  state: MatchState,
  actor: Seat,
  command: unknown,
  context: MatchContext,
): MatchResult {
  const reject = (
    code: Extract<MatchResult, { ok: false }>["code"],
  ): MatchResult => ({ ok: false, code, version: state.version });
  if (
    !record(command) ||
    !Number.isSafeInteger(command.expectedVersion) ||
    !isSeat(actor)
  )
    return reject("INVALID_INPUT");
  if (command.expectedVersion !== state.version) return reject("STALE_VERSION");
  if (state.phase === "MATCH_COMPLETED") return reject("WRONG_PHASE");
  if (actor !== state.activeSeat) return reject("NOT_YOUR_TURN");
  const deadlineAtMs = deadline(context);
  let next: MatchState;
  const events: MatchEvent[] = [];
  if (command.type === "SELECT_TRUMP") {
    if (state.phase !== "SELECTING_TRUMP") return reject("WRONG_PHASE");
    if (!isSuit(command.suit)) return reject("INVALID_INPUT");
    const hands = completeDeal({
      hakem: state.hakem,
      hands: state.hands,
      stock: state.stock,
    });
    next = {
      ...state,
      version: state.version + 1,
      phase: "PLAYING_TRICK",
      trump: command.suit,
      hands,
      stock: [],
      leader: state.hakem,
      activeSeat: state.hakem,
      deadlineAtMs,
    };
    events.push({ type: "TRUMP_SELECTED", suit: command.suit });
  } else if (command.type === "PLAY_CARD") {
    if (state.phase !== "PLAYING_TRICK" || !state.trump)
      return reject("WRONG_PHASE");
    const lead = state.trick[0] ? cardSuit(state.trick[0].card) : null;
    const result = tryPlayCard(state.hands[actor], command.card, lead);
    if (!result.ok) return reject("ILLEGAL_CARD");
    const hands: [
      readonly CardId[],
      readonly CardId[],
      readonly CardId[],
      readonly CardId[],
    ] = [...state.hands];
    hands[actor] = result.hand;
    const trick = [...state.trick, { seat: actor, card: result.card }];
    events.push({ type: "CARD_PLAYED", seat: actor, card: result.card });
    next = {
      ...state,
      version: state.version + 1,
      hands,
      trick,
      activeSeat: nextSeat(actor),
      deadlineAtMs,
    };
    if (trick.length === 4) {
      const winner = resolveTrick(trick, cardSuit(trick[0]!.card), state.trump);
      const counts: [number, number] = [...state.handTricks];
      counts[teamOf(winner)]++;
      events.push({ type: "TRICK_COMPLETED", winner });
      next = {
        ...next,
        leader: winner,
        activeSeat: winner,
        trick: [],
        handTricks: counts,
        completedTricks: [...state.completedTricks, trick],
      };
      if (
        counts[0] === CLASSIC_V1.tricksToWin ||
        counts[1] === CLASSIC_V1.tricksToWin
      ) {
        const hakemTeam = teamOf(state.hakem);
        const score = scoreHand(counts[hakemTeam], counts[1 - hakemTeam]!);
        const winnerTeam: Team =
          score.winner === "hakem" ? hakemTeam : ((1 - hakemTeam) as Team);
        const points: [number, number] = [...state.matchPoints];
        points[winnerTeam] += score.points;
        events.push({
          type: "HAND_COMPLETED",
          winnerTeam,
          points: score.points,
          matchPoints: [...points],
        });
        if (points[winnerTeam] >= CLASSIC_V1.matchTarget) {
          next = {
            ...next,
            phase: "MATCH_COMPLETED",
            activeSeat: null,
            deadlineAtMs: null,
            matchPoints: points,
            winnerTeam,
          };
          events.push({ type: "MATCH_COMPLETED", winnerTeam });
        } else {
          const hakem =
            score.winner === "hakem" ? state.hakem : nextSeat(state.hakem);
          const opening = initialDeal(hakem, context.randomBelow);
          next = {
            ...next,
            phase: "SELECTING_TRUMP",
            handIndex: state.handIndex + 1,
            hakem,
            leader: hakem,
            activeSeat: hakem,
            trump: null,
            deadlineAtMs,
            matchPoints: points,
            hands: opening.hands,
            stock: opening.stock,
            trick: [],
            completedTricks: [],
            handTricks: [0, 0],
          };
          events.push({
            type: "HAND_STARTED",
            handIndex: next.handIndex,
            hakem,
          });
        }
      }
    }
  } else return reject("INVALID_INPUT");
  assertCardConservation(next);
  return { ok: true, state: freeze(next), events: freeze(events) };
}
