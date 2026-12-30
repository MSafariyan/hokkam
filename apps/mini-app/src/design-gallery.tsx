import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Brand,
  CardFace,
  HakemCrown,
  PlayerCardFan,
  PlayerMedallion,
  StatusBadge,
  TrumpIndicator,
} from "./design-ui.js";

const colors = [
  ["navy-900", "سرمه‌ای شب", "#101F36"],
  ["gold-500", "طلایی کهنه", "#C6A15B"],
  ["burgundy-800", "زرشکی شاهی", "#581D2E"],
  ["ivory-100", "عاجی", "#FBF3E4"],
] as const;

function Gallery() {
  const [light, setLight] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  function theme() {
    const next = !light;
    document.documentElement.dataset.theme = next ? "light" : "dark";
    setLight(next);
  }
  return (
    <div className="shell design-gallery">
      <Brand />
      <section className="gallery-intro">
        <div>
          <span className="eyebrow">راهنمای بصری حکام</span>
          <h2 className="display-title">سامانه طراحی</h2>
          <p>رنگ‌ها، اجزا و حالت‌های تعاملی برای رابط فارسی حکام</p>
          <button className="quiet" onClick={theme} aria-pressed={light}>
            {light ? "نمای تیره" : "نمای روشن"}
          </button>
        </div>
        <img src="/brand/hokkam-icon.svg" alt="نشان حکام، دو کارت و تاج" />
      </section>
      <nav className="gallery-nav" aria-label="بخش‌های سامانه طراحی">
        <a href="#palette">هویت بصری</a>
        <a href="#controls">کنترل‌ها</a>
        <a href="#cards">کارت و میز</a>
        <a href="#patterns">الگوها</a>
      </nav>
      <section id="palette" className="gallery-section">
        <h2>هویت بصری</h2>
        <div className="gallery-grid">
          {colors.map(([token, name, hex]) => (
            <article className="gallery-tile" key={token}>
              <div
                className="swatch"
                style={{ background: "var(--" + token + ")" }}
              />
              <b>{name}</b>
              <code dir="ltr">{hex}</code>
            </article>
          ))}
        </div>
        <div className="panel">
          <h3>تایپوگرافی</h3>
          <p>متن رابط، نام بازیکن و اعداد فارسی · ۱۲۳۴۵</p>
          <p className="display-title">نمونه عنوان نمایشی</p>
          <small>
            استعداد و لاله‌زار پس از افزودن فایل‌های دارای مجوز بارگذاری
            می‌شوند. اکنون قلم جایگزین نمایش داده می‌شود.
          </small>
        </div>
      </section>
      <section id="controls" className="gallery-section">
        <h2>کنترل‌ها</h2>
        <div className="panel">
          <div className="actions">
            <button onClick={() => setNotice("عملیات نمونه انجام شد.")}>
              اصلی
            </button>
            <button
              className="quiet"
              onClick={() => dialog.current?.showModal()}
            >
              گفت‌وگو
            </button>
            <button
              className="danger"
              onClick={() => setNotice("عملیات نمونه لغو شد.")}
            >
              خطر
            </button>
            <button className="ghost" onClick={() => setNotice("")}>
              پاک کردن پیام
            </button>
            <button disabled>غیرفعال</button>
            <button
              disabled={loading}
              aria-busy={loading}
              onClick={() => {
                setLoading(true);
                timer.current = setTimeout(() => {
                  setLoading(false);
                  setNotice("درخواست نمونه پایان یافت.");
                }, 800);
              }}
            >
              {loading ? "در حال پردازش…" : "نمونه پردازش"}
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setError(!value.trim());
              if (value.trim()) setNotice("ورودی نمونه تأیید شد.");
            }}
          >
            <label htmlFor="gallery-input">نام نمونه</label>
            <input
              id="gallery-input"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={error}
              aria-describedby={error ? "input-error" : undefined}
            />
            {error && (
              <span id="input-error" className="field-error">
                نام را وارد کنید.
              </span>
            )}
            <button>بررسی ورودی</button>
          </form>
          <label className="gallery-check">
            <input type="checkbox" /> تأیید نمونه
          </label>
          <label htmlFor="gallery-select">انتخاب نمونه</label>
          <select id="gallery-select" defaultValue="first">
            <option value="first">گزینه نخست</option>
            <option value="second">گزینه دوم</option>
          </select>
          <div className="actions">
            <StatusBadge tone="success">متصل</StatusBadge>
            <StatusBadge tone="warning">در انتظار</StatusBadge>
            <StatusBadge tone="error">خطا</StatusBadge>
            <StatusBadge tone="info">اطلاعات</StatusBadge>
          </div>
          <p className={notice ? "toast" : undefined} role="status">
            {notice}
          </p>
        </div>
        <dialog
          ref={dialog}
          className="gallery-dialog"
          aria-labelledby="dialog-title"
        >
          <h3 id="dialog-title">گفت‌وگوی نمونه</h3>
          <p>این پنجره برای بررسی تمرکز صفحه‌کلید است.</p>
          <button onClick={() => dialog.current?.close()}>بستن</button>
        </dialog>
      </section>
      <section id="cards" className="gallery-section">
        <h2>کارت و میز</h2>
        <div className="panel">
          <div className="hand" dir="ltr">
            {["AS", "KH", "QD", "JC"].map((card) => (
              <button
                key={card}
                className={
                  "hand-card legal" + (selected === card ? " selected" : "")
                }
                aria-label={"کارت نمونه " + card}
                aria-pressed={selected === card}
                onClick={() => setSelected(selected === card ? null : card)}
              >
                <CardFace card={card} />
              </button>
            ))}
            <button
              className="hand-card"
              disabled
              aria-label="کارت غیرمجاز نمونه"
            >
              <CardFace card="TS" />
            </button>
            <span className="card-back" role="img" aria-label="پشت کارت نمونه">
              ♠
            </span>
          </div>
          <div className="score-strip">
            <div>
              <small>تیم شما</small>
              <strong>۳</strong>
            </div>
            <span className="score-divider">امتیاز نمونه</span>
            <div>
              <small>تیم حریف</small>
              <strong>۲</strong>
            </div>
          </div>
          <div className="felt" aria-label="نمونه میز">
            <TrumpIndicator suit="H" />
            {(["top", "right", "bottom", "left"] as const).map((position) => (
              <div className={"table-player " + position} key={position}>
                <PlayerMedallion name="حکام" />
                <span className="player-label">
                  <b>
                    {position === "bottom"
                      ? "شما"
                      : position === "top"
                        ? "هم‌تیمی"
                        : "حریف"}
                  </b>
                </span>
                {position !== "bottom" && <PlayerCardFan count={13} />}
                {position === "top" && <HakemCrown />}
              </div>
            ))}
            <div className="played-card left">
              <CardFace card="AS" />
            </div>
            <div className="played-card right">
              <CardFace card="KH" />
            </div>
          </div>
          <div className="actions">
            <div className="seat-example active">
              <PlayerMedallion name="بازیکن" /> نوبت
            </div>
            <div className="seat-example disconnected">
              <PlayerMedallion name="بازیکن" /> قطع اتصال
            </div>
          </div>
        </div>
      </section>
      <section id="patterns" className="gallery-section">
        <h2>الگوهای رابط</h2>
        <div className="gallery-grid">
          {["دربار", "تاریخچه و رتبه‌بندی", "مدیریت", "تالار افتخارات"].map(
            (label) => (
              <article className="gallery-tile" key={label}>
                <span className="eyebrow">نمونه بصری</span>
                <h3>{label}</h3>
                <p className="muted">سطح، متن و حاشیه مشترک</p>
              </article>
            ),
          )}
        </div>
        <div className="gallery-grid">
          <article className="gallery-tile achievement-example">
            <span className="achievement-symbol" aria-hidden="true">
              ✦
            </span>
            <b>نشان بازشده</b>
            <StatusBadge tone="success">کسب شده</StatusBadge>
          </article>
          <article className="gallery-tile achievement-example locked">
            <span className="achievement-symbol" aria-hidden="true">
              ◇
            </span>
            <b>نشان قفل‌شده</b>
            <small>پیشرفت نمونه</small>
            <progress value={2} max={5} aria-label="پیشرفت نمونه" />
          </article>
        </div>
      </section>
    </div>
  );
}

const root = document.getElementById("gallery");
if (!root) throw new Error("Missing gallery root");
createRoot(root).render(<Gallery />);
