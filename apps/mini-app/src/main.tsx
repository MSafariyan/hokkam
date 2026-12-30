import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Lobby, type LobbyView } from "./lobby.js";
import { BottomNav } from "./bottom-nav.js";
import { Brand } from "./design-ui.js";
import {
  exchangeLaunch,
  launchRoute,
  sessionExpired,
  type Session,
} from "./launch.js";

type TelegramApp = {
  initData: string;
  ready: () => void;
  expand: () => void;
  close: () => void;
  colorScheme?: "light" | "dark";
};
declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramApp };
  }
}
const dev = import.meta.env.DEV;
let launchPromise: Promise<Session> | undefined;

async function sdk() {
  if (window.Telegram?.WebApp) return window.Telegram.WebApp;
  if (!location.hash.includes("tgWebAppData")) throw new Error("REOPEN");
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-web-app.js?65";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("UNAVAILABLE"));
    document.head.appendChild(script);
  });
  const app = window.Telegram?.WebApp;
  if (!app?.initData) throw new Error("REOPEN");
  return app;
}

async function launch(): Promise<Session> {
  if (dev && new URLSearchParams(location.search).get("mock") === "1") {
    return {
      token: "0".repeat(64),
      expiresAt: new Date(Date.now() + 900000).toISOString(),
      player: {
        playerId: "local-mock",
        displayName: "بازیکن آزمایشی",
        avatar: null,
      },
      startParam: new URLSearchParams(location.search).get("start"),
    };
  }
  const app = await sdk();
  if (app.colorScheme) document.documentElement.dataset.theme = app.colorScheme;
  app.ready();
  app.expand();
  if (!app.initData) throw new Error("REOPEN");
  return exchangeLaunch(app.initData);
}

function App() {
  const [view, setView] = useState<LobbyView>("home");
  const [session, setSession] = useState<Session | null>(null);
  const [state, setState] = useState<"loading" | "reopen" | "unavailable">(
    "loading",
  );
  useEffect(() => {
    let active = true;
    launchPromise ??= launch();
    launchPromise
      .then((value) => {
        if (active) {
          if (sessionExpired(value)) setState("reopen");
          else {
            if (launchRoute(value.startParam).kind === "invite")
              setView("private");
            setSession(value);
          }
        }
      })
      .catch((error: unknown) => {
        if (active)
          setState(
            error instanceof Error && error.message === "REOPEN"
              ? "reopen"
              : "unavailable",
          );
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(
      () => {
        launchPromise = undefined;
        setSession(null);
        setState("reopen");
      },
      Math.max(0, Date.parse(session.expiresAt) - Date.now()),
    );
    const check = () => {
      if (sessionExpired(session)) {
        launchPromise = undefined;
        setSession(null);
        setState("reopen");
      }
    };
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [session]);
  const route = launchRoute(session?.startParam);
  return (
    <section className="shell">
      {!session && <Brand />}
      {session ? (
        <>
          <Lobby
            session={session}
            route={route}
            view={view}
            onView={setView}
            onExpired={() => {
              launchPromise = undefined;
              setSession(null);
              setState("reopen");
            }}
          />
          <BottomNav
            profileActive={view === "profile" || view === "history"}
            onProfile={() => {
              setView("profile");
              window.scrollTo({ top: 0 });
            }}
            onHome={() => {
              setView("home");
              window.scrollTo({ top: 0 });
            }}
          />
        </>
      ) : state === "loading" ? (
        <p role="status">در حال ورود…</p>
      ) : (
        <div role="alert">
          <p>
            {state === "reopen"
              ? "برای ورود، حکام را دوباره از تلگرام باز کنید."
              : "ورود ممکن نشد. برنامه را از تلگرام دوباره باز کنید."}
          </p>
          {window.Telegram?.WebApp && (
            <button onClick={() => window.Telegram?.WebApp?.close()}>
              بستن و بازگشت به تلگرام
            </button>
          )}
        </div>
      )}
    </section>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing mount point");
createRoot(root).render(<App />);
