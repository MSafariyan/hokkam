import type {
  LobbyCommand,
  RoomView,
  TableView,
  WalletView,
} from "@hokkam/contracts";
import { authenticatedRequest, type Session } from "./launch.js";

export class ApiError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object";
const count = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const date = (v: unknown): v is string =>
  typeof v === "string" && Number.isFinite(Date.parse(v));

function wallet(v: unknown): WalletView {
  if (
    !object(v) ||
    !count(v.available) ||
    !count(v.reserved) ||
    !date(v.nextEligibleAt) ||
    !date(v.serverNow)
  )
    throw new ApiError("TEMPORARY_UNAVAILABLE");
  return {
    available: v.available,
    reserved: v.reserved,
    nextEligibleAt: v.nextEligibleAt,
    serverNow: v.serverNow,
  };
}
function tables(v: unknown): TableView[] {
  if (!Array.isArray(v)) throw new ApiError("TEMPORARY_UNAVAILABLE");
  return v.map((row: unknown) => {
    if (
      !object(row) ||
      !count(row.tier) ||
      !count(row.pot) ||
      !count(row.payout) ||
      !count(row.waiting)
    )
      throw new ApiError("TEMPORARY_UNAVAILABLE");
    return {
      tier: row.tier,
      pot: row.pot,
      payout: row.payout,
      waiting: row.waiting,
    };
  });
}
function room(v: unknown): RoomView | null {
  if (v === null) return null;
  if (
    !object(v) ||
    typeof v.roomId !== "string" ||
    !/^[a-f0-9-]{36}$/i.test(v.roomId) ||
    (v.status !== "OPEN" && v.status !== "STARTING") ||
    !(
      (v.tier === null && v.private === true) ||
      (count(v.tier) && v.tier > 0)
    ) ||
    !count(v.players) ||
    v.players > 4 ||
    typeof v.private !== "boolean" ||
    typeof v.owner !== "boolean"
  )
    throw new ApiError("TEMPORARY_UNAVAILABLE");
  return {
    roomId: v.roomId,
    status: v.status,
    tier: v.tier,
    players: v.players,
    private: v.private,
    owner: v.owner,
    ...(typeof v.inviteToken === "string" &&
    /^[a-f0-9]{64}$/.test(v.inviteToken)
      ? { inviteToken: v.inviteToken }
      : {}),
    ...(typeof v.inviteLink === "string" &&
    /^https:\/\/t\.me\/[A-Za-z0-9_]+\/[A-Za-z0-9_]+\?startapp=invite_[a-f0-9]{64}$/.test(
      v.inviteLink,
    )
      ? { inviteLink: v.inviteLink }
      : {}),
  };
}
export function lobbyApi(session: Session, request: typeof fetch = fetch) {
  async function call(path: string, body?: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await authenticatedRequest(session, path, request, body);
    } catch (error) {
      if (error instanceof Error && error.message === "REOPEN") throw error;
      throw new ApiError("TEMPORARY_UNAVAILABLE");
    }
    let value: unknown;
    try {
      value = await response.json();
    } catch {
      throw new ApiError("TEMPORARY_UNAVAILABLE");
    }
    if (!response.ok)
      throw new ApiError(
        object(value) && typeof value.code === "string"
          ? value.code
          : "TEMPORARY_UNAVAILABLE",
      );
    return value;
  }
  return {
    async snapshot() {
      const [w, t, r] = await Promise.all([
        call("/wallet"),
        call("/lobby/tables"),
        call("/lobby/current"),
      ]);
      return {
        wallet: wallet(w),
        tables: tables(t),
        room: room(r),
        receivedAt: performance.now(),
      };
    },
    claim: (commandId: string) => call("/wallet/claim", { commandId }),
    command: (commandId: string, intent: LobbyCommand) =>
      call("/lobby/command", { commandId, intent }),
  };
}

export function parseInvite(value: string): string | null {
  let code = value.trim();
  if (code.startsWith("https://t.me/")) {
    try {
      const url = new URL(code);
      if (url.hostname !== "t.me" || url.port || url.username || url.password)
        return null;
      code = url.searchParams.get("startapp") ?? "";
    } catch {
      return null;
    }
  }
  if (code.startsWith("invite_")) code = code.slice(7);
  return /^[a-f0-9]{64}$/.test(code) ? code : null;
}
