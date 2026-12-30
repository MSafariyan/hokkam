import { fork, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  chromium,
  expect as browserExpect,
  type Browser,
  type Page,
} from "@playwright/test";
import { createServer, type ViteDevServer } from "vite";
import { expect, test } from "vitest";
import { identityService } from "../../apps/server/src/identity/sessions.js";
import { lobbyService } from "../../apps/server/src/lobby.js";
import { isolatedDatabase } from "../fixtures/postgres.js";
import { epoch, launch, testToken, user } from "../fixtures/telegram.js";

test("four browser clients play, recover and display ledger-confirmed results", async () => {
  const fixture = isolatedDatabase();
  const db = fixture.connect();
  let worker: ChildProcess | undefined;
  let vite: ViteDevServer | undefined;
  let browser: Browser | undefined;
  async function stopWorker() {
    const child = worker;
    if (!child || child.exitCode !== null) return;
    await new Promise<void>((resolve) => {
      child.once("exit", () => resolve());
      child.kill("SIGKILL");
    });
    worker = undefined;
  }
  async function startWorker(port = 0) {
    worker = fork(
      new URL("../fixtures/match-server.mjs", import.meta.url),
      [],
      {
        env: {
          ...process.env,
          TEST_DATABASE_URL: fixture.url,
          TEST_PORT: String(port),
        },
        stdio: ["ignore", "ignore", "pipe", "ipc"],
      },
    );
    return await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Worker timeout")),
        15000,
      );
      worker!.once("message", (m: { port: number }) => {
        clearTimeout(timer);
        resolve(m.port);
      });
      worker!.once("exit", () => {
        clearTimeout(timer);
        reject(new Error("Worker exited"));
      });
    });
  }
  try {
    fixture.create();
    await db.migrate();
    const identity = identityService(db, testToken, () => epoch * 1000);
    const lobby = lobbyService(db, identity, Buffer.alloc(32, 9), {
      publicTtlMs: 120000,
      privateTtlMs: 1800000,
    });
    const sessions = [];
    let matchId = "";
    for (let i = 0; i < 4; i++) {
      const s = await identity.exchange(
        launch({
          user: JSON.stringify({
            ...user,
            id: 9200 + i,
            first_name: "بازیکن " + i,
          }),
        }),
      );
      sessions.push(s);
      matchId = (
        await lobby.execute(s.token, randomUUID(), { kind: "join", tier: 5 })
      ).roomId;
    }
    const port = await startWorker();
    const target = "http://127.0.0.1:" + port;
    vite = await createServer({
      configFile: false,
      root: process.cwd(),
      server: {
        host: "127.0.0.1",
        port: 0,
        proxy: {
          "/matchmake": { target },
          "^/[a-zA-Z0-9_-]+/[0-9a-f-]{36}": { target, ws: true },
        },
      },
    });
    await vite.listen();
    const address = vite.httpServer!.address();
    if (!address || typeof address === "string")
      throw new Error("No Vite address");
    const url =
      "http://127.0.0.1:" + address.port + "/tests/fixtures/game-harness.html";
    browser = await chromium.launch({
      ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
    });
    const pages: Page[] = [];
    for (let i = 0; i < 4; i++) {
      const context = await browser.newContext({
        viewport:
          i === 0 ? { width: 360, height: 640 } : { width: 1280, height: 900 },
        hasTouch: i === 0,
        ...(i === 0 ? { reducedMotion: "reduce" as const } : {}),
      });
      const page = await context.newPage();
      await page.addInitScript(
        (data) => sessionStorage.setItem("test-game", JSON.stringify(data)),
        {
          token: sessions[i]!.token,
          playerId: sessions[i]!.player.playerId,
          matchId,
        },
      );
      pages.push(page);
    }
    await Promise.all(pages.map((page) => page.goto(url)));
    async function synced(minVersion = 0) {
      await expect
        .poll(
          async () => {
            const versions = await Promise.all(
              pages.map((p) =>
                p
                  .locator('[data-testid="game"]')
                  .getAttribute("data-version", { timeout: 1500 })
                  .catch(() => null),
              ),
            );
            return (
              versions.every((v) => v !== null && v === versions[0]) &&
              Number(versions[0]) >= minVersion
            );
          },
          { timeout: 15000 },
        )
        .toBe(true);
    }
    await synced();
    const seats = await Promise.all(
      pages.map((p) => p.getByTestId("game").getAttribute("data-seat")),
    );
    expect(new Set(seats).size).toBe(4);
    const roster = JSON.parse(
      fixture.query(
        `SELECT json_object_agg(player_id,seat) FROM lobby_seats WHERE room_id='${matchId}'`,
      ),
    ) as Record<string, number>;
    expect(seats.map(Number)).toEqual(
      sessions.map((s) => roster[s.player.playerId]),
    );
    async function checkTable() {
      const stored = JSON.parse(
        fixture.query(
          `SELECT state->'trick' FROM game_snapshots WHERE match_id='${matchId}'`,
        ),
      ) as { seat: number; card: string }[];
      const hakem = Number(
        fixture.query(
          `SELECT state->>'hakem' FROM game_snapshots WHERE match_id='${matchId}'`,
        ),
      );
      const publicState = JSON.parse(
        fixture.query(
          `SELECT json_build_object('counts',state->'handTricks','trump',state->>'trump','hands',json_build_array(jsonb_array_length(state->'hands'->0),jsonb_array_length(state->'hands'->1),jsonb_array_length(state->'hands'->2),jsonb_array_length(state->'hands'->3))) FROM game_snapshots WHERE match_id='${matchId}'`,
        ),
      ) as { counts: [number, number]; trump: string | null; hands: number[] };
      for (const page of pages) {
        expect(
          await page
            .locator(`.table-player[data-seat="${hakem}"] .hakem-mark`)
            .count(),
        ).toBe(1);
        expect(await page.locator(".hakem-mark").count()).toBe(1);
        const seat = Number(
          await page.getByTestId("game").getAttribute("data-seat"),
        );
        expect(
          await page.locator(".trick-collection.own .trick-packet").count(),
        ).toBe(publicState.counts[seat % 2]);
        expect(
          await page
            .locator(".trick-collection.opponent .trick-packet")
            .count(),
        ).toBe(publicState.counts[1 - (seat % 2)]);
        const fa = (n: number) => new Intl.NumberFormat("fa-IR").format(n);
        expect(
          await page
            .locator(".trick-collection.own .collection-label")
            .textContent(),
        ).toContain(fa(publicState.counts[seat % 2]!));
        expect(
          await page
            .locator(".trick-collection.opponent .collection-label")
            .textContent(),
        ).toContain(fa(publicState.counts[1 - (seat % 2)]!));
        expect(
          await page.locator(".trump-indicator").getAttribute("data-suit"),
        ).toBe(publicState.trump ?? "pending");
        expect(await page.locator(".turn-ring").count()).toBe(1);
        expect(
          await page.locator(".signal-position .connection-signal").count(),
        ).toBe(1);
        expect(
          await page.locator(".score-strip .connection-signal").count(),
        ).toBe(0);
        expect(
          await page.locator(".signal-position").evaluate((el) => {
            const signal = el
              .querySelector(".connection-signal")!
              .getBoundingClientRect();
            const score = document
              .querySelector(".score-strip")!
              .getBoundingClientRect();
            return (
              signal.bottom <= score.top + 1 && signal.left <= score.left + 4
            );
          }),
        ).toBe(true);
        expect(await page.locator(".hakem-mark").textContent()).toBe("");
        for (const card of await page.locator(".hand-card.unavailable").all())
          expect(await card.getAttribute("aria-disabled")).toBe("true");
        for (const card of await page
          .locator(".hand-card.legal .card-face")
          .all())
          expect(
            await card.evaluate((el) => getComputedStyle(el).boxShadow),
          ).toContain("198, 161, 91");
        expect(
          await page.locator(".hand-panel h3, .game-heading").count(),
        ).toBe(0);
        for (let s = 0; s < 4; s++) {
          const player = page.locator(`.table-player[data-seat="${s}"]`);
          expect(await player.locator(".player-card-fan i").count()).toBe(
            s === seat ? 0 : publicState.hands[s],
          );
          const role =
            s === seat
              ? "جایگاه شما"
              : (s + 2) % 4 === seat
                ? "هم‌تیمی"
                : "حریف";
          expect(
            await player.locator(".seat-description").textContent(),
          ).toContain(role);
          expect(await player.locator(".player-label small").count()).toBe(0);
        }
        const view = await page.evaluate(() => {
          const felt = document.querySelector(".felt")!.getBoundingClientRect();
          const center = {
            x: felt.left + felt.width / 2,
            y: felt.top + felt.height / 2,
          };
          const point = (el: Element) => {
            const r = el.getBoundingClientRect();
            return {
              seat: Number(el.getAttribute("data-seat")),
              card: el.getAttribute("data-card"),
              x: r.left + r.width / 2 - center.x,
              y: r.top + r.height / 2 - center.y,
              className: el.className,
            };
          };
          return {
            badgeOverlap: Array.from(
              document.querySelectorAll(".hakem-mark"),
            ).some((b) =>
              Array.from(document.querySelectorAll(".played-card")).some(
                (c) => {
                  const a = b.getBoundingClientRect(),
                    r = c.getBoundingClientRect();
                  return (
                    a.left < r.right &&
                    a.right > r.left &&
                    a.top < r.bottom &&
                    a.bottom > r.top
                  );
                },
              ),
            ),
            seat: Number(
              document
                .querySelector('[data-testid="game"]')!
                .getAttribute("data-seat"),
            ),
            ratio: felt.width / felt.height,
            players: Array.from(document.querySelectorAll(".table-player")).map(
              point,
            ),
            cards: Array.from(document.querySelectorAll(".played-card")).map(
              point,
            ),
            hand: Array.from(document.querySelectorAll(".hand-card")).map(
              (el) => el.getAttribute("data-card")!,
            ),
          };
        });
        expect(view.ratio).toBeCloseTo(1, 1);
        expect(view.badgeOverlap).toBe(false);
        expect(view.cards.map((c) => ({ seat: c.seat, card: c.card }))).toEqual(
          stored,
        );
        const positions = ["bottom", "right", "top", "left"];
        for (const item of [...view.players, ...view.cards]) {
          const pos = positions[(item.seat - view.seat + 4) % 4]!;
          expect(item.className.split(" ")).toContain(pos);
          if (pos === "top") expect(item.y).toBeLessThan(0);
          if (pos === "bottom") expect(item.y).toBeGreaterThan(0);
          if (pos === "left") expect(item.x).toBeLessThan(0);
          if (pos === "right") expect(item.x).toBeGreaterThan(0);
        }
        const partner = view.players.find(
          (p) => p.seat === (view.seat + 2) % 4,
        )!;
        expect(partner.className.split(" ")).toContain("top");
        const order = (c: string) =>
          "SHCD".indexOf(c[1]!) * 13 + "23456789TJQKA".indexOf(c[0]!);
        expect(view.hand.map(order)).toEqual(
          view.hand.map(order).sort((a, b) => a - b),
        );
      }
    }
    await checkTable();
    expect(
      await pages[0]!.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const opening = (
      await Promise.all(
        pages.map((p) => p.getByTestId("game").getAttribute("data-turn")),
      )
    ).findIndex((v) => v === "true");
    const openingVersion = Number(
      await pages[opening]!.getByTestId("game").getAttribute("data-version"),
    );
    await pages[opening]!.locator(".trump-picker button").first().click();
    await synced(openingVersion + 1);
    for (const [width, height] of [
      [280, 640],
      [320, 640],
      [360, 740],
      [390, 844],
      [360, 560],
      [360, 640],
    ] as const) {
      await pages[0]!.setViewportSize({ width, height });
      const hand = await pages[0]!
        .locator(".hand-card")
        .evaluateAll((cards) => ({
          count: cards.length,
          geometry: cards.map((card) => {
            const box = card.getBoundingClientRect();
            const corner = card
              .querySelector(".card-corner")!
              .getBoundingClientRect();
            return {
              x: box.left,
              y: box.top,
              right: corner.right,
              width: box.width,
            };
          }),
          fits: document.documentElement.scrollWidth <= innerWidth,
          fitsHeight: document.documentElement.scrollHeight <= innerHeight + 1,
        }));
      expect(hand.count).toBe(13);
      expect(hand.fits).toBe(true);
      expect(hand.fitsHeight).toBe(true);
      expect(
        new Set(hand.geometry.map((c) => Math.round(c.y / 10))).size,
      ).toBeLessThanOrEqual(2);
      for (let i = 0; i < hand.geometry.length - 1; i++)
        expect(hand.geometry[i]!.right).toBeLessThanOrEqual(
          hand.geometry[i + 1]!.x + 1,
        );
    }
    if (process.env.V01_CAPTURE === "1") {
      await pages[0]!.screenshot({
        path: "harness/screenshots/V01-hand-mobile.png",
        fullPage: true,
      });
      await pages[1]!.screenshot({
        path: "harness/screenshots/V01-hand-desktop.png",
        fullPage: true,
      });
    }
    expect(
      await pages[0]!
        .locator(".hand-card")
        .first()
        .evaluate((el) => getComputedStyle(el).transitionDuration),
    ).toBe("0s");
    await pages[0]!.screenshot({
      path:
        "harness/screenshots/" +
        (process.env.V01_CAPTURE === "1"
          ? "V01-game-mobile.png"
          : "U02-mobile.png"),
      fullPage: true,
    });
    await pages[1]!.screenshot({
      path:
        "harness/screenshots/" +
        (process.env.V01_CAPTURE === "1"
          ? "V01-game-desktop.png"
          : "U02-desktop.png"),
      fullPage: true,
    });
    let capturedLegal = false;
    let recovered = false,
      rejected = false,
      rounds = false,
      handIndex = 0;
    for (let move = 0; move < 600; move++) {
      await synced();
      if (
        (await pages[0]!.getByTestId("game").getAttribute("data-phase")) ===
        "MATCH_COMPLETED"
      )
        break;
      const version = Number(
        await pages[0]!.getByTestId("game").getAttribute("data-version"),
      );
      const active = (
        await Promise.all(
          pages.map((p) => p.getByTestId("game").getAttribute("data-turn")),
        )
      ).findIndex((v) => v === "true");
      expect(active).toBeGreaterThanOrEqual(0);
      const page = pages[active]!;
      if (
        process.env.V01_CAPTURE === "1" &&
        !capturedLegal &&
        (await pages[0]!.locator(".hand-card.legal").count()) &&
        (await pages[0]!.locator(".hand-card.unavailable").count())
      ) {
        await pages[0]!.screenshot({
          path: "harness/screenshots/V01-hand-legal-mobile.png",
          fullPage: true,
        });
        capturedLegal = true;
      }
      if (await page.locator(".trump-picker button").count())
        await page.locator(".trump-picker button").first().click();
      else {
        if (!rejected) {
          const illegal = page.locator(".hand-card:not(.legal)").first();
          if (await illegal.count()) {
            await illegal.press("Enter");
            await browserExpect(page.getByRole("alert")).toContainText(
              "مجاز نیست",
            );
            expect(
              Number(
                await page.getByTestId("game").getAttribute("data-version"),
              ),
            ).toBe(version);
            rejected = true;
          }
        }
        await page.locator(".hand-card.legal").first().click();
        if (await page.locator(".play-selected").count()) {
          await browserExpect(
            page.locator(".hand-card.selected"),
          ).toHaveAttribute("aria-pressed", "true");
          await page.locator(".play-selected").click();
        }
      }
      await synced(version + 1);
      const nextHand = Number(
        await pages[0]!.getByTestId("game").getAttribute("data-hand-index"),
      );
      if (
        nextHand > handIndex &&
        (await pages[0]!.getByTestId("game").getAttribute("data-phase")) !==
          "MATCH_COMPLETED"
      ) {
        await checkTable();
        handIndex = nextHand;
      }
      if (move === 8 || move === 9) {
        await checkTable();
        await pages[0]!.screenshot({
          path:
            "harness/screenshots/" +
            (process.env.V01_CAPTURE === "1"
              ? "V01-game-mobile.png"
              : "U02-mobile.png"),
          fullPage: true,
        });
        await pages[1]!.screenshot({
          path:
            "harness/screenshots/" +
            (process.env.V01_CAPTURE === "1"
              ? "V01-game-desktop.png"
              : "U02-desktop.png"),
          fullPage: true,
        });
      }
      if (move === 12) {
        await stopWorker();
        await startWorker(port);
        await Promise.all(pages.map((p) => p.reload()));
        await synced(version + 1);
        recovered = true;
        await checkTable();
        expect(
          await Promise.all(
            pages.map((p) => p.getByTestId("game").getAttribute("data-seat")),
          ),
        ).toEqual(seats);
      }
      if (await pages[0]!.locator(".round-result").count()) rounds = true;
    }
    expect(recovered && rejected && rounds).toBe(true);
    for (const [index, page] of pages.entries()) {
      await browserExpect(page.locator(".result-panel")).toContainText(
        "تسویه تأیید شد",
      );
      await browserExpect(page.locator(".result-panel")).toContainText(
        "تغییر خالص",
      );
      await browserExpect(page.locator(".result-panel")).toHaveCount(1);
      const version = Number(
        await page.getByTestId("game").getAttribute("data-version"),
      );
      const details = await db.gameDetails(
        matchId,
        sessions[index]!.player.playerId,
        version,
        true,
      );
      expect(details.settlement).not.toBeNull();
      const format = (n: number) => new Intl.NumberFormat("fa-IR").format(n);
      await browserExpect(page.locator(".result-panel")).toContainText(
        `سکه واریزشده ${format(details.settlement!.credited)} · تغییر خالص ${format(details.settlement!.netDelta)}`,
      );
    }
    expect(fixture.query("SELECT count(*) FROM match_settlements")).toBe("1");
    expect(await db.reconcile()).toEqual([]);
    const preview = pages[0]!;
    await preview.goto(url + "?result=pending");
    await browserExpect(preview.getByRole("status")).toContainText(
      "در انتظار تأیید تسویه",
    );
    await browserExpect(
      preview.getByText("تغییر خالص", { exact: false }),
    ).toHaveCount(0);
    await preview.goto(url + "?result=paid");
    await browserExpect(preview.getByRole("status")).toContainText(
      "تسویه تأیید شد",
    );
  } finally {
    await browser?.close();
    await vite?.close();
    await stopWorker();
    await db.close();
  }
}, 600000);
