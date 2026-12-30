import { expect, test } from "@playwright/test";

test("local mock renders an invite and Persian profile", async ({ page }) => {
  await page.goto("/?mock=1&start=invite_" + "a".repeat(64));
  await expect(page.getByText("سلام بازیکن آزمایشی")).toHaveCount(0);
  await expect(page.getByText("دعوت به اتاق خصوصی")).toBeVisible();
});

test("ordinary browser requires Telegram without mock opt-in", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("تلگرام");
});
