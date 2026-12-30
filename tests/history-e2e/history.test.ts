import { randomUUID } from "node:crypto";
import { chromium, expect as browserExpect } from "@playwright/test";
import { createServer } from "vite";
import { test } from "vitest";
import type { MatchState } from "@hokkam/game-engine";
import { identityService } from "../../apps/server/src/identity/sessions.js";
import { lobbyService } from "../../apps/server/src/lobby.js";
import { matchService } from "../../apps/server/src/match-service.js";
import { prepareWallet } from "../../apps/server/src/wallet.js";
import {
  historyRoutes,
  historyService,
} from "../../apps/server/src/history.js";
import { isolatedDatabase } from "../fixtures/postgres.js";
import { epoch, launch, testToken, user } from "../fixtures/telegram.js";

test("history details and ranking render on mobile and desktop", async () => {
  const fixture = isolatedDatabase();
  const db = fixture.connect();
  let vite: Awaited<ReturnType<typeof createServer>> | undefined;
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    fixture.create();
    await db.migrate();
    const identity = identityService(db, testToken, () => epoch * 1000);
    const lobby = lobbyService(
      db,
      identity,
      Buffer.alloc(32, 9),
      {
        publicTtlMs: 120000,
        privateTtlMs: 1800000,
      },
      Date.now,
      (players) => players,
    );
    const matches = matchService(db);
    const group = [];
    for (let i = 0; i < 4; i++)
      group.push(
        await identity.exchange(
          launch({
            user: JSON.stringify({
              ...user,
              id: 9800 + i,
              first_name: "بازیکن " + i,
            }),
          }),
        ),
      );
    for (let i = 0; i < 10; i++) {
      let id = "";
      for (const p of group)
        id = (
          await lobby.execute(p.token, randomUUID(), { kind: "join", tier: 5 })
        ).roomId;
      const state = await matches.load(id, group[0]!.player.playerId);
      const teams = [
        [state.players[0].playerId, state.players[2].playerId],
        [state.players[1].playerId, state.players[3].playerId],
      ] as const;
      await db.changeMatch<MatchState, Record<string, never>>(id, null, () => ({
        state: {
          ...state,
          version: state.version + 1,
          phase: "MATCH_COMPLETED",
          activeSeat: null,
          deadlineAtMs: null,
          winnerTeam: 0,
          matchPoints: [7, 2],
        },
        runtime: {},
        events: [
          {
            type: "HAND_COMPLETED",
            winnerTeam: 0,
            points: 1,
            matchPoints: [7, 2],
          },
        ],
        settlement: {
          outcome: "WIN",
          winningTeam: 0,
          request: prepareWallet({
            kind: "win",
            matchId: id,
            entry: 5,
            teams,
            winningTeam: 0,
          }),
        },
      }));
    }
    const routes = historyRoutes(historyService(db, identity));
    vite = await createServer({
      configFile: false,
      root: process.cwd(),
      server: { host: "127.0.0.1", port: 0 },
      plugins: [
        {
          name: "history-test-api",
          configureServer(server) {
            server.middlewares.use((req, res, next) => {
              if (
                !req.url ||
                !/^\/(history|leaderboard)(?:[/?]|$)/.test(req.url)
              ) {
                next();
                return;
              }
              void Promise.resolve(
                routes.request("http://local" + req.url, {
                  headers: { authorization: req.headers.authorization ?? "" },
                }),
              ).then(async (response) => {
                res.writeHead(
                  response.status,
                  Object.fromEntries(response.headers),
                );
                res.end(await response.text());
              });
            });
          },
        },
      ],
    });
    await vite.listen();
    const addr = vite.httpServer!.address();
    if (!addr || typeof addr === "string") throw new Error("No server");
    browser = await chromium.launch({
      ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
    });
    for (const viewport of [
      { width: 360, height: 640 },
      { width: 1280, height: 900 },
    ]) {
      const page = await browser.newPage({ viewport });
      await page.addInitScript(
        (s) => sessionStorage.setItem("test-history", JSON.stringify(s)),
        { ...group[0], expiresAt: new Date(Date.now() + 900000).toISOString() },
      );
      await page.goto(
        "http://127.0.0.1:" +
          addr.port +
          "/tests/fixtures/history-harness.html",
      );
      await browserExpect(page.locator(".history-row")).toHaveCount(10);
      await page.locator(".history-row").first().click();
      await browserExpect(page.getByText("نتیجه دورها")).toBeVisible();
      await browserExpect(page.locator(".history-detail")).toContainText(
        "تغییر خالص",
      );
      await page.getByRole("button", { name: "بازگشت به تاریخچه" }).click();
      await page.getByRole("button", { name: "جدول رتبه‌بندی" }).click();
      await browserExpect(page.locator(".ranking-row")).toHaveCount(4);
      await browserExpect(page.locator(".ranking-row").first()).toContainText(
        "۱۰ برد",
      );
      if (
        !(await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ))
      )
        throw new Error("Horizontal overflow");
      await page.close();
    }
  } finally {
    await browser?.close();
    await vite?.close();
    await db.close();
  }
}, 180000);
