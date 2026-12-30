export function telegramInviteLink(bot: string, app: string, token: string) {
  if (
    !/^[A-Za-z0-9_]{5,32}$/.test(bot) ||
    !/^[A-Za-z0-9_]{1,64}$/.test(app) ||
    !/^[a-f0-9]{64}$/.test(token)
  )
    throw new Error("INVALID_INPUT");
  const url = new URL("https://t.me/" + bot + "/" + app);
  url.searchParams.set("startapp", "invite_" + token);
  return url.href;
}
