import { createHash } from "node:crypto";
import { productConfig } from "@hokkam/config";
import { LedgerError, type WalletRequest } from "@hokkam/database";
import {
  createWallet,
  WalletError,
  type Operation,
} from "@hokkam/wallet-engine";

const wallet = createWallet(productConfig);

// Internal only. The calling service supplies verified identity and durable match state.
export function prepareWallet(op: Operation): WalletRequest {
  const { draft, validate } = wallet.prepare(op);
  const reference = "matchId" in op ? op.matchId : op.playerId;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(draft))
    .digest("hex");
  return {
    reference,
    fingerprint,
    draft,
    validate(balances) {
      try {
        validate(balances);
      } catch (error) {
        if (error instanceof WalletError) throw new LedgerError(error.code);
        throw error;
      }
    },
  };
}
