import { createRoot } from "react-dom/client";
import { Game, GameResult } from "../../apps/mini-app/src/game.js";
import type { GameSnapshot } from "@hokkam/contracts";
import "../../apps/mini-app/src/style.css";
import "../../apps/mini-app/src/tokens.css";
import "../../apps/mini-app/src/game.css";

const root = document.getElementById("root");
const data = JSON.parse(sessionStorage.getItem("test-game") ?? "null") as {
  token: string;
  playerId: string;
  matchId: string;
} | null;
if (!root || !data) throw new Error("Missing local test fixture");
const preview = new URLSearchParams(location.search).get("result");
const table: GameSnapshot["public"] = {
  matchId: data.matchId,
  version: 1,
  phase: "MATCH_COMPLETED",
  handIndex: 0,
  seats: [],
  hakem: 0,
  leader: 0,
  activeSeat: null,
  trump: null,
  deadlineAtMs: null,
  matchPoints: [7, 2],
  handTricks: [7, 1],
  trick: [],
  lastTrick: [],
  winnerTeam: 0,
  settlement: preview === "pending" ? "PENDING" : "SETTLED",
};
createRoot(root).render(
  preview ? (
    <GameResult
      table={table}
      seat={0}
      settlement={
        preview === "pending"
          ? null
          : {
              status: "SETTLED",
              outcome: "WIN",
              winningTeam: 0,
              credited: 10,
              netDelta: 5,
            }
      }
      onExit={() => {}}
    />
  ) : (
    <Game
      matchId={data.matchId}
      session={{
        token: data.token,
        expiresAt: new Date(Date.now() + 900000).toISOString(),
        player: {
          playerId: data.playerId,
          displayName: "بازیکن",
          avatar: null,
        },
        startParam: null,
      }}
      onExit={() => {
        root.textContent = "بازگشت";
      }}
    />
  ),
);
