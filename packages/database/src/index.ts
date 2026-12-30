import {
  append,
  LedgerError,
  reconcile,
  transact,
  type WalletRequest,
} from "./wallet.js";
export { LedgerError, type WalletRequest } from "./wallet.js";
import { loadMatch } from "./match-play.js";
import { changeMatch, startingMatches } from "./match-runtime.js";
import { gameDetails } from "./game-details.js";
import {
  historyWindow,
  matchHistory,
  historyDetail,
  leaderboard,
} from "./history.js";
import { and, eq, gt, count } from "drizzle-orm";
import {
  bigint,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import {
  technicalLog,
  pruneTechnicalLogs,
  repeatedPublicPartners,
  type TechnicalEvent,
} from "./security.js";
export type { TechnicalEvent } from "./security.js";

const players = pgTable("players", {
  id: uuid().defaultRandom().primaryKey(),
  telegramId: bigint("telegram_id", { mode: "bigint" }).notNull().unique(),
  displayName: varchar("display_name", { length: 128 }).notNull(),
  avatar: text(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
const sessions = pgTable("player_sessions", {
  tokenDigest: text("token_digest").primaryKey(),
  launchDigest: text("launch_digest").notNull().unique(),
  playerId: uuid("player_id")
    .notNull()
    .references(() => players.id),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

type Profile = Pick<
  typeof players.$inferInsert,
  "telegramId" | "displayName" | "avatar"
>;
type Session = Omit<typeof sessions.$inferInsert, "playerId">;

class ExchangeRejected extends LedgerError {
  constructor(readonly reason: "RATE_LIMITED" | "UNAUTHENTICATED") {
    super(reason);
  }
}

export function openIdentityDatabase(url: string) {
  const client = postgres(url, { onnotice: () => {} });
  const db = drizzle(client);
  return {
    async readiness() {
      await db.execute(sql`SELECT 1 FROM technical_logs LIMIT 0`);
      await db.execute(sql`SELECT 1 FROM match_settlements LIMIT 0`);
      await db.execute(sql`SELECT 1 FROM casual_match_results LIMIT 0`);
      return true;
    },
    technicalLog: (event: TechnicalEvent) => technicalLog(db, event),
    pruneTechnicalLogs: () => pruneTechnicalLogs(db),
    repeatedPublicPartners: (minimum: number) =>
      repeatedPublicPartners(db, minimum),
    historyWindow: () => historyWindow(db),
    matchHistory: (actor: string, window: Parameters<typeof matchHistory>[2]) =>
      matchHistory(db, actor, window),
    historyDetail: (actor: string, matchId: string, at: string) =>
      historyDetail(db, actor, matchId, at),
    leaderboard: (window: Parameters<typeof leaderboard>[1]) =>
      leaderboard(db, window),
    gameDetails: (
      matchId: string,
      actor: string,
      version: number,
      terminal: boolean,
    ) => gameDetails(db, matchId, actor, version, terminal),
    changeMatch: <S extends { version: number }, R>(
      ...args: Parameters<typeof changeMatch<S, R>> extends [
        unknown,
        ...infer Rest,
      ]
        ? Rest
        : never
    ) => changeMatch(db, ...args),
    startingMatches: () => startingMatches(db),
    loadMatch: <S extends { version: number }>(
      ...args: Parameters<typeof loadMatch<S>> extends [unknown, ...infer R]
        ? R
        : never
    ) => loadMatch(db, ...args),
    currentLobby: (playerId: string) => currentLobby(db, playerId),
    publicQueueCounts: () => publicQueueCounts(db),
    expireLobby: (now: number, prepare: Parameters<typeof lobby>[7]) =>
      expireLobby(db, now, prepare),
    lobby: (
      ...args: Parameters<typeof lobby> extends [unknown, ...infer Rest]
        ? Rest
        : never
    ) => lobby(db, ...args),
    reward: (
      playerId: string,
      now: number,
      delay: number,
      firstDelay: number,
      commandId?: string,
      prepare?: (sequence: number) => WalletRequest,
    ) => rewards(db, playerId, now, delay, firstDelay, commandId, prepare),
    close: () => client.end(),
    migrate: (
      migrationsFolder = fileURLToPath(
        new URL("../migrations/", import.meta.url),
      ),
    ) => migrate(db, { migrationsFolder }),
    post: (request: WalletRequest) => transact(db, (tx) => append(tx, request)),
    reconcile: () => reconcile(db),
    async issue(
      profile: Profile,
      session: Session,
      since: Date,
      limit: number,
      welcome: (playerId: string) => WalletRequest,
    ) {
      return transact(db, async (tx) => {
        // The unique upsert also serializes first launches and per-player limits.
        const [player] = await tx
          .insert(players)
          .values(profile)
          .onConflictDoUpdate({
            target: players.telegramId,
            set: {
              displayName: profile.displayName,
              avatar: profile.avatar ?? null,
            },
          })
          .returning({
            playerId: players.id,
            displayName: players.displayName,
            avatar: players.avatar,
          });
        if (!player) throw new Error("Missing player");
        const [recent] = await tx
          .select({ total: count() })
          .from(sessions)
          .where(
            and(
              eq(sessions.playerId, player.playerId),
              gt(sessions.issuedAt, since),
            ),
          );
        if (!recent || recent.total >= limit)
          throw new ExchangeRejected("RATE_LIMITED");
        const inserted = await tx
          .insert(sessions)
          .values({ ...session, playerId: player.playerId })
          .onConflictDoNothing()
          .returning({ id: sessions.playerId });
        if (!inserted.length) throw new ExchangeRejected("UNAUTHENTICATED");
        await append(tx, welcome(player.playerId));
        return { player };
      }).catch((error: unknown) => {
        if (error instanceof ExchangeRejected) return { error: error.reason };
        throw new Error("TEMPORARY_UNAVAILABLE");
      });
    },
    async profile(playerId: string) {
      const [player] = await db
        .select({
          playerId: players.id,
          displayName: players.displayName,
          avatar: players.avatar,
        })
        .from(players)
        .where(eq(players.id, playerId));
      return player;
    },
    async resolve(tokenDigest: string, now: Date) {
      const [actor] = await db
        .select({ playerId: sessions.playerId })
        .from(sessions)
        .where(
          and(
            eq(sessions.tokenDigest, tokenDigest),
            gt(sessions.expiresAt, now),
          ),
        );
      return actor;
    },
  };
}
export type IdentityDatabase = ReturnType<typeof openIdentityDatabase>;
import { rewards } from "./rewards.js";
import { lobby, expireLobby } from "./lobby.js";
import { currentLobby, publicQueueCounts } from "./lobby-views.js";
export type { LobbyIntent, LobbyResult } from "./lobby.js";
export type { RewardResponse } from "./rewards.js";
