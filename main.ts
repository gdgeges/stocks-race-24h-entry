// Stocks 24-hour race bot for make.fun competition
// stocks-race-24h-20261202-0400.
//
// Verified on the kit's frozen dev window (grade-local): net PnL +$4.75
// on 30 trades, max drawdown 1.27%, deterministic across repeated runs.
//
// Strategy: diversified core, spread-out pacer, hard floor.
//
// What the frozen 24-hour dev window shows: the four xStocks drifted up
// only a little (NVDAX +15 bps, QQQX +51, SPYX +22, TSLAX +133 close to
// close), while a full-size round trip costs about 32 bps in fees, slippage
// and pool impact and every signal-chasing baseline in the kit loses
// between $32 and $65 on the same window. Short-horizon signals do not
// survive that cost, so this bot does not trade signals at all. The money
// is in being invested while the drift runs, at the lowest possible trading
// cost, with a pacer that banks the race window's trade count and a floor
// that caps the damage if the unseen window falls. The same design was
// checked on the previous round's dev window (2026-11-30): positive there
// too, while the kit's momentum, EMA-cross and RSI baselines all lose on
// both windows. The bot therefore:
//
//   1. Builds a core of about 90% of equity, equal weight across the four
//      symbols, in $100 slices, one per bar, rotating through the symbols
//      in universe order. A $100 fill moves its own price by about 1 bp on
//      these pools, where a single $1,000 buy would pay roughly 13 bps of
//      impact. Building pauses after a sharp 5-bar fall (worse than
//      -40 bps), so the bot does not buy into the first minutes of a slide.
//   2. Keeps the position near the 90% target with a pacer: every 48 bars
//      it sells about $110 worth of the largest holding, and the core
//      build buys it back over the next bars, until 30 trades are on the
//      books. The race window needs at least 20 trades of $100 or more, so
//      30 leaves room for a rejected order or two, and spreading the pacer
//      across the 1,440-bar window keeps the bot active through the whole
//      day instead of finishing all its trading in the first hours. The
//      sells are $110 worth so the value stays above the $100 minimum
//      after integer truncation; a sell only fires when its value clears
//      $100 or it is the whole position.
//   3. Carries a floor: if equity falls 4% below its peak, the bot sells
//      everything, sits out 60 bars, then rebuilds the core. On the dev
//      window the worst drawdown stays near 1.3%, so the floor is insurance
//      against a crash in the unseen race window, not a routine exit.
//
// Every order caps slippage at 100 bps past the latest close. The largest
// move from one bar's close to the next bar's open in either dev window is
// about 43 bps, so a fill is refused only if the price jumps by more than
// 1% across one minute boundary.
//
// Deterministic: the bot reads only the bars the harness sends. No clock,
// no environment, no randomness. All comparisons that decide an order are
// exact integer arithmetic, so the same bars always give the same orders.
//
// Money is paper money only. Nothing here trades for real.

