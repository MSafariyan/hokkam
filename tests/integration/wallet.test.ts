import { afterAll, beforeAll, expect, test } from "vitest";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  unlinkSync,
  rmdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { isolatedDatabase } from "../fixtures/postgres.js";
import { epoch, launch, testToken, user } from "../fixtures/telegram.js";
import { identityService } from "../../apps/server/src/identity/sessions.js";
import { prepareWallet } from "../../apps/server/src/wallet.js";

const { connect, query, create } = isolatedDatabase();
const db = connect();
const auth = identityService(db, testToken, () => epoch * 1000);
const onboard = (id: number, query_id = "first") =>
  auth.exchange(launch({ query_id, user: JSON.stringify({ ...user, id }) }));
const hold = (playerId: string, matchId: string, entry = 100) =>
  prepareWallet({ kind: "reserve", playerId, matchId, entry });

beforeAll(async () => {
  create();
  await db.migrate();
}, 30000);
afterAll(async () => {
  await db.close();
});

test("eight simultaneous launches create one 100 coin welcome", async () => {
  const launches = await Promise.all(
    Array.from({ length: 8 }, (_, i) => onboard(501, String(i))),
  );
  expect(new Set(launches.map((x) => x.player.playerId)).size).toBe(1);
  const row =
    query(`SELECT count(DISTINCT p.id),count(DISTINCT j.id),count(*),sum(t.delta),sum(t.delta) FILTER(WHERE t.account_id<>'issuance')
    FROM players p JOIN wallet_journals j ON j.business_key='welcome:'||p.id
    JOIN wallet_postings t ON j.id=t.journal_id WHERE p.telegram_id=501`);
  expect(row).toBe("1|1|2|0|100");
  expect(
    query(
      "SELECT balance FROM wallet_accounts a JOIN players p ON p.id=a.player_id WHERE p.telegram_id=501",
    ),
  ).toBe("100");
  expect(await db.reconcile()).toEqual([]);
}, 30000);

test("competing full-balance debits cannot overdraw or create partial holds", async () => {
  const { playerId } = (await onboard(502)).player;
  const race = await Promise.allSettled(
    Array.from({ length: 8 }, (_, i) => db.post(hold(playerId, "race" + i))),
  );
  expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  for (const result of race)
    if (result.status === "rejected")
      expect(result.reason.message).toBe("INSUFFICIENT_COINS");
  expect(
    query(
      `SELECT count(*),min(balance),sum(balance) FROM wallet_accounts WHERE player_id='${playerId}'`,
    ),
  ).toBe("2|0|100");
  expect(
    query("SELECT count(*) FROM wallet_journals WHERE reference LIKE 'race%'"),
  ).toBe("1");
  expect(await db.reconcile()).toEqual([]);
}, 30000);

test("duplicate concurrent requests and reconnect retries return one receipt, changed intent conflicts", async () => {
  const { playerId } = (await onboard(503)).player;
  const op = hold(playerId, "retry", 25);
  const receipts = await Promise.all([db.post(op), db.post(op)]);
  expect(receipts[0]).toEqual(receipts[1]);
  const another = connect();
  try {
    expect(await another.post(hold(playerId, "retry", 25))).toEqual(
      receipts[0],
    );
    await expect(another.post(hold(playerId, "retry", 50))).rejects.toThrow(
      "IDEMPOTENCY_CONFLICT",
    );
  } finally {
    await another.close();
  }
  await expect(db.post(hold(playerId, "another", 25))).rejects.toThrow(
    "ALREADY_IN_MATCH",
  );
  expect(
    query(
      `SELECT balance FROM wallet_accounts WHERE id='available:${playerId}'`,
    ),
  ).toBe("75");
  const release = prepareWallet({
    kind: "release",
    matchId: "retry",
    playerId,
    entry: 25,
  });
  const receipt = await db.post(release);
  expect(await db.post(op)).toEqual(receipts[0]);
  expect(await db.post(release)).toEqual(receipt);
  expect(
    query(
      `SELECT balance FROM wallet_accounts WHERE id='available:${playerId}'`,
    ),
  ).toBe("100");
  expect(await db.reconcile()).toEqual([]);
}, 30000);

