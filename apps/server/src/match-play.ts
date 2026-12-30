import { randomUUID } from "node:crypto";
import { Room, ServerError, type Client } from "@colyseus/core";
import { isUuid, parsePlayCommand } from "@hokkam/contracts";
import {
  projectPrivate,
  projectPublic,
  type MatchState,
} from "@hokkam/game-engine";
import type { matchService } from "./match-service.js";
import { rateLimiter } from "./rate-limit.js";
import { telemetry } from "./telemetry.js";

type Actor = { playerId: string; matchId: string; generation: string };
type Service = ReturnType<typeof matchService>;
function failure(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  return [
    "FORBIDDEN",
    "NOT_FOUND",
    "IDEMPOTENCY_CONFLICT",
    "STALE_VERSION",
    "UNAUTHENTICATED",
  ].includes(message)
    ? message
    : "TEMPORARY_UNAVAILABLE";
}
export function matchRoom(
  service: Service,
  identity: { authenticate(token: unknown): Promise<{ playerId: string }> },
): new () => Room {
  const authGlobal = rateLimiter(600, 60000, 1);
  const authPlayer = rateLimiter(30, 60000, 4096);
  const commandPlayer = rateLimiter(20, 1000, 4096);
  return class MatchRoom extends Room {
    private matchId = "";
    private queue: Promise<void> = Promise.resolve();
    private pending = 0;
    private published = -1;
    private actors = new Map<string, Actor>();
    private rates = new Map<string, { since: number; count: number }>();
    static override async onAuth(
      token: string,
      options: { matchId?: unknown },
    ) {
      if (!authGlobal("all")) throw new ServerError(429, "RATE_LIMITED");
      try {
        if (!isUuid(options?.matchId)) throw new Error("FORBIDDEN");
        const { playerId } = await identity.authenticate(token);
        if (!authPlayer(playerId)) throw new ServerError(429, "RATE_LIMITED");
        await service.load(options.matchId, playerId);
        return { playerId, matchId: options.matchId };
      } catch (error) {
        if (error instanceof ServerError && error.code === 429) throw error;
        throw new ServerError(401, "UNAUTHENTICATED");
      }
    }
    override onCreate(options: { matchId?: unknown }) {
      if (!isUuid(options?.matchId))
        throw new ServerError(400, "INVALID_INPUT");
      this.matchId = options.matchId;
      this.roomId = options.matchId;
      this.maxClients = 8;
      this.onMessage("command", (client, raw: unknown) =>
        this.enqueue(client, raw),
      );
      this.onMessage("resync", (client) =>
        this.enqueue(client, undefined, true),
      );
      this.clock.setInterval(() => {
        if (this.pending < 80)
          void this.schedule(async () => {
            const result = await service.step(this.matchId, { kind: "tick" });
            if (result.ok) await this.publish(result.state);
          }).catch(() => {});
      }, 1000);
    }
    private schedule(work: () => Promise<void>) {
      const operation = this.queue.then(work);
      this.queue = operation.catch(() => {});
      return operation;
    }
    override async onJoin(client: Client) {
      const auth = client.auth as
        { playerId: string; matchId: string } | undefined;
      if (!auth || auth.matchId !== this.matchId)
        throw new ServerError(403, "FORBIDDEN");
      await this.schedule(async () => {
        const actor = { ...auth, generation: randomUUID() };
        const result = await service.connection(
          this.matchId,
          actor.playerId,
          actor.generation,
          "connect",
        );
        if (!result.ok) throw new ServerError(403, "FORBIDDEN");
        for (const peer of this.clients) {
          if (this.actors.get(peer.sessionId)?.playerId === actor.playerId) {
            telemetry.reconnect();
            this.actors.delete(peer.sessionId);
            peer.leave(4000);
          }
        }
        this.actors.set(client.sessionId, actor);
        await this.publish(result.state);
        await this.sendSnapshot(client, result.state);
      });
    }
    override onLeave(client: Client) {
      const actor = this.actors.get(client.sessionId);
      this.actors.delete(client.sessionId);
      this.rates.delete(client.sessionId);
      if (actor)
        void this.schedule(async () => {
          const result = await service.connection(
            this.matchId,
            actor.playerId,
            actor.generation,
            "disconnect",
          );
          if (result.ok) await this.publish(result.state);
        }).catch(() => {});
    }
    private async sendSnapshot(client: Client, state: MatchState) {
      const actor = this.actors.get(client.sessionId);
      if (!actor) return;
      const own = projectPrivate(state, actor.playerId);
      if (!own) return;
      const publicState = projectPublic(state);
      const details =
        state.handIndex > 0 || state.phase === "MATCH_COMPLETED"
          ? await service.details(state, actor.playerId)
          : null;
      if (this.actors.get(client.sessionId) !== actor) return;
      client.send("snapshot", {
        serverNowMs: Date.now(),
        public: {
          ...publicState,
          settlement:
            state.phase === "MATCH_COMPLETED"
              ? details?.settlement
                ? "SETTLED"
                : "PENDING"
              : publicState.settlement,
        },
        private: own,
        details,
      });
    }
    private async publish(state: MatchState) {
      if (state.version <= this.published) return;
      for (const peer of this.clients) await this.sendSnapshot(peer, state);
      this.published = state.version;
    }
    private enqueue(client: Client, raw: unknown, resync = false) {
      const now = Date.now();
      const actor = this.actors.get(client.sessionId);
      if (!actor) return;
      let rate = this.rates.get(client.sessionId);
      if (!rate || now - rate.since >= 1000) {
        rate = { since: now, count: 0 };
        this.rates.set(client.sessionId, rate);
      }
      if (
        ++rate.count > 20 ||
        !commandPlayer(actor.playerId, now) ||
        this.pending >= 80
      ) {
        client.send("error", { code: "RATE_LIMITED", retryable: true });
        return;
      }
      this.pending++;
      void this.schedule(async () => {
        const actor = this.actors.get(client.sessionId);
        if (!actor) return;
        if (resync) {
          const result = await service.step(this.matchId, { kind: "tick" });
          if (result.ok) {
            await this.publish(result.state);
            await this.sendSnapshot(client, result.state);
          }
          return;
        }
        const cmd = parsePlayCommand(raw);
        if (!cmd || cmd.matchId !== this.matchId) {
          client.send("error", { code: "INVALID_INPUT", retryable: false });
          return;
        }
        const started = performance.now();
        const result = await service.command(
          this.matchId,
          actor.playerId,
          actor.generation,
          cmd,
        );
        telemetry.command(performance.now() - started, result.ok);
        if (!result.ok) {
          client.send("error", {
            commandId: cmd.commandId,
            code: result.code,
            currentVersion: result.version,
            retryable: false,
          });
          return;
        }
        client.send("ack", {
          commandId: cmd.commandId,
          version: result.version,
          outcome: "ACCEPTED",
        });
        await this.publish(result.state);
        if (result.duplicate) await this.sendSnapshot(client, result.state);
      })
        .catch((error) => {
          telemetry.failure();
          const code = failure(error);
          client.send("error", {
            code,
            retryable: code === "TEMPORARY_UNAVAILABLE",
          });
        })
        .finally(() => {
          this.pending--;
        });
    }
  };
}
