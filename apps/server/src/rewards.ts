import { productConfig } from "@hokkam/config";
import type { IdentityDatabase, RewardResponse } from "@hokkam/database";
import { prepareWallet } from "./wallet.js";

export function rewardService(
  db: IdentityDatabase,
  auth: { authenticate(token: unknown): Promise<{ playerId: string }> },
  clock = Date.now,
): {
  get(token: unknown): Promise<RewardResponse>;
  claim(token: unknown, commandId: unknown): Promise<RewardResponse>;
} {
  return {
    async get(token: unknown) {
      const { playerId } = await auth.authenticate(token);
      return db.reward(
        playerId,
        clock(),
        productConfig.dailyRewardIntervalSeconds * 1000,
        productConfig.firstDailyClaimDelaySeconds * 1000,
      );
    },
    async claim(token: unknown, commandId: unknown) {
      const { playerId } = await auth.authenticate(token);
      if (
        typeof commandId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          commandId,
        )
      )
        throw new Error("INVALID_INPUT");
      return db.reward(
        playerId,
        clock(),
        productConfig.dailyRewardIntervalSeconds * 1000,
        productConfig.firstDailyClaimDelaySeconds * 1000,
        commandId.toLowerCase(),
        (sequence) =>
          prepareWallet({ kind: "claim", playerId, claimSequence: sequence }),
      );
    },
  };
}
