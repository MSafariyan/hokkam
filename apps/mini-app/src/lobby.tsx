import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isUuid, type LobbyCommand } from "@hokkam/contracts";
import { Game } from "./game.js";
import { Brand, CoinIcon } from "./design-ui.js";
import { HistoryPanel } from "./history.js";
import { ApiError, lobbyApi, parseInvite } from "./lobby-api.js";
import type { Route, Session } from "./launch.js";

type Snapshot = Awaited<ReturnType<ReturnType<typeof lobbyApi>["snapshot"]>>;
type Pending = { id: string; intent: LobbyCommand | "claim" };
export type LobbyView =
  "home" | "wallet" | "history" | "profile" | "public" | "private";
const tierNames = ["نوآیین", "هماورد", "سالار", "شهریار"];
const digits = new Intl.NumberFormat("fa-IR");
const n = (value: number) => digits.format(value);
const messages: Record<string, string> = {
  INSUFFICIENT_COINS: "سکه کافی نیست.",
  CLAIM_NOT_READY: "زمان دریافت پاداش هنوز نرسیده است.",
  ROOM_FULL: "اتاق پر شده است.",
  NOT_FOUND: "دعوت معتبر نیست یا اتاق منقضی شده است.",
  ALREADY_IN_MATCH: "شما در یک اتاق حضور دارید.",
  WRONG_PHASE: "وضعیت اتاق تغییر کرده است.",
  INVALID_INPUT: "درخواست معتبر نیست.",
};
function countdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((value) => n(value).padStart(2, "۰"))
    .join(":");
}

