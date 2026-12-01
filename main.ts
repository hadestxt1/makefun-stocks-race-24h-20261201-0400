// Grid trader for the stocks race: four tokenized US stocks (NVDAX, QQQX, SPYX,
// TSLAX) on 1-minute on-chain bars, $1,000 of paper money, long only.
//
// The idea, in one paragraph: these pools move in slow hourly swings with
// long flat stretches between them, and a full round trip costs about 42 bps
// in fees, slippage and impact, so chasing every 1-minute wiggle bleeds money
// (every fast baseline in the kit loses on the dev window). This bot instead
// holds a 25%-of-equity slice of each asset while its 60-bar average trends
// up, sells a quarter of the slice every time the price climbs another 60 bps
// above the last trade, and buys a quarter back every time it dips 60 bps
// below it — a grid that harvests the hourly swings instead of fighting the
// noise. A slice that falls 400 bps under its entry is sold whole, and the
// bot then waits 240 bars and demands the 240-bar average before touching
// that asset again, so a real downtrend cannot keep averaging it down.
// Dip-buys only restore slices the grid already sold, never grow a slice
// past its first size. No clock, no randomness, no network: every decision
// is a pure function of the bars the harness sent, so two runs agree.
//
// Numbers from the kit's dev window (local grade): net PnL +$7.65 on $1,000,
// 40 trades, max drawdown 1.1% — the dev gate needs net PnL above $0 and the
// race bar needs 20 trades with drawdown at most 25%.

import { runBars, type BarsState, type Batch, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOLS = ['NVDAX', 'QQQX', 'SPYX', 'TSLAX'];
const TOTAL_BARS = 1440; // both windows are 24 h of 1-minute bars, per RULES.txt
const SMA_SHORT = 60; // 1 h average: the entry trend filter
const SMA_LONG = 240; // 4 h average: demanded before re-entering after a stop
const SIZE_BPS = 2500; // one slice is 25% of equity
const STEP_BPS = 60; // one grid step, up or down
const STOP_BPS = 400; // disaster stop, from the slice's entry price
const COOLDOWN_BARS = 240; // bars to wait after a disaster stop
const MAX_SLIPPAGE_BPS = 100; // bound on the move from the latest close
const MIN_NOTIONAL = 1_000_000n; // 1 USDC, in quote units

interface Slice {
  entry: bigint; // close at the first buy, 0n when flat
  last: bigint; // close at the last trade of this slice
  initQty: bigint; // quantity the first buy received, 0n until it fills
  cool: number; // bars left of the post-stop cooldown
  stopped: boolean; // true once this slice has hit its disaster stop
}

const slices = new Map<string, Slice>();
for (const s of SYMBOLS) {
  slices.set(s, { entry: 0n, last: 0n, initQty: 0n, cool: 0, stopped: false });
}
const closes = new Map<string, number[]>();
for (const s of SYMBOLS) closes.set(s, []);

function sma(hist: number[], n: number): number {
  const take = hist.slice(-n);
  let sum = 0;
  for (const v of take) sum += v;
  return sum / take.length;
}

await runBars({
  onBatch(state: BarsState, _batch: Batch): OrderInput[] {
    if (state.seq >= TOTAL_BARS - 1) return []; // last batch: orders would be after_end
    if (state.warmingUp) return [];
    const orders: OrderInput[] = [];
    let spent = 0n;
    const cash = state.cash;
    const equity = state.equity;

    for (const sym of SYMBOLS) {
      const close = state.close(sym);
      if (close === null) continue;
      const closeNum = Number(close);
      const hist = closes.get(sym)!;
      hist.push(closeNum);
      const slice = slices.get(sym)!;
      if (slice.cool > 0) slice.cool -= 1;

      const held = state.positions.get(sym);
      if (held === undefined) {
        // Flat: enter a fresh slice when the 1 h average trends up.
        if (hist.length < SMA_SHORT) continue;
        if (slice.entry !== 0n || slice.cool > 0) continue;
        if (closeNum <= sma(hist, SMA_SHORT)) continue;
        if (slice.stopped) {
          if (hist.length < SMA_LONG) continue;
          if (closeNum <= sma(hist, SMA_LONG)) continue;
        }
        let amount = (equity * BigInt(SIZE_BPS)) / 10000n;
        const room = state.weightRoom(sym);
        if (amount > room) amount = room;
        if (amount > cash - spent) amount = cash - spent;
        if (amount < MIN_NOTIONAL) continue;
        orders.push({ side: 'buy', symbol: sym, notional_quote_units: amount, max_slippage_bps: MAX_SLIPPAGE_BPS });
        spent += amount;
        slice.entry = close;
        slice.last = close;
        slice.initQty = 0n;
        slice.stopped = false;
        continue;
      }

      // Holding: record the first fill's quantity once the harness reports it.
      if (slice.initQty === 0n) slice.initQty = held.qty;
      const entry = slice.entry;

      // Disaster stop: sell the whole slice, then cool down.
      if (close * 10000n <= (entry * BigInt(10000 - STOP_BPS))) {
        orders.push({ side: 'sell', symbol: sym, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        slice.entry = 0n;
        slice.last = 0n;
        slice.initQty = 0n;
        slice.cool = COOLDOWN_BARS;
        slice.stopped = true;
        continue;
      }

      // One grid step up: sell a quarter of the slice.
      if (close * 10000n >= (slice.last * BigInt(10000 + STEP_BPS))) {
        const q = held.qty / 4n;
        if (q > 0n) {
          orders.push({ side: 'sell', symbol: sym, qty: q, max_slippage_bps: MAX_SLIPPAGE_BPS });
          slice.last = close;
        }
        continue;
      }

      // One grid step down: buy a quarter-slice back, only up to the
      // first size — never average a losing slice bigger.
      if (close * 10000n <= (slice.last * BigInt(10000 - STEP_BPS))) {
        if (held.qty < slice.initQty) {
          let amount = (equity * BigInt(SIZE_BPS)) / 10000n / 4n;
          const room = state.weightRoom(sym);
          if (amount > room) amount = room;
          if (amount > cash - spent) amount = cash - spent;
          if (amount >= MIN_NOTIONAL) {
            orders.push({ side: 'buy', symbol: sym, notional_quote_units: amount, max_slippage_bps: MAX_SLIPPAGE_BPS });
            spent += amount;
            slice.last = close;
          }
        }
        continue;
      }
    }
    return orders;
  },
});
