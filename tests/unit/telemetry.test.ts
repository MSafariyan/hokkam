import { expect, test } from "vitest";
import { telemetry } from "../../apps/server/src/telemetry.js";

test("telemetry exposes only aggregate cumulative counters", () => {
  telemetry.command(8, true);
  telemetry.command(40, false);
  telemetry.reconnect();
  telemetry.failure();
  const snapshot = telemetry.snapshot();
  expect(snapshot).toMatchObject({
    commands: 2,
    rejected: 1,
    sessionReplacements: 1,
    failures: 1,
  });
  expect(snapshot.commandLatencyMs[0]?.count).toBe(1);
  expect(snapshot.commandLatencyMs[2]?.count).toBe(2);
  expect(snapshot.commandLatencyMs.at(-1)?.count).toBe(2);
  expect(Object.keys(snapshot).sort()).toEqual([
    "commandLatencyMs",
    "commands",
    "failures",
    "rejected",
    "sessionReplacements",
  ]);
});
