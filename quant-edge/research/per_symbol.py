"""Per-symbol expectations for the final rule set (RSI2<15, IBS<0.25, >SMA200, 3xATR stop)."""
import pandas as pd
from robustness import trades
rows = []
for tk in ["SPY","QQQ","IWM","DIA","AAPL","MSFT","NVDA","AMZN","JPM","COST"]:
    tr = trades([tk], stop_atr=3.0)
    for per, s in [("2000-2014", tr[(tr.date > "1999-12-31") & (tr.date <= "2014-12-31")]), ("2015-2026", tr[tr.date > "2014-12-31"])]:
        r = s.ret
        rows.append(dict(symbol=tk, period=per, trades=len(r), per_year=len(r)/(15 if per[0:4]=="2000" else 12),
                         win=(r>0).mean(), avg_pct=r.mean()*100, pf=r[r>0].sum()/-r[r<0].sum(), worst_pct=r.min()*100))
df = pd.DataFrame(rows)
print(df.to_string(index=False, float_format=lambda x: f"{x:.2f}"))
df.to_csv("per_symbol_results.csv", index=False)
