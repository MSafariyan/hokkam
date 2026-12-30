import { useEffect, useState, type CSSProperties } from "react";
import type { GameSeat, GameSnapshot, GameSuit } from "@hokkam/contracts";
import { turnDurationMs } from "@hokkam/config";
import { useGameConnection } from "./game-connection.js";
import type { Session } from "./launch.js";
import { orderedHand, sameTeam, seatPosition } from "./table-view.js";
import {
  CardFace,
  ConnectionSignal,
  HakemCrown,
  PlayerCardFan,
  TurnMedallion,
  TrickCollection,
  TrumpIndicator,
  StatusBadge,
  cardSuits as suits,
} from "./design-ui.js";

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
              ? "نتیجه بازی دوستانه ثبت شد"
              : settlement.outcome === "REFUND"
                ? "بازپرداخت تأیید شد"
                : "تسویه تأیید شد"}
          </p>
          {!settlement.casual && (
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
  const {
    snapshot,
    connection,
    signal,
    clock,
    notice,
    busy,
    submit,
    reconnect,
  } = useGameConnection(session, matchId);
  const [localNotice, setLocalNotice] = useState("");
  const [selectedCard, setSelectedCard] = useState<string | null>(null);
  const [now, setNow] = useState(performance.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    setLocalNotice("");
    setSelectedCard(null);
  }, [snapshot?.public.version]);
  if (!snapshot || connection !== "online")
    return (
      <section className="game-loading panel" aria-live="polite">
        <span className="eyebrow">میز بازی</span>
        <ConnectionSignal
          level={connection === "connecting" ? "unknown" : "disconnected"}
        />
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
  const serverNow = clock.serverMs + Math.max(0, now - clock.localMs);
  const remaining =
    table.deadlineAtMs === null
      ? null
      : Math.max(0, Math.ceil((table.deadlineAtMs - serverNow) / 1000));
  const position = (seat: GameSeat) => seatPosition(seat, own.seat);
  const fraction =
    table.deadlineAtMs === null
      ? null
      : Math.max(
          0,
          Math.min(1, (table.deadlineAtMs - serverNow) / turnDurationMs),
        );
  function select(card: string) {
    if (table.deadlineAtMs === null) {
      setLocalNotice("بازی موقتاً متوقف است.");
      return;
    }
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
      <h2 className="sr-only">میز بازی</h2>
      <div className="score-area">
        <div className="signal-position">
          <ConnectionSignal level={signal.level} />
        </div>
        <div className="score-strip" aria-label="امتیاز تیم‌ها">
          <div>
            <small>تیم شما</small>
            <strong dir="ltr">{table.matchPoints[own.seat % 2]}</strong>
          </div>
          <span className="sr-only">
            امتیاز بازی · دور {number(table.handIndex + 1)}
          </span>
          <div>
            <small>تیم حریف</small>
            <strong dir="ltr">{table.matchPoints[1 - (own.seat % 2)]}</strong>
          </div>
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
            <TrumpIndicator suit={table.trump} />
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
                <TurnMedallion
                  name={player.displayName}
                  fraction={table.activeSeat === player.seat ? fraction : null}
                />
                <span className="player-label">
                  <b>{player.seat === own.seat ? "شما" : player.displayName}</b>
                  {table.activeSeat === player.seat &&
                    table.deadlineAtMs !== null && (
                      <span className="turn-caption">
                        {myTurn ? "نوبت شماست" : "در انتظار حرکت بازیکن"}
                      </span>
                    )}
                </span>
                {player.seat === own.seat ? (
                  <span className="seat-fan-space" aria-hidden="true" />
                ) : (
                  <PlayerCardFan count={player.cardCount} />
                )}
                <span className="sr-only seat-description">
                  {player.seat === own.seat
                    ? "جایگاه شما"
                    : sameTeam(player.seat, own.seat)
                      ? "هم‌تیمی"
                      : "حریف"}
                  {" · "}
                  {number(player.cardCount)} کارت
                  {table.activeSeat === player.seat ? " · نوبت" : ""}
                  {table.activeSeat === player.seat && remaining !== null
                    ? ` · ${number(remaining)} ثانیه باقی‌مانده`
                    : ""}
                </span>
                {table.hakem === player.seat && <HakemCrown />}
              </div>
            ))}
            <TrickCollection
              team="own"
              count={table.handTricks[own.seat % 2]!}
              handIndex={table.handIndex}
            />
            <TrickCollection
              team="opponent"
              count={table.handTricks[1 - (own.seat % 2)]!}
              handIndex={table.handIndex}
            />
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
          <div className="sr-only" role="status">
            {table.deadlineAtMs === null
              ? "بازی موقتاً متوقف است"
              : myTurn
                ? "نوبت شماست"
                : "در انتظار حرکت بازیکن"}
          </div>
          {table.deadlineAtMs === null && (
            <StatusBadge tone="warning">بازی موقتاً متوقف است</StatusBadge>
          )}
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
            {own.ownCards.length ? (
              <div
                className="hand"
                dir="ltr"
                style={
                  {
                    "--hand-gaps": Math.max(1, own.ownCards.length - 1),
                  } as CSSProperties
                }
              >
                {orderedHand(own.ownCards).map((card, i) => (
                  <button
                    key={card}
                    data-card={card}
                    style={
                      {
                        "--arc": `${(4 * Math.abs(i - (own.ownCards.length - 1) / 2)) / Math.max(1, (own.ownCards.length - 1) / 2)}px`,
                      } as CSSProperties
                    }
                    className={
                      "hand-card" +
                      (myTurn &&
                      table.phase === "PLAYING_TRICK" &&
                      table.deadlineAtMs !== null &&
                      own.legalCardIds.includes(card)
                        ? " legal"
                        : " unavailable") +
                      (selectedCard === card ? " selected" : "")
                    }
                    aria-label={cardName(card)}
                    aria-pressed={selectedCard === card}
                    aria-disabled={
                      busy ||
                      !myTurn ||
                      table.phase !== "PLAYING_TRICK" ||
                      table.deadlineAtMs === null ||
                      !own.legalCardIds.includes(card)
                    }
                    onClick={() => {
                      if (busy) return;
                      if (
                        window.matchMedia("(pointer: coarse)").matches &&
                        myTurn &&
                        table.phase === "PLAYING_TRICK" &&
                        table.deadlineAtMs !== null &&
                        own.legalCardIds.includes(card)
                      ) {
                        setSelectedCard(card);
                        setLocalNotice("");
                      } else select(card);
                    }}
                  >
                    <CardFace card={card} />
                  </button>
                ))}
              </div>
            ) : (
              <p className="sr-only">کارت‌ها پس از انتخاب حکم پخش می‌شوند.</p>
            )}
          </section>
          {selectedCard &&
            myTurn &&
            own.legalCardIds.includes(selectedCard) && (
              <button
                className="play-selected"
                disabled={busy}
                onClick={() => select(selectedCard)}
              >
                بازی کارت انتخاب‌شده
              </button>
            )}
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
