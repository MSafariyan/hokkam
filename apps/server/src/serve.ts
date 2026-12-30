import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { matchRoom } from "./match-play.js";
import { matchService } from "./match-service.js";
import { Readable } from "node:stream";
import { openIdentityDatabase } from "@hokkam/database";
import { app } from "./index.js";
import { identityService } from "./identity/sessions.js";
import { identityRoutes } from "./identity/routes.js";
import { telegramBotRoutes, telegramSender } from "./telegram-bot.js";
import { lobbyService } from "./lobby.js";
import { rewardService } from "./rewards.js";
import { lobbyRoutes } from "./lobby-routes.js";
import { prepareWallet } from "./wallet.js";
import { historyRoutes, historyService } from "./history.js";
import { rateLimiter } from "./rate-limit.js";
import type { TechnicalEvent } from "@hokkam/database";
import { telemetry } from "./telemetry.js";

const {
  DATABASE_URL,
  TELEGRAM_BOT_TOKEN,
  TELEGRAM_WEBHOOK_SECRET,
  TELEGRAM_MINI_APP_URL,
  LOBBY_INVITE_SECRET,
  TELEGRAM_BOT_USERNAME,
  TELEGRAM_APP_SHORT_NAME,
} = process.env;
if (!DATABASE_URL || !TELEGRAM_BOT_TOKEN)
  throw new Error("Missing server configuration");
const db = openIdentityDatabase(DATABASE_URL);
const report = (event: TechnicalEvent) => {
  void db
    .technicalLog(event)
    .catch(() => console.error("Technical log unavailable"));
};
const identity = identityService(db, TELEGRAM_BOT_TOKEN);
app.route("/", identityRoutes(identity));
app.route("/", historyRoutes(historyService(db, identity)));
let expiryTimer: ReturnType<typeof setInterval> | undefined;
if (LOBBY_INVITE_SECRET) {
  if (!/^[a-f0-9]{64}$/i.test(LOBBY_INVITE_SECRET))
    throw new Error("Invalid lobby configuration");
  const lobby = lobbyService(
    db,
    identity,
    Buffer.from(LOBBY_INVITE_SECRET, "hex"),
    {
      publicTtlMs: 120000,
      privateTtlMs: 1800000,
    },
  );
  app.route(
    "/",
    lobbyRoutes(
      lobby,
      rewardService(db, identity),
      TELEGRAM_BOT_USERNAME && TELEGRAM_APP_SHORT_NAME
        ? { bot: TELEGRAM_BOT_USERNAME, app: TELEGRAM_APP_SHORT_NAME }
        : undefined,
    ),
  );
  expiryTimer = setInterval(() => {
    void db.expireLobby(Date.now(), prepareWallet).catch(() => {
      report("LOBBY_SWEEP_FAILED");
    });
  }, 15000);
  expiryTimer.unref();
}
if (TELEGRAM_WEBHOOK_SECRET && TELEGRAM_MINI_APP_URL) {
  app.route(
    "/",
    telegramBotRoutes({
      miniAppUrl: TELEGRAM_MINI_APP_URL,
      webhookSecret: TELEGRAM_WEBHOOK_SECRET,
      send: telegramSender(TELEGRAM_BOT_TOKEN),
    }),
  );
}
const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 0 || port > 65535)
  throw new Error("Invalid listener configuration");
let ledgerHealthy = false;
let draining = false;
app.get("/ready", async (c) => {
  c.header("Cache-Control", "no-store");
  if (draining || !ledgerHealthy || !LOBBY_INVITE_SECRET)
    return c.json({ status: "unavailable" }, 503);
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        db.readiness(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("Timeout")), 2000);
          timer.unref();
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
    return c.json({ status: "ready" });
  } catch {
    return c.json({ status: "unavailable" }, 503);
  }
});
if (process.env.LOCAL_READINESS_METRICS === "1")
  app.get("/metrics", (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(telemetry.snapshot());
  });
const httpGlobal = rateLimiter(6000, 60000, 1);
const httpClient = rateLimiter(180, 60000, 4096);
const exchangeClient = rateLimiter(20, 60000, 4096);
const handleHttp = async (req: IncomingMessage, res: ServerResponse) => {
  try {
    // Ignore forwarded headers until a trusted proxy is explicitly configured.
    const address = req.socket.remoteAddress ?? "unknown";
    if (
      !httpGlobal("all") ||
      !httpClient(address) ||
      (req.url?.split("?")[0] === "/auth/exchangeTelegram" &&
        !exchangeClient(address))
    ) {
      res
        .writeHead(429, { "Retry-After": "60", "Cache-Control": "no-store" })
        .end();
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      const data = Buffer.from(chunk);
      size += data.length;
      if (size > 20000) {
        res.writeHead(413).end();
        return;
      }
      chunks.push(data);
    }
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) value.forEach((v) => headers.append(key, v));
      else if (value !== undefined) headers.set(key, value);
    }
    const method = req.method ?? "GET";
    const request = new Request("http://localhost" + (req.url ?? "/"), {
      method,
      headers,
      ...(method !== "GET" && method !== "HEAD"
        ? { body: Buffer.concat(chunks) }
        : {}),
    });
    const response = await app.fetch(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body)
      Readable.fromWeb(
        response.body as import("node:stream/web").ReadableStream,
      ).pipe(res);
    else res.end();
  } catch {
    if (!res.headersSent) res.writeHead(503);
    res.end();
  }
};
const server = createServer();
const realtime = new Server({
  transport: new WebSocketTransport({ server, maxPayload: 4096 }),
  gracefullyShutdown: false,
  greet: false,
  auth: false,
  express: (app) => {
    app.use((req: IncomingMessage, res: ServerResponse) => {
      void handleHttp(req, res);
    });
  },
});
const matches = matchService(db);
await matches.sweep(true);
const checkLedger = async () => {
  const discrepancies = await db.reconcile();
  ledgerHealthy = discrepancies.length === 0;
  if (discrepancies.length) report("LEDGER_DRIFT");
};
await checkLedger();
const reconciliationTimer = setInterval(() => {
  void checkLedger().catch(() => {
    ledgerHealthy = false;
    report("LEDGER_UNAVAILABLE");
  });
}, 60_000);
reconciliationTimer.unref();
let sweeping = false;
const matchTimer = setInterval(() => {
  if (sweeping) return;
  sweeping = true;
  void matches
    .sweep()
    .catch(() => {
      report("MATCH_SWEEP_FAILED");
    })
    .finally(() => {
      sweeping = false;
    });
}, 1000);
matchTimer.unref();
await db.pruneTechnicalLogs();
const logRetentionTimer = setInterval(() => {
  void db
    .pruneTechnicalLogs()
    .catch(() => console.error("Log retention unavailable"));
}, 3600000);
logRetentionTimer.unref();
realtime.define("match", matchRoom(matches, identity)).filterBy(["matchId"]);
await realtime.serverless();
server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  if (address && typeof address !== "string")
    process.send?.({ port: address.port });
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    draining = true;
    if (expiryTimer) clearInterval(expiryTimer);
    clearInterval(matchTimer);
    clearInterval(reconciliationTimer);
    clearInterval(logRetentionTimer);
    void realtime.gracefullyShutdown(false).finally(() => {
      server.close(() => {
        void db.close();
      });
    });
  });
}
