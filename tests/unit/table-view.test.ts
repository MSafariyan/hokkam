import { expect, test } from "vitest";
import { orderedHand } from "../../apps/mini-app/src/table-view.js";

test("hand groups spades, hearts, clubs and diamonds with canonical ranks", () => {
  const ranks = "23456789TJQKA";
  const expected = [..."SHCD"].flatMap((suit) =>
    [...ranks].map((rank) => rank + suit),
  );
  const input = [...expected].reverse();
  expect(orderedHand(input)).toEqual(expected);
  expect(input).toEqual([...expected].reverse());
  const remaining = expected.filter((_, i) => i % 3 !== 0);
  expect(orderedHand([...remaining].reverse())).toEqual(remaining);
});
