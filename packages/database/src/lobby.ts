import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { append, LedgerError, transact, type WalletRequest } from "./wallet.js";

export type LobbyIntent =
  | { kind: "join"; tier: number }
  | { kind: "create"; roomId: string; inviteHash: string }
  | { kind: "invite"; inviteHash: string }
  | { kind: "leave"; roomId: string }
  | { kind: "start"; roomId: string };
export interface LobbyResult {
  roomId: string;
  status: "OPEN" | "STARTING" | "CANCELLED";
}

export function expireLobby(
  db: PostgresJsDatabase,
  now: number,
  prepare: Parameters<typeof lobby>[7],
) {
  return transact(db, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(73401291)`);
    const expired = await tx.execute<{ id: string; tier: number | null }>(
      sql`SELECT id,tier FROM lobby_rooms WHERE status='OPEN' AND expires_at<=${new Date(now).toISOString()}::timestamptz`,
    );
    for (const room of expired) {
      const members = await tx.execute<{ player_id: string }>(
        sql`SELECT player_id FROM lobby_seats WHERE room_id=${room.id} AND active ORDER BY seat`,
      );
      if (room.tier !== null)
        for (const member of members)
          await append(
            tx,
            prepare({
              kind: "release",
              matchId: room.id,
              playerId: member.player_id,
              entry: room.tier,
            }),
          );
      await tx.execute(
        sql`UPDATE lobby_seats SET active=false WHERE room_id=${room.id}`,
      );
      await tx.execute(
        sql`UPDATE lobby_rooms SET status='CANCELLED' WHERE id=${room.id}`,
      );
    }
    return expired.length;
  });
}

export function lobby(
  db: PostgresJsDatabase,
  actor: string,
  command: string,
  intent: LobbyIntent,
  now: number,
  publicTtl: number,
  privateTtl: number,
  prepare: (
    operation:
      | {
          kind: "reserve" | "release";
          matchId: string;
          playerId: string;
          entry: number;
        }
      | {
          kind: "start";
          matchId: string;
          entry: number;
          teams: readonly [readonly string[], readonly string[]];
        },
  ) => WalletRequest,
  fingerprint: string,
  orderPublicSeats: (players: readonly string[]) => readonly string[],
) {
  return transact(db, async (tx) => {
    // Serialize all lobby mutations, including expiry and wallet changes.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(73401291)`);
    const [prior] = await tx.execute<{
      fingerprint: string;
      result: LobbyResult;
    }>(
      sql`SELECT fingerprint,result FROM lobby_receipts WHERE player_id=${actor} AND operation=${intent.kind} AND command_id=${command}`,
    );
    if (prior) {
      if (prior.fingerprint !== fingerprint)
        throw new LedgerError("IDEMPOTENCY_CONFLICT");
      return prior.result;
    }
    const date = new Date(now).toISOString();
    async function seats(room: string) {
      return Array.from(
        await tx.execute<{ player_id: string }>(
          sql`SELECT player_id FROM lobby_seats WHERE room_id=${room} AND active ORDER BY seat`,
        ),
      );
    }
    async function cancel(room: string, tier: number | null) {
      if (tier !== null)
        for (const seat of await seats(room)) {
          await append(
            tx,
            prepare({
              kind: "release",
              matchId: room,
              playerId: seat.player_id,
              entry: tier,
            }),
          );
        }
      await tx.execute(
        sql`UPDATE lobby_seats SET active=false WHERE room_id=${room}`,
      );
      await tx.execute(
        sql`UPDATE lobby_rooms SET status='CANCELLED' WHERE id=${room}`,
      );
    }
    const expired = await tx.execute<{ id: string; tier: number | null }>(
      sql`SELECT id,tier FROM lobby_rooms WHERE status='OPEN' AND expires_at<=${date}::timestamptz`,
    );
    for (const room of expired) await cancel(room.id, room.tier);
    let result: LobbyResult;
    if (
      intent.kind === "join" ||
      intent.kind === "create" ||
      intent.kind === "invite"
    ) {
      const [active] = await tx.execute(
        sql`SELECT player_id FROM lobby_seats WHERE player_id=${actor} AND active`,
      );
      if (active) throw new LedgerError("ALREADY_IN_MATCH");
      let room: { id: string; tier: number | null } | undefined;
      if (intent.kind === "join") {
        [room] = await tx.execute<{ id: string; tier: number }>(
          sql`SELECT id,tier FROM lobby_rooms r WHERE NOT private AND status='OPEN' AND tier=${intent.tier} AND (SELECT count(*) FROM lobby_seats s WHERE s.room_id=r.id AND s.active)<4 AND NOT EXISTS (SELECT FROM wallet_journals j WHERE j.business_key='reserve:'||r.id::text||':'||${actor}::text) ORDER BY created_at,id LIMIT 1`,
        );
      } else if (intent.kind === "invite") {
        [room] = await tx.execute<{ id: string; tier: number | null }>(
          sql`SELECT id,tier FROM lobby_rooms WHERE private AND tier IS NULL AND invite_hash=${intent.inviteHash} AND status='OPEN'`,
        );
        if (!room) throw new LedgerError("NOT_FOUND");
      }
      if (!room) {
        if (intent.kind === "invite") throw new LedgerError("NOT_FOUND");
        const id =
          intent.kind === "create" ? intent.roomId : crypto.randomUUID();
        const expires = new Date(
          now + (intent.kind === "create" ? privateTtl : publicTtl),
        ).toISOString();
        await tx.execute(
          sql`INSERT INTO lobby_rooms(id,owner_id,tier,private,invite_hash,expires_at) VALUES (${id},${actor},${intent.kind === "join" ? intent.tier : null},${intent.kind === "create"},${intent.kind === "create" ? intent.inviteHash : null},${expires}::timestamptz)`,
        );
        room = { id, tier: intent.kind === "join" ? intent.tier : null };
      }
      const members = await seats(room.id);
      if (members.length >= 4) throw new LedgerError("ROOM_FULL");
      const [previous] =
        room.tier === null
          ? []
          : await tx.execute(
              sql`SELECT id FROM wallet_journals WHERE business_key=${"reserve:" + room.id + ":" + actor}`,
            );
      if (previous) throw new LedgerError("ALREADY_IN_MATCH");
      if (room.tier !== null)
        await append(
          tx,
          prepare({
            kind: "reserve",
            matchId: room.id,
            playerId: actor,
            entry: room.tier,
          }),
        );
      await tx.execute(
        sql`INSERT INTO lobby_seats(room_id,seat,player_id) SELECT ${room.id}::uuid,n,${actor}::uuid FROM generate_series(0,3) n WHERE NOT EXISTS (SELECT FROM lobby_seats WHERE room_id=${room.id} AND seat=n) ORDER BY n LIMIT 1`,
      );
      result = { roomId: room.id, status: "OPEN" };
      let filled = await seats(room.id);
      if (filled.length === 4) {
        // Public seat order is assigned only when the queue fills. Joining
        // together cannot select a partner by controlling join order.
        if (intent.kind === "join") {
          const original = filled.map((p) => p.player_id);
          const ordered = orderPublicSeats(original);
          if (
            ordered.length !== 4 ||
            new Set(ordered).size !== 4 ||
            ordered.some((id) => !original.includes(id))
          )
            throw new Error("INVALID_SEATS");
          await tx.execute(
            sql`DELETE FROM lobby_seats WHERE room_id=${room.id}`,
          );
          for (const [seat, player] of ordered.entries())
            await tx.execute(
              sql`INSERT INTO lobby_seats(room_id,seat,player_id) VALUES (${room.id},${seat},${player})`,
            );
          filled = await seats(room.id);
        }
        if (room.tier !== null)
          await append(
            tx,
            prepare({
              kind: "start",
              matchId: room.id,
              entry: room.tier,
              teams: [
                [filled[0]!.player_id, filled[2]!.player_id],
                [filled[1]!.player_id, filled[3]!.player_id],
              ],
            }),
          );
        await tx.execute(
          sql`UPDATE lobby_rooms SET status='STARTING' WHERE id=${room.id}`,
        );
        result = { roomId: room.id, status: "STARTING" };
      }
    } else {
      const [room] = await tx.execute<{
        tier: number | null;
        owner_id: string;
        status: string;
        private: boolean;
      }>(
        sql`SELECT tier,owner_id,status,private FROM lobby_rooms WHERE id=${intent.roomId}`,
      );
      if (!room || room.status !== "OPEN") throw new LedgerError("WRONG_PHASE");
      const members = await seats(intent.roomId);
      if (!members.some((m) => m.player_id === actor))
        throw new LedgerError("FORBIDDEN");
      if (intent.kind === "start") {
        if (members.length !== 4) throw new LedgerError("WRONG_PHASE");
        if (room.tier !== null)
          await append(
            tx,
            prepare({
              kind: "start",
              matchId: intent.roomId,
              entry: room.tier,
              teams: [
                [members[0]!.player_id, members[2]!.player_id],
                [members[1]!.player_id, members[3]!.player_id],
              ],
            }),
          );
        await tx.execute(
          sql`UPDATE lobby_rooms SET status='STARTING' WHERE id=${intent.roomId}`,
        );
        result = { roomId: intent.roomId, status: "STARTING" };
      } else {
        if (room.owner_id === actor && room.private) {
          await cancel(intent.roomId, room.tier);
          result = { roomId: intent.roomId, status: "CANCELLED" };
        } else {
          if (room.tier !== null)
            await append(
              tx,
              prepare({
                kind: "release",
                matchId: intent.roomId,
                playerId: actor,
                entry: room.tier,
              }),
            );
          await tx.execute(
            sql`DELETE FROM lobby_seats WHERE room_id=${intent.roomId} AND player_id=${actor}`,
          );
          if (room.owner_id === actor) {
            const remaining = await seats(intent.roomId);
            if (remaining[0]) {
              await tx.execute(
                sql`UPDATE lobby_rooms SET owner_id=${remaining[0].player_id} WHERE id=${intent.roomId}`,
              );
            } else {
              await tx.execute(
                sql`UPDATE lobby_rooms SET status='CANCELLED' WHERE id=${intent.roomId}`,
              );
            }
          }
          // Reuse vacant seats on the next join.
          result = { roomId: intent.roomId, status: "OPEN" };
        }
      }
    }
    await tx.execute(
      sql`INSERT INTO lobby_receipts(player_id,command_id,operation,fingerprint,result) VALUES (${actor},${command},${intent.kind},${fingerprint},${JSON.stringify(result)}::jsonb)`,
    );
    return result;
  });
}
