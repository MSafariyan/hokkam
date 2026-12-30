import type { GameSeat, RoundResult, TeamIndex } from "./game-view.js";

export type HistoryMatch = {
  matchId: string;
  settledAt: string;
  mode: "competitive" | "private";
  casual?: true;
  outcome: "WIN" | "REFUND";
  winningTeam: TeamIndex | null;
  seat: GameSeat;
  players: { seat: GameSeat; displayName: string }[];
  matchPoints: [number, number];
  netDelta: number;
};
export type HistoryDetail = HistoryMatch & { rounds: RoundResult[] };
export type RankingEntry = { rank: number; displayName: string; wins: number };
export type Page<T> = { items: T[]; nextCursor: string | null };
