import { expect, test } from "@playwright/test";

function luminance(rgb: string) {
  const channels = rgb
    .match(/[\d.]+/g)
    ?.slice(0, 3)
    .map(Number);
  if (!channels || channels.length !== 3) throw new Error("Expected RGB");
  const [r, g, b] = channels.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test("design gallery, controls and brand work in responsive RTL themes", async ({
  page,
}) => {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") await route.abort();
    else await route.continue();
  });
  for (const viewport of [
    { width: 360, height: 740, name: "mobile" },
    { width: 1280, height: 900, name: "desktop" },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/design-system.html");
    await expect(
      page.getByRole("heading", { name: "سامانه طراحی" }),
    ).toBeVisible();
    await expect(page.getByAltText("نشان حکام، دو کارت و تاج")).toBeVisible();
    expect(
      await page
        .locator(".brand-mark")
        .evaluate(
          (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
        ),
    ).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    for (let theme = 0; theme < 2; theme++) {
      const colors = await page
        .locator("#controls .panel button")
        .first()
        .evaluate((el) => {
          const style = getComputedStyle(el);
          return { fg: style.color, bg: style.backgroundColor };
        });
      expect(contrast(colors.fg, colors.bg)).toBeGreaterThanOrEqual(4.5);
      const panel = await page.locator("#controls .panel").evaluate((el) => {
        const style = getComputedStyle(el);
        return { fg: style.color, bg: style.backgroundColor };
      });
      expect(contrast(panel.fg, panel.bg)).toBeGreaterThanOrEqual(4.5);
      for (const badge of await page.locator("#controls .status-badge").all()) {
        const fg = await badge.evaluate((el) => getComputedStyle(el).color);
        expect(contrast(fg, panel.bg)).toBeGreaterThanOrEqual(4.5);
      }
      if (theme === 0)
        await page.getByRole("button", { name: "نمای روشن" }).click();
    }
    await page.getByRole("button", { name: "نمای تیره" }).click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(
      await page
        .locator("html")
        .evaluate((el) =>
          getComputedStyle(el).getPropertyValue("--motion-fast").trim(),
        ),
    ).toBe("0ms");
    await page.keyboard.press("Tab");
    await page.getByLabel("نام نمونه").focus();
    await expect(page.getByLabel("نام نمونه")).toBeFocused();
    expect(
      await page
        .getByLabel("نام نمونه")
        .evaluate((el) => getComputedStyle(el).outlineStyle),
    ).toBe("solid");
    await page.getByRole("button", { name: "نمونه پردازش" }).click();
    await expect(
      page.getByRole("button", { name: "در حال پردازش…" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "نمونه پردازش" }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "بررسی ورودی" }).click();
    await expect(page.getByLabel("نام نمونه")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await page.getByLabel("نام نمونه").fill("بازیکن");
    await page.getByRole("button", { name: "بررسی ورودی" }).click();
    await expect(page.getByRole("status")).toContainText("تأیید شد");
    await page.getByRole("button", { name: "گفت‌وگو" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).not.toBeVisible();
    const card = page.getByRole("button", { name: "کارت نمونه AS" });
    await card.click();
    await expect(card).toHaveAttribute("aria-pressed", "true");
    if (process.env.V01_CAPTURE === "1") {
      await page.screenshot({
        path: "harness/screenshots/V01-gallery-" + viewport.name + ".png",
        fullPage: true,
      });
    }
    await page.goto("/?mock=1");
    await expect(
      page.getByRole("button", { name: "بارگاه شاهان" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (process.env.V01_CAPTURE === "1") {
      await page.screenshot({
        path: "harness/screenshots/V01-lobby-" + viewport.name + ".png",
        fullPage: true,
      });
    }
  }
});
