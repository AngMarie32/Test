"""
Stock-perp adaptation study.

Stock perps differ from cash stocks in two ways that matter for this edge:
  1. Funding: longs typically pay every 8h, every calendar day (weekends too).
  2. Trading hours: perps trade after the 4pm close, so you can enter right after
     the signal bar closes (approx. the cash close) instead of the next open.

We test the final rules (RSI2<15, IBS<0.25, >SMA200, 3xATR stop, exit close>prior high)
with entry at the signal CLOSE vs. next OPEN, and subtract funding per calendar day held.
"""
import numpy as np, pandas as pd
from scipy import stats
from edge_study import load, features, SPLIT

PERP_STOCKS = ["AAPL","TSLA","NVDA","MSFT","AMZN","META","GOOGL","AMD","NFLX","AVGO","JPM","COST"]
FEE = 0.00005 * 2 + 0.0005 * 2   # 0.005% commission per fill + ~5 bp slippage per side
FUNDING_8H = [0.0, 0.0001, 0.0002, 0.0003]   # 0.01% per 8h is the common baseline

def trades(tk, entry_at_close):
    d = load(tk); f = features(d)
    atr = (d.High - d.Low).rolling(14).mean()
    sig = ((f.rsi2 < 15) & (f.ibs < 0.25) & f.up).values
    o, c, l, n = d.Open.values, d.Close.values, d.Low.values, len(d)
    out, i = [], 200
    while i < n - 2:
        if not sig[i]: i += 1; continue
        if entry_at_close: ep, e0 = c[i], i + 1          # filled at signal close; risk starts next bar
        else:              ep, e0 = o[i + 1], i + 1
        stop = ep - 3.0 * atr.iat[i]
        j, xp = e0, None
        while j < n - 1:
            if l[j] <= stop: xp = min(stop, o[j]); break  # gap through stop fills at open
            if c[j] > d.High.iat[j - 1] or (j - e0) >= 9:
                xp = c[j] if entry_at_close else o[j + 1]  # perp: exit at close; cash: next open
                break
            j += 1
        if xp is None: break
        exit_day = d.index[j] if entry_at_close or l[j] <= stop else d.index[j + 1]
        cal_days = max((exit_day - d.index[i]).days, 1)
        out.append((d.index[i], tk, xp / ep - 1 - FEE, cal_days))
        i = j + 1
    return pd.DataFrame(out, columns=["date", "tk", "ret", "cal_days"])

for mode, at_close in [("Entry at signal close (perp after-hours)", True), ("Entry at next open (cash-style)", False)]:
    tr = pd.concat([trades(t, at_close) for t in PERP_STOCKS])
    tr = tr[tr.date > "1999-12-31"]
    print(f"\n=== {mode} — {len(tr)} trades, avg {tr.cal_days.mean():.1f} calendar days held ===")
    print(f"{'funding/8h':>11} | {'period':9} | {'bp/trade':>8} | {'win':>4} | {'PF':>4} | {'t (date-clustered)':>18}")
    for fr in FUNDING_8H:
        r_all = tr.ret - fr * 3 * tr.cal_days
        for per, m in [("2000-2014", tr.date <= SPLIT), ("2015-2026", tr.date > SPLIT)]:
            r = r_all[m]; daily = r.groupby(tr.date[m]).mean()
            pf = r[r > 0].sum() / -r[r < 0].sum()
            print(f"{fr*100:10.2f}% | {per:9} | {r.mean()*1e4:8.1f} | {(r>0).mean():.2f} | {pf:4.2f} | {stats.ttest_1samp(daily,0).statistic:18.2f}")

print("\n=== Per-symbol, entry at close, 0.01%/8h funding, 2015-2026 ===")
rows = []
for t in PERP_STOCKS:
    s = trades(t, True); s = s[s.date > SPLIT]
    r = s.ret - 0.0001 * 3 * s.cal_days
    rows.append(dict(symbol=t, trades=len(r), win=(r>0).mean(), avg_pct=r.mean()*100,
                     pf=r[r>0].sum()/-r[r<0].sum(), worst_pct=r.min()*100))
df = pd.DataFrame(rows).sort_values("pf", ascending=False)
print(df.to_string(index=False, float_format=lambda x: f"{x:.2f}"))
df.to_csv("perps_per_symbol.csv", index=False)
