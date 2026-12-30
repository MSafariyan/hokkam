import product from "../../../config/product.json" with { type: "json" };
import policies from "../../../config/policies.json" with { type: "json" };

export const turnDurationMs = policies.timeouts.turnSeconds * 1000;
export const matchTimeoutPolicy = Object.freeze({
  reconnectMs: policies.timeouts.reconnectSeconds * 1000,
  consecutiveMisses: policies.timeouts.consecutiveMissesToForfeit,
});

export const productConfig = Object.freeze({
  ...product,
  tableEntryCoins: Object.freeze([...product.tableEntryCoins]),
});
