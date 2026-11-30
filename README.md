# Vol-Scaled True-Anchor Washout Sniper V175-24h — BTC race bot (btc-race-24h-20261130-0200)

A 5-layer BTC race bot for the make.fun 24h bars-replay race. Long-only, one position, vol-scaled washout sniper with latched arming and one-chunk-per-bar staged entries.

## Architecture

- **L1 Vol-scaled dip** — vol60 is the RMS of the last 120 absolute returns scaled to 60 bars; the dip threshold is `max(130 bps, 3.8 x vol60)`; drop is measured from the 480-bar max close.
- **L2 True anchor** — anchor is `min(first open, SMA360)`; arming needs `drop >= dyn_dip` and `close <= anchor x (1 - 79/10000)`; arming latches and tracks the trough until the trigger fires.
- **L3 Trigger** — buy only when `i - trough_bar >= 8`, rebound `>= +20 bps`, 5-bar return positive and 30-bar return `>= -40 bps`; entry window bars 60-1350, max 2 shots, 120-bar cooldown.
- **L4 Staged entry/exit** — 3 stages of $182 per bar, fills matched by explicit client_id; exits on hard stop -145 bps, take profit +248 bps, or trailing stop (arms at +130 bps peak, exits on 80 bps giveback).
- **L5 Insurance** — bar 1436 micro-buy of $1.50 if no trades filled yet, so the race guardrail is always met.

## Safety

- Sell-all always uses the full held quantity; sub-$1 positions count as flat.
- All money math is BigInt (`n` suffix on every literal compared with SDK values); peak gain is tracked as BigInt and reset on flat-to-holding transitions and on sell fills.
- Staging is abandoned if stage 1 is not filled within 10 bars of the trigger, and the abandon resets the latch so a stale trough cannot re-trigger.

## Grade

- Net PnL: +$7.806152 USDC (grade-local rev1, driver process)
- Trades / win rate / max drawdown / rejected: 4 trades, win rate 100%, max drawdown 0.51%, 0 rejected; fees $0.440012 (net PnL at 2x fees +$7.363446)
