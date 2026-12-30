import { productConfig } from "@hokkam/config";
import { isLobbyCommand, type RoomView } from "@hokkam/contracts";

// Loaded only by the Vite development mock. It never authenticates to the server.
export function mockLobby(): typeof fetch {
  const params = new URLSearchParams(location.search);
  let available =
    params.get("balance") === "empty" ? 0 : productConfig.welcomeCoins;
  let reserved = 0;
  let room: RoomView | null = null;
  let next = Date.now() + productConfig.firstDailyClaimDelaySeconds * 1000;
  if (params.get("claim") === "ready") next = Date.now() - 1000;
  const receipts = new Map<string, unknown>();
  let loseResponse = params.get("lost") === "1";
  const committed = (id: string, result: unknown) => {
    receipts.set(id, result);
    if (loseResponse) {
      loseResponse = false;
      throw new TypeError("Simulated lost response");
    }
    return Response.json(result);
  };
  return async (input, init) => {
    const path = String(input);
    const reply = (value: unknown, status = 200) =>
      Response.json(value, { status });
    const fail = (code: string) => reply({ code }, 409);
    if (params.get("offline") === "1")
      return reply({ code: "TEMPORARY_UNAVAILABLE" }, 503);
    if (path === "/wallet")
      return reply({
        available,
        reserved,
        nextEligibleAt: new Date(next).toISOString(),
        serverNow: new Date().toISOString(),
      });
    if (path === "/lobby/tables" && params.get("tables") === "empty")
      return reply([]);
    if (path === "/lobby/tables")
      return reply(
        productConfig.tableEntryCoins.map((tier) => ({
          tier,
          pot: tier * productConfig.playersPerMatch,
          payout: tier * productConfig.teamSize,
          waiting:
            room && !room.private && room.tier === tier ? room.players : 0,
        })),
      );
    if (path === "/lobby/current") return reply(room);
    let body: { commandId?: string; intent?: unknown };
    try {
      body = JSON.parse(String(init?.body)) as typeof body;
    } catch {
      return fail("INVALID_INPUT");
    }
    if (!body.commandId) return fail("INVALID_INPUT");
    if (receipts.has(body.commandId))
      return reply(receipts.get(body.commandId));
    if (path === "/wallet/claim") {
      if (Date.now() < next) return fail("CLAIM_NOT_READY");
      available += productConfig.dailyRewardCoins;
      next = Date.now() + productConfig.dailyRewardIntervalSeconds * 1000;
      const result = {
        available,
        reserved,
        credited: productConfig.dailyRewardCoins,
        nextEligibleAt: new Date(next).toISOString(),
      };
      return committed(body.commandId, result);
    }
    if (path !== "/lobby/command" || !isLobbyCommand(body.intent))
      return fail("INVALID_INPUT");
    const intent = body.intent;
    if (intent.kind === "leave") {
      if (!room || room.roomId !== intent.roomId) return fail("WRONG_PHASE");
      if (room.tier !== null) {
        available += reserved;
        reserved = 0;
      }
      room = null;
    } else {
      if (room) return fail("ALREADY_IN_MATCH");
      const tier = intent.kind === "join" ? intent.tier : null;
      if (tier !== null && !productConfig.tableEntryCoins.includes(tier))
        return fail("INVALID_INPUT");
      if (tier !== null) {
        if (available < tier) return fail("INSUFFICIENT_COINS");
        available -= tier;
        reserved += tier;
      }
      room = {
        roomId: crypto.randomUUID(),
        status: "OPEN",
        tier,
        players: 1,
        private: intent.kind !== "join",
        owner: intent.kind !== "invite",
        ...(intent.kind === "create" ? { inviteToken: "a".repeat(64) } : {}),
      };
    }
    const result = {
      roomId: room?.roomId ?? "",
      status: room?.status ?? "CANCELLED",
    };
    return committed(body.commandId, result);
  };
}