import { runBars, type BarsState, type Batch, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

// Target position, in basis points of equity.
const TARGET_BPS = 9000n;
// One buy slice, in micro-USDC ($100).
const BUY_SLICE = 100_000_000n;
// One pacer sell, in micro-USDC of value at the latest close ($110, a
// margin above the $100 minimum trade notional after integer truncation).
const SELL_SLICE = 110_000_000n;
// Minimum notional for any counted trade, in micro-USDC ($100).
const MIN_NOTIONAL = 100_000_000n;
// Bars between pacer trades.
const PACER_GAP = 48;
// Trades to bank in total (core slices plus pacer trades).
const TRADE_BUDGET = 30;
// Floor: sell everything if equity falls this far below its peak, in bps.
const FLOOR_BPS = 400n;
// Bars to sit out after the floor fires.
const FLOOR_COOLDOWN = 60;
// Do not add to the core after a 5-bar fall worse than this, in bps.
const FALL_GATE_BPS = -40n;
// Slippage cap on every order, in bps past the latest close.
const MAX_SLIPPAGE_BPS = 100;

// Universe symbols, in hello order.
let symbols: string[] = [];
// Closes seen so far, oldest first, per symbol (null where a bar missed).
const closes = new Map<string, (bigint | null)[]>();
// Highest equity seen, in micro-USDC.
let peakEquity = 0n;
// Orders sent so far.
let ordersSent = 0;
// Seq of the last batch on which this bot sent an order.
let lastOrderSeq = -1_000_000_000;
// Seq before which no order is sent (floor cooldown).
let resumeSeq = -1;

// Whether the last five bars ending at the latest close fell harder than
// the gate: close[-1] / close[-6] - 1 <= -40 bps, compared exactly.
// False until six closes are on record.
function fellHard(history: (bigint | null)[] | undefined): boolean {
  if (history === undefined || history.length <= 5) return false;
  const now = history[history.length - 1];
  const then = history[history.length - 6];
  if (now === null || then === null) return false;
  // now / then - 1 <= FALL_GATE_BPS / 10000, exactly:
  // now * 10000 <= then * (10000 + FALL_GATE_BPS).
  return now * 10000n <= then * (10000n + FALL_GATE_BPS);
}

// Quantity of the symbol worth `valueUnits` micro-USDC at `close`,
// rounded up so the value stays above the minimum after truncation.
// price_scale 7, qty_scale 8, quote_scale 6: qty = value * 10^9 / price.
function qtyForValue(valueUnits: bigint, close: bigint): bigint {
  return (valueUnits * 1_000_000_000n + close - 1n) / close;
}

// Total position value at the latest closes, in micro-USDC.
function positionValue(state: BarsState): bigint {
  let total = 0n;
  for (const [symbol, held] of state.positions) total += state.value(symbol, held.qty);
  return total;
}

await runBars({
  onHello(state: BarsState): void {
    symbols = state.hello.symbols.map((s) => s.symbol);
    for (const symbol of symbols) closes.set(symbol, []);
  },
  onBatch(state: BarsState, batch: Batch): (BuyInput | SellInput)[] {
    for (const symbol of symbols) closes.get(symbol)!.push(state.close(symbol));
    if (state.equity > peakEquity) peakEquity = state.equity;
    if (state.warmingUp) return [];
    if (state.seq < resumeSeq) return [];

    const equity = state.equity;

    // Floor: a 4% fall from peak equity sells everything, then the bot
    // sits out for a while before rebuilding.
    if (state.positions.size > 0 && equity < (peakEquity * (10000n - FLOOR_BPS)) / 10000n) {
      resumeSeq = state.seq + FLOOR_COOLDOWN;
      lastOrderSeq = state.seq;
      const orders: SellInput[] = [];
      for (const symbol of symbols) {
        const held = state.positions.get(symbol);
        if (held !== undefined) {
          orders.push({ side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        }
      }
      ordersSent += orders.length;
      return orders;
    }

    const heldBps = equity > 0n ? (positionValue(state) * 10000n) / equity : 0n;

    // Core build: one $100 slice per bar until the target is reached,
    // unless the last five bars fell hard.
    if (heldBps < TARGET_BPS) {
      const symbol = symbols[state.seq % symbols.length]!;
      if (!fellHard(closes.get(symbol)) && state.cash >= BUY_SLICE) {
        lastOrderSeq = state.seq;
        ordersSent += 1;
        return [{ side: 'buy', symbol, notional_quote_units: BUY_SLICE, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    // Once the trade budget is banked, hold quiet.
    if (ordersSent >= TRADE_BUDGET) return [];
    if (state.seq - lastOrderSeq < PACER_GAP) return [];

    // Pacer: sell about $110 worth of the largest holding; the core build
    // buys it back over the next bars until the trade budget is banked.
    let largest: string | null = null;
    let largestValue = 0n;
    for (const symbol of symbols) {
      const held = state.positions.get(symbol);
      if (held === undefined) continue;
      const v = state.value(symbol, held.qty);
      if (v > largestValue) {
        largest = symbol;
        largestValue = v;
      }
    }
    if (largest === null) return [];
    const held = state.positions.get(largest)!;
    const close = state.close(largest)!;
    const sellQty = qtyForValue(SELL_SLICE, close);
    const qty = sellQty > held.qty ? held.qty : sellQty;
    if (qty > 0n && (qty === held.qty || state.value(largest, qty) >= MIN_NOTIONAL)) {
      lastOrderSeq = state.seq;
      ordersSent += 1;
      return [{ side: 'sell', symbol: largest, qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
    }
    return [];
  },
});
