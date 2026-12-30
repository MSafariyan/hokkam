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
  tier: number;
  players: number;
  private: boolean;
  owner: boolean;
  inviteToken?: string;
  inviteLink?: string;
};

export type LobbyCommand =
  | { kind: "join" | "create"; tier: number }
  | { kind: "invite"; inviteToken: string }
  | { kind: "leave"; roomId: string };

export function isLobbyCommand(value: unknown): value is LobbyCommand {
  if (!value || typeof value !== "object" || !("kind" in value)) return false;
  switch (value.kind) {
    case "join":
    case "create":
      return (
        "tier" in value &&
        typeof value.tier === "number" &&
        Number.isSafeInteger(value.tier) &&
        value.tier > 0
      );
    case "invite":
      return (
        "inviteToken" in value &&
        typeof value.inviteToken === "string" &&
        /^[a-f0-9]{64}$/.test(value.inviteToken)
      );
    case "leave":
      return (
        "roomId" in value &&
        typeof value.roomId === "string" &&
        /^[a-f0-9-]{36}$/i.test(value.roomId)
      );
    default:
      return false;
  }
}
