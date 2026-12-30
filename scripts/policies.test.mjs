import test from "node:test";
import assert from "node:assert/strict";
import { read } from "./lib.mjs";

const policies = read("config/policies.json");
const decisions = read("harness/decisions.json");
const decision = (id) => decisions.find((entry) => entry.id === id);

test("approved classic rules match D02", () => {
  assert.equal(decision("D02").status, "approved");
  assert.deepEqual(policies.game, {
    decision: "D02", ruleset: "classic-v1", selection: "first_revealed_ace",
    initialDeal: 5, remainingDealBatches: [4, 4], tricksToWin: 7,
    normalPoints: 1, hakemSweepPoints: 2, opponentSweepPoints: 3,
    matchTarget: 7, redeal: false,
  });
});

test("timeout and leaderboard policies have owner approval", () => {
  assert.equal(decision("D03").status, "approved");
  assert.equal(policies.timeouts.turnSeconds, 30);
  assert.equal(policies.timeouts.reconnectSeconds, 60);
  assert.equal(policies.timeouts.consecutiveMissesToForfeit, 3);
  assert.equal(policies.timeouts.bothTeamsAbandon, "refund");
  assert.equal(policies.timeouts.unrecoverableOutage, "refund");
  assert.equal(decision("D05").status, "approved");
  assert.equal(policies.leaderboard.period, "all_time");
  assert.equal(policies.leaderboard.minimumCompletedMatches, 10);
  assert.deepEqual(policies.leaderboard.sort, ["wins_desc", "win_rate_desc", "stable_internal_id"]);
  assert.deepEqual(policies.leaderboard.publicFields, ["displayName", "rank", "wins"]);
});

test("privacy retention matches the approved D04 policy", () => {
  const periods = [policies.privacy.privateGameRetention,
    policies.privacy.auditRetention, policies.privacy.ledgerRetention];
  assert.equal(decision("D04").status, "approved");
  assert.equal(policies.privacy.ledger, "immutable");
  assert.equal(policies.privacy.telegramId, "server_only");
  assert.equal(policies.privacy.playerDataRetention, "indefinite");
  assert.equal(policies.privacy.accountRetention, "indefinite");
  assert.equal(policies.privacy.accountDeletion, "soft_delete_retain_personal_data");
  assert.equal(policies.privacy.logRetentionDays, 30);
  assert.equal(decision("D04").status, "approved");
  assert.deepEqual(periods, ["indefinite", "indefinite", "indefinite"]);
});
