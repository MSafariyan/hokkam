import { createHash, createHmac, randomInt, randomUUID } from "node:crypto";
import { productConfig } from "@hokkam/config";
import { type IdentityDatabase, type LobbyIntent } from "@hokkam/database";
import { prepareWallet } from "./wallet.js";

const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const uuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );

export function lobbyService(
  db: IdentityDatabase,
  auth: { authenticate(token: unknown): Promise<{ playerId: string }> },
  inviteSecret: Buffer,
  limits: { publicTtlMs: number; privateTtlMs: number },
  clock = Date.now,
  orderPublicSeats: (players: readonly string[]) => readonly string[] = (
    players,
  ) => {
    const ordered = [...players];
    for (let i = ordered.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [ordered[i], ordered[j]] = [ordered[j]!, ordered[i]!];
    }
    return ordered;
  },
) {
  if (inviteSecret.length < 32) throw new Error("Missing invite key");
  const invite = (id: string) =>
    createHmac("sha256", inviteSecret).update(id).digest("hex");
  return {
    async tables(token: unknown) {
      await auth.authenticate(token);
      const counts = await db.publicQueueCounts();
      return productConfig.tableEntryCoins.map((tier) => ({
        tier,
        pot: tier * productConfig.playersPerMatch,
        payout: tier * productConfig.teamSize,
        waiting: counts.find((row) => row.tier === tier)?.waiting ?? 0,
      }));
    },
    async current(token: unknown) {
      const { playerId } = await auth.authenticate(token);
      const room = await db.currentLobby(playerId);
      if (!room) return null;
      const { expiresMs, ...view } = room;
      if (view.status === "OPEN" && Number(expiresMs) <= clock()) {
        await db.expireLobby(clock(), prepareWallet);
        return null;
      }
      return view.private && view.owner
        ? { ...view, inviteToken: invite(view.roomId) }
        : view;
    },
    async execute(
      token: unknown,
      commandId: unknown,
      input: {
        kind: string;
        tier?: number;
        roomId?: string;
        inviteToken?: string;
      },
    ) {
      const { playerId } = await auth.authenticate(token);
      if (!uuid(commandId) || !input || typeof input !== "object")
        throw new Error("INVALID_INPUT");
      let intent: LobbyIntent;
      if (input.kind === "join") {
        const tier = input.tier;
        if (tier === undefined || !productConfig.tableEntryCoins.includes(tier))
          throw new Error("INVALID_INPUT");
        intent = { kind: "join", tier };
      } else if (input.kind === "create") {
        if (input.tier !== undefined) throw new Error("INVALID_INPUT");
        const roomId = randomUUID();
        intent = {
          kind: "create",
          roomId,
          inviteHash: hash(invite(roomId)),
        };
      } else if (input.kind === "invite") {
        if (
          typeof input.inviteToken !== "string" ||
          !/^[a-f0-9]{64}$/.test(input.inviteToken)
        )
          throw new Error("INVALID_INPUT");
        intent = { kind: "invite", inviteHash: hash(input.inviteToken) };
      } else if (input.kind === "leave" || input.kind === "start") {
        if (!uuid(input.roomId)) throw new Error("INVALID_INPUT");
        intent = { kind: input.kind, roomId: input.roomId };
      } else throw new Error("INVALID_INPUT");
      const fingerprint = hash(
        JSON.stringify([
          input.kind,
          input.tier ?? null,
          input.roomId ?? null,
          input.inviteToken ?? null,
        ]),
      );
      const result = await db.lobby(
        playerId,
        commandId.toLowerCase(),
        intent,
        clock(),
        limits.publicTtlMs,
        limits.privateTtlMs,
        prepareWallet,
        fingerprint,
        orderPublicSeats,
      );
      return input.kind === "create"
        ? { ...result, inviteToken: invite(result.roomId) }
        : result;
    },
  };
}
