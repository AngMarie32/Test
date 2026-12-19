# Quant Edge: RSI(2) + IBS Mean-Reversion Pullback

A tested, statistically significant edge on US stocks and index ETFs, turned into:

- **TradingView** strategy: [`tradingview/MR_Edge_RSI2_IBS.pine`](tradingview/MR_Edge_RSI2_IBS.pine) (Pine v6)
- **NinjaTrader 8** strategy: [`ninjatrader/MREdgeRSI2IBS.cs`](ninjatrader/MREdgeRSI2IBS.cs)
- Research code you can rerun: [`research/`](research/)

## 1. How the edge was found

**Data.** Daily data from 1995 to Dec 2026 for 13 index and sector ETFs (SPY, QQQ, IWM, DIA, XL*) and 17 large caps.

**Execution model.** The backtest uses the same fills as TradingView's default:
- The signal is read at the close.
- The trade fills at the **next open**.
- Each side costs 3 bp.

**How the test was kept honest:**
1. **Comparison with random entries.** Each signal's return is measured against a random entry that holds for the same number of days under the same trend filter. This shows whether the edge comes from the signal or from "stocks go up" plus a 200-day filter.
2. **Out-of-sample split.** Rules were judged on 1995–2014. They were then checked, unchanged, on **2015–2026**.
3. **Date-clustered t-stats.** Trades opened on the same day across tickers are correlated. They are averaged into one observation before testing, so the t-stats aren't inflated.
4. **Parameter sensitivity.** A real edge should also work at nearby settings. A curve-fit one only works at the exact numbers chosen.

### Candidates tested (out of sample, 2015–2026)

| Edge | ETFs: excess vs random (bp/trade) | t | Stocks: excess (bp/trade) | t | Verdict |
|---|---|---|---|---|---|
| **RSI2<15 & IBS<0.25 + uptrend** | **+14.5** | 2.4 | **+39.3** | **5.3** | ✅ **Chosen** |
| RSI2<10 + uptrend | +15.2 | 2.7 | +21.7 | 2.8 | ✅ works |
| IBS<0.2 + uptrend | +9.3 | 2.6 | +18.9 | 4.0 | ✅ weaker |
| 5-day low + uptrend | +7.5 | 2.0 | +9.8 | 2.0 | marginal |
| Turn of month | +7.5 | 1.3 | +4.2 | 0.6 | ❌ not significant |
| 12-month momentum | −9.2 | −0.7 | −29.0 | −1.8 | ❌ no edge vs buy & hold |

### Robustness of the chosen edge

**Date-clustered (one observation per entry date):**

| Universe | 1995–2014 | 2015–2026 (out of sample) |
|---|---|---|
| ETFs | +38 bp, t = 4.9 | **+27 bp, t = 3.3** |
| Stocks | +80 bp, t = 7.1 | **+62 bp, t = 7.0** |
| SPY alone | +70 bp, t = 5.1 | +37 bp, t = 2.4 |
| QQQ alone | +60 bp, t = 2.8 | +48 bp, t = 2.5 |

**Parameter surface.** Mean bp per trade, out of sample, across all ETFs. Every cell is positive and the values change smoothly, which means the edge is **not curve-fit**:

|        | IBS<0.15 | IBS<0.25 | IBS<0.35 | IBS<0.5 |
|--------|---|---|---|---|
| RSI<5  | 36.8 | 31.4 | 29.8 | 24.0 |
| RSI<10 | 31.0 | 32.5 | 27.7 | 24.4 |
| RSI<15 | 28.0 | 28.7 | 25.5 | 22.1 |
| RSI<20 | 29.4 | 26.7 | 24.8 | 21.6 |
| RSI<30 | 28.8 | 25.6 | 26.6 | 24.1 |

**Stops cost edge.** Mean reversion needs room to work. Results across all ETFs, out of sample:

| Stop | bp/trade | Win % | Profit factor |
|---|---|---|---|
| none | 28.7 | 67% | 1.47 |
| **3× ATR (default)** | **21.1** | **67%** | **1.31** |
| 2× ATR | 16.2 | 63% | 1.23 |
| 1× ATR | 7.1 | 48% | 1.11 |

**Per symbol, with the 3× ATR stop, 2015–2026.** About 8 trades a year per symbol:

