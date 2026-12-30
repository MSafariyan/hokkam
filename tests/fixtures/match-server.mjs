import { createServer } from "node:http";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { openIdentityDatabase } from "@hokkam/database";
import { identityService } from "../../apps/server/dist/identity/sessions.js";
import { matchRoom } from "../../apps/server/dist/match-play.js";
import { matchService } from "../../apps/server/dist/match-service.js";

const db = openIdentityDatabase(process.env.TEST_DATABASE_URL);
const identity = identityService(
  db,
  "synthetic-fixture-only",
  () => 1800000000000,
);
const http = createServer();
const realtime = new Server({
  transport: new WebSocketTransport({ server: http, maxPayload: 4096 }),
  gracefullyShutdown: false,
  greet: false,
  auth: false,
});
const matches = matchService(db);
await matches.sweep(true);
const timer = setInterval(() => {
  void matches.sweep();
}, 1000);
timer.unref();
realtime.define("match", matchRoom(matches, identity)).filterBy(["matchId"]);
await realtime.serverless();
http.listen(Number(process.env.TEST_PORT ?? 0), "127.0.0.1", () =>
  process.send({ port: http.address().port }),
);