test("failure at commit rolls back player, session, grant and cached balances", async () => {
  const snapshot = () =>
    query(`SELECT (SELECT count(*) FROM players),(SELECT count(*) FROM player_sessions),
    (SELECT count(*) FROM wallet_accounts),(SELECT count(*) FROM wallet_journals),
    (SELECT count(*) FROM wallet_postings),(SELECT balance FROM wallet_accounts WHERE id='issuance')`);
  const before = snapshot();
  query(`CREATE FUNCTION test_abort() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'test failure'; END $$;
    CREATE CONSTRAINT TRIGGER abort_exchange AFTER INSERT ON wallet_journals
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION test_abort()`);
  try {
    await expect(onboard(504)).rejects.toThrow("TEMPORARY_UNAVAILABLE");
  } finally {
    query("DROP TRIGGER abort_exchange ON wallet_journals");
  }
  expect(snapshot()).toBe(before);
  await onboard(504);
  expect(await db.reconcile()).toEqual([]);
}, 30000);

test("database rejects unbalanced, amended, or deleted history", async () => {
  const { playerId } = (await onboard(505)).player;
  expect(() =>
    query(`
    WITH header AS (
      INSERT INTO wallet_journals(business_key,kind,reference,fingerprint)
      VALUES ('test-unbalanced','reserve','unbalanced',repeat('0',64)) RETURNING id
    )
    INSERT INTO wallet_postings SELECT id,'available:${playerId}',-25 FROM header
  `),
  ).toThrow(/unbalanced wallet journal/);
  expect(
    query("SELECT count(*) FROM wallet_journals WHERE reference='unbalanced'"),
  ).toBe("0");
  await db.post(hold(playerId, "closed", 25));
  expect(() => query("UPDATE wallet_postings SET delta=1")).toThrow(
    /append only/,
  );
  expect(() => query("DELETE FROM wallet_journals")).toThrow(/append only/);
  expect(() =>
    query(
      "INSERT INTO wallet_postings SELECT id,'issuance',-1 FROM wallet_journals WHERE reference='closed'",
    ),
  ).toThrow(/closed wallet journal/);
  expect(await db.reconcile()).toEqual([]);
}, 30000);

test("retries explicit transaction aborts, never double books", async () => {
  const { playerId } = (await onboard(506)).player;
  query(`CREATE SEQUENCE test_attempt;
  CREATE FUNCTION test_retry() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    CASE nextval('test_attempt')
      WHEN 1 THEN RAISE serialization_failure;
      WHEN 2 THEN RAISE deadlock_detected;
      ELSE RETURN NEW;
    END CASE;
  END $$;
  CREATE TRIGGER retry_fault BEFORE INSERT ON wallet_journals FOR EACH ROW EXECUTE FUNCTION test_retry()`);
  try {
    await db.post(hold(playerId, "after-retry", 5));
  } finally {
    query("DROP TRIGGER retry_fault ON wallet_journals");
  }
  expect(query("SELECT last_value FROM test_attempt")).toBe("3");
  expect(
    query(
      `SELECT balance FROM wallet_accounts WHERE id='available:${playerId}'`,
    ),
  ).toBe("95");
  expect(await db.reconcile()).toEqual([]);
}, 30000);

test("upgrade preserves an existing I01 player and detects drift without repair", async () => {
  const old = isolatedDatabase();
  old.create();
  const upgraded = old.connect();
  const folder = mkdtempSync(join(tmpdir(), "hokkam-i01-"));
  const source = "packages/database/migrations/";
  mkdirSync(join(folder, "meta"));
  const history = JSON.parse(
    readFileSync(source + "meta/_journal.json", "utf8"),
  );
  writeFileSync(
    join(folder, "meta/_journal.json"),
    JSON.stringify({ ...history, entries: history.entries.slice(0, 1) }),
  );
  copyFileSync(source + "0000_identity.sql", join(folder, "0000_identity.sql"));
  try {
    await upgraded.migrate(folder);
    const id = old
      .query(
        "INSERT INTO players(telegram_id,display_name) VALUES (507,'prior') RETURNING id",
      )
      .split(/\s/)[0]!;
    await upgraded.migrate();
    const result = await identityService(
      upgraded,
      testToken,
      () => epoch * 1000,
    ).exchange(launch({ user: JSON.stringify({ ...user, id: 507 }) }));
    expect(result.player.playerId).toBe(id);
    old.query(
      `UPDATE wallet_accounts SET balance=99 WHERE id='available:${id}'`,
    );
    await expect(upgraded.post(hold(id, "drift", 5))).rejects.toThrow(
      "RECONCILIATION_FAILED",
    );
    expect(await upgraded.reconcile()).toEqual([
      { id: "available:" + id, balance: "99", posted: "100" },
    ]);
  } finally {
    await upgraded.close();
    unlinkSync(join(folder, "0000_identity.sql"));
    unlinkSync(join(folder, "meta/_journal.json"));
    rmdirSync(join(folder, "meta"));
    rmdirSync(folder);
  }
}, 30000);
