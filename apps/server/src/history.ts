import { Hono } from "hono";
import {
  isUuid,
  type Page,
  type HistoryMatch,
  type RankingEntry,
  type HistoryDetail,
} from "@hokkam/contracts";
import type { IdentityDatabase } from "@hokkam/database";

type Auth = { authenticate(token: unknown): Promise<{ playerId: string }> };
type Kind = "history" | "ranking";
type Cursor = { kind: Kind; snapshot: string; offset: number };
const size = 20;
function decode(raw: string, kind: Kind): Cursor {
  if (raw.length > 12000 || !/^[A-Za-z0-9_-]+$/.test(raw))
    throw new Error("INVALID_INPUT");
  let c: Partial<Cursor>;
  try {
    c = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    ) as Partial<Cursor>;
  } catch {
    throw new Error("INVALID_INPUT");
  }
  if (
    !c ||
    c.kind !== kind ||
    typeof c.snapshot !== "string" ||
    !/^\d+:\d+:(?:\d+(?:,\d+)*)?$/.test(c.snapshot) ||
    !Number.isSafeInteger(c.offset) ||
    c.offset! < 0 ||
    c.offset! > 1000000
  )
    throw new Error("INVALID_INPUT");
  return c as Cursor;
}
export function historyService(db: IdentityDatabase, auth: Auth) {
  async function page<T>(
    kind: Kind,
    raw: string | null,
    read: (w: {
      snapshot: string;
      offset: number;
      limit: number;
    }) => Promise<T[]>,
  ): Promise<Page<T>> {
    const cursor = raw
      ? decode(raw, kind)
      : { kind, snapshot: await db.historyWindow(), offset: 0 };
    const rows = await read({ ...cursor, limit: size + 1 });
    return {
      items: rows.slice(0, size),
      nextCursor:
        rows.length > size
          ? Buffer.from(
              JSON.stringify({ ...cursor, offset: cursor.offset + size }),
            ).toString("base64url")
          : null,
    };
  }
  return {
    async history(
      token: unknown,
      cursor: string | null,
    ): Promise<Page<HistoryMatch>> {
      const { playerId } = await auth.authenticate(token);
      return page("history", cursor, (w) => db.matchHistory(playerId, w));
    },
    async detail(token: unknown, id: string): Promise<HistoryDetail> {
      const { playerId } = await auth.authenticate(token);
      if (!isUuid(id)) throw new Error("INVALID_INPUT");
      const detail = await db.historyDetail(
        playerId,
        id,
        await db.historyWindow(),
      );
      if (!detail) throw new Error("NOT_FOUND");
      return detail;
    },
    async ranking(
      token: unknown,
      cursor: string | null,
    ): Promise<Page<RankingEntry>> {
      await auth.authenticate(token);
      return page("ranking", cursor, (w) => db.leaderboard(w));
    },
  };
}
export function historyRoutes(service: ReturnType<typeof historyService>) {
  const routes = new Hono();
  routes.use("*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    await next();
  });
  const token = (header: string | undefined) =>
    header?.startsWith("Bearer ") ? header.slice(7) : null;
  const failure = (error: unknown) => {
    const code = error instanceof Error ? error.message : "";
    const status =
      code === "UNAUTHENTICATED"
        ? 401
        : code === "INVALID_INPUT"
          ? 400
          : code === "NOT_FOUND"
            ? 404
            : 503;
    return Response.json(
      { code: status === 503 ? "TEMPORARY_UNAVAILABLE" : code },
      { status },
    );
  };
  routes.get("/history", async (c) => {
    try {
      return c.json(
        await service.history(
          token(c.req.header("authorization")),
          c.req.query("cursor") ?? null,
        ),
      );
    } catch (e) {
      return failure(e);
    }
  });
  routes.get("/history/:id", async (c) => {
    try {
      return c.json(
        await service.detail(
          token(c.req.header("authorization")),
          c.req.param("id"),
        ),
      );
    } catch (e) {
      return failure(e);
    }
  });
  routes.get("/leaderboard", async (c) => {
    try {
      return c.json(
        await service.ranking(
          token(c.req.header("authorization")),
          c.req.query("cursor") ?? null,
        ),
      );
    } catch (e) {
      return failure(e);
    }
  });
  return routes;
}
