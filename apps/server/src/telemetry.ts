// Process-local aggregates only. No identifiers, tokens, cards or payloads.
const bounds = [10, 25, 50, 100, 250, 500, 1000, Infinity];
const buckets = bounds.map(() => 0);
const counters = {
  commands: 0,
  rejected: 0,
  sessionReplacements: 0,
  failures: 0,
};

export const telemetry = {
  command(ms: number, accepted: boolean) {
    counters.commands++;
    if (!accepted) counters.rejected++;
    const index = bounds.findIndex((bound) => ms <= bound);
    buckets[index < 0 ? buckets.length - 1 : index]!++;
  },
  reconnect() {
    counters.sessionReplacements++;
  },
  failure() {
    counters.failures++;
  },
  snapshot() {
    let cumulative = 0;
    return {
      ...counters,
      commandLatencyMs: bounds.map((bound, i) => ({
        le: Number.isFinite(bound) ? bound : "infinity",
        count: (cumulative += buckets[i]!),
      })),
    };
  },
};
