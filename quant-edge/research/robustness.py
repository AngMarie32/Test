"""Robustness checks for the RSI(2)+IBS mean-reversion edge."""
import numpy as np, pandas as pd
from scipy import stats
from edge_study import load, features, run, baseline, ETFS, STOCKS, SPLIT
import edge_study as es

def trades(universe, rsi_th=15, ibs_th=0.25, stop_atr=None, filt=True):
    out = []
    for tk in universe:
        d = load(tk); f = features(d)
        entry = (f.rsi2 < rsi_th) & (f.ibs < ibs_th) & (f.up if filt else True)
        tr = run(d, f, entry, lambda i: d.Close.iat[i] > f.hi_prev.iat[i], 10)
        if stop_atr:  # emulate a protective stop: cap loss at k*ATR(14)/entry, checked on lows
            atr = (d.High - d.Low).rolling(14).mean()
            capped = []
            for _, r in tr.iterrows():
                e = d.index.get_loc(r.date); ep = d.Open.iat[e]
                stop = ep - stop_atr * atr.iat[e - 1]
                lows = d.Low.iloc[e:e + int(r.bars)]
                hit = (lows <= stop).any()
                capped.append(stop / ep - 1 - 6e-4 if hit else r.ret)
            tr["ret"] = capped
        tr["tk"] = tk
        out.append(tr)
    return pd.concat(out)

def clustered_t(tr):
    """Average all trades opened on the same date first -> removes cross-ticker correlation."""
    daily = tr.groupby("date").ret.mean()
    return daily.mean() * 1e4, stats.ttest_1samp(daily, 0).statistic, len(daily)

print("1) Date-clustered t-stats (one observation per entry date)")
for name, u in [("ETFs", ETFS), ("Stocks", STOCKS), ("SPY", ["SPY"]), ("QQQ", ["QQQ"])]:
    tr = trades(u)
    for per, s in [("IS", tr[tr.date <= SPLIT]), ("OOS", tr[tr.date > SPLIT])]:
        m, t, n = clustered_t(s)
        print(f"   {name:6s} {per:3s}  dates={n:5d}  mean={m:6.1f} bp  t={t:5.2f}")

print("\n2) Parameter sensitivity, OOS 2015+, all ETFs (mean bp/trade | trades). Smooth = not curve-fit.")
rows = {}
for r in [5, 10, 15, 20, 30]:
    for b in [0.15, 0.25, 0.35, 0.5]:
        tr = trades(ETFS, r, b); tr = tr[tr.date > SPLIT]
        rows.setdefault(f"RSI<{r}", {})[f"IBS<{b}"] = f"{tr.ret.mean()*1e4:5.1f} | {len(tr)}"
print(pd.DataFrame(rows).T.to_string())

print("\n3) Protective stop impact, all ETFs OOS (prop firms require stops)")
for k in [None, 3.0, 2.0, 1.5, 1.0]:
    tr = trades(ETFS, stop_atr=k); tr = tr[tr.date > SPLIT]
    r = tr.ret
    print(f"   stop={str(k)+'xATR' if k else 'none':8s} mean={r.mean()*1e4:5.1f} bp  win={(r>0).mean():.2f}  worst={r.min()*100:6.2f}%  pf={r[r>0].sum()/-r[r<0].sum():.2f}")

print("\n4) Crypto (24/7, daily bars) -- does the stock edge transfer?")
for tk in ["BTC-USD", "ETH-USD", "SOL-USD"]:
    for filt in [True, False]:
        tr = trades([tk], filt=filt)
        d = load(tk); f = features(d)
        base = np.mean([baseline(d, f, int(b), filt) for b in tr.bars])
        t = stats.ttest_1samp(tr.ret, 0).statistic
        print(f"   {tk:8s} filter={filt!s:5s} trades={len(tr):3d} mean={tr.ret.mean()*1e4:7.1f} bp  random-entry={base*1e4:6.1f} bp  win={(tr.ret>0).mean():.2f}  t={t:4.2f}")
