import { expect, test } from "vitest";
import { rateLimiter } from "../../apps/server/src/rate-limit.js";
import { isLobbyCommand } from "@hokkam/contracts";

test("rate limits survive reconnects and bound key growth", () => {
  const allow = rateLimiter(2, 1000, 2);
  expect(allow("player", 0)).toBe(true);
  expect(allow("player", 1)).toBe(true);
  expect(allow("player", 2)).toBe(false);
  expect(allow("other", 2)).toBe(true);
  expect(allow("new", 3)).toBe(false);
  expect(allow("new", 1003)).toBe(true);
  expect(allow("player", 1003)).toBe(true);
});

test("lobby commands reject chosen partners and seats", () => {
  expect(isLobbyCommand({ kind: "join", tier: 5, partnerId: "chosen" })).toBe(
    false,
  );
  expect(isLobbyCommand({ kind: "join", tier: 5, seat: 2 })).toBe(false);
  expect(isLobbyCommand({ kind: "create", tier: 5 })).toBe(false);
  expect(isLobbyCommand({ kind: "create" })).toBe(true);
});
