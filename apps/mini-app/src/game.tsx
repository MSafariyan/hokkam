import { useEffect, useState } from "react";
import type { GameSeat, GameSnapshot, GameSuit } from "@hokkam/contracts";
import { useGameConnection } from "./game-connection.js";
import type { Session } from "./launch.js";
import { orderedHand, sameTeam, seatPosition } from "./table-view.js";

const suits: Record<GameSuit, { symbol: string; name: string }> = {
  S: { symbol: "♠", name: "پیک" },
  H: { symbol: "♥", name: "دل" },
  D: { symbol: "♦", name: "خشت" },
  C: { symbol: "♣", name: "گشنیز" },
};
const ranks: Record<string, string> = {
  A: "آس",
  K: "شاه",
  Q: "بی‌بی",
  J: "سرباز",
  T: "۱۰",
  "2": "۲",
  "3": "۳",
  "4": "۴",
  "5": "۵",
  "6": "۶",
  "7": "۷",
  "8": "۸",
  "9": "۹",
};
const number = (n: number) => new Intl.NumberFormat("fa-IR").format(n);
const suitOf = (card: string) => card[1] as GameSuit;
const cardName = (card: string) =>
  ranks[card[0]!] + " " + suits[suitOf(card)].name;
function CardFace({ card }: { card: string }) {
  const suit = suitOf(card);
  return (
    <span
      className={"card-face " + (suit === "H" || suit === "D" ? "red" : "")}
      dir="ltr"
      aria-hidden="true"
    >
      <span className="card-corner">
        {card[0] === "T" ? "10" : card[0]}
        <small>{suits[suit].symbol}</small>
      </span>
      <span className="card-symbol">{suits[suit].symbol}</span>
    </span>
  );
}
const errors: Record<string, string> = {
  ILLEGAL_CARD: "این کارت مجاز نیست. کارت‌های مشخص‌شده را انتخاب کنید.",
  NOT_YOUR_TURN: "هنوز نوبت شما نیست.",
  STALE_VERSION: "وضعیت میز تغییر کرد. دوباره انتخاب کنید.",
  WRONG_PHASE: "این حرکت در این مرحله ممکن نیست.",
  FORBIDDEN: "اتصال جایگزین شده است. دوباره متصل شوید.",
  IDEMPOTENCY_CONFLICT: "درخواست تکراری معتبر نیست.",
  RATE_LIMITED: "کمی صبر کنید.",
  TEMPORARY_UNAVAILABLE: "ارتباط با سرور موقتاً ممکن نیست.",
};
export function GameResult({
  table,
  seat,
  settlement,
  onExit,
}: {
  table: GameSnapshot["public"];
  seat: GameSeat;
  settlement: NonNullable<GameSnapshot["details"]>["settlement"] | null;
  onExit: () => void;
}) {
  return (
    <section className="result-panel panel" aria-label="نتیجه نهایی">
      <span className="eyebrow">پایان بازی</span>
      <h3>
        {table.winnerTeam === null
          ? settlement?.outcome === "REFUND" && table.settlement === "SETTLED"
            ? "بازی بازپرداخت شد"
            : "بازی پایان یافت"
          : table.winnerTeam === seat % 2
            ? "تیم شما برنده شد"
            : "تیم حریف برنده شد"}
      </h3>
      {table.settlement === "SETTLED" && settlement ? (
        <>
          <p role="status">
            {settlement.casual
              ? "نتیجه تأیید شد"
              : settlement.outcome === "REFUND"
                ? "بازپرداخت تأیید شد"
                : "تسویه تأیید شد"}
          </p>
          {settlement.casual ? (
            <p>بدون تغییر موجودی</p>
          ) : (
            <p>
              سکه واریزشده {number(settlement.credited)} · تغییر خالص{" "}
              {number(settlement.netDelta)}
            </p>
          )}
          <button onClick={onExit}>بازگشت به باشگاه</button>
        </>
      ) : (
        <p role="status">در انتظار تأیید تسویه…</p>
      )}
    </section>
  );
}
export function Game({
  session,
  matchId,
  onExit,
}: {
  session: Session;
  matchId: string;
  onExit: () => void;
}) {
  const { snapshot, connection, notice, busy, submit, reconnect } =
    useGameConnection(session, matchId);
  const [localNotice, setLocalNotice] = useState("");
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    setLocalNotice("");
  }, [snapshot?.public.version]);
  if (!snapshot || connection !== "online")
    return (
      <section className="game-loading panel" aria-live="polite">
        <span className="eyebrow">میز بازی</span>
        <h2>
          {connection === "replaced"
            ? "بازی در اتصال دیگری باز شد"
            : connection === "offline"
              ? "ارتباط قطع شد"
              : "در حال اتصال به میز…"}
        </h2>
        <p>وضعیت میز پس از اتصال از سرور دریافت می‌شود.</p>
        {(connection === "offline" || connection === "replaced") && (
          <button onClick={reconnect}>اتصال دوباره</button>
        )}
        {connection === "replaced" && (
          <button className="quiet" onClick={onExit}>
            بازگشت
          </button>
        )}
      </section>
    );
  const { public: table, private: own, details } = snapshot;
  const myTurn = table.activeSeat === own.seat;
  const terminal = table.phase === "MATCH_COMPLETED";
  const remaining =
    table.deadlineAtMs === null
      ? null
      : Math.max(0, Math.ceil((table.deadlineAtMs - now) / 1000));
  const position = (seat: GameSeat) => seatPosition(seat, own.seat);
  function select(card: string) {
    if (!myTurn || table.phase !== "PLAYING_TRICK") {
      setLocalNotice("هنوز نوبت بازی کارت شما نیست.");
      return;
    }
    if (!own.legalCardIds.includes(card)) {
      setLocalNotice(
        "این کارت مجاز نیست. باید در صورت امکان از خال شروع‌شده بازی کنید.",
      );
      return;
    }
    setLocalNotice("");
    submit({ type: "playCard", payload: { cardId: card } });
  }
  const round = details?.round;
  const settlement = details?.settlement;
  return (
    <section
      className="game"
      aria-label="میز بازی"
      data-testid="game"
      data-version={table.version}
      data-phase={table.phase}
      data-hand-index={table.handIndex}
      data-turn={myTurn && table.deadlineAtMs !== null ? "true" : "false"}
      data-seat={own.seat}
    >
      <div className="game-heading">
        <div>
          <span className="eyebrow">میز حکام</span>
          <h2>{terminal ? "نتیجه بازی" : "بازی چهار نفره"}</h2>
        </div>
        <span className="online">متصل</span>
      </div>
      <div className="score-strip" aria-label="امتیاز تیم‌ها">
        <div>
          <small>تیم شما</small>
          <strong dir="ltr">{table.matchPoints[own.seat % 2]}</strong>
        </div>
        <span className="score-divider">امتیاز بازی</span>
        <div>
          <small>تیم حریف</small>
          <strong dir="ltr">{table.matchPoints[1 - (own.seat % 2)]}</strong>
        </div>
      </div>
      {terminal ? (
        <GameResult
          table={table}
          seat={own.seat}
          settlement={settlement ?? null}
          onExit={onExit}
        />
      ) : (
        <>
          <div className="felt" aria-label="جایگاه بازیکنان و کارت‌های روی میز">
            {table.seats.map((player) => (
              <div
                key={player.seat}
                data-seat={player.seat}
                data-team={player.seat % 2}
                className={
                  "table-player " +
                  position(player.seat) +
                  (table.activeSeat === player.seat ? " active" : "")
                }
              >
                <span className="player-medallion" aria-hidden="true">
                  {player.displayName.slice(0, 1)}
                </span>
                <span className="player-label">
                  <b>{player.seat === own.seat ? "شما" : player.displayName}</b>
                  <small>
                    {player.seat === own.seat
                      ? "جایگاه شما"
                      : sameTeam(player.seat, own.seat)
                        ? "هم‌تیمی"
                        : "حریف"}{" "}
                    · {number(player.cardCount)} کارت
                  </small>
                </span>
                {table.hakem === player.seat && (
                  <span className="hakem-mark" aria-label="حاکم">
                    <span aria-hidden="true">♛</span> حاکم
                  </span>
                )}
              </div>
            ))}
            <div className="table-center">
              {table.trick.length ? (
                <div className="trick-cards" aria-label="کارت‌های دور جاری">
                  {table.trick.map((play) => (
                    <div
                      className={"played-card " + position(play.seat)}
                      data-seat={play.seat}
                      data-card={play.card}
                      key={play.seat}
                      aria-label={
                        table.seats.find((p) => p.seat === play.seat)
                          ?.displayName +
                        ": " +
                        cardName(play.card)
                      }
                    >
                      <CardFace card={play.card} />
                    </div>
                  ))}
                </div>
              ) : (
                <span className="felt-emblem" aria-hidden="true">
                  ♠
                </span>
              )}
            </div>
          </div>
          <div className="game-status" role="status">
            <b>
              {table.deadlineAtMs === null
                ? "بازی موقتاً متوقف است"
                : myTurn
                  ? "نوبت شماست"
                  : "در انتظار حرکت بازیکن"}
            </b>
            <span>
              خال حکم: {table.trump ? suits[table.trump].name : "انتخاب نشده"}
            </span>
            <span>
              دور {number(table.handIndex + 1)} · دست{" "}
              {number(table.handTricks[0] + table.handTricks[1] + 1)}
            </span>
            {remaining !== null && <span>زمان {number(remaining)} ثانیه</span>}
          </div>
          {own.canSelectTrump && (
            <div className="trump-picker panel">
              <h3>انتخاب خال حکم</h3>
              <div className="actions">
                {(Object.keys(suits) as GameSuit[]).map((s) => (
                  <button
                    key={s}
                    disabled={busy || table.deadlineAtMs === null}
                    onClick={() =>
                      submit({ type: "selectTrump", payload: { suit: s } })
                    }
                  >
                    {suits[s].symbol} {suits[s].name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <section className="hand-panel" aria-label="کارت‌های شما">
            <div className="section-heading">
              <h3>کارت‌های شما</h3>
              <small>
                دور {number(table.handIndex + 1)} ·{" "}
                {number(table.handTricks[own.seat % 2]!)} دست تیم شما ·{" "}
                {number(table.handTricks[1 - (own.seat % 2)]!)} دست حریف
              </small>
            </div>
            {own.ownCards.length ? (
              <div className="hand" dir="ltr">
                {orderedHand(own.ownCards).map((card) => (
                  <button
                    key={card}
                    data-card={card}
                    className={
                      "hand-card" +
                      (own.legalCardIds.includes(card) ? " legal" : "")
                    }
                    aria-label={cardName(card)}
                    aria-disabled={
                      busy || !myTurn || !own.legalCardIds.includes(card)
                    }
                    onClick={() => {
                      if (!busy) select(card);
                    }}
                  >
                    <CardFace card={card} />
                  </button>
                ))}
              </div>
            ) : (
              <p className="muted">کارت‌ها پس از انتخاب حکم پخش می‌شوند.</p>
            )}
          </section>
        </>
      )}
      {round && (
        <div className="round-result" aria-label="آخرین نتیجه دور">
          آخرین دور {number(round.number)} ·{" "}
          {round.winnerTeam === own.seat % 2 ? "تیم شما" : "تیم حریف"} برنده شد
          · {number(round.points)} امتیاز · امتیاز بازی{" "}
          {number(round.matchPoints[own.seat % 2]!)} /{" "}
          {number(round.matchPoints[1 - (own.seat % 2)]!)}
        </div>
      )}
      {(localNotice || notice) && (
        <p className="alert" role="alert">
          {localNotice ||
            errors[notice] ||
            "درخواست انجام نشد. وضعیت میز را بررسی کنید."}
        </p>
      )}
      {busy && <p role="status">در حال تأیید حرکت…</p>}
    </section>
  );
}
