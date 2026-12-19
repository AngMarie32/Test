"""
Edge study: test candidate daily-bar edges on stocks/ETFs with realistic execution.

Execution model (matches TradingView's default strategy fills):
  - signal evaluated on bar t's close
  - enter at bar t+1 OPEN
  - exit at the OPEN of the bar after the exit signal fires
  - cost: COST_BPS per side (commission + slippage)

Each edge is judged by:
  - mean net return per trade and its t-stat
  - "excess" vs. a random-entry baseline that holds the same number of bars
    under the same regime (so a trend filter alone can't masquerade as edge)
  - in-sample (<= SPLIT) vs. out-of-sample (> SPLIT) consistency
"""
import pathlib, numpy as np, pandas as pd
from scipy import stats

DATA = pathlib.Path(__file__).resolve().parent.parent / "data"
SPLIT = "2014-12-31"
COST_BPS = 3.0
ETFS = ["SPY","QQQ","IWM","DIA","XLK","XLF","XLE","XLV","XLY","XLP","XLI","XLU","XLB"]
STOCKS = ["AAPL","MSFT","AMZN","GOOGL","META","NVDA","JPM","XOM","JNJ","PG","KO","WMT","HD","UNH","V","MA","COST"]

def load(t):
    d = pd.read_csv(DATA / f"{t}.csv", index_col=0, parse_dates=True)
    return d[(d.High > d.Low)]  # drop broken bars

def rsi(c, n):
    ch = c.diff()
    up = ch.clip(lower=0).ewm(alpha=1/n, adjust=False).mean()
    dn = (-ch.clip(upper=0)).ewm(alpha=1/n, adjust=False).mean()
    return 100 - 100 / (1 + up / dn)

def features(d):
    f = pd.DataFrame(index=d.index)
    f["ibs"] = (d.Close - d.Low) / (d.High - d.Low)
    f["sma200"] = d.Close.rolling(200).mean()
    f["sma5"] = d.Close.rolling(5).mean()
    f["rsi2"] = rsi(d.Close, 2)
    f["up"] = d.Close > f.sma200
    f["low5"] = d.Close <= d.Close.rolling(5).min()
    f["hi_prev"] = d.High.shift(1)
    f["mom252"] = d.Close / d.Close.shift(252) - 1
    # trading-day-of-month features
    ym = d.index.to_period("M")
    f["tdom"] = pd.Series(1, index=d.index).groupby(ym).cumsum().values
    f["tdom_rev"] = pd.Series(1, index=d.index)[::-1].groupby(ym[::-1]).cumsum()[::-1].values
    return f

# ---- candidate edges: each returns (entry_bool, exit_fn(f, d, i_entry, i_now) -> bool, max_hold)
def edge_ibs(f, d):
    return (f.ibs < 0.2) & f.up, lambda i: d.Close.iat[i] > f.hi_prev.iat[i], 10
def edge_ibs_nofilter(f, d):
    return (f.ibs < 0.2), lambda i: d.Close.iat[i] > f.hi_prev.iat[i], 10
def edge_rsi2(f, d):
    return (f.rsi2 < 10) & f.up, lambda i: d.Close.iat[i] > f.sma5.iat[i], 10
def edge_low5(f, d):
    return f.low5 & f.up, lambda i: d.Close.iat[i] > f.sma5.iat[i], 10
def edge_combo(f, d):  # RSI2 oversold AND weak close, in uptrend
    return (f.rsi2 < 15) & (f.ibs < 0.25) & f.up, lambda i: d.Close.iat[i] > f.hi_prev.iat[i], 10
def edge_tom(f, d):    # turn of month: enter open of last trading day, hold through 3rd day
    return (f.tdom_rev == 2), lambda i: f.tdom.iat[i] == 3, 6
def edge_tsmom(f, d):  # time-series momentum, hold 21 days
    return (f.mom252 > 0), lambda i: False, 21

EDGES = {"IBS<0.2 + uptrend": edge_ibs, "IBS<0.2 (no filter)": edge_ibs_nofilter,
         "RSI2<10 + uptrend": edge_rsi2, "5-day low + uptrend": edge_low5,
         "RSI2<15 & IBS<0.25 + uptrend": edge_combo, "Turn of month": edge_tom,
         "12m momentum (21d hold)": edge_tsmom}

def run(d, f, entry, exit_fn, max_hold):
    o, n = d.Open.values, len(d)
    ent = entry.fillna(False).values & f.sma200.notna().values
    trades, i = [], 200
    while i < n - 2:
        if ent[i]:
            e = i + 1                       # fill next open
            j = e
            while j < n - 1 and not exit_fn(j) and (j - e) < max_hold - 1:
                j += 1
            x = min(j + 1, n - 1)           # exit next open after signal
            gross = o[x] / o[e] - 1
            trades.append((d.index[e], x - e, gross - 2 * COST_BPS / 1e4, bool(f.up.iat[i])))
            i = j + 1
        else:
            i += 1
    return pd.DataFrame(trades, columns=["date", "bars", "ret", "up"])

def baseline(d, f, bars, up_only):
    """Mean open-to-open return of holding `bars` bars from a random day (same regime)."""
    o = d.Open
    fwd = (o.shift(-(bars + 1)) / o.shift(-1) - 1)
    m = f.sma200.notna()
    if up_only: m &= f.up
    return fwd[m].mean()

def summarize(tr):
    r, ex = tr.ret, tr.excess
    if len(r) < 10: return None
    t = stats.ttest_1samp(ex, 0).statistic
    pf = r[r > 0].sum() / -r[r < 0].sum() if (r < 0).any() else np.inf
    return dict(trades=len(r), win=(r > 0).mean(), avg_bp=r.mean()*1e4, excess_bp=ex.mean()*1e4,
                t_excess=t, pf=pf, avg_bars=tr.bars.mean())

def study(universe, label):
    rows = []
    for name, fn in EDGES.items():
        allt = []
        for tk in universe:
            d = load(tk); f = features(d)
            entry, ex_fn, mh = fn(f, d)
            tr = run(d, f, entry, ex_fn, mh)
            if tr.empty: continue
            uses_filter = "uptrend" in name
            base = {b: baseline(d, f, b, uses_filter) for b in tr.bars.unique()}
            tr["excess"] = tr.ret - tr.bars.map(base) + 2 * COST_BPS / 1e4 * 0  # excess is net of cost
            tr["tk"] = tk
            allt.append(tr)
        tr = pd.concat(allt)
        for per, sub in [("IS <=2014", tr[tr.date <= SPLIT]), ("OOS 2015+", tr[tr.date > SPLIT])]:
            s = summarize(sub)
            if s: rows.append(dict(edge=name, period=per, **s))
    out = pd.DataFrame(rows)
    pd.set_option("display.width", 200)
    print(f"\n=== {label}  (cost {COST_BPS} bps/side, excess = net return minus same-regime random entry) ===")
    print(out.to_string(index=False, float_format=lambda x: f"{x:,.2f}"))
    return out

if __name__ == "__main__":
    a = study(ETFS, "SECTOR/INDEX ETFs")
    b = study(STOCKS, "LARGE-CAP STOCKS")
    pd.concat([a.assign(universe="ETFs"), b.assign(universe="Stocks")]).to_csv(
        pathlib.Path(__file__).resolve().parent / "edge_study_results.csv", index=False)
