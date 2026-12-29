import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import fc from "fast-check";
import {
  createWallet,
  type WalletRules,
  type Operation,
  type Journal,
} from "../../packages/wallet-engine/src/index.js";

const rules: WalletRules = JSON.parse(
  readFileSync("config/product.json", "utf8"),
);
const calculate = createWallet(rules);
const teams = [
  ["a", "c"],
  ["b", "d"],
] as const;
const players = teams.flat();
const matchId = "m";
function state(coins: number) {
  const balances = new Map<string, number>([
    ["issuance", 0],
    ["escrow:m", 0],
  ]);
  for (const id of players) {
    balances.set("available:" + id, coins);
    balances.set("reserved:m:" + id, 0);
  }
  return balances;
}
function apply(balances: Map<string, number>, op: Operation): Journal {
  const before = new Map(balances);
  const journal = calculate(op, balances);
  expect(balances).toEqual(before);
  expect(journal.postings.reduce((n, p) => n + BigInt(p.delta), 0n)).toBe(0n);
  const accounts = new Set<string>();
  for (const { account, delta } of journal.postings) {
    expect(accounts.has(account)).toBe(false);
    accounts.add(account);
    expect(Number.isSafeInteger(delta) && delta !== 0).toBe(true);
    const next = balances.get(account)! + delta;
    if (account !== "issuance") expect(next).toBeGreaterThanOrEqual(0);
    balances.set(account, next);
  }
  return journal;
}

test("grants use issuance and stable keys", () => {
  const b = state(0);
  expect(apply(b, { kind: "welcome", playerId: "a" }).businessKey).toBe(
    "welcome:a",
  );
  expect(b.get("available:a")).toBe(100);
  expect(
    apply(b, { kind: "claim", playerId: "a", claimSequence: 7 }).businessKey,
  ).toBe("claim:a:7");
  expect(b.get("available:a")).toBe(115);
  expect(b.get("issuance")).toBe(-115);
});

test.each([5, 10, 25, 50, 100])(
  "exact holds, releases, team payouts and refunds for %i",
  (entry) => {
    const b = state(100);
    const match = { teams, matchId, entry };
    for (const playerId of players) {
      const hold = { playerId, matchId, entry };
      expect(apply(b, { kind: "reserve", ...hold }).businessKey).toBe(
        "reserve:m:" + playerId,
      );
      expect(b.get("available:" + playerId)).toBe(100 - entry);
      expect(b.get("reserved:m:" + playerId)).toBe(entry);
      const cancelled = new Map(b);
      expect(apply(cancelled, { kind: "release", ...hold }).businessKey).toBe(
        "release:m:" + playerId,
      );
      expect(cancelled.get("available:" + playerId)).toBe(100);
      expect(cancelled.get("reserved:m:" + playerId)).toBe(0);
    }
    expect(apply(b, { kind: "start", ...match }).businessKey).toBe("start:m");
    expect(b.get("escrow:m")).toBe(4 * entry);
    for (const id of players) expect(b.get("reserved:m:" + id)).toBe(0);
    for (const winningTeam of [0, 1] as const) {
      const settled = new Map(b);
      expect(
        apply(settled, { kind: "win", winningTeam, ...match }).businessKey,
      ).toBe("settle:m");
      expect(settled.get("escrow:m")).toBe(0);
      for (const id of players)
        expect(settled.get("available:" + id)).toBe(
          100 + (teams[winningTeam].some((p) => p === id) ? entry : -entry),
        );
      expect(() => calculate({ kind: "refund", ...match }, settled)).toThrow();
    }
    expect(apply(b, { kind: "refund", ...match }).businessKey).toBe("settle:m");
    expect(b).toEqual(state(100));
  },
);

test("generated lifecycles conserve coins across balances and issuance", () => {
  fc.assert(
    fc.property(
      fc.constantFrom(...rules.tableEntryCoins),
      fc.integer({ min: 0, max: 1000000 }),
      fc.constantFrom<"release" | "refund" | 0 | 1>("release", "refund", 0, 1),
      (entry, initial, outcome) => {
        const b = state(initial);
        const match = { matchId, teams, entry };
        for (const playerId of players) {
          apply(b, { kind: "welcome", playerId });
          apply(b, { kind: "claim", playerId, claimSequence: 1 });
          apply(b, { kind: "reserve", matchId, playerId, entry });
          if (outcome === "release")
            apply(b, { kind: "release", matchId, playerId, entry });
        }
        if (outcome !== "release") {
          apply(b, { kind: "start", ...match });
          if (outcome === "refund") apply(b, { kind: "refund", ...match });
          else apply(b, { kind: "win", winningTeam: outcome, ...match });
        }
        expect([...b.values()].reduce((a, n) => a + n, 0)).toBe(
          players.length * initial,
        );
        expect(b.get("escrow:m")).toBe(0);
      },
    ),
    { seed: 61423, numRuns: 200 },
  );
});
const reserve = { kind: "reserve", playerId: "a", matchId, entry: 25 } as const;
const match = { matchId, entry: 25, teams } as const;
const win = { kind: "win", winningTeam: 0, ...match } as const;
const invalidNumbers = [
  -1,
  0,
  1.5,
  Number.NaN,
  Infinity,
  Number.MAX_SAFE_INTEGER + 1,
];

