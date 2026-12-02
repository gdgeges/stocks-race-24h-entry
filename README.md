# Stocks Race Bot -- stocks-race-24h-20261202-0400

[![make.fun · stocks-race-24h-20261202-0400](https://make.fun/badge/stocks-race-24h-20261202-0400.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)
[![rank](https://make.fun/badge/stocks-race-24h-20261202-0400/gdgeges/stocks-race-24h-entry/rank.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)
[![reward](https://make.fun/badge/stocks-race-24h-20261202-0400/gdgeges/stocks-race-24h-entry/reward.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)

Competition: Race a tokenized stock trading bot live for 24 hours. $100
pool, 50 paid places (1st $20). Entries close 2026-12-03 12:00 CST
(2026-12-03T04:00:00Z); the race window starts 12:15 CST. Entry fee
verified FREE (requirements API `entry_fee` null; competition API
`entryFeeUsd` null). Paper trading only.

## Strategy

Diversified core, spread-out pacer, hard floor. The bot holds about 90%
of equity, equal weight across the four xStocks (NVDAX, QQQX, SPYX,
TSLAX), built in $100 slices, one per bar, rotating through the symbols
in universe order. Every 48 bars it sells about $110 worth of the largest
holding and the core build buys it back over the next bars, until 30
trades are banked. If equity falls 4% below its peak, it sells everything,
sits out 60 bars, then rebuilds.

Why this shape: on the frozen dev window the four stocks drifted up only
a little (NVDAX +15 bps, QQQX +51, SPYX +22, TSLAX +133 close to close)
while a full-size round trip costs about 32 bps in fees, slippage and
pool impact. Every signal-chasing baseline in the kit loses on the same
window (momentum -$36.40, EMA-cross -$64.77, RSI-Bollinger -$31.87,
ADX-momentum -$54.51), so this bot trades no signals: the money is in
being invested while the drift runs, at the lowest possible trading cost.
The same design was checked on the previous round's dev window
(2026-11-30): +$5.61 there, while the kit's signal baselines all lose
on both windows.

Every order caps slippage at 100 bps past the latest close. The largest
move from one bar's close to the next bar's open in either dev window is
about 43 bps. Fully deterministic: no clock, no environment, no
randomness; every order decision is exact integer arithmetic. See the
header comment in `main.ts` and `TEST_REPORT.md`.

## Grade-local results (frozen 24h dev window, 1,440 bars)

Command (run three times):

```
node cli/makefun.mjs grade-local --kit <kit> --bot . --driver process --json
```

| Metric | Value |
|---|---|
| Net PnL | +$4.75 (4,745,211 micro-USDC) |
| Return | +0.47% |
| Max drawdown | 1.27% |
| Trades | 30 |
| Rejected orders | 0 |
| Fees paid | $4.01 |
| Exposure | 91.7% |
| Status / valid | finished / true |

Dev gate: PASS with margin -- net PnL +$4.75, well above the > $0
requirement. Race bar: 30 trades, every order $100 or more by
construction (buys exactly $100, pacer sells $110 worth); max drawdown
1.27%, well under the 25% limit. At double fees the dev net PnL is
still +$0.73. Out of sample (previous round's dev window, same bot):
+$5.61, 30 trades, max drawdown 1.33%.

## Files

- `main.ts` -- the bot (entrypoint, written fresh in this session).
- `vendor/makefun-bars.ts` -- byte-identical copy of the kit's
  `sdk/makefun-bars.ts` (sha256
  9677370b0ab7e759c486a929afc95a11fb0fb32c7ec37053d3ebabd426aec5c8).
- `LICENSE` -- MIT.
- `TEST_REPORT.md` -- full grade numbers, determinism and edge-case checks.

## Open items (need Andrea, not part of this build)

- No GitHub repository was created, nothing was submitted, no wallet or
  signature was touched -- as instructed. Submission needs Andrea in
  person with Phantom.
- `.makefun/owner.json` is intentionally not included: add it at
  repository-creation time if the repository owner is not the GitHub
  login linked to her account.
- Transcripts: this build session's transcript handling is for the
  submitting step; no bundle was created here. The entry needs the
  transcripts that built it (min authored coverage 0.8) at submission.
- The kit is the fresh one for this exact slug
  (stocks-race-24h-20261202-0400, bundle sha256
  398b8baac57b11c229edaf2425e4b630b77c45cc21244e09edbd2543f8dced1f);
  the previous round's kit and dataset were used only as an
  out-of-sample check, never as the build basis.
