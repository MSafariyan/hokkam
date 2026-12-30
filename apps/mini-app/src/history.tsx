import { useEffect, useState } from "react";
import type {
  HistoryDetail,
  HistoryMatch,
  Page,
  RankingEntry,
} from "@hokkam/contracts";
import { authenticatedRequest, type Session } from "./launch.js";

const number = (n: number) => new Intl.NumberFormat("fa-IR").format(n);
const date = (s: string) =>
  new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium" }).format(new Date(s));
function object(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
const integer = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v);
const team = (v: unknown) => v === 0 || v === 1;
const seat = (v: unknown) => team(v) || v === 2 || v === 3;
const pair = (v: unknown) =>
  Array.isArray(v) && v.length === 2 && v.every(integer);
function match(v: unknown): v is HistoryMatch {
  return (
    object(v) &&
    typeof v.matchId === "string" &&
    /^[a-f0-9-]{36}$/.test(v.matchId) &&
    typeof v.settledAt === "string" &&
    Number.isFinite(Date.parse(v.settledAt)) &&
    (v.mode === "competitive" || v.mode === "private") &&
    (v.casual === undefined || (v.casual === true && v.mode === "private")) &&
    (v.outcome === "WIN" || v.outcome === "REFUND") &&
    (v.winningTeam === null || team(v.winningTeam)) &&
    seat(v.seat) &&
    Array.isArray(v.players) &&
    v.players.length === 4 &&
    v.players.every(
      (p) => object(p) && seat(p.seat) && typeof p.displayName === "string",
    ) &&
    pair(v.matchPoints) &&
    integer(v.netDelta)
  );
}
function detail(v: unknown): v is HistoryDetail {
  return (
    match(v) &&
    "rounds" in v &&
    Array.isArray(v.rounds) &&
    v.rounds.every(
      (r) =>
        object(r) &&
        integer(r.number) &&
        team(r.winnerTeam) &&
        integer(r.points) &&
        pair(r.matchPoints),
    )
  );
}
function rank(v: unknown): v is RankingEntry {
  return (
    object(v) &&
    integer(v.rank) &&
    integer(v.wins) &&
    typeof v.displayName === "string"
  );
}
async function read(session: Session, path: string): Promise<unknown> {
  const response = await authenticatedRequest(session, path);
  if (!response.ok) throw new Error("UNAVAILABLE");
  return response.json();
}
async function readPage<T>(
  session: Session,
  path: string,
  valid: (v: unknown) => v is T,
): Promise<Page<T>> {
  const v = await read(session, path);
  if (
    !object(v) ||
    !Array.isArray(v.items) ||
    !v.items.every(valid) ||
    !(v.nextCursor === null || typeof v.nextCursor === "string")
  )
    throw new Error("INVALID");
  return { items: v.items, nextCursor: v.nextCursor };
}
function MatchRow({ item, open }: { item: HistoryMatch; open: () => void }) {
  return (
    <button className="history-row quiet" onClick={open}>
      <span>
        <b>
          {item.outcome === "REFUND"
            ? "بازپرداخت"
            : item.winningTeam === item.seat % 2
              ? "برد"
              : "باخت"}
        </b>
        {" · "}
        {item.mode === "private" ? "خصوصی" : "رقابتی"} · {date(item.settledAt)}
      </span>
      <span>
        {number(item.matchPoints[item.seat % 2]!)} /{" "}
        {number(item.matchPoints[1 - (item.seat % 2)]!)} ·{" "}
        {item.casual ? "دوستانه رایگان" : `${number(item.netDelta)} سکه`}
      </span>
    </button>
  );
}
function HistoryList({ session }: { session: Session }) {
  const [items, setItems] = useState<HistoryMatch[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<HistoryDetail | null>(null);
  const [request, setRequest] = useState<{
    cursor: string | null;
    revision: number;
  }>({ cursor: null, revision: 0 });
  useEffect(() => {
    const { cursor } = request;
    let active = true;
    setLoading(true);
    setError(false);
    void readPage(
      session,
      "/history" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
      match,
    )
      .then((p) => {
        if (active) {
          setItems((old) => (cursor ? [...old, ...p.items] : p.items));
          setCursor(p.nextCursor);
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session, request]);
  async function open(id: string) {
    setLoading(true);
    setError(false);
    try {
      const v = await read(session, "/history/" + id);
      if (!detail(v)) throw new Error("INVALID");
      setSelected(v);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }
  if (selected)
    return (
      <section className="panel history-detail">
        <button className="quiet" onClick={() => setSelected(null)}>
          بازگشت به تاریخچه
        </button>
        <h3>جزئیات بازی · {date(selected.settledAt)}</h3>
        <p>
          {selected.outcome === "REFUND"
            ? "بازپرداخت"
            : selected.winningTeam === selected.seat % 2
              ? "برد تیم شما"
              : "برد تیم حریف"}{" "}
          {selected.casual
            ? " · بدون تغییر موجودی"
            : ` · تغییر خالص ${number(selected.netDelta)} سکه`}
        </p>
        <p>
          تیم شما {number(selected.matchPoints[selected.seat % 2]!)} · تیم حریف{" "}
          {number(selected.matchPoints[1 - (selected.seat % 2)]!)}
        </p>
        <div className="history-teams">
          {[0, 1].map((t) => (
            <div key={t}>
              <b>{t === selected.seat % 2 ? "تیم شما" : "تیم حریف"}</b>
              {selected.players
                .filter((p) => p.seat % 2 === t)
                .map((p) => (
                  <span key={p.seat}>{p.displayName}</span>
                ))}
            </div>
          ))}
        </div>
        <h3>نتیجه دورها</h3>
        {selected.rounds.length ? (
          selected.rounds.map((r) => (
            <p key={r.number}>
              دور {number(r.number)} ·{" "}
              {r.winnerTeam === selected.seat % 2 ? "تیم شما" : "تیم حریف"} ·{" "}
              {number(r.points)} امتیاز ·{" "}
              {number(r.matchPoints[selected.seat % 2]!)} /{" "}
              {number(r.matchPoints[1 - (selected.seat % 2)]!)}
            </p>
          ))
        ) : (
          <p>دور تکمیل‌شده‌ای ثبت نشده است.</p>
        )}
      </section>
    );
  return (
    <section className="panel history-list">
      <h3>بازی‌های تسویه‌شده</h3>
      {items.map((item) => (
        <MatchRow
          key={item.matchId}
          item={item}
          open={() => void open(item.matchId)}
        />
      ))}
      {!loading && !error && !items.length && (
        <p>هنوز بازی ثبت‌شده‌ای ندارید.</p>
      )}
      {error && (
        <p role="alert">
          دریافت اطلاعات ممکن نشد.{" "}
          <button
            className="quiet"
            onClick={() => {
              setCursor(null);
              setRequest((r) => ({ cursor: null, revision: r.revision + 1 }));
            }}
          >
            تلاش دوباره
          </button>
        </p>
      )}
      {loading && <p role="status">در حال دریافت…</p>}
      {cursor && !loading && (
        <button
          onClick={() =>
            setRequest((r) => ({ cursor, revision: r.revision + 1 }))
          }
        >
          صفحه بعد
        </button>
      )}
    </section>
  );
}
function RankingList({ session }: { session: Session }) {
  const [items, setItems] = useState<RankingEntry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [request, setRequest] = useState<{
    cursor: string | null;
    revision: number;
  }>({ cursor: null, revision: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    const { cursor } = request;
    let active = true;
    setLoading(true);
    setError(false);
    void readPage(
      session,
      "/leaderboard" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
      rank,
    )
      .then((p) => {
        if (active) {
          setItems((old) => (cursor ? [...old, ...p.items] : p.items));
          setCursor(p.nextCursor);
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session, request]);
  return (
    <section className="panel history-list">
      <h3>رتبه‌بندی رقابتی</h3>
      <p className="muted">حداقل ۱۰ بازی رقابتی تکمیل‌شده</p>
      {items.map((r) => (
        <div className="ranking-row" key={r.rank}>
          <b>{number(r.rank)}</b>
          <span>{r.displayName}</span>
          <span>{number(r.wins)} برد</span>
        </div>
      ))}
      {!loading && !error && !items.length && (
        <p>هنوز بازیکنی واجد شرایط نیست.</p>
      )}
      {loading && <p role="status">در حال دریافت…</p>}
      {error && (
        <p role="alert">
          دریافت اطلاعات ممکن نشد.{" "}
          <button
            onClick={() =>
              setRequest((r) => ({ ...r, revision: r.revision + 1 }))
            }
          >
            تلاش دوباره
          </button>
        </p>
      )}
      {cursor && !loading && (
        <button
          onClick={() =>
            setRequest((r) => ({ cursor, revision: r.revision + 1 }))
          }
        >
          صفحه بعد
        </button>
      )}
    </section>
  );
}
export function HistoryPanel({
  session,
  onExit,
}: {
  session: Session;
  onExit: () => void;
}) {
  const [tab, setTab] = useState<"history" | "ranking">("history");
  return (
    <div className="history-panel">
      <button className="quiet" onClick={onExit}>
        بازگشت به باشگاه
      </button>
      <div className="actions">
        <button
          className={tab === "history" ? "" : "quiet"}
          aria-pressed={tab === "history"}
          onClick={() => setTab("history")}
        >
          تاریخچه
        </button>
        <button
          className={tab === "ranking" ? "" : "quiet"}
          aria-pressed={tab === "ranking"}
          onClick={() => setTab("ranking")}
        >
          جدول رتبه‌بندی
        </button>
      </div>
      {tab === "history" ? (
        <HistoryList session={session} />
      ) : (
        <RankingList session={session} />
      )}
    </div>
  );
}
