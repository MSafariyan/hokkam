import { expect, test, vi } from "vitest";
import { verifyLaunch } from "../../apps/server/src/identity/telegram.js";
import { assertIdentityConfig } from "../../apps/server/src/identity/config.js";
import { app } from "../../apps/server/src/index.js";
import { launch, epoch, testToken, user } from "../fixtures/telegram.js";

test("verifies signed fields including signature, preserving a large ID", () => {
  for (const now of [epoch - 30, epoch + 300]) {
    expect(verifyLaunch(launch(), testToken, now)).toMatchObject({
      telegramId: String(user.id),
      displayName: user.first_name,
    });
  }
});
test("profile data is sanitized", () => {
  expect(
    verifyLaunch(
      launch({
        user: JSON.stringify({
          ...user,
          first_name: " <A>\u0000",
          photo_url: "javascript:bad",
        }),
      }),
      testToken,
      epoch,
    ),
  ).toMatchObject({ displayName: "A", avatar: null });
});
test("rejects forged, stale, malformed and incomplete launches", () => {
  const data = launch();
  for (const bad of [
    data.replace("launch", "other"),
    data.replace("signed-extra", "different"),
    data + "&%75ser=bad",
    data + "&hash=0",
    data + "&x=%GG",
    data + "&flag",
    data.replace(/hash=.*/, "hash=bad"),
    ...["user", "hash", "auth_date"].map((k) => {
      const p = new URLSearchParams(data);
      p.delete(k);
      return p.toString();
    }),
    launch({ auth_date: String(epoch - 301) }),
    launch({ auth_date: String(epoch + 31) }),
    launch({ auth_date: "1e9" }),
    launch({ query_id: "a\nb=c" }),
    launch({ user: "{" }),
    launch({ user: "null" }),
    ...[0, -1, "123", 1.5, Number.MAX_SAFE_INTEGER + 1].map((id) =>
      launch({ user: JSON.stringify({ ...user, id }) }),
    ),
    { initDataUnsafe: user },
    "x".repeat(17000),
  ])
    expect(() => verifyLaunch(bad, testToken, epoch)).toThrow(
      "UNAUTHENTICATED",
    );
  expect(() => verifyLaunch(data, "wrong", epoch)).toThrow("UNAUTHENTICATED");
});
test("no production bypass or exposed onboarding", async () => {
  for (const flag of ["true", "1", "yes"])
    expect(() =>
      assertIdentityConfig({
        NODE_ENV: "production",
        DEV_IDENTITY_BYPASS: flag,
      }),
    ).toThrow();
  expect(
    (await app.request("/auth/exchangeTelegram", { method: "POST" })).status,
  ).toBe(404);
});

test("production startup fails closed when bypass is requested", async () => {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DEV_IDENTITY_BYPASS", "true");
  try {
    await expect(import("../../apps/server/src/index.js")).rejects.toThrow(
      "Identity bypass is disabled",
    );
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});
