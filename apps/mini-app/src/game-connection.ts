import { useCallback, useEffect, useRef, useState } from "react";
import {
  parseGameSnapshot,
  parsePlayCommand,
  type GameSnapshot,
  type PlayCommand,
} from "@hokkam/contracts";
import type { Room } from "@colyseus/sdk";
import type { Session } from "./launch.js";
import { initialSignal, recordSignal } from "./connection-quality.js";

export function useGameConnection(session: Session, matchId: string) {
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [connection, setConnection] = useState<
    "connecting" | "online" | "offline" | "replaced"
  >("connecting");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [signal, setSignal] = useState(initialSignal);
  const [clock, setClock] = useState(() => ({
    serverMs: Date.now(),
    localMs: performance.now(),
  }));
  const roomRef = useRef<Room | null>(null);
  const current = useRef<GameSnapshot | null>(null);
  const pending = useRef<PlayCommand | null>(null);
  const ackVersion = useRef<number | null>(null);
  const storageKey =
    "hokkam:command:" + session.player.playerId + ":" + matchId;
  const save = useCallback(
    (command: PlayCommand | null) => {
      pending.current = command;
      try {
        if (command)
          sessionStorage.setItem(storageKey, JSON.stringify(command));
        else sessionStorage.removeItem(storageKey);
      } catch {
        /* Storage can be unavailable in a WebView. */
      }
      setBusy(!!command);
    },
    [storageKey],
  );
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      const command = raw ? parsePlayCommand(JSON.parse(raw)) : null;
      if (command?.matchId === matchId) save(command);
    } catch {
      /* Ignore invalid local data. */
    }
  }, [matchId, save, storageKey]);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let commandRetry: ReturnType<typeof setTimeout>;
    let pingInterval: ReturnType<typeof setInterval>;
    let pingTimeout: ReturnType<typeof setTimeout>;
    let retries = 0;
    let resyncing = false;
    let joined: Room | null = null;
    const offline = (replaced = false) => {
      if (stopped) return;
      roomRef.current = null;
      current.current = null;
      ackVersion.current = null;
      setSnapshot(null);
      clearInterval(pingInterval);
      clearTimeout(pingTimeout);
      setSignal(initialSignal);
      setConnection(replaced ? "replaced" : "offline");
      if (!replaced)
        timer = setTimeout(
          () => void connect(),
          Math.min(1000 * 2 ** retries++, 8000),
        );
    };
    async function connect() {
      if (stopped) return;
      try {
        const { Client } = await import("@colyseus/sdk");
        const client = new Client(location.origin.replace(/^http/, "ws"), {
          headers: { authorization: "Bearer " + session.token },
        });
        const room = await client.joinOrCreate("match", { matchId });
        if (stopped) {
          void room.leave();
          return;
        }
        joined = room;
        room.reconnection.enabled = false;
        roomRef.current = room;
        retries = 0;
        setSignal(initialSignal);
        const measure = () => {
          if (stopped || roomRef.current !== room) return;
          let answered = false;
          const report = (rtt: number | null) => {
            if (answered || stopped || roomRef.current !== room) return;
            answered = true;
            clearTimeout(pingTimeout);
            setSignal((old) => recordSignal(old, rtt));
          };
          pingTimeout = setTimeout(() => report(null), 4000);
          room.ping((rtt) => report(rtt));
        };
        measure();
        pingInterval = setInterval(measure, 10000);
        room.onMessage("snapshot", (raw: unknown) => {
          const next = parseGameSnapshot(raw);
          if (!next || next.public.matchId !== matchId) {
            setNotice("وضعیت بازی معتبر نیست. دوباره همگام‌سازی می‌شود.");
            resyncing = true;
            room.send("resync");
            return;
          }
          const old = current.current;
          if (old && next.public.version < old.public.version) return;
          if (
            old &&
            next.public.version > old.public.version + 1 &&
            !resyncing
          ) {
            resyncing = true;
            setSnapshot(null);
            current.current = null;
            room.send("resync");
            return;
          }
          resyncing = false;
          current.current = next;
          setClock({
            serverMs: next.serverNowMs ?? Date.now(),
            localMs: performance.now(),
          });
          setSnapshot(next);
          setConnection("online");
          if (
            ackVersion.current !== null &&
            next.public.version >= ackVersion.current
          ) {
            ackVersion.current = null;
            save(null);
          } else if (!old && pending.current)
            room.send("command", pending.current);
        });
        room.onMessage(
          "ack",
          (raw: { commandId?: string; version?: number }) => {
            if (
              !pending.current ||
              raw.commandId !== pending.current.commandId ||
              !Number.isSafeInteger(raw.version)
            )
              return;
            ackVersion.current = raw.version!;
            if (
              current.current &&
              current.current.public.version >= raw.version!
            ) {
              ackVersion.current = null;
              save(null);
            } else room.send("resync");
          },
        );
        room.onMessage(
          "error",
          (raw: { commandId?: string; code?: string; retryable?: boolean }) => {
            setNotice(raw.code ?? "TEMPORARY_UNAVAILABLE");
            if (
              pending.current &&
              (!raw.commandId || raw.commandId === pending.current.commandId) &&
              !raw.retryable
            )
              save(null);
            if (
              raw.retryable &&
              pending.current &&
              (!raw.commandId || raw.commandId === pending.current.commandId)
            ) {
              clearTimeout(commandRetry);
              commandRetry = setTimeout(() => {
                if (!stopped && roomRef.current === room && pending.current)
                  room.send("command", pending.current);
              }, 2000);
            }
            room.send("resync");
          },
        );
        room.onLeave((code) => {
          if (joined === room) {
            joined = null;
            offline(code === 4000);
          }
        });
        room.send("resync");
      } catch {
        offline();
      }
    }
    void connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(commandRetry);
      clearInterval(pingInterval);
      clearTimeout(pingTimeout);
      roomRef.current = null;
      current.current = null;
      if (joined) void joined.leave();
    };
  }, [matchId, session.token, attempt, save]);
  const submit = useCallback(
    (
      intent:
        | { type: "selectTrump"; payload: { suit: string } }
        | { type: "playCard"; payload: { cardId: string } },
    ) => {
      const state = current.current,
        room = roomRef.current;
      if (!state || !room || pending.current) return;
      const command: PlayCommand = {
        protocolVersion: 1,
        commandId: crypto.randomUUID(),
        matchId,
        expectedVersion: state.public.version,
        ...intent,
      };
      save(command);
      setNotice("");
      room.send("command", command);
    },
    [matchId, save],
  );
  const reconnect = useCallback(() => {
    setConnection("connecting");
    setNotice("");
    setAttempt((n) => n + 1);
  }, []);
  return {
    snapshot,
    connection,
    signal,
    clock,
    notice,
    busy,
    submit,
    reconnect,
  };
}
