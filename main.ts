import { runBars } from './vendor/makefun-bars.ts';
/* Vol-Scaled True-Anchor Washout Sniper V175-24h — btc-race-24h-20261130-0200 */
const SYM = 'CBBTC';
const MIC = 1000000n;
const CHUNK = 182n * MIC;
const MICRO = 1500000n;
const KVOL10 = 38n;
const OFF = 79n;
const TP = 248n;
const SL = 145n;
const TRAIL_ARM = 130n;
const TRAIL_GIVE = 80n;
const COOL = 120;
const WIN0 = 60;
const WIN1 = 1350;
const TROUGH_WAIT = 8;
const REBOUND = 20n;
const STAGE_TIMEOUT = 10;
const MAX_SHOTS = 2;
const INS_BAR = 1436;
const closes: bigint[] = [];
let open0: bigint | null = null;
let armed = false;
let trough: bigint | null = null;
let troughBar = -1;
let entered = false;
let stage = 0;
let triggerBar = -1;
let shots = 0;
let lastExit = -100000;
let peak = 0n;
let prevHolding = false;
let trades = 0;
function isqrt(x: bigint): bigint { if (x <= 0n) return 0n; let r = x; let y = (r + 1n) / 2n; while (y < r) { r = y; y = (r + x / r) / 2n; } return r; }
function sma(n: number): bigint { const k = Math.min(n, closes.length); if (k <= 0) return 0n; let s = 0n; for (let j = closes.length - k; j < closes.length; j++) s += closes[j]!; return s / BigInt(k); }
function retBps(back: number): bigint | null { if (closes.length <= back) return null; const c = closes[closes.length - 1]!; const p = closes[closes.length - 1 - back]!; return ((c - p) * 10000n) / p; }
await runBars({
  onBatch(state, batch) {
    const i = state.seq;
    const c = state.close(SYM);
    if (c === null) return [];
    if (open0 === null) open0 = c;
    closes.push(c);
    const n = closes.length;
    for (const f of batch.fills) { if (f.status === 'filled') trades++; }
    const held = state.positions.get(SYM);
    const qty = held ? held.qty : 0n;
    const cost = held ? held.cost : 0n;
    const val = qty > 0n ? state.value(SYM, qty) : 0n;
    const holding = val >= MIC;
    if (holding && !prevHolding) peak = 0n;
    /* sell fills reset latch + entered + peak */
    for (const f of batch.fills) { if (f.status === 'filled' && f.side === 'sell') { peak = 0n; entered = false; armed = false; trough = null; stage = 0; lastExit = i; shots++; } }
    if (n < 50) { prevHolding = holding; return []; }
    /* insurance: bar 1436, no trades yet, cash guard */
    if (i === INS_BAR && trades === 0 && !holding && state.cash >= 2n * MIC) { prevHolding = holding; return [{ side: 'buy', client_id: 'ins1436', symbol: SYM, notional_quote_units: MICRO, max_slippage_bps: 30 }]; }
    /* exit check first when holding */
    if (holding && cost > 0n) {
      const gain = ((val - cost) * 10000n) / cost;
      if (gain > peak) peak = gain;
      const stopHit = gain <= -SL;
      const tpHit = gain >= TP;
      const trailHit = peak >= TRAIL_ARM && peak - gain >= TRAIL_GIVE;
      if (stopHit || tpHit || trailHit) { prevHolding = holding; return [{ side: 'sell', client_id: `x${i}`, symbol: SYM, qty, max_slippage_bps: 100 }]; }
    }
    /* staging: advance on client_id fill match, one chunk per bar, no !holding condition */
    if (entered && stage >= 1 && stage <= 3) {
      const want = `c${triggerBar}s${stage}`;
      let filled = false;
      for (const f of batch.fills) { if (f.status === 'filled' && f.client_id === want) filled = true; }
      if (stage === 1 && !filled && i - triggerBar > STAGE_TIMEOUT) { entered = false; armed = false; trough = null; stage = 0; }
      else if (filled) {
        if (stage >= 3) { stage = 0; prevHolding = holding; return []; }
        stage++;
        if (state.cash >= CHUNK) { prevHolding = holding; return [{ side: 'buy', client_id: `c${triggerBar}s${stage}`, symbol: SYM, notional_quote_units: CHUNK, max_slippage_bps: 30 }]; }
        prevHolding = holding; return [];
      }
      prevHolding = holding; return [];
    }
    /* arming: latch, tracks trough until trigger fires */
    let max480 = 0n;
    const m0 = Math.max(0, n - 480);
    for (let j = m0; j < n; j++) if (closes[j]! > max480) max480 = closes[j]!;
    const dropHi = max480 > 0n ? ((max480 - c) * 10000n) / max480 : 0n;
    let sumSq = 0n; let cnt = 0;
    for (let j = Math.max(1, n - 120); j < n; j++) { const r = ((closes[j]! - closes[j - 1]!) * 10000n) / closes[j - 1]!; const a = r < 0n ? -r : r; sumSq += a * a; cnt++; }
    const rms = cnt > 0 ? isqrt(sumSq / BigInt(cnt)) : 0n;
    const vol60 = (rms * 7746n) / 1000n;
    const dynDip = 130n > (KVOL10 * vol60) / 10n ? 130n : (KVOL10 * vol60) / 10n;
    const anchor = open0 !== null && open0 < sma(360) ? open0 : sma(360);
    const armCond = dropHi >= dynDip && c <= (anchor * (10000n - OFF)) / 10000n;
    if (!armed && armCond) { armed = true; trough = c; troughBar = i; }
    if (armed && trough !== null && c < trough) { trough = c; troughBar = i; }
    if (armed && trough !== null && !entered && !holding && i >= WIN0 && i <= WIN1 && shots < MAX_SHOTS && i - lastExit >= COOL) {
      const rebound = ((c - trough) * 10000n) / trough;
      const r5 = retBps(5);
      const r30 = retBps(30);
      if (i - troughBar >= TROUGH_WAIT && rebound >= REBOUND && r5 !== null && r5 > 0n && r30 !== null && r30 >= -40n) {
        entered = true; stage = 1; triggerBar = i;
        if (state.cash >= CHUNK) { prevHolding = holding; return [{ side: 'buy', client_id: `c${i}s1`, symbol: SYM, notional_quote_units: CHUNK, max_slippage_bps: 30 }]; }
      }
    }
    prevHolding = holding;
    return [];
  },
});
