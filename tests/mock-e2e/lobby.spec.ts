import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

test("responsive lobby and keyboard controls", async ({ page }) => {
  for (const viewport of [
    { width: 360, height: 740, name: "mobile" },
    { width: 390, height: 844, name: "large-mobile" },
    { width: 360, height: 560, name: "short-mobile" },
    { width: 1280, height: 900, name: "desktop" },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/?mock=1");
    await expect(
      page.getByRole("button", { name: "بارگاه شاهان" }),
    ).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "ناوبری اصلی" }),
    ).toBeVisible();
    const nav = page.getByRole("navigation", { name: "ناوبری اصلی" });
    await expect(nav.getByRole("button")).toHaveCount(5);
    await expect(nav.getByRole("button").nth(2)).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(nav.getByRole("button", { name: "دربار" })).toBeEnabled();
    await expect(
      nav.getByRole("button", { name: /تالار افتخارات/ }),
    ).toBeDisabled();
    await expect(nav.getByRole("button", { name: /چاپارخانه/ })).toBeDisabled();
    await expect(nav.getByRole("button", { name: /تنظیمات/ })).toBeDisabled();
    expect(await nav.evaluate((el) => getComputedStyle(el).position)).toBe(
      "fixed",
    );
    expect(
      await page.locator(".brand-mark").evaluate((el) => {
        const r = el.getBoundingClientRect();
        return Math.abs(r.left + r.width / 2 - innerWidth / 2) < 2;
      }),
    ).toBe(true);
    await expect(page.getByText("باشگاه بازی", { exact: true })).toHaveCount(0);
    const profileBox = await page.locator(".profile-entry").boundingBox();
    const walletBox = await page.locator(".balance-tile").boundingBox();
    expect(profileBox!.x + profileBox!.width).toBeLessThan(walletBox!.x);
    await expect(page.locator(".profile-entry")).toContainText(
      "بازیکن آزمایشی",
    );
    await expect(page.locator(".balance-tile .coin-icon")).toBeVisible();
    await page
      .getByRole("button", { name: /قابل استفاده:.*مشاهده کیف پول/ })
      .click();
    await expect(page.getByRole("heading", { name: "کیف پول" })).toBeVisible();
    await expect(page.locator(".wallet-view .balances")).toContainText(
      "رزرو شده",
    );
    await expect(page.getByText("پاداش روزانه")).toBeVisible();
    await page.getByRole("button", { name: "بازگشت به خانه" }).click();
    await expect(
      page.getByRole("button", { name: /رزرو شده:.*مشاهده کیف پول/ }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "خانه", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "تاریخچه و رتبه‌بندی" }),
    ).toHaveCount(0);
    await nav.getByRole("button", { name: "دربار" }).click();
    await expect(
      page.getByRole("button", { name: "تاریخچه و رتبه‌بندی" }),
    ).toBeVisible();
    await nav.getByRole("button", { name: "خانه", exact: true }).click();
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.documentElement.scrollHeight <= innerHeight + 1,
      ),
    ).toBe(true);
    if (process.env.U01_CAPTURE === "1") {
      const folder = resolve("harness/screenshots");
      await mkdir(folder, { recursive: true });
      await page.screenshot({
        path: resolve(folder, "U01-" + viewport.name + ".png"),
        fullPage: true,
      });
    }
    await page.getByRole("button", { name: "بارگاه شاهان" }).click();
    await expect(page.getByRole("article")).toHaveCount(5);
    await expect(page.getByRole("heading", { name: "نوآیین" })).toBeVisible();
    await page.getByRole("button", { name: "ورود به صف" }).first().focus();
    await expect(
      page.getByRole("button", { name: "ورود به صف" }).first(),
    ).toBeFocused();
  }
});

test("private room, waiting state and leave reconcile balances", async ({
  page,
}) => {
  await page.goto("/?mock=1");
  await page.getByRole("button", { name: "محفل خصوصی" }).click();
  await page.getByRole("button", { name: "ساخت اتاق" }).click();
  await expect(
    page.getByRole("heading", { name: "اتاق انتظار" }),
  ).toBeVisible();
  await expect(page.getByLabel("دعوت خصوصی")).toHaveValue(
    /^invite_[a-f0-9]{64}$/,
  );
  await page.getByRole("button", { name: "خانه", exact: true }).click();
  await expect(page.locator(".balance-tile")).toContainText("۱۰۰");
  await page.getByRole("button", { name: "بستن اتاق" }).click();
  await expect(page.locator(".balance-tile")).toContainText("۱۰۰");
});

test("lost claim response retries the same command without optimistic credit", async ({
  page,
}) => {
  await page.goto("/?mock=1&claim=ready&lost=1");
  await page
    .getByRole("button", { name: "دریافت پاداش روزانه از نشان حکام" })
    .click();
  await expect(
    page.getByRole("button", { name: "پیگیری همان درخواست" }),
  ).toBeVisible();
  await expect(page.locator(".balance-tile")).toContainText("۱۰۰");
  await page.getByRole("button", { name: "پیگیری همان درخواست" }).click();
  await expect(page.locator(".balance-tile")).toContainText("۱۱۵");
  await expect(
    page.getByRole("button", { name: "دریافت پاداش روزانه از نشان حکام" }),
  ).toHaveCount(0);
});

test("invite link requires explicit join", async ({ page }) => {
  await page.goto("/?mock=1&start=invite_" + "a".repeat(64));
  await expect(
    page.getByRole("heading", { name: "دعوت به اتاق خصوصی" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "پیوستن به دعوت" }).click();
  await expect(
    page.getByRole("heading", { name: "اتاق انتظار" }),
  ).toBeVisible();
});

test("paste rejects invalid invite", async ({ page }) => {
  await page.goto("/?mock=1");
  await page.getByRole("button", { name: "محفل خصوصی" }).click();
  await page.getByRole("button", { name: "ورود با دعوت" }).click();
  await page.getByLabel("کد یا لینک دعوت").fill("invalid");
  await page.getByRole("button", { name: "پیوستن", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("معتبر نیست");
});

test("empty and unavailable states expose safe actions", async ({ page }) => {
  await page.goto("/?mock=1&balance=empty");
  await page.getByRole("button", { name: "بارگاه شاهان" }).click();
  await expect(page.getByRole("button", { name: "سکه کافی نیست" })).toHaveCount(
    5,
  );
  await expect(
    page.getByRole("button", { name: "سکه کافی نیست" }).first(),
  ).toBeDisabled();
  await page.goto("/?mock=1&tables=empty");
  await page.getByRole("button", { name: "بارگاه شاهان" }).click();
  await expect(page.getByText("میزی در دسترس نیست.")).toBeVisible();
  await page.getByRole("button", { name: "بازگشت به خانه" }).click();
  await page.getByRole("button", { name: "محفل خصوصی" }).click();
  await expect(page.getByRole("button", { name: "ساخت اتاق" })).toBeEnabled();
  await page.goto("/?mock=1&offline=1");
  await expect(page.getByRole("alert")).toContainText("ارتباط با سرور");
  await page.getByRole("button", { name: "تلاش دوباره" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
});
