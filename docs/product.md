# Product requirements (approved baseline)
HOKKAM / حکام is a free Telegram Mini App for four-player partnership Hokm. No real-money economy, ads, monetization, sale or redemption of coins, direct transfers or marketplace. Coins have no monetary value. The canonical approved economic constants are in [config](../config/product.json). No hard-coded duplicates in application logic.

## User journey
Telegram launch → verified identity → one-time 100-coin grant → lobby (balance, daily claim, table choices) → matchmake or invite friends → 4 distinct players with reserved entry → match starts → play → show result and ledger-confirmed payout → history/lobby. Claim 15 coins manually once per rolling 24-hour period, no missed-day accumulation. Tables: 5/10/25/50/100 per player; pot is 4×entry, two winners receive 2×entry each, zero fee. For 25: pot 100; each winner receives 50, net +25; each loser net −25. No payout until terminal authorized result. Cancellation refunds held/escrowed amounts as applicable.

## MVP acceptance
Identity, wallet and claim, public matchmaking by table tier, private invite room, four-human classic Hokm, secure hidden hands, reconnect, result, history, leaderboard, Persian RTL. No public chat, tournament, AI opponents, spectators, skins shop or multi-region infrastructure initially. Automated timeout fallback (if approved) is not a bot opponent mode. Brand: royal green, gold, cream. Initial product metrics: successful match rate, reconnect success, wallet reconciliation drift, active players and latency; targets are proposals in operations.

## Open rules
D01 through D05 are approved in the decision registry. D04 specifies indefinite player, private game, audit and wallet ledger retention, soft account deletion and 30-day technical logs. See the linked domain specifications and config/policies.json.

## D05 approved leaderboard

The MVP leaderboard is all-time and requires at least 10 completed matches.
Sort by wins descending, then win rate descending, then stable internal ID.
Expose display name, rank and wins. The internal tie-break ID stays private.
