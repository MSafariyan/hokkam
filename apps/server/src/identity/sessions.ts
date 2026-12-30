import { prepareWallet } from "../wallet.js";
import { createHash, randomBytes } from "node:crypto";
import type { IdentityDatabase } from "@hokkam/database";
import { verifyLaunch } from "./telegram.js";

const sessionMs = 15 * 60_000;
const exchangesPerMinute = 10;
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export function identityService(
  db: Pick<IdentityDatabase, "issue" | "resolve" | "profile">,
  botToken: string,
  clock = Date.now,
) {
  if (!botToken.trim()) throw new Error("Missing bot configuration");
  return {
    async exchange(raw: unknown) {
      const now = clock();
      const { telegramId, displayName, avatar, launchHash, startParam } =
        verifyLaunch(raw, botToken, Math.floor(now / 1000));
      const token = randomBytes(32).toString("hex");
      const expiresAt = new Date(now + sessionMs);
      const outcome = await db.issue(
        { telegramId: BigInt(telegramId), displayName, avatar },
        {
          tokenDigest: digest(token),
          launchDigest: digest(launchHash),
          issuedAt: new Date(now),
          expiresAt,
        },
        new Date(now - 60_000),
        exchangesPerMinute,
        (playerId) => prepareWallet({ kind: "welcome", playerId }),
      );
      if ("error" in outcome) throw new Error(outcome.error);
      return { player: outcome.player, token, expiresAt, startParam };
    },
    async me(token: unknown) {
      const actor = await this.authenticate(token);
      try {
        const player = await db.profile(actor.playerId);
        if (player) return player;
      } catch {
        throw new Error("TEMPORARY_UNAVAILABLE");
      }
      throw new Error("UNAUTHENTICATED");
    },
    async authenticate(token: unknown) {
      if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token))
        throw new Error("UNAUTHENTICATED");
      try {
        const actor = await db.resolve(digest(token), new Date(clock()));
        if (actor) return actor;
      } catch {
        throw new Error("TEMPORARY_UNAVAILABLE");
      }
      throw new Error("UNAUTHENTICATED");
    },
  };
}
