export type Route = { kind: "home" } | { kind: "invite"; token: string };

export function launchRoute(startParam: unknown): Route {
  // Invite values are routing hints only. The server must authorize joining.
  if (
    typeof startParam === "string" &&
    /^invite_[a-f0-9]{64}$/.test(startParam)
  )
    return { kind: "invite", token: startParam.slice(7) };
  return { kind: "home" };
}

export type Session = {
  token: string;
  expiresAt: string;
  player: { playerId: string; displayName: string; avatar: string | null };
  startParam: string | null;
};

export function sessionExpired(session: Session, now = Date.now()) {
  const expiry = Date.parse(session.expiresAt);
  return !Number.isFinite(expiry) || now >= expiry;
}

export async function authenticatedRequest(
  session: Session,
  path: string,
  request: typeof fetch = fetch,
  body?: unknown,
) {
  if (sessionExpired(session)) throw new Error("REOPEN");
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("\\") ||
    Array.from(path).some((char) => char.charCodeAt(0) <= 32)
  )
    throw new Error("INVALID_INPUT");
  const response = await request(path, {
    headers: {
      authorization: "Bearer " + session.token,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined
      ? {}
      : { method: "POST", body: JSON.stringify(body) }),
    cache: "no-store",
    redirect: "error",
  });
  if (response.status === 401) throw new Error("REOPEN");
  return response;
}

export async function exchangeLaunch(
  initData: string,
  request: typeof fetch = fetch,
): Promise<Session> {
  const response = await request("/auth/exchangeTelegram", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ initData }),
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok)
    throw new Error(response.status === 401 ? "REOPEN" : "UNAVAILABLE");
  const value: unknown = await response.json();
  if (
    !value ||
    typeof value !== "object" ||
    !("token" in value) ||
    typeof value.token !== "string" ||
    !/^[a-f0-9]{64}$/.test(value.token) ||
    !("expiresAt" in value) ||
    typeof value.expiresAt !== "string" ||
    !("player" in value) ||
    !value.player ||
    typeof value.player !== "object" ||
    !("playerId" in value.player) ||
    typeof value.player.playerId !== "string" ||
    !("displayName" in value.player) ||
    typeof value.player.displayName !== "string" ||
    !("avatar" in value.player) ||
    !(value.player.avatar === null || typeof value.player.avatar === "string")
  )
    throw new Error("UNAVAILABLE");
  return {
    token: value.token,
    expiresAt: value.expiresAt,
    player: {
      playerId: value.player.playerId,
      displayName: value.player.displayName,
      avatar: value.player.avatar,
    },
    startParam:
      "startParam" in value && typeof value.startParam === "string"
        ? value.startParam
        : null,
  };
}
