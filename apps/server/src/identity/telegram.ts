import { createHmac, timingSafeEqual } from "node:crypto";

const maxAgeSeconds = 300;
const futureSkewSeconds = 30;
const maxLaunchBytes = 16384;

function reject(): never {
  throw new Error("UNAUTHENTICATED");
}

function decode(value: string) {
  try {
    return decodeURIComponent(value.replaceAll("+", " "));
  } catch {
    return reject();
  }
}

function parse(raw: unknown) {
  if (
    typeof raw !== "string" ||
    Buffer.byteLength(raw) > maxLaunchBytes ||
    /\p{Cs}/u.test(raw)
  )
    reject();
  const fields = new Map<string, string>();
  for (const pair of raw.split("&")) {
    const split = pair.indexOf("=");
    if (split < 1) reject();
    const key = decode(pair.slice(0, split));
    const value = decode(pair.slice(split + 1));
    if (
      !/^[a-zA-Z0-9_]+$/.test(key) ||
      fields.has(key) ||
      /[\r\n\0]/.test(value)
    )
      reject();
    fields.set(key, value);
  }
  return fields;
}

function avatarUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 2048 || !URL.canParse(value))
    return null;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password
    ? url.href
    : null;
}

function profile(json: string) {
  let user: unknown;
  try {
    user = JSON.parse(json);
  } catch {
    return reject();
  }
  if (
    !user ||
    typeof user !== "object" ||
    !("id" in user) ||
    typeof user.id !== "number" ||
    !Number.isSafeInteger(user.id) ||
    user.id <= 0 ||
    !("first_name" in user) ||
    typeof user.first_name !== "string"
  )
    reject();
  const last = "last_name" in user ? user.last_name : "";
  if (typeof last !== "string") reject();
  const name = (user.first_name + " " + last)
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}<>]/gu, "")
    .trim();
  if (!name) reject();
  return {
    telegramId: String(user.id),
    displayName: Array.from(name).slice(0, 128).join(""),
    avatar: avatarUrl("photo_url" in user ? user.photo_url : null),
  };
}

export function verifyLaunch(
  raw: unknown,
  botToken: string,
  nowSeconds: number,
) {
  const fields = parse(raw);
  const hash = fields.get("hash");
  const date = fields.get("auth_date");
  const user = fields.get("user");
  if (
    !botToken.trim() ||
    !hash ||
    !/^[0-9a-f]{64}$/.test(hash) ||
    !date ||
    !/^[1-9]\d{0,9}$/.test(date) ||
    !user ||
    !Number.isSafeInteger(nowSeconds)
  )
    reject();
  fields.delete("hash");
  const data = [...fields.keys()]
    .sort()
    .map((key) => key + "=" + fields.get(key))
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const mac = createHmac("sha256", secret).update(data).digest();
  if (!timingSafeEqual(mac, Buffer.from(hash, "hex"))) reject();
  const age = nowSeconds - Number(date);
  if (age > maxAgeSeconds || age < -futureSkewSeconds) reject();
  const start = fields.get("start_param");
  return {
    ...profile(user),
    launchHash: hash,
    startParam: start && /^[A-Za-z0-9_-]{1,512}$/.test(start) ? start : null,
  };
}
