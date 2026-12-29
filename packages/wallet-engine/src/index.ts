export interface WalletRules {
  readonly welcomeCoins: number;
  readonly dailyRewardCoins: number;
  readonly tableEntryCoins: readonly number[];
  readonly playersPerMatch: number;
  readonly teamSize: number;
  readonly tableFeeCoins: number;
  readonly payout: string;
}

type Table = { readonly matchId: string; readonly entry: number };
type Match = Table & {
  readonly teams: readonly [readonly string[], readonly string[]];
};
export type Operation =
  | { readonly kind: "welcome"; readonly playerId: string }
  | {
      readonly kind: "claim";
      readonly playerId: string;
      readonly claimSequence: number;
    }
  | (Table & {
      readonly kind: "reserve" | "release";
      readonly playerId: string;
    })
  | (Match & { readonly kind: "start" | "refund" })
  | (Match & { readonly kind: "win"; readonly winningTeam: 0 | 1 });

export interface Journal {
  readonly kind: Operation["kind"];
  readonly businessKey: string;
  readonly postings: readonly {
    readonly account: string;
    readonly delta: number;
  }[];
}

export class WalletError extends Error {
  constructor(
    readonly code:
      "INVALID_INPUT" | "INVALID_BALANCE" | "INSUFFICIENT_COINS" | "OVERFLOW",
  ) {
    super(code);
  }
}

function requireInput(valid: boolean): asserts valid {
  if (!valid) throw new WalletError("INVALID_INPUT");
}
function id(value: string) {
  requireInput(
    typeof value === "string" && /^[^:\s\p{Cc}\p{Cs}]+$/u.test(value),
  );
  return value;
}
function positive(value: number) {
  requireInput(Number.isSafeInteger(value) && value > 0);
  return BigInt(value);
}
function safe(value: bigint) {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new WalletError("OVERFLOW");
  return result;
}

const available = (player: string) => "available:" + player;
const reserved = (match: string, player: string) =>
  "reserved:" + match + ":" + player;

// Rules come from the server's canonical product configuration, never a request.
export function createWallet(rules: WalletRules) {
  const welcome = positive(rules.welcomeCoins);
  const reward = positive(rules.dailyRewardCoins);
  const { teamSize, playersPerMatch } = rules;
  requireInput(
    rules.tableFeeCoins === 0 && rules.payout === "equal_winning_team",
  );
  requireInput(positive(teamSize) * 2n === positive(playersPerMatch));
  const tiers = new Set(rules.tableEntryCoins);
  requireInput(tiers.size > 0 && tiers.size === rules.tableEntryCoins.length);
  for (const tier of tiers) safe(positive(tier) * BigInt(playersPerMatch));

  function prepare(op: Operation) {
    requireInput(
      typeof op === "object" &&
        op !== null &&
        !("amount" in op) &&
        !("recipients" in op) &&
        !("winners" in op),
    );
    const checks: ((balances: ReadonlyMap<string, number>) => void)[] = [];
    const postings: Journal["postings"][number][] = [];
    function post(account: string, delta: bigint, expected?: bigint) {
      checks.push((balances) => {
        const current = balances.get(account);
        if (
          current === undefined ||
          !Number.isSafeInteger(current) ||
          (account !== "issuance" && current < 0)
        )
          throw new WalletError("INVALID_BALANCE");
        const before = BigInt(current);
        if (expected !== undefined && before !== expected)
          throw new WalletError("INVALID_BALANCE");
        const after = safe(before + delta);
        if (after < 0 && account !== "issuance")
          throw new WalletError("INSUFFICIENT_COINS");
      });
      postings.push(Object.freeze({ account, delta: safe(delta) }));
    }
    function journal(businessKey: string) {
      if (postings.reduce((sum, p) => sum + BigInt(p.delta), 0n) !== 0n)
        throw new Error("Unbalanced wallet journal");
      const draft: Journal = Object.freeze({
        kind: op.kind,
        businessKey,
        postings: Object.freeze(postings),
      });
      return {
        draft,
        validate(balances: ReadonlyMap<string, number>) {
          for (const check of checks) check(balances);
          return draft;
        },
      };
    }

    if (op.kind === "welcome" || op.kind === "claim") {
      const player = id(op.playerId);
      const amount = op.kind === "welcome" ? welcome : reward;
      const key =
        op.kind === "welcome"
          ? "welcome:" + player
          : "claim:" + player + ":" + positive(op.claimSequence);
      post("issuance", -amount);
      post(available(player), amount);
      return journal(key);
    }

    const match = id(op.matchId);
    requireInput(tiers.has(op.entry));
    const entry = BigInt(op.entry);
    if (op.kind === "reserve" || op.kind === "release") {
      const player = id(op.playerId);
      const hold = reserved(match, player);
      if (op.kind === "reserve") {
        post(available(player), -entry);
        post(hold, entry, 0n);
      } else {
        post(hold, -entry, entry);
        post(available(player), entry);
      }
      return journal(op.kind + ":" + match + ":" + player);
    }

    requireInput(
      "teams" in op && Array.isArray(op.teams) && op.teams.length === 2,
    );
    for (const team of op.teams)
      requireInput(Array.isArray(team) && team.length === teamSize);
    const players = op.teams.flat().map(id);
    requireInput(new Set(players).size === playersPerMatch);
    const escrow = "escrow:" + match;
    const pot = entry * BigInt(playersPerMatch);
    if (op.kind === "start") {
      for (const player of players)
        post(reserved(match, player), -entry, entry);
      post(escrow, pot, 0n);
      return journal("start:" + match);
    }

    requireInput(op.kind === "refund" || op.kind === "win");
    post(escrow, -pot, pot);
    if (op.kind === "win") {
      requireInput(op.winningTeam === 0 || op.winningTeam === 1);
      const share = pot / BigInt(teamSize);
      for (const player of op.teams[op.winningTeam])
        post(available(player), share);
    } else {
      for (const player of players) post(available(player), entry);
    }
    return journal("settle:" + match);
  }
  function calculate(op: Operation, balances: ReadonlyMap<string, number>) {
    return prepare(op).validate(balances);
  }
  return Object.assign(calculate, { prepare });
}
