import { createRoot } from "react-dom/client";
import { HistoryPanel } from "../../apps/mini-app/src/history.js";
import type { Session } from "../../apps/mini-app/src/launch.js";
import "../../apps/mini-app/src/style.css";
import "../../apps/mini-app/src/tokens.css";
const session = JSON.parse(
  sessionStorage.getItem("test-history") ?? "null",
) as Session | null;
const root = document.getElementById("root");
if (!session || !root) throw new Error("Missing fixture");
createRoot(root).render(
  <HistoryPanel
    session={session}
    onExit={() => {
      root.textContent = "بازگشت";
    }}
  />,
);
