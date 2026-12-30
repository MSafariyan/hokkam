export type WalletView = {
  available: number;
  reserved: number;
  nextEligibleAt: string;
  serverNow: string;
};

export type TableView = {
  tier: number;
  pot: number;
  payout: number;
  waiting: number;
};

export type RoomView = {
  roomId: string;
  status: "OPEN" | "STARTING";
  tier: number | null;
  players: number;
  private: boolean;
  owner: boolean;
  inviteToken?: string;
  inviteLink?: string;
};

export type LobbyCommand =
  | { kind: "join"; tier: number }
  | { kind: "create" }
  | { kind: "invite"; inviteToken: string }
  | { kind: "leave"; roomId: string };

export function isLobbyCommand(value: unknown): value is LobbyCommand {
  if (!value || typeof value !== "object" || !("kind" in value)) return false;
  const keys = Object.keys(value);
  const only = (...allowed: string[]) =>
    keys.every((key) => allowed.includes(key));
  switch (value.kind) {
    case "create":
      return only("kind");
    case "join":
      return (
        only("kind", "tier") &&
        "tier" in value &&
        typeof value.tier === "number" &&
        Number.isSafeInteger(value.tier) &&
        value.tier > 0
      );
    case "invite":
      return (
        only("kind", "inviteToken") &&
        "inviteToken" in value &&
        typeof value.inviteToken === "string" &&
        /^[a-f0-9]{64}$/.test(value.inviteToken)
      );
    case "leave":
      return (
        only("kind", "roomId") &&
        "roomId" in value &&
        typeof value.roomId === "string" &&
        /^[a-f0-9-]{36}$/i.test(value.roomId)
      );
    default:
      return false;
  }
}
