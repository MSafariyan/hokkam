import type { GameSuit } from "@hokkam/contracts";
import { useEffect, useRef, type ReactNode } from "react";
import type { SignalLevel } from "./connection-quality.js";

export const cardSuits: Record<GameSuit, { symbol: string; name: string }> = {
  S: { symbol: "♠", name: "پیک" },
  H: { symbol: "♥", name: "دل" },
  D: { symbol: "♦", name: "خشت" },
  C: { symbol: "♣", name: "گشنیز" },
};

export function Brand({
  onClaim,
  claiming = false,
}: {
  onClaim?: (() => void) | undefined;
  claiming?: boolean;
}) {
  const mark = (
    <img className="brand-mark" src="/brand/hokkam-mark.svg" alt="حکام" />
  );
  return (
    <header className="brand">
      {onClaim ? (
        <button
          className="brand-claim"
          type="button"
          onClick={onClaim}
          disabled={claiming}
          aria-label="دریافت پاداش روزانه از نشان حکام"
          aria-busy={claiming}
        >
          {mark}
        </button>
      ) : (
        mark
      )}
    </header>
  );
}

export function CoinIcon() {
  return (
    <svg
      className="coin-icon"
      viewBox="0 0 28 28"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="14" cy="14" r="12" fill="currentColor" />
      <circle
        cx="14"
        cy="14"
        r="9"
        fill="none"
        stroke="var(--navy-900)"
        strokeWidth="1.5"
      />
      <path
        d="M10 9v10m8-10v10m-8-5h8"
        fill="none"
        stroke="var(--navy-900)"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function PlayerMedallion({ name }: { name: string }) {
  return (
    <span className="player-medallion" aria-hidden="true">
      {Array.from(name)[0] ?? "ح"}
    </span>
  );
}

export function ConnectionSignal({ level }: { level: SignalLevel }) {
  const bars = {
    unknown: 0,
    disconnected: 0,
    weak: 1,
    fair: 2,
    good: 3,
    excellent: 4,
  }[level];
  const label = {
    unknown: "در حال سنجش ارتباط",
    disconnected: "ارتباط قطع است",
    weak: "سیگنال ضعیف",
    fair: "کیفیت ارتباط متوسط",
    good: "کیفیت ارتباط خوب",
    excellent: "ارتباط پایدار",
  }[level];
  return (
    <span
      className="connection-signal"
      role="img"
      aria-label={label}
      data-level={level}
    >
      <svg viewBox="0 0 36 29" aria-hidden="true" focusable="false">
        <g
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            className={bars >= 4 ? "lit" : ""}
            d="M2 9Q8 3 13 4L18 1l5 3q6 0 11 5"
          />
          <path className={bars >= 3 ? "lit" : ""} d="M7 14q11-12 22 0" />
          <path className={bars >= 2 ? "lit" : ""} d="M12 19q6-7 12 0" />
          <path className={bars >= 1 ? "lit" : ""} d="M17 24l1 1 1-1" />
          {level === "disconnected" && <path className="lit" d="M5 26L31 2" />}
        </g>
      </svg>
      {level === "weak" && <span aria-hidden="true">سیگنال ضعیف</span>}
    </span>
  );
}

export function TurnMedallion({
  name,
  fraction,
}: {
  name: string;
  fraction: number | null;
}) {
  return (
    <span className="turn-medallion">
      <PlayerMedallion name={name} />
      {fraction !== null && (
        <svg
          className="turn-ring"
          viewBox="0 0 48 48"
          aria-hidden="true"
          style={{ color: `hsl(${Math.round(120 * fraction)} 78% 56%)` }}
        >
          <circle className="turn-ring-track" cx="24" cy="24" r="22" />
          <circle
            cx="24"
            cy="24"
            r="22"
            pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={100 * (1 - fraction)}
          />
        </svg>
      )}
    </span>
  );
}

export function TrickCollection({
  count,
  team,
  handIndex,
}: {
  count: number;
  team: "own" | "opponent";
  handIndex: number;
}) {
  const root = useRef<HTMLDivElement>(null);
  const previous = useRef({ count, handIndex });
  useEffect(() => {
    const before = previous.current;
    previous.current = { count, handIndex };
    if (
      before.handIndex !== handIndex ||
      count !== before.count + 1 ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const packet = root.current?.querySelector(".trick-packet:last-child");
    const table = root.current?.closest(".felt");
    if (!packet || !table || !packet.animate) return;
    const from = table.getBoundingClientRect(),
      to = packet.getBoundingClientRect();
    packet.animate(
      [
        {
          transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px)`,
          opacity: 0.5,
        },
        { transform: "translate(0, 0)", opacity: 1 },
      ],
      { duration: 260, easing: "ease-out" },
    );
  }, [count, handIndex]);
  const label = team === "own" ? "دست‌های تیم شما" : "دست‌های تیم حریف";
  return (
    <div
      ref={root}
      className={"trick-collection " + team}
      role="group"
      aria-label={`${label}: ${new Intl.NumberFormat("fa-IR").format(count)}`}
    >
      <span className="collection-label" aria-hidden="true">
        {team === "own" ? "شما" : "حریف"} ·{" "}
        {new Intl.NumberFormat("fa-IR").format(count)}
      </span>
      <span className="collection-packets" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <span key={i} className="trick-packet">
            <i />
            <i />
            <i />
            <i />
          </span>
        ))}
      </span>
    </div>
  );
}

export function HakemCrown() {
  return (
    <span className="hakem-mark" role="img" aria-label="حاکم">
      <svg viewBox="0 0 30 22" aria-hidden="true" focusable="false">
        <path d="M2 5l7 5 6-9 6 9 7-5-3 13H5L2 5zm3 15h20v2H5z" />
      </svg>
    </span>
  );
}

export function TrumpIndicator({ suit }: { suit: GameSuit | null }) {
  return (
    <span
      className="trump-indicator"
      role="img"
      data-suit={suit ?? "pending"}
      aria-label={
        suit ? "خال حکم: " + cardSuits[suit].name : "خال حکم هنوز انتخاب نشده"
      }
    >
      <span aria-hidden="true">{suit ? cardSuits[suit].symbol : "—"}</span>
    </span>
  );
}

// Only the public count is used. No card identities enter this component.
export function PlayerCardFan({ count }: { count: number }) {
  const size = Math.max(0, Math.min(13, Math.trunc(count)));
  return (
    <span className="player-card-fan" aria-hidden="true">
      {Array.from({ length: size }, (_, i) => (
        <i
          key={i}
          style={{ transform: "rotate(" + (i - (size - 1) / 2) * 2 + "deg)" }}
        />
      ))}
    </span>
  );
}

// Decorative face. Interactive callers supply the accessible card name.
export function CardFace({ card }: { card: string }) {
  const suit = card[1] as GameSuit;
  return (
    <span
      className={"card-face " + (suit === "H" || suit === "D" ? "red" : "")}
      dir="ltr"
      aria-hidden="true"
    >
      <span className="card-corner">
        {card[0] === "T" ? "10" : card[0]}
        <small>{cardSuits[suit].symbol}</small>
      </span>
      <span className="card-symbol">{cardSuits[suit].symbol}</span>
    </span>
  );
}

export function StatusBadge({
  tone,
  children,
}: {
  tone: "success" | "warning" | "error" | "info";
  children: ReactNode;
}) {
  return <span className={"status-badge " + tone}>{children}</span>;
}
