export type SignalLevel =
  "unknown" | "excellent" | "good" | "fair" | "weak" | "disconnected";
export type SignalHistory = {
  level: SignalLevel;
  candidate: SignalLevel | null;
  streak: number;
};
export const initialSignal: SignalHistory = {
  level: "unknown",
  candidate: null,
  streak: 0,
};

// Round-trip game-room latency, not the device's physical Wi-Fi strength.
export function recordSignal(
  previous: SignalHistory,
  rtt: number | null,
): SignalHistory {
  const level: SignalLevel =
    rtt === null || !Number.isFinite(rtt) || rtt > 1000
      ? "weak"
      : rtt > 450
        ? "fair"
        : rtt > 180
          ? "good"
          : "excellent";
  if (previous.level === "unknown") {
    if (level !== "weak") return { level, candidate: null, streak: 0 };
  } else if (previous.level === level)
    return { level, candidate: null, streak: 0 };
  const streak = previous.candidate === level ? previous.streak + 1 : 1;
  return streak >= 2
    ? { level, candidate: null, streak: 0 }
    : { level: previous.level, candidate: level, streak };
}
