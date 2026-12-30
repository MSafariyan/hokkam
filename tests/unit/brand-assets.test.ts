import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("local brand icon contains the original mark without external resources", () => {
  const assets = new URL("../../apps/mini-app/public/brand/", import.meta.url);
  const mark = readFileSync(new URL("hokkam-mark.svg", assets), "utf8");
  const icon = readFileSync(new URL("hokkam-icon.svg", assets), "utf8");
  const artwork = mark
    .replace(/^<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .trim();
  expect(icon).toContain(artwork);
  for (const svg of [mark, icon]) {
    expect(svg).not.toMatch(/<script|<foreignObject|\bhref\s*=|@import/i);
  }
  expect(mark).toContain('viewBox="72 173 420 320"');
  expect(icon).toContain('viewBox="0 0 128 128"');
});
