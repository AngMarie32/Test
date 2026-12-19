"""
Portfolio simulation of the 30-symbol basket with a max-open-positions cap.
Mirrors the scanner's portfolio logic exactly:
  - signals at the close; cash mode fills next open; exits per the strategy rules
  - when more setups than free slots, take the LOWEST RSI(2) first
  - size each trade to RISK% of current equity on a 3xATR stop, notional capped at 100% of equity
Reports CAGR, max drawdown, worst day, and trades for several caps.
"""
import numpy as np, pandas as pd
from edge_study import load, features, ETFS, STOCKS

RISK, K, MAXBARS, COST = 0.005, 3.0, 10, 6e-4
SYMS = ETFS + STOCKS

def prep():
    cal = load("SPY").index
    cal = cal[cal >= "2005-01-01"]
    P = {}
    for s in SYMS:
        d = load(s); f = features(d)
        atr = (d.High - d.Low).rolling(14).mean()
        df = pd.DataFrame(dict(o=d.Open, h=d.High, l=d.Low, c=d.Close, ph=d.High.shift(1),
                               rsi=f.rsi2, ibs=f.ibs, sma=f.sma200, atr=atr)).reindex(cal)
        P[s] = df
    return cal, P

def simulate(cal, P, cap):
    eq, peak, maxdd = 1.0, 1.0, 0.0
    pos = {}       # sym -> dict(entry, stop, qtyfrac, bars)
    pend = {}      # sym -> dict(atr, qtyfrac)
    curve, ntr, maxopen = [], 0, 0
    for t, day in enumerate(cal):
        day_pnl = 0.0
        # fills at open
        for s, p in list(pend.items()):
            r = P[s].loc[day]
            if np.isnan(r.o): continue
            pos[s] = dict(entry=r.o, stop=r.o - K * p["atr"], frac=p["frac"], bars=0, last=r.o)
            day_pnl -= p["frac"] * COST / 2
            del pend[s]; ntr += 1
        # mark to market + exits
        exiting = []
        for s, p in list(pos.items()):
            r = P[s].loc[day]
            if np.isnan(r.c): continue
            if p.get("started"): p["bars"] += 1
            p["started"] = True
            if r.l <= p["stop"]:
                px = min(p["stop"], r.o)
                day_pnl += p["frac"] * (px / p["last"] - 1) - p["frac"] * COST / 2
                del pos[s]; continue
            day_pnl += p["frac"] * (r.c / p["last"] - 1); p["last"] = r.c
            if r.c > r.ph or p["bars"] >= MAXBARS - 1:
                exiting.append(s)
        # exits fill at NEXT open: apply overnight move tomorrow, so keep a 'closing' tag
        for s in exiting:
            pos[s]["closing"] = True
        eq *= (1 + day_pnl)
        # close tagged positions at next open (handled at start of next loop via pend-like list)
        # candidates
        cands = []
        for s in SYMS:
            if s in pos or s in pend: continue
            r = P[s].loc[day]
            if np.isnan(r.sma) or np.isnan(r.c): continue
            if r.c > r.sma and r.rsi < 15 and r.ibs < 0.25:
                cands.append((r.rsi, s, r))
        cands.sort()
        open_n = sum(1 for p in pos.values() if not p.get("closing")) + len(pend)
        free = len(cands) if cap is None else max(0, cap - open_n)
        for _, s, r in cands[:free]:
            frac = min(RISK / (K * r.atr / r.c), 1.0)
            pend[s] = dict(atr=r.atr, frac=frac)
        maxopen = max(maxopen, open_n + min(free, len(cands)))
        # execute tagged exits at next day's open
        if t + 1 < len(cal):
            nxt = cal[t + 1]; adj = 0.0
            for s in [s for s, p in pos.items() if p.get("closing")]:
                o = P[s].loc[nxt].o
                if not np.isnan(o):
                    adj += pos[s]["frac"] * (o / pos[s]["last"] - 1) - pos[s]["frac"] * COST / 2
                del pos[s]
            eq *= (1 + adj)
        # notional fractions scale with equity implicitly (fractions of current equity)
        peak = max(peak, eq); maxdd = max(maxdd, 1 - eq / peak)
        curve.append(eq)
    c = pd.Series(curve, index=cal)
    yrs = (cal[-1] - cal[0]).days / 365.25
    dr = c.pct_change().dropna()
    oos = c[c.index > "2014-12-31"]
    return dict(cap="none" if cap is None else cap, trades=ntr,
                CAGR=(c.iloc[-1] ** (1 / yrs) - 1) * 100, maxDD=maxdd * 100,
                worst_day=dr.min() * 100, sharpe=dr.mean() / dr.std() * np.sqrt(252),
                CAGR_2015=((oos.iloc[-1] / oos.iloc[0]) ** (1 / ((oos.index[-1] - oos.index[0]).days / 365.25)) - 1) * 100,
                maxDD_2015=((1 - oos / oos.cummax()).max()) * 100, max_open=maxopen)

if __name__ == "__main__":
    cal, P = prep()
    rows = [simulate(cal, P, c) for c in [None, 10, 6, 4, 3, 2]]
    df = pd.DataFrame(rows)
    print("30-symbol basket, 0.5% risk/trade, 3xATR stop, 2005-2026")
    print(df.to_string(index=False, float_format=lambda x: f"{x:.2f}"))
    df.to_csv("portfolio_cap_results.csv", index=False)