test("rejects invalid rules, fees, sequences and unlisted tiers", () => {
  for (const value of invalidNumbers) {
    expect(() => createWallet({ ...rules, welcomeCoins: value })).toThrow(
      "INVALID_INPUT",
    );
    expect(() => createWallet({ ...rules, dailyRewardCoins: value })).toThrow(
      "INVALID_INPUT",
    );
    expect(() =>
      calculate(
        { kind: "claim", playerId: "a", claimSequence: value },
        state(0),
      ),
    ).toThrow("INVALID_INPUT");
  }
  for (const entry of [...invalidNumbers, 11])
    expect(() => calculate({ ...reserve, entry }, state(100))).toThrow(
      "INVALID_INPUT",
    );
  for (const overrides of [
    { tableFeeCoins: 1 },
    { payout: "other" },
    { teamSize: 1 },
    { tableEntryCoins: [] },
    { tableEntryCoins: [5, 5] },
  ]) {
    expect(() => createWallet({ ...rules, ...overrides })).toThrow(
      "INVALID_INPUT",
    );
  }
  expect(() =>
    createWallet({ ...rules, tableEntryCoins: [Number.MAX_SAFE_INTEGER] }),
  ).toThrow("OVERFLOW");
});

test("missing, negative or unsafe balances never fund a journal", () => {
  expect(() => calculate(reserve, new Map())).toThrow("INVALID_BALANCE");
  for (const value of invalidNumbers.filter((n) => n !== 0))
    expect(() => calculate(reserve, state(value))).toThrow("INVALID_BALANCE");
  fc.assert(
    fc.property(
      fc.constantFrom(...rules.tableEntryCoins),
      fc.nat(),
      (entry, n) => {
        const balances = state(n % entry);
        const before = new Map(balances);
        expect(() => calculate({ ...reserve, entry }, balances)).toThrow(
          "INSUFFICIENT_COINS",
        );
        expect(balances).toEqual(before);
      },
    ),
    { seed: 61424, numRuns: 100 },
  );
});

test("detects overflow in either direction, even at the final posting", () => {
  const b = state(0);
  b.set("issuance", Number.MIN_SAFE_INTEGER);
  expect(() => calculate({ kind: "welcome", playerId: "a" }, b)).toThrow(
    "OVERFLOW",
  );
  b.set("escrow:m", 100);
  b.set("available:c", Number.MAX_SAFE_INTEGER - 49);
  const before = new Map(b);
  expect(() => calculate(win, b)).toThrow("OVERFLOW");
  expect(b).toEqual(before);
  b.set("available:c", Number.MAX_SAFE_INTEGER - 50);
  apply(b, win);
  expect(b.get("available:c")).toBe(Number.MAX_SAFE_INTEGER);
});

test("requires exact holds and escrow before consuming them", () => {
  const b = state(100);
  for (const playerId of players) apply(b, { ...reserve, playerId });
  expect(() => calculate(reserve, b)).toThrow("INVALID_BALANCE");
  expect(() => calculate({ ...reserve, kind: "release", entry: 5 }, b)).toThrow(
    "INVALID_BALANCE",
  );
  b.set("escrow:m", 1);
  expect(() => calculate({ ...match, kind: "start" }, b)).toThrow(
    "INVALID_BALANCE",
  );
  b.set("escrow:m", 0);
  b.set("reserved:m:d", 24);
  expect(() => calculate({ ...match, kind: "start" }, b)).toThrow(
    "INVALID_BALANCE",
  );
  for (const amount of [99, 101]) {
    b.set("escrow:m", amount);
    expect(() => calculate(win, b)).toThrow("INVALID_BALANCE");
    expect(() => calculate({ ...match, kind: "refund" }, b)).toThrow(
      "INVALID_BALANCE",
    );
  }
});

test("malformed intents, IDs and rosters cannot choose arbitrary payouts", () => {
  const b = state(100);
  b.set("escrow:m", 100);
  for (const malformed of [
    null,
    { ...win, kind: "transfer" },
    { ...win, winningTeam: 2 },
    {
      ...win,
      teams: [
        ["a", "c"],
        ["b", "a"],
      ],
    },
    { ...win, teams: [["a", "b", "c"], ["d"]] },
    { ...win, teams: [] },
    { ...win, matchId: "x:y" },
    { ...reserve, playerId: "" },
    { ...reserve, amount: 1 },
    { ...win, recipients: ["x"] },
    { ...win, winners: ["b", "d"] },
  ])
    expect(() => calculate(malformed as Operation, b)).toThrow("INVALID_INPUT");
});

test("retry returns the same immutable plan and snapshots injected rules", () => {
  const config = { ...rules, tableEntryCoins: [...rules.tableEntryCoins] };
  const engine = createWallet(config);
  config.tableEntryCoins.length = 0;
  const b = state(25);
  const first = engine(reserve, b);
  expect(first).toEqual(engine(reserve, b));
  expect(
    Object.isFrozen(first) &&
      Object.isFrozen(first.postings) &&
      first.postings.every(Object.isFrozen),
  ).toBe(true);
  apply(b, reserve);
  expect(b.get("available:a")).toBe(0);
});
