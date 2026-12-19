"""Download daily OHLCV history and cache it as CSV."""
import sys, pathlib, yfinance as yf
OUT = pathlib.Path(__file__).resolve().parent.parent / "data"
TICKERS = ["SPY","QQQ","IWM","DIA","XLK","XLF","XLE","XLV","XLY","XLP","XLI","XLU","XLB",
           "AAPL","MSFT","AMZN","GOOGL","META","NVDA","JPM","XOM","JNJ","PG","KO","WMT","HD","UNH","V","MA","COST"]
for t in (sys.argv[1:] or TICKERS):
    d = yf.download(t, start="1995-01-01", auto_adjust=True, progress=False)
    d.columns = [c[0] if isinstance(c, tuple) else c for c in d.columns]
    d[["Open","High","Low","Close","Volume"]].dropna().to_csv(OUT / f"{t}.csv")
    print(t, len(d), d.index[0].date(), d.index[-1].date())
