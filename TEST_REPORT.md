# Test Report -- stocks-race-24h-20261202-0400

Competition: Race a tokenized stock trading bot live for 24 hours. $100
pool, 50 paid places (1st $20). Entries close 2026-12-03 12:00 CST
(2026-12-03T04:00:00Z); race window starts 12:15 CST. Entry fee verified
FREE (requirements API `entry_fee` null; competition API `entryFeeUsd`
null). Paper trading only.

Kit check: fresh kit downloaded for this exact slug from
`https://make.fun/c/stocks-race-24h-20261202-0400/kit` (bundle sha256
398b8baac57b11c229edaf2425e4b630b77c45cc21244e09edbd2543f8dced1f,
dataset sha256
389cdc74e41db142099d56d2b9cef269c0cd1d688194cdf5630e3e854554677f).
The kit's dev window is 1,440 one-minute bars, 2026-12-01 04:01 UTC to
2026-12-02 04:00 UTC, four xStocks (NVDAX, QQQX, SPYX, TSLAX). The
previous round's kit was not reused: it served only as an out-of-sample
check below.

## Strategy

Diversified core, spread-out pacer, hard floor. The bot holds about 90%
of equity, equal weight across the four symbols, built in $100 slices
(one per bar, rotating in universe order, paused after a sharp 5-bar
fall worse than -40 bps), then paces one trade every 48 bars -- selling
about $110 worth of the largest holding, bought back by the core build --
until 30 trades are banked, and sells everything if equity falls 4%
below its peak (60-bar cooldown, then rebuild). No signal chasing: on
the dev window 1-minute returns have SD 1.4-9.4 bps per symbol while a
full-size round trip costs about 32 bps. Fully deterministic, no clock,
no environment, no randomness. See `README.md` and the header comment in
`main.ts`.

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
| Fees paid | $4.01 (4,006,758 micro-USDC) |
| Exposure | 91.7% |
| Sharpe | 0.0104 |
| Net PnL at 2x fees | +$0.73 (733,849 micro-USDC) |
| Status / valid | finished / true |
| Constraints | trades_ok true, drawdown_ok true, compliant true |

Per-symbol PnL: NVDAX +$5.13 (8 trades), QQQX -$0.02 (8 trades),
SPYX -$1.30 (7 trades), TSLAX +$0.93 (7 trades).

Dev gate: PASS with margin -- net PnL +$4.75, well above the > $0
requirement. Race bar: 30 trades, every order $100 or more by
construction (buys exactly $100, pacer sells $110 worth); max drawdown
1.27%, well under the 25% limit.

## Baselines on the same dev window (kit, grade-local)

| Baseline | Net PnL | Trades |
|---|---|---|
| buy-and-hold | +$1.96 | 4 |
| momentum | -$36.40 | 75 |
| ema-cross | -$64.77 | 175 |
| rsi-bollinger | -$31.87 | 77 |
| adx-momentum | -$54.51 | 126 |
| hold-cash | $0.00 | 0 |

## Out-of-sample check (previous round's dev window, 2026-11-30)

The same bot graded against the previous round's kit
(stocks-race-24h-20261201-0400, dev window 2026-11-30 04:00 UTC to
2026-12-01 04:00 UTC), which was never used to design or tune it:

| Metric | Value |
|---|---|
| Net PnL | +$5.61 (5,608,914 micro-USDC) |
| Max drawdown | 1.33% |
| Trades | 30 |
| Rejected orders | 0 |
| Status / valid | finished / true |

The signal-chasing baselines all lose on that window too; the
diversified-core design is positive on both windows.

## Determinism

Three independent grade-local runs on the dev window produced
byte-identical action logs:

- `action_log_sha256`: d7442cfe778e992e9c8893773363f554f324894697c2b951787db18a4b1597e5 (all three runs)

Note: local Node is v24.22.1; the server grades on Node 22, so the
server's `result_sha256` will differ. The action log (what the bot does)
is identical across runs here, and the score does not depend on the Node
version. Docker was not available on this machine, so grading used
`--driver process` as the kit allows.

## Edge-case checks (synthetic NDJSON driver, local only)

- Flat window (constant price, 120 bars): bot replies once per batch with
  the correct seq, exits 0, no stderr output.
- Crash window (price -1% per bar for 40 bars, then flat; account equity
  driven down $10 per bar with a position held): the 4% trailing floor
  fired and sold the whole position (first sell at reply seq 5, equity
  about $950 vs $1,000 peak), then the bot stayed live.
- Missing-symbol batch (no TSLAX bar on every third batch): bot replies
  with an empty order list on those batches, exits 0.
- The synthetic driver feeds a static account (cash and positions never
  update except where the case sets them), so its order counts are not
  meaningful -- only liveness, protocol compliance and the floor trigger
  were checked there. Real behaviour is established by grade-local above
  (30 trades, 0 rejected).

## Language scan

Full scan of every deliverable file (`main.ts`, `README.md`,
`TEST_REPORT.md`, `LICENSE`, `vendor/makefun-bars.ts`): 0 CJK characters,
0 non-ASCII characters. All deliverables are English only.

## Files

- `main.ts` -- the bot (entrypoint, written fresh in this session).
- `vendor/makefun-bars.ts` -- byte-identical copy of the kit's
  `sdk/makefun-bars.ts` (sha256 9677370b0ab7e759c486a929afc95a11fb0fb32c7ec37053d3ebabd426aec5c8).
- `LICENSE` -- MIT.
- `README.md` -- strategy and grade summary.

## Open items (need Andrea, not part of this build)

- No GitHub repository was created, nothing was submitted, no wallet or
  signature was touched -- as instructed. Submission needs Andrea in
  person with Phantom.
- `.makefun/owner.json` is intentionally not included: the kit requires
  it only when the repository owner is not the GitHub login linked to
  the entrant's account. Add it with the linked wallet address at
  repository-creation time if that applies.
- Transcripts: this build session's transcript handling is for the
  submitting step; no bundle was created here. The entry needs the
  transcripts that built it (min authored coverage 0.8) at submission.