| Symbol | Trades | Win % | Avg % | PF | Worst % |
|---|---|---|---|---|---|
| SPY | 99 | 69 | +0.28 | 1.57 | −4.5 |
| QQQ | 103 | 67 | +0.27 | 1.36 | −6.0 |
| IWM | 88 | 66 | +0.35 | 1.49 | −5.7 |
| DIA | 95 | 66 | +0.25 | 1.45 | −3.9 |
| NVDA | 111 | 77 | +1.70 | 2.48 | −15.7 |
| MSFT | 95 | 68 | +0.42 | 1.43 | −8.9 |

The full table is in `research/per_symbol_results.csv`.

## 2. The rules

| | |
|---|---|
| **Timeframe** | Daily |
| **Entry** | Close > SMA(200) **and** RSI(2) < 15 **and** IBS < 0.25 → buy at the next open |
| **IBS** | (Close − Low) / (High − Low): where the bar closed within its range |
| **Exit 1** | Close > the prior bar's high → sell at the next open (the usual exit) |
| **Exit 2** | Time stop: 10 bars |
| **Exit 3** | Protective stop at entry − 3 × ATR(14) |
| **Sizing** | Risk % of equity divided by the stop distance (uses point value, so it works for futures and CFDs) |
| **Average hold** | About 4 days, so trades **hold overnight** |

**Why it works.** Inside an uptrend, a sharp 1–3 day selloff that closes near the low is usually liquidity-driven. It comes from forced selling and stop runs rather than new information, so it tends to bounce back. The 200-day filter avoids trading this setup in bear markets, where falling prices keep falling.

## 3. Using it at each firm

### TradingView
1. Open Pine Editor, paste `MR_Edge_RSI2_IBS.pine`, click **Add to chart** on a **daily** chart.
2. Best candidates: SPY, QQQ, IWM, DIA and liquid large caps. Run it across a watchlist: each symbol only fires about 8 times a year.
3. To get notified: create an alert on the strategy and use "Order fills and alert() function calls". The messages include the ticker and quantity.

### Upcomers
Based on third-party reviews (check their current rulebook):
- **Allowed:** overnight and weekend holds, and your own bots.
- **Limits:** about a 4% trailing drawdown and a **1.5% max loss per trade**.

Recommended settings:
- Trade **index CFDs** (US500, US100, US2000, US30), not single stocks. Earnings gaps on single stocks can jump past the stop.
- **Risk per trade 0.5%.** Gaps can push a stopped loss to 2–3× the planned risk, and 0.5% keeps the worst case under 1.5%.
- Set **Max trailing drawdown** to 3.5% and **Daily loss limit** to 2%, slightly inside the firm's limits.
- Set **Quantity decimals** to match the platform's lot step.

### MyFundedPerps (crypto perpetuals): ⚠️ do not use this strategy there
I tested the same rules on BTC, ETH and SOL. **Crypto has no reliable edge from this setup:**

| Coin | Trades | Strategy (bp/trade) | Random entry, same regime (bp) |
|---|---|---|---|
| BTC | 109 | 130 | 110 |
| ETH | 65 | 188 | 108 |
| SOL | 43 | 9 | 267 |

On BTC and ETH the strategy barely beats random entries, and on SOL it does far worse. Crypto tends to trend rather than revert, so it needs its own research. That should be a separate study, probably on trend or breakout signals.

### NinjaTrader 8
Paste `MREdgeRSI2IBS.cs` into a new strategy in the NinjaScript Editor and compile with F5. Run it on **daily** ES, NQ or RTY (or MES, MNQ, M2K for small accounts). Sizing uses `PointValue`. If the risk budget can't cover one contract, the trade is skipped and a line is printed to the output window.

> ⚠️ **Many futures evaluations require you to be flat by the session close.** This strategy holds about 4 days, so check that your firm allows overnight positions before running it there.

## 4. Honest limitations
- The edge per trade is small: about 0.25–0.4% on index ETFs. It comes from a high win rate (about 67%) repeated over many trades, so expect losing months.
- **Gap risk.** The worst out-of-sample trade on SPY was −4.5%, and on QQQ −6%. Size for the gap, not for the stop.
- The edge has shrunk over time: in-sample results are about 1.5× out-of-sample. Expect returns closer to the 2015–2026 numbers going forward.
- Daily bars only. The prop guards (daily loss and drawdown halts) are checked once per bar. The firm checks intraday, so set your limits inside theirs.
- None of this is financial advice. Paper-trade or run it on an evaluation account first.

## 5. Reproduce

```bash
pip install yfinance pandas numpy scipy
python research/fetch.py          # downloads to data/
cd research
python edge_study.py              # candidate edge comparison
python robustness.py              # clustering, parameter grid, stops, crypto
python per_symbol.py              # per-symbol expectations
```
