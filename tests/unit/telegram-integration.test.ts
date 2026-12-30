import { expect, test, vi } from "vitest";
import {
  authenticatedRequest,
  exchangeLaunch,
  launchRoute,
  sessionExpired,
  type Session,
} from "../../apps/mini-app/src/launch.js";
import { telegramBotRoutes } from "../../apps/server/src/telegram-bot.js";
import { telegramInviteLink } from "../../apps/server/src/invite-link.js";
import { verifyLaunch } from "../../apps/server/src/identity/telegram.js";
import { epoch, launch, testToken } from "../fixtures/telegram.js";

const token = "a".repeat(64);
const session: Session = {
  token,
  expiresAt: new Date(10000).toISOString(),
  player: { playerId: "id", displayName: "بازیکن", avatar: null },
  startParam: null,
};

test("signed invite links route only the validated opaque token", () => {
  const url = new URL(telegramInviteLink("hokkam_bot", "game", token));
  const param = url.searchParams.get("startapp");
  const verified = verifyLaunch(
    launch({ start_param: param! }),
    testToken,
    epoch,
  );
  expect(launchRoute(verified.startParam)).toEqual({ kind: "invite", token });
  for (const value of [null, "invite_bad", "invite_" + token + "x", "home"])
    expect(launchRoute(value)).toEqual({ kind: "home" });
  expect(() => telegramInviteLink("bad/path", "game", token)).toThrow();
  expect(() =>
    verifyLaunch(
      launch({ start_param: param! }).replace("invite_", "forged_"),
      testToken,
      epoch,
    ),
  ).toThrow();
});

test("session expiry and server rejection require fresh launch", async () => {
  expect(sessionExpired(session, 9999)).toBe(false);
  expect(sessionExpired(session, 10000)).toBe(true);
  expect(sessionExpired({ ...session, expiresAt: "bad" }, 0)).toBe(true);
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(null, { status: 401 }));
  await expect(
    authenticatedRequest(session, "/player/me", request),
  ).rejects.toThrow("REOPEN");
  expect(request).not.toHaveBeenCalled();
  const fresh = {
    ...session,
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  };
  await expect(
    authenticatedRequest(fresh, "/player/me", request),
  ).rejects.toThrow("REOPEN");
  expect(request).toHaveBeenCalledWith(
    "/player/me",
    expect.objectContaining({
      headers: { authorization: "Bearer " + token },
      redirect: "error",
    }),
  );
  await expect(
    authenticatedRequest(fresh, "//evil.example", request),
  ).rejects.toThrow("INVALID_INPUT");
});

test("exchange rejects invalid responses and keeps raw launch out of URL", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json(session));
  expect(await exchangeLaunch("signed-data", request)).toEqual(session);
  expect(request).toHaveBeenCalledWith(
    "/auth/exchangeTelegram",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ initData: "signed-data" }),
    }),
  );
  request.mockResolvedValue(Response.json({ token: "bad" }));
  await expect(exchangeLaunch("signed-data", request)).rejects.toThrow(
    "UNAVAILABLE",
  );
  request.mockResolvedValue(new Response(null, { status: 401 }));
  await expect(exchangeLaunch("signed-data", request)).rejects.toThrow(
    "REOPEN",
  );
});

test("bot accepts only authenticated webhook and sends a Mini App button", async () => {
  const send = vi.fn().mockResolvedValue(undefined);
  const app = telegramBotRoutes({
    miniAppUrl: "https://example.com/app",
    webhookSecret: "secret",
    send,
  });
  const body = JSON.stringify({
    message: { text: "/start", chat: { id: 42 } },
  });
  expect(
    (await app.request("/telegram/webhook", { method: "POST", body })).status,
  ).toBe(401);
  const headers = { "x-telegram-bot-api-secret-token": "secret" };
  expect(
    (await app.request("/telegram/webhook", { method: "POST", headers, body }))
      .status,
  ).toBe(200);
  expect(send).toHaveBeenCalledExactlyOnceWith(42, "https://example.com/app");
  expect(
    (
      await app.request("/telegram/webhook", {
        method: "POST",
        headers,
        body: "{",
      })
    ).status,
  ).toBe(400);
  expect(() =>
    telegramBotRoutes({
      miniAppUrl: "http://example.com",
      webhookSecret: "secret",
      send,
    }),
  ).toThrow();
});