export function Lobby({
  session,
  route,
  view,
  onView,
  onExpired,
}: {
  session: Session;
  route: Route;
  view: LobbyView;
  onView: (view: LobbyView) => void;
  onExpired: () => void;
}) {
  const api = useMemo(async () => {
    if (
      import.meta.env.DEV &&
      new URLSearchParams(location.search).get("mock") === "1"
    ) {
      const { mockLobby } = await import("./mock-lobby.js");
      return lobbyApi(session, mockLobby());
    }
    return lobbyApi(session);
  }, [session]);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const gameKey = "hokkam:match:" + session.player.playerId;
  const [gameId, setGameId] = useState<string | null>(() => {
    try {
      const saved = sessionStorage.getItem(gameKey);
      return isUuid(saved) ? saved : null;
    } catch {
      return null;
    }
  });
  const [fresh, setFresh] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(performance.now());
  const [inviteInput, setInviteInput] = useState("");
  const [inviteOpen, setInviteOpen] = useState(route.kind === "invite");
  const [invite, setInvite] = useState(
    route.kind === "invite" ? route.token : null,
  );
  const [notice, setNotice] = useState("");
  const locked = useRef(false);
  const live = useRef(true);
  const expireRef = useRef(onExpired);
  expireRef.current = onExpired;

  const report = useCallback((failure: unknown) => {
    if (failure instanceof Error && failure.message === "REOPEN") {
      expireRef.current();
      return;
    }
    setError(
      failure instanceof ApiError
        ? (messages[failure.code] ?? "ارتباط با سرور ممکن نشد.")
        : "ارتباط با سرور ممکن نشد.",
    );
  }, []);
  const refresh = useCallback(async () => {
    try {
      const data = await (await api).snapshot();
      if (live.current) {
        setSnapshot(data);
        if (data.room?.status === "STARTING") {
          setGameId(data.room.roomId);
          try {
            sessionStorage.setItem(gameKey, data.room.roomId);
          } catch {
            /* optional recovery */
          }
        }
        setFresh(true);
        setNow(performance.now());
      }
    } catch (failure) {
      if (live.current) setFresh(false);
      throw failure;
    }
  }, [api, gameKey]);

  useEffect(() => {
    live.current = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (!locked.current) {
        locked.current = true;
        try {
          await refresh();
        } catch (failure) {
          if (live.current) report(failure);
        } finally {
          locked.current = false;
        }
      }
      if (live.current) timer = setTimeout(poll, 10000);
    };
    void poll();
    const tick = setInterval(() => setNow(performance.now()), 1000);
    return () => {
      live.current = false;
      clearTimeout(timer);
      clearInterval(tick);
    };
  }, [refresh, report]);

  async function run(action: Pending) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setPending(action);
    setError("");
    setNotice("");
    try {
      const client = await api;
      if (action.intent === "claim") await client.claim(action.id);
      else await client.command(action.id, action.intent);
      setPending(null);
      if (action.intent !== "claim" && action.intent.kind === "invite") {
        setInviteOpen(false);
        setInvite(null);
      }
      await refresh();
      if (action.intent === "claim") setNotice("پاداش روزانه دریافت شد.");
    } catch (failure) {
      // A lost response may have committed. Retry the same command ID.
      const uncertain =
        !(failure instanceof ApiError) ||
        failure.code === "TEMPORARY_UNAVAILABLE";
      if (!uncertain) setPending(null);
      if (failure instanceof Error && failure.message === "REOPEN") {
        setPending(null);
        expireRef.current();
      } else {
        report(failure);
        if (!uncertain) {
          try {
            await refresh();
          } catch (refreshFailure) {
            report(refreshFailure);
          }
        }
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function act(intent: LobbyCommand | "claim") {
    if (pending || locked.current) return;
    void run({ id: crypto.randomUUID(), intent });
  }
  async function retryLoad() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      await refresh();
    } catch (failure) {
      report(failure);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const remaining = snapshot
    ? Date.parse(snapshot.wallet.nextEligibleAt) -
      Date.parse(snapshot.wallet.serverNow) -
      (now - snapshot.receivedAt)
    : 0;
  const room = snapshot?.room;
  const disabled = busy || !!pending || !fresh;
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice("دعوت کپی شد.");
    } catch {
      setNotice("کپی خودکار ممکن نشد. کد دعوت را انتخاب و کپی کنید.");
    }
  }
  if (gameId)
    return (
      <Game
        session={session}
        matchId={gameId}
        onExit={() => {
          try {
            sessionStorage.removeItem(gameKey);
          } catch {
            /* optional recovery */
          }
          setGameId(null);
          void refresh().catch(report);
        }}
      />
    );
  if (view === "history")
    return <HistoryPanel session={session} onExit={() => onView("profile")} />;
  if (view === "profile")
    return (
      <section className="panel wallet-view" aria-labelledby="profile-title">
        <h2 id="profile-title">دربار</h2>
        <p>نمایه بازیکن به‌زودی در دسترس خواهد بود.</p>
        <button className="quiet" onClick={() => onView("history")}>
          تاریخچه و رتبه‌بندی
        </button>
      </section>
    );
  if (view === "wallet")
    return (
      <section className="wallet-view panel" aria-labelledby="wallet-title">
        <button className="quiet" onClick={() => onView("home")}>
          بازگشت به خانه
        </button>
        <h2 id="wallet-title">کیف پول</h2>
        {snapshot ? (
          <>
            <div className="balances">
              <div>
                <strong>{n(snapshot.wallet.available)}</strong>
                <span>قابل استفاده</span>
              </div>
              <div>
                <strong>{n(snapshot.wallet.reserved)}</strong>
                <span>رزرو شده</span>
              </div>
            </div>
            <div className="reward">
              <div>
                <b>پاداش روزانه</b>
                <small>
                  {remaining > 0 ? (
                    <>
                      زمان باقی‌مانده{" "}
                      <span dir="ltr" className="timer">
                        {countdown(remaining)}
                      </span>
                    </>
                  ) : (
                    "آماده دریافت"
                  )}
                </small>
              </div>
            </div>
            {error && <p role="alert">{error}</p>}
            {notice && <p role="status">{notice}</p>}
            {pending && !busy && (
              <button onClick={() => void run(pending)}>
                پیگیری همان درخواست
              </button>
            )}
            {!fresh && (
              <button onClick={() => void retryLoad()}>تلاش دوباره</button>
            )}
          </>
        ) : (
          <p role="status">{error || "در حال دریافت اطلاعات…"}</p>
        )}
      </section>
    );
  return (
    <div className="lobby">
      {view === "home" && (
        <Brand
          onClaim={
            snapshot && fresh && remaining <= 0 ? () => act("claim") : undefined
          }
          claiming={busy || !!pending}
        />
      )}
      {error && (
        <div className="alert" role="alert">
          {error}
          {!pending && (
            <button
              className="quiet"
              onClick={() => void retryLoad()}
              disabled={busy}
            >
              تلاش دوباره
            </button>
          )}
        </div>
      )}
      {pending && !busy && (
        <div className="alert" role="status">
          نتیجه درخواست مشخص نیست.
          <button onClick={() => void run(pending)}>پیگیری همان درخواست</button>
        </div>
      )}
      {notice && (
        <p className="toast" role="status">
          {notice}
        </p>
      )}
      {!snapshot ? (
        <p role="status">
          {busy || !error ? "در حال دریافت اطلاعات…" : "اطلاعات در دسترس نیست."}
        </p>
      ) : (
        <>
          {view === "home" && (
            <div className="lobby-header" dir="ltr">
              <button
                className="profile-entry"
                dir="rtl"
                onClick={() => onView("profile")}
                aria-label={`دربار، ${session.player.displayName}`}
              >
                <span className="profile-initial" aria-hidden="true">
                  {Array.from(session.player.displayName.trim())[0] ?? "ح"}
                </span>
                <span className="profile-name">
                  {session.player.displayName}
                </span>
              </button>
              <button
                className="balance-tile"
                dir="rtl"
                onClick={() => onView("wallet")}
                aria-label={`قابل استفاده: ${n(snapshot.wallet.available)} سکه، مشاهده کیف پول`}
              >
                <CoinIcon />
                <strong>{n(snapshot.wallet.available)}</strong>
              </button>
            </div>
          )}
          {view !== "home" && (
            <button className="quiet" onClick={() => onView("home")}>
              بازگشت به خانه
            </button>
          )}
          {view === "home" && !room && (
            <div className="play-entries">
              <button onClick={() => onView("public")}>بارگاه شاهان</button>
              <button className="quiet" onClick={() => onView("private")}>
                محفل خصوصی
              </button>
            </div>
          )}
          {room ? (
            <section className="panel" aria-labelledby="room-title">
              <span className="eyebrow">اتاق بازی</span>
              <h2 id="room-title">
                {room.status === "STARTING"
                  ? "در انتظار شروع بازی"
                  : "اتاق انتظار"}
              </h2>
              <p>
                {room.tier === null
                  ? "بازی دوستانه رایگان"
                  : `میز ${n(room.tier)} سکه`}{" "}
                · {n(room.players)} از ۴ بازیکن
              </p>
              <div
                className="seats"
                aria-label={n(room.players) + " بازیکن از ۴"}
              >
                {[0, 1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className={i < room.players ? "seat filled" : "seat"}
                    aria-hidden="true"
                  >
                    {i < room.players ? "●" : "○"}
                  </span>
                ))}
              </div>
              {room.private && room.owner && room.inviteToken && (
                <div className="share">
                  <label htmlFor="invite-code">دعوت خصوصی</label>
                  <input
                    id="invite-code"
                    dir="ltr"
                    readOnly
                    value={room.inviteLink ?? "invite_" + room.inviteToken}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <button
                    className="quiet"
                    onClick={() =>
                      void copy(room.inviteLink ?? "invite_" + room.inviteToken)
                    }
                  >
                    کپی دعوت
                  </button>
                </div>
              )}
              {room.status === "OPEN" && (
                <button
                  className="danger"
                  disabled={disabled}
                  onClick={() => act({ kind: "leave", roomId: room.roomId })}
                >
                  {room.private && room.owner ? "بستن اتاق" : "خروج از اتاق"}
                </button>
              )}
            </section>
          ) : (
            <>
              {view === "private" && inviteOpen && (
                <section className="panel">
                  <h2>دعوت به اتاق خصوصی</h2>
                  <p>ورود پس از بررسی اعتبار دعوت و موجودی انجام می‌شود.</p>
                  {invite ? (
                    <button
                      disabled={disabled}
                      onClick={() =>
                        act({ kind: "invite", inviteToken: invite })
                      }
                    >
                      پیوستن به دعوت
                    </button>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const token = parseInvite(inviteInput);
                        if (!token) {
                          setError("کد یا لینک دعوت معتبر نیست.");
                          return;
                        }
                        act({ kind: "invite", inviteToken: token });
                      }}
                    >
                      <label htmlFor="invite-input">کد یا لینک دعوت</label>
                      <input
                        id="invite-input"
                        dir="ltr"
                        value={inviteInput}
                        onChange={(e) => setInviteInput(e.target.value)}
                      />
                      <button disabled={disabled}>پیوستن</button>
                    </form>
                  )}
                  <button
                    className="quiet"
                    disabled={disabled}
                    onClick={() => {
                      setInviteOpen(false);
                      setInvite(null);
                      setError("");
                    }}
                  >
                    انصراف
                  </button>
                </section>
              )}
              {view === "public" && (
                <section className="tables" aria-labelledby="tables-title">
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">انتخاب بازی</span>
                      <h2 id="tables-title">بارگاه شاهان</h2>
                    </div>
                  </div>
                  {snapshot.tables.length === 0 && <p>میزی در دسترس نیست.</p>}
                  <div className="table-grid">
                    {[...snapshot.tables]
                      .sort((a, b) => a.tier - b.tier)
                      .map((table, index) => (
                        <article className="table-card" key={table.tier}>
                          <div className="table-top">
                            <span className="suit" aria-hidden="true">
                              ♠
                            </span>
                            <h3>
                              {tierNames[index] ?? `میز ${n(table.tier)}`}
                            </h3>
                          </div>
                          <dl>
                            <div>
                              <dt>ورودی</dt>
                              <dd>{n(table.tier)}</dd>
                            </div>
                            <div>
                              <dt>کل جایزه</dt>
                              <dd>{n(table.pot)}</dd>
                            </div>
                            <div>
                              <dt>سهم هر برنده</dt>
                              <dd>{n(table.payout)}</dd>
                            </div>
                          </dl>
                          <small>{n(table.waiting)} نفر در انتظار</small>
                          <button
                            disabled={
                              disabled || snapshot.wallet.available < table.tier
                            }
                            onClick={() =>
                              act({ kind: "join", tier: table.tier })
                            }
                          >
                            {snapshot.wallet.available < table.tier
                              ? "سکه کافی نیست"
                              : "ورود به صف"}
                          </button>
                        </article>
                      ))}
                  </div>
                </section>
              )}
              {view === "private" && (
                <section className="panel private-panel">
                  <span className="eyebrow">بازی دوستانه</span>
                  <h2>محفل خصوصی</h2>
                  <p>بازی دعوتی رایگان و بدون تأثیر بر رتبه‌بندی است.</p>
                  <div className="actions">
                    <button
                      disabled={disabled}
                      onClick={() => act({ kind: "create" })}
                    >
                      ساخت اتاق
                    </button>
                    <button
                      className="quiet"
                      disabled={disabled}
                      onClick={() => {
                        setInviteOpen(true);
                        setError("");
                      }}
                    >
                      ورود با دعوت
                    </button>
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
