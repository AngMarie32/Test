# Kaufman Efficiency Suite

Built from Perry Kaufman's Efficiency Ratio (ER) and Adaptive Moving Average (KAMA).
The long-term trend filter, pullback setup, stop and thresholds are our choices, not a system he published.

| File | Platform | What it is |
|---|---|---|
| `ninjatrader8/KaufmanEfficiencySuite.cs` | NT8 indicator | KAMA, trend average, T / P signals, noise shading |
| `ninjatrader8/KaufmanEfficiencyRatio.cs` | NT8 indicator | Efficiency Ratio in its own panel |
| `ninjatrader8/KaufmanEfficiencyStrategy.cs` | NT8 strategy | Self-contained strategy |
| `tradingview/Kaufman_Efficiency_Indicator.pine` | Pine v6 | Indicator with ER pane and alerts |
| `tradingview/Kaufman_Efficiency_Strategy.pine` | Pine v6 | Strategy |

## Rules

- `ER = |close - close[10]| / sum(|close - close[1]|, 10)`: 1 is a straight line, 0 is noise.
- KAMA (10, 2, 30) changes direction only after reversing by more than 1 standard deviation of its own changes.
- **Trend entry:** KAMA direction up, ER >= 0.30, close above KAMA, close above a rising 200 SMA. One entry per KAMA turn. Exit when KAMA turns.
- **Pullback entry:** ER < 0.30, close more than 1 ATR below KAMA, close above a rising 200 SMA. Exit at KAMA or after 10 bars.
- Shorts mirror these rules and are off by default. Stop: 3 ATR, fixed at entry.

## Install

- **NT8:** copy the two indicators to `Documents\NinjaTrader 8\bin\Custom\Indicators` and the strategy to `...\Custom\Strategies`, then press F5 in the NinjaScript Editor.
- **TradingView:** paste each file into the Pine Editor and add it to the chart.

## Test results

17 futures, Yahoo daily data 2002-2026, next-open fills, 0.02% cost per side, 1R = 3 ATR.
Yahoo contracts are not back-adjusted, so roll gaps are included.

| Daily, both setups | Period | Trades | Profit factor | Sharpe | Always-long Sharpe |
|---|---|---|---|---|---|
| All 17, long only | 2002-15 | 1222 | 1.33 | 0.54 | 0.79 |
| All 17, long only | 2016-26 | 909 | 1.39 | 0.51 | 0.66 |
| All 17, long and short | 2002-15 | 1986 | 1.14 | 0.35 | |
| All 17, long and short | 2016-26 | 1651 | 1.07 | 0.20 | |
| Equity indexes, long only | 2016-26 | 242 | 1.63 | 0.56 | 0.76 |
| Metals, long only | 2016-26 | 209 | 1.78 | 0.39 | 0.70 |

- Always-long is volatility-scaled and has no costs.
- Hourly bars (about 2 years, long only): profit factor 0.93 for all 17, 0.81 for equity indexes.
- Without the 200-bar trend filter, daily results were about breakeven.
- Long only was chosen after seeing the whole period, so those rows are not a clean out-of-sample test.
