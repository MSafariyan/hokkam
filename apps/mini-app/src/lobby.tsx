import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isUuid, type LobbyCommand } from "@hokkam/contracts";
import { Game } from "./game.js";
import { HistoryPanel } from "./history.js";
import { ApiError, lobbyApi, parseInvite } from "./lobby-api.js";
import type { Route, Session } from "./launch.js";

type Snapshot = Awaited<ReturnType<ReturnType<typeof lobbyApi>["snapshot"]>>;
type Pending = { id: string; intent: LobbyCommand | "claim" };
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
  onExpired,
}: {
  session: Session;
  route: Route;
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
  const [historyOpen, setHistoryOpen] = useState(false);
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
  const [tier, setTier] = useState(0);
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
  const selected =
    snapshot?.tables.find((t) => t.tier === tier) ?? snapshot?.tables[0];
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
  if (historyOpen)
    return (
      <HistoryPanel session={session} onExit={() => setHistoryOpen(false)} />
    );
  return (
    <div className="lobby">
      <div className="welcome">
        <span>سلام {session.player.displayName}</span>
        <span className="online">باشگاه بازی</span>
      </div>
      <button className="quiet" onClick={() => setHistoryOpen(true)}>
        تاریخچه و رتبه‌بندی
      </button>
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
      {notice && <p role="status">{notice}</p>}
      {!snapshot ? (
        <p role="status">
          {busy || !error ? "در حال دریافت اطلاعات…" : "اطلاعات در دسترس نیست."}
        </p>
      ) : (
        <>
          <section className="wallet-card" aria-labelledby="wallet-title">
            <div className="wallet-head">
              <div>
                <span className="eyebrow">کیف پول</span>
                <h2 id="wallet-title">موجودی سکه</h2>
              </div>
              <span className="coin" aria-hidden="true">
                ◆
              </span>
            </div>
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
              <button
                onClick={() => act("claim")}
                disabled={disabled || remaining > 0}
              >
                دریافت پاداش
              </button>
            </div>
          </section>
          {room ? (
            <section className="panel" aria-labelledby="room-title">
              <span className="eyebrow">اتاق بازی</span>
              <h2 id="room-title">
                {room.status === "STARTING"
                  ? "در انتظار شروع بازی"
                  : "اتاق انتظار"}
              </h2>
              <p>
                میز {n(room.tier)} سکه · {n(room.players)} از ۴ بازیکن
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
              {inviteOpen && (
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
              <section className="tables" aria-labelledby="tables-title">
                <div className="section-heading">
                  <div>
                    <span className="eyebrow">انتخاب بازی</span>
                    <h2 id="tables-title">میزهای عمومی</h2>
                  </div>
                  <span className="muted">۴ نفره</span>
                </div>
                {snapshot.tables.length === 0 && <p>میزی در دسترس نیست.</p>}
                <div className="table-grid">
                  {snapshot.tables.map((table) => (
                    <article className="table-card" key={table.tier}>
                      <div className="table-top">
                        <span className="suit" aria-hidden="true">
                          ♠
                        </span>
                        <h3>میز {n(table.tier)}</h3>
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
                        onClick={() => act({ kind: "join", tier: table.tier })}
                      >
                        {snapshot.wallet.available < table.tier
                          ? "سکه کافی نیست"
                          : "ورود به صف"}
                      </button>
                    </article>
                  ))}
                </div>
              </section>
              <section className="panel private-panel">
                <span className="eyebrow">بازی دوستانه</span>
                <h2>اتاق خصوصی</h2>
                <label htmlFor="tier">ورودی میز</label>
                <select
                  id="tier"
                  value={selected?.tier ?? ""}
                  onChange={(e) => setTier(Number(e.target.value))}
                >
                  {snapshot.tables.map((t) => (
                    <option key={t.tier} value={t.tier}>
                      {n(t.tier)} سکه
                    </option>
                  ))}
                </select>
                <div className="actions">
                  <button
                    disabled={
                      disabled ||
                      !selected ||
                      snapshot.wallet.available < selected.tier
                    }
                    onClick={() =>
                      selected && act({ kind: "create", tier: selected.tier })
                    }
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
            </>
          )}
        </>
      )}
    </div>
  );
}
