import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

test("responsive lobby and keyboard controls", async ({ page }) => {
  for (const viewport of [
    { width: 360, height: 640, name: "mobile" },
    { width: 1280, height: 900, name: "desktop" },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/?mock=1");
    await expect(
      page.getByRole("heading", { name: "میزهای عمومی" }),
    ).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(5);
    await expect(
      page.getByRole("button", { name: "دریافت پاداش" }),
    ).toBeDisabled();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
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
  await page.getByLabel("ورودی میز").selectOption("25");
  await page.getByRole("button", { name: "ساخت اتاق" }).click();
  await expect(
    page.getByRole("heading", { name: "اتاق انتظار" }),
  ).toBeVisible();
  await expect(page.getByLabel("دعوت خصوصی")).toHaveValue(
    /^invite_[a-f0-9]{64}$/,
  );
  await expect(page.locator(".balances")).toContainText("۷۵");
  await page.getByRole("button", { name: "بستن اتاق" }).click();
  await expect(
    page.getByRole("heading", { name: "میزهای عمومی" }),
  ).toBeVisible();
  await expect(page.locator(".balances")).toContainText("۱۰۰");
});

test("lost claim response retries the same command without optimistic credit", async ({
  page,
}) => {
  await page.goto("/?mock=1&claim=ready&lost=1");
  await page.getByRole("button", { name: "دریافت پاداش" }).click();
  await expect(
    page.getByRole("button", { name: "پیگیری همان درخواست" }),
  ).toBeVisible();
  await expect(page.locator(".balances")).toContainText("۱۰۰");
  await page.getByRole("button", { name: "پیگیری همان درخواست" }).click();
  await expect(page.locator(".balances")).toContainText("۱۱۵");
  await expect(
    page.getByRole("button", { name: "دریافت پاداش" }),
  ).toBeDisabled();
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
  await page.getByRole("button", { name: "ورود با دعوت" }).click();
  await page.getByLabel("کد یا لینک دعوت").fill("invalid");
  await page.getByRole("button", { name: "پیوستن", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("معتبر نیست");
});

test("empty and unavailable states expose safe actions", async ({ page }) => {
  await page.goto("/?mock=1&balance=empty");
  await expect(page.getByRole("button", { name: "سکه کافی نیست" })).toHaveCount(
    5,
  );
  await expect(
    page.getByRole("button", { name: "سکه کافی نیست" }).first(),
  ).toBeDisabled();
  await page.goto("/?mock=1&tables=empty");
  await expect(page.getByText("میزی در دسترس نیست.")).toBeVisible();
  await expect(page.getByRole("button", { name: "ساخت اتاق" })).toBeDisabled();
  await page.goto("/?mock=1&offline=1");
  await expect(page.getByRole("alert")).toContainText("ارتباط با سرور");
  await page.getByRole("button", { name: "تلاش دوباره" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
});
