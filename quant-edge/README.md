# Quant Edge: RSI(2) + IBS Mean-Reversion Pullback

A tested, statistically significant edge on US stocks and index ETFs, turned into:

- **TradingView** strategy for cash stocks, ETFs and index CFDs: [`tradingview/MR_Edge_RSI2_IBS.pine`](tradingview/MR_Edge_RSI2_IBS.pine) (Pine v6)
- **TradingView** strategy for **stock perps** (MyFundedPerps): [`tradingview/MR_Edge_StockPerps.pine`](tradingview/MR_Edge_StockPerps.pine) (Pine v6)
- **TradingView scanner** that watches 30 symbols from one chart with one alert: [`tradingview/MR_Edge_Scanner.pine`](tradingview/MR_Edge_Scanner.pine)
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

## Position cap: limit how many trades are open at once

**Why you need it.** In 2015–2026 the 30-symbol basket had 5 or more trades open on 28% of days and 10 or more on 11% of days. It peaked at **26 open at once** in the Feb 2020 crash, and one day in Sept 2016 had 21 new setups. Selloffs hit everything at once, so these trades win and lose together.

**What the cap does.** This test runs the basket as one portfolio: 0.5% risk per trade, 3× ATR stop, and when there are more setups than free slots, the lowest RSI(2) goes first. Details in `research/portfolio_cap.py`.

| Max open | Trades | CAGR | Max drawdown | Worst day | Sharpe | Max DD since 2015 |
|---|---|---|---|---|---|---|
| no cap | 5,441 | 9.7% | 17.6% | −9.8% | 0.89 | 17.6% |
| 10 | 4,484 | 7.0% | 11.2% | −7.7% | 0.89 | 11.2% |
| 6 | 3,474 | 5.0% | 8.1% | −4.6% | 0.88 | 8.1% |
| **4 (default)** | 2,732 | 3.9% | 6.2% | −3.1% | 0.89 | 6.2% |
| 3 | 2,250 | 3.2% | 5.3% | −2.0% | 0.89 | 5.3% |
| 2 | 1,676 | 2.8% | 4.5% | −1.1% | 0.99 | 3.7% |

The cap doesn't improve the edge: Sharpe stays about 0.9 at every setting. What it gives you is **control over the size of the swings**. Drawdown also scales roughly in line with risk %: halve the risk and the drawdown roughly halves.

**Choosing settings for a prop account.** Aim for a *historical* max drawdown of about **half the firm's limit**, because future drawdowns can be worse than past ones.

| Firm drawdown limit | Suggested settings | Historical max DD |
|---|---|---|
| 4% trailing | cap 3, risk 0.35% | ~3.7% |
| 4% trailing (safer) | cap 2, risk 0.4% | ~3.6% |
| 6% | cap 4, risk 0.45% | ~5.6% |
| 10% | cap 4–6, risk 0.5% | 6–8% |

> ⚠️ **Be realistic about prop evaluations.** With a tight drawdown limit, the settings that keep you safe make roughly 2–4% a year. That is too slow to hit a typical 8–10% profit target quickly. This edge suits a funded account with a loose drawdown rule, or your own capital, better than a fast evaluation.

**Where the cap lives in each file:**

| File | How it counts open positions | Setting(s) |
|---|---|---|
| `MR_Edge_Scanner.pine` | **Tracks the whole basket as one portfolio.** Extra setups show as `BUY (FULL)`, ranked by lowest RSI(2) | *Max open positions*, *Positions open outside this scanner*, *Max NEW entries per day* |
| `MR_Edge_RSI2_IBS.pine` / `MR_Edge_StockPerps.pine` | A strategy only sees its own chart. Type in how many positions you hold on other symbols, using the scanner's "open" count | *Max open positions across all symbols*, *Positions open on OTHER symbols right now* (live bar only, so the backtest isn't affected) |
| `MREdgeRSI2IBS.cs` (NinjaTrader) | **Automatic:** counts real open positions and working MR entry orders on other instruments in the account | *Max open positions*, *Count other positions in account*, *Extra positions held elsewhere* |

In NinjaTrader, several instances firing on the same bar close can enter at once before any of them sees the others' orders. If your firm's cap is a hard limit, set *Max open positions* one below it.

## 3. Using it at each firm

### TradingView
1. Open Pine Editor, paste `MR_Edge_RSI2_IBS.pine`, click **Add to chart** on a **daily** chart.
2. Best candidates: SPY, QQQ, IWM, DIA and liquid large caps. Run it across a watchlist: each symbol only fires about 8 times a year.
3. To get notified: create an alert on the strategy and use "Order fills and alert() function calls". The messages include the ticker and quantity.

### Scanner (watch the whole basket with one alert)
1. Add `MR_Edge_Scanner.pine` to a **daily `AMEX:SPY` chart**. Its bars close at 4pm ET, the same time as the stocks in the list.
2. In settings:
   - Choose **Execution mode**: *Cash / CFD* or *Stock perps*.
   - Edit the 30-symbol watchlist. Untick a symbol to disable it.
   - Set **Account size** and **Risk %** so the Qty column is right.
   - For perps, set **Quantity decimals** to 3.
3. Create **one alert**: Condition = *MR Edge Scanner* → **Any alert() function call**, set to *Once per bar close*. Each evening you get a single message such as:
   `MR Edge Scanner [PERPS] | BUY: NVDA (qty 4.21, stop 168.40), AMD (qty 9.87, stop 141.05) | EXIT: AAPL`

The **Status** column, sorted by urgency:

