import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";

// The caller supplies a configured HTTPS Mini App URL and webhook secret.
export function telegramBotRoutes(options: {
  miniAppUrl: string;
  webhookSecret: string;
  send: (chatId: number, url: string) => Promise<void>;
}) {
  const url = new URL(options.miniAppUrl);
  if (url.protocol !== "https:" || !options.webhookSecret)
    throw new Error("Invalid bot configuration");
  const routes = new Hono();
  routes.post("/telegram/webhook", async (c) => {
    const supplied = Buffer.from(
      c.req.header("x-telegram-bot-api-secret-token") ?? "",
    );
    const expected = Buffer.from(options.webhookSecret);
    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    )
      return c.json({ code: "UNAUTHENTICATED" }, 401);
    let update: unknown;
    try {
      update = await c.req.json();
    } catch {
      return c.json({ code: "INVALID_INPUT" }, 400);
    }
    if (!update || typeof update !== "object" || !("message" in update))
      return c.json({ ok: true });
    const message = update.message;
    if (
      !message ||
      typeof message !== "object" ||
      !("text" in message) ||
      typeof message.text !== "string" ||
      !/^\/start(?:\s|$)/.test(message.text) ||
      !("chat" in message) ||
      !message.chat ||
      typeof message.chat !== "object" ||
      !("id" in message.chat) ||
      typeof message.chat.id !== "number" ||
      !Number.isSafeInteger(message.chat.id)
    )
      return c.json({ ok: true });
    try {
      await options.send(message.chat.id, url.href);
      return c.json({ ok: true });
    } catch {
      return c.json({ code: "TEMPORARY_UNAVAILABLE" }, 503);
    }
  });
  return routes;
}

export function telegramSender(botToken: string) {
  if (!botToken) throw new Error("Missing bot configuration");
  return async (chatId: number, url: string) => {
    try {
      const response = await fetch(
        "https://api.telegram.org/bot" + botToken + "/sendMessage",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: "برای بازی حکام را باز کنید.",
            reply_markup: {
              inline_keyboard: [[{ text: "باز کردن حکام", web_app: { url } }]],
            },
          }),
        },
      );
      if (!response.ok) throw new Error();
    } catch {
      throw new Error("TEMPORARY_UNAVAILABLE");
    }
  };
}
