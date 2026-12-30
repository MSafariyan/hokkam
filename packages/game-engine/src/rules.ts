// Versioned rules remain stable for replay of existing matches.
export const CLASSIC_V1 = Object.freeze({
  ruleset: "classic-v1",
  selection: "first_revealed_ace",
  initialDeal: 5,
  remainingDealBatches: Object.freeze([4, 4] as const),
  tricksToWin: 7,
  normalPoints: 1,
  hakemSweepPoints: 2,
  opponentSweepPoints: 3,
  matchTarget: 7,
  redeal: false,
});