| Status | Meaning |
|---|---|
| **EXIT** | A simulated position from an earlier signal hit its exit today (strength, time or stop) |
| **BUY** | Setup confirmed. Cash: buy at the next open. Perps: buy now, after the close |
| **BUY (ERN)** | Setup, but earnings are within the filter window. Skip it |
| **IN TRADE** | A simulated position from an earlier signal is still open. Shows its stop and bars held |
| **NEAR** | In an uptrend with RSI(2) under 30. Could trigger tomorrow |

The scanner simulates positions from its own signals. It doesn't know your real fills. I checked its trade logic against the research backtest in Python: it matches to within 1–4% of the trade count. The gap exists because the scanner, like the strategies, can re-enter right after a stop-out, while the research blocked new entries until the stopped trade's normal exit date.

### Upcomers
Based on third-party reviews (check their current rulebook):
- **Allowed:** overnight and weekend holds, and your own bots.
- **Limits:** about a 4% trailing drawdown and a **1.5% max loss per trade**.

Recommended settings:
- Trade **index CFDs** (US500, US100, US2000, US30), not single stocks. Earnings gaps on single stocks can jump past the stop.
- **Risk per trade 0.5%.** Gaps can push a stopped loss to 2–3× the planned risk, and 0.5% keeps the worst case under 1.5%.
- Set **Max trailing drawdown** to 3.5% and **Daily loss limit** to 2%, slightly inside the firm's limits.
- Set **Quantity decimals** to match the platform's lot step.

### MyFundedPerps: ✅ stock perps, with a funding check · ❌ not crypto perps

**Strategy file:** [`tradingview/MR_Edge_StockPerps.pine`](tradingview/MR_Edge_StockPerps.pine). The study is in `research/perps.py`.

**How it differs from the cash-stock version:**
- **Run it on the cash stock's daily chart** (e.g. `NASDAQ:NVDA`), not the perp chart. A 24/7 perp's daily bar has a different high, low and close, so its RSI and IBS won't match the research. When the alert fires after 4pm ET, buy the **perp** right away. Perps trade after hours.
- **Enter at the signal close, not the next open.** The backtest fills on the close to match. This alone is worth about +18 bp a trade on perps.
- **Funding** is paid every 8 hours, weekends included. Trades last about 5.4 calendar days. Below are 12 stocks (AAPL, TSLA, NVDA, MSFT, AMZN, META, GOOGL, AMD, NFLX, AVGO, JPM, COST), 2015–2026, net of 0.005% fees and 5 bp slippage:

| Funding per 8h | bp/trade | Win % | PF | t (date-clustered) |
|---|---|---|---|---|
| 0.00% | +73.6 | 70% | 1.59 | 4.3 |
| **0.01% (typical)** | **+58.1** | **67%** | **1.44** | **3.3** |
| 0.02% | +42.6 | 66% | 1.31 | 2.3 |
| 0.03% | +27.1 | 64% | 1.18 | 1.3 ❌ |

The script has a **funding gate**:
- Type in the perp's live funding rate before you act on an alert.
- Entries are blocked above 0.02% per 8 hours. Blocked setups show as an orange ×.
- The stats table shows the estimated funding paid and the **net profit after funding**.

**Per symbol, 2015–2026, after 0.01% funding:**

| Symbol | Trades | Win % | Avg % | PF | Worst % |
|---|---|---|---|---|---|
| NVDA | 114 | 75 | +1.90 | 2.53 | −16.4 |
| AVGO | 108 | 66 | +0.82 | 1.71 | −14.5 |
| META | 100 | 73 | +0.66 | 1.63 | −15.2 |
| AAPL | 109 | 68 | +0.55 | 1.57 | −10.9 |
| AMD | 94 | 66 | +1.04 | 1.56 | −24.6 |
| GOOGL | 101 | 70 | +0.49 | 1.54 | −8.3 |
| AMZN | 103 | 68 | +0.65 | 1.52 | −13.2 |
| NFLX | 106 | 68 | +0.69 | 1.51 | −21.3 |
| MSFT | 97 | 68 | +0.39 | 1.36 | −10.4 |
| COST | 95 | 67 | −0.06 | 0.94 | −7.7 |
| TSLA | 78 | 58 | −0.45 | 0.87 | −25.9 |
| JPM | 96 | 59 | −0.18 | 0.82 | −10.3 |

**Stock-perp cautions:**
- **Trade a basket, not your favourite.** Picking the best symbols from this table is hindsight. The basket-level statistics are the reliable part.
- **TSLA lost money** in both periods. It trends and gaps too hard for mean reversion, so I'd leave it out.
- **Earnings gaps caused the worst losses** (−15% to −26%). The earnings filter is ON by default and skips setups within 10 days of a report. Keep it on.
- **Risk 0.5% per trade.** A gap through the stop can turn that into 2–3% on a single name.
- **Check the venue's own rules:** funding interval, trading hours and weekend handling. I couldn't find MyFundedPerps' rulebook.

**Crypto perps: still don't.** I tested the same rules on BTC, ETH and SOL. On BTC and ETH the strategy barely beat random entries, and on SOL it did far worse:

| Coin | Trades | Strategy (bp/trade) | Random entry, same regime (bp) |
|---|---|---|---|
| BTC | 109 | 130 | 110 |
| ETH | 65 | 188 | 108 |
| SOL | 43 | 9 | 267 |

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
python perps.py                   # stock-perp study: funding + after-hours entry
python portfolio_cap.py           # basket simulation with max-open-positions cap
```
