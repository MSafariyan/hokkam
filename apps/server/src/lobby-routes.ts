import { Hono } from "hono";
import { isLobbyCommand } from "@hokkam/contracts";
import type { lobbyService } from "./lobby.js";
import type { rewardService } from "./rewards.js";
import { telegramInviteLink } from "./invite-link.js";

const errors: Record<string, 400 | 401 | 403 | 404 | 409 | 429 | 503> = {
  INVALID_INPUT: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  INSUFFICIENT_COINS: 409,
  CLAIM_NOT_READY: 409,
  ROOM_FULL: 409,
  ALREADY_IN_MATCH: 409,
  WRONG_PHASE: 409,
  IDEMPOTENCY_CONFLICT: 409,
  RATE_LIMITED: 429,
  TEMPORARY_UNAVAILABLE: 503,
};

export function lobbyRoutes(
  lobby: ReturnType<typeof lobbyService>,
  rewards: ReturnType<typeof rewardService>,
  link?: { bot: string; app: string },
) {
  const routes = new Hono();
  routes.use("*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    await next();
  });
  const token = (header: string | undefined) =>
    header?.startsWith("Bearer ") ? header.slice(7) : null;
  const failure = (error: unknown) => {
    const code = error instanceof Error ? error.message : "";
    const status = errors[code] ?? 503;
    return Response.json(
      { code: errors[code] ? code : "TEMPORARY_UNAVAILABLE" },
      { status },
    );
  };
  const body = async (request: Request): Promise<Record<string, unknown>> => {
    if (!request.headers.get("content-type")?.startsWith("application/json"))
      throw new Error("INVALID_INPUT");
    const reader = request.body?.getReader();
    if (!reader) throw new Error("INVALID_INPUT");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 4096) {
        await reader.cancel();
        throw new Error("INVALID_INPUT");
      }
      chunks.push(part.value);
    }
    try {
      const value: unknown = JSON.parse(Buffer.concat(chunks).toString());
      if (value && typeof value === "object" && !Array.isArray(value))
        return value as Record<string, unknown>;
    } catch {
      /* Invalid JSON. */
    }
    throw new Error("INVALID_INPUT");
  };
  routes.get("/wallet", async (c) => {
    try {
      return c.json({
        ...(await rewards.get(token(c.req.header("authorization")))),
        serverNow: new Date().toISOString(),
      });
    } catch (error) {
      return failure(error);
    }
  });
  routes.post("/wallet/claim", async (c) => {
    try {
      const input = await body(c.req.raw);
      return c.json(
        await rewards.claim(
          token(c.req.header("authorization")),
          input.commandId,
        ),
      );
    } catch (error) {
      return failure(error);
    }
  });
  routes.get("/lobby/tables", async (c) => {
    try {
      return c.json(await lobby.tables(token(c.req.header("authorization"))));
    } catch (error) {
      return failure(error);
    }
  });
  routes.get("/lobby/current", async (c) => {
    try {
      const room = await lobby.current(token(c.req.header("authorization")));
      return c.json(
        room && "inviteToken" in room && link
          ? {
              ...room,
              inviteLink: telegramInviteLink(
                link.bot,
                link.app,
                room.inviteToken,
              ),
            }
          : room,
      );
    } catch (error) {
      return failure(error);
    }
  });
  routes.post("/lobby/command", async (c) => {
    try {
      const input = await body(c.req.raw);
      if (
        Object.keys(input).some(
          (key) => !["commandId", "intent"].includes(key),
        ) ||
        !isLobbyCommand(input.intent)
      )
        throw new Error("INVALID_INPUT");
      return c.json(
        await lobby.execute(
          token(c.req.header("authorization")),
          input.commandId,
          input.intent,
        ),
      );
    } catch (error) {
      return failure(error);
    }
  });
  return routes;
}
