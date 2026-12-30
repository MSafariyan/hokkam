import { isUuid } from "./play.js";

export type GameSeat = 0 | 1 | 2 | 3;
export type TeamIndex = 0 | 1;
export type GameSuit = "S" | "H" | "D" | "C";
export type TablePlay = { seat: GameSeat; card: string };
export type RoundResult = {
  number: number;
  winnerTeam: TeamIndex;
  points: number;
  matchPoints: [number, number];
};
export type GameDetails = {
  round: RoundResult | null;
  settlement: {
    status: "SETTLED";
    casual?: true;
    outcome: "WIN" | "REFUND";
    winningTeam: TeamIndex | null;
    credited: number;
    netDelta: number;
  } | null;
};
export type GameSnapshot = {
  serverNowMs?: number;
  public: {
    matchId: string;
    version: number;
    phase: "SELECTING_TRUMP" | "PLAYING_TRICK" | "MATCH_COMPLETED";
    handIndex: number;
    seats: {
      seat: GameSeat;
      displayName: string;
      avatar: string | null;
      cardCount: number;
    }[];
    hakem: GameSeat;
    leader: GameSeat;
    activeSeat: GameSeat | null;
    trump: GameSuit | null;
    deadlineAtMs: number | null;
    matchPoints: [number, number];
    handTricks: [number, number];
    trick: TablePlay[];
    lastTrick: TablePlay[];
    winnerTeam: TeamIndex | null;
    settlement: "NOT_STARTED" | "PENDING" | "SETTLED";
  };
  private: {
    matchId: string;
    version: number;
    seat: GameSeat;
    ownCards: string[];
    legalCardIds: string[];
    canSelectTrump: boolean;
  };
  details: GameDetails | null;
};

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const integer = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v);
const natural = (v: unknown): v is number => integer(v) && v >= 0;
const seat = (v: unknown): v is GameSeat =>
  v === 0 || v === 1 || v === 2 || v === 3;
const team = (v: unknown): v is TeamIndex => v === 0 || v === 1;
const suit = (v: unknown): v is GameSuit =>
  typeof v === "string" && /^[SHDC]$/.test(v);
const card = (v: unknown): v is string =>
  typeof v === "string" && /^[2-9TJQKA][SHDC]$/.test(v);
const pair = (v: unknown): v is [number, number] =>
  Array.isArray(v) && v.length === 2 && v.every(natural);
const cards = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length <= 13 &&
  v.every(card) &&
  new Set(v).size === v.length;
const plays = (v: unknown): v is TablePlay[] =>
  Array.isArray(v) &&
  v.length <= 4 &&
  v.every((p) => record(p) && seat(p.seat) && card(p.card));
function detailsValid(v: unknown): v is GameDetails {
  if (!record(v)) return false;
  const r = v.round,
    s = v.settlement;
  return (
    (r === null ||
      (record(r) &&
        natural(r.number) &&
        team(r.winnerTeam) &&
        natural(r.points) &&
        pair(r.matchPoints))) &&
    (s === null ||
      (record(s) &&
        s.status === "SETTLED" &&
        (s.casual === undefined || s.casual === true) &&
        (s.outcome === "WIN" || s.outcome === "REFUND") &&
        (s.winningTeam === null || team(s.winningTeam)) &&
        natural(s.credited) &&
        integer(s.netDelta)))
  );
}
export function parseGameSnapshot(v: unknown): GameSnapshot | null {
  if (!record(v) || !record(v.public) || !record(v.private)) return null;
  if (v.serverNowMs !== undefined && !natural(v.serverNowMs)) return null;
  const p = v.public,
    q = v.private;
  if (
    !isUuid(p.matchId) ||
    !natural(p.version) ||
    !natural(p.handIndex) ||
    !["SELECTING_TRUMP", "PLAYING_TRICK", "MATCH_COMPLETED"].includes(
      String(p.phase),
    ) ||
    !Array.isArray(p.seats) ||
    p.seats.length !== 4 ||
    !p.seats.every(
      (s) =>
        record(s) &&
        seat(s.seat) &&
        typeof s.displayName === "string" &&
        (s.avatar === null || typeof s.avatar === "string") &&
        natural(s.cardCount) &&
        s.cardCount <= 13,
    ) ||
    new Set(p.seats.map((s) => s.seat)).size !== 4 ||
    !seat(p.hakem) ||
    !seat(p.leader) ||
    !(p.activeSeat === null || seat(p.activeSeat)) ||
    !(p.trump === null || suit(p.trump)) ||
    !(p.deadlineAtMs === null || natural(p.deadlineAtMs)) ||
    !pair(p.matchPoints) ||
    !pair(p.handTricks) ||
    !plays(p.trick) ||
    !plays(p.lastTrick) ||
    !(p.winnerTeam === null || team(p.winnerTeam)) ||
    !["NOT_STARTED", "PENDING", "SETTLED"].includes(String(p.settlement)) ||
    q.matchId !== p.matchId ||
    q.version !== p.version ||
    !seat(q.seat) ||
    !cards(q.ownCards) ||
    !cards(q.legalCardIds) ||
    !q.legalCardIds.every((c) => (q.ownCards as string[]).includes(c)) ||
    typeof q.canSelectTrump !== "boolean" ||
    !(v.details === null || detailsValid(v.details))
  )
    return null;
  return v as unknown as GameSnapshot;
}
