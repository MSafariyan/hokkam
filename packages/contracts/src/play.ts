export type PlayCommand = {
  protocolVersion: 1;
  commandId: string;
  matchId: string;
  expectedVersion: number;
} & (
  | { type: "selectTrump"; payload: { suit: string } }
  | { type: "playCard"; payload: { cardId: string } }
);

export const isUuid = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);

function object(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function keys(v: Record<string, unknown>, allowed: string[]) {
  return Object.keys(v).every((k) => allowed.includes(k));
}
export function parsePlayCommand(v: unknown): PlayCommand | null {
  if (
    !object(v) ||
    !keys(v, [
      "protocolVersion",
      "commandId",
      "matchId",
      "expectedVersion",
      "type",
      "payload",
    ]) ||
    v.protocolVersion !== 1 ||
    !isUuid(v.commandId) ||
    !isUuid(v.matchId) ||
    typeof v.expectedVersion !== "number" ||
    !Number.isSafeInteger(v.expectedVersion) ||
    v.expectedVersion < 0 ||
    !object(v.payload)
  )
    return null;
  const base = {
    protocolVersion: 1 as const,
    commandId: v.commandId,
    matchId: v.matchId,
    expectedVersion: v.expectedVersion,
  };
  if (
    v.type === "selectTrump" &&
    keys(v.payload, ["suit"]) &&
    typeof v.payload.suit === "string" &&
    /^[SHDC]$/.test(v.payload.suit)
  )
    return { ...base, type: v.type, payload: { suit: v.payload.suit } };
  if (
    v.type === "playCard" &&
    keys(v.payload, ["cardId"]) &&
    typeof v.payload.cardId === "string" &&
    /^[2-9TJQKA][SHDC]$/.test(v.payload.cardId)
  )
    return { ...base, type: v.type, payload: { cardId: v.payload.cardId } };
  return null;
}
