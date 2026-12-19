# Institutional Quant Techniques → Quant Regime Engine (QRE)

## Part 1: Quant math that institutions use to trade stocks

| # | Technique | What it does | Who uses it / key reference | Works on one chart? |
|---|-----------|--------------|------------------------------|---------------------|
| 1 | **Time-series momentum (TSMOM)** | Goes long assets whose own past 1–12 month return is positive and short the ones whose return is negative. Each position is scaled by inverse volatility. | CTA and managed-futures funds (AQR, Man AHL, Winton). Moskowitz, Ooi & Pedersen (2012), *Time Series Momentum* | **Yes** |
| 2 | **Volatility targeting / risk parity** | Sizes positions so each one carries a constant risk (target vol ÷ realized vol). Exposure is cut when volatility jumps. | Bridgewater All-Weather, nearly every CTA, vol-control index funds. Moreira & Muir (2017), *Volatility-Managed Portfolios* | **Yes** |
| 3 | **Mean reversion / Ornstein-Uhlenbeck (OU) process** | Models price as a spread pulled back toward fair value: dS = θ(μ − S)dt + σdW. You trade z-score extremes and size the holding time from the half-life ln2/θ. | Statistical-arbitrage desks (Renaissance, D.E. Shaw, Citadel GQS). Avellaneda & Lee (2010), *Statistical Arbitrage in the US Equities Market* | **Yes** |
| 4 | **Kalman filter** | Gives an optimal recursive estimate of a hidden "true" price and slope from noisy observations. It adapts faster than an MA and lags less. | Stat-arb desks, often for dynamic hedge ratios. Kalman (1960); Chan (2013), *Algorithmic Trading* | **Yes** |
| 5 | **Regime detection: Hurst exponent and variance ratio** | Tests whether returns trend (H > 0.5, VR > 1), mean-revert (H < 0.5, VR < 1) or follow a random walk. The result decides which model to switch on. | Regime-switching overlays at multi-strategy funds. Lo & MacKinlay (1988), *Variance Ratio Test*; Hurst (1951) | **Yes** |
| 6 | **Pairs trading / cointegration** | Trades the stationary spread between two cointegrated stocks (Engle-Granger or Johansen test). | Classic stat arb (Morgan Stanley APT group in the 1980s). Gatev, Goetzmann & Rouwenhorst (2006) | Needs two symbols |
| 7 | **Cross-sectional factor models** | Ranks a universe on value, momentum, quality, low-vol and size, then goes long the top and short the bottom. | AQR, Dimensional, BlackRock SAE, MSCI Barra. Fama & French (1993, 2015); Jegadeesh & Titman (1993) | Needs a whole universe |
| 8 | **VWAP / execution algorithms** | Uses VWAP as the institutional benchmark price, plus Almgren-Chriss optimal execution. | Every sell-side execution desk. Almgren & Chriss (2000) | Partly (VWAP bands) |
| 9 | **Order-flow imbalance / microstructure** | Uses bid/ask volume imbalance and queue dynamics to predict short-term moves. | HFT and market makers (Citadel Securities, Virtu, Jane Street). Cont, Kukanov & Stoikov (2014) | Needs tick or L2 data |
| 10 | **Kelly criterion / fractional Kelly** | Sets the growth-optimal bet size f* = μ/σ². Practitioners run ½ Kelly or less. | Thorp; Renaissance-style sizing. Kelly (1956) | Yes (sizing) |
| 11 | **Machine learning (gradient boosting, nets) and meta-labeling** | Learns nonlinear signal combinations, then filters a primary model's signals. | Two Sigma, Renaissance, AQR ML. López de Prado (2018), *Advances in Financial ML* | Outside Pine/NT |
| 12 | **Robust backtesting statistics** | Walk-forward testing, purged CV, the Deflated Sharpe Ratio and the probability of backtest overfitting. | Every serious quant shop. Bailey & López de Prado (2014) | Process, not a signal |

### Main takeaways from the literature
1. **Trend and mean reversion live at different horizons and in different regimes.** Equities tend to mean-revert on intraday to roughly one-week horizons, show momentum from about 1 to 12 months, and revert again over 3–5 years. No single rule works everywhere, so institutions classify the regime first.
2. **Volatility scaling matters more than the signal.** In TSMOM research, most of the Sharpe improvement comes from vol-normalizing the positions.
3. **Normalize everything statistically.** Use z-scores and t-stats, not raw price distances, so one parameter set carries over across symbols and timeframes.
4. **Exit by the model's own clock.** Mean-reversion trades exit at the mean, or after N × half-life, not on an arbitrary target.

---

## Part 2: Quant Regime Engine design

QRE combines techniques **1, 2, 3, 4, 5 and the risk side of 10** into one model you can run on a single chart.

```
                 ┌──────────────────────────────┐
  price ───────► │ 2-state Kalman filter        │──► fair value (level) + slope
                 └──────────────────────────────┘
                 ┌──────────────────────────────┐
  log returns ─► │ Variance ratio → Hurst H     │──► REGIME: Trend / Mean-revert / Neutral
                 └──────────────────────────────┘
        Trend regime (H > 0.55)              Mean-revert regime (H < 0.45)
   TSMOM t-stat > +1 and slope > 0  → LONG   z < −2 and turning up, valid half-life → LONG
   TSMOM t-stat < −1 and slope < 0  → SHORT  z > +2 and turning down              → SHORT
   Exit: close crosses Kalman, or ATR         Exit: z returns to 0, time stop = k × half-life,
         chandelier trailing stop                   or hard ATR stop
                 ┌──────────────────────────────┐
  realized vol ► │ Vol targeting / fixed risk % │──► position size
                 └──────────────────────────────┘
```

### The math

**Kalman filter** (state is [level, slope], constant-velocity model)
- Predict: `L' = L + v`, `v' = v`, `P' = F·P·Fᵀ + Q`, with `F = [[1,1],[0,1]]`
- Update: `y = close − L'`, `S = P'₀₀ + R`, `K = P'·Hᵀ / S`, `x = x' + K·y`, `P = (I − K·H)·P'`
- Q and R are multiplied by ATR², which keeps the filter scale-invariant across symbols.

**Hurst from the variance ratio**
- `VR(k) = Var(k-bar log return) / (k · Var(1-bar log return))`
- Since `Var(k) ∝ k^(2H)`, we get **`H = 0.5 + ln(VR) / (2·ln k)`**, then smooth it with an EMA.

**Time-series momentum t-stat**
- `momZ = ln(Cₜ / Cₜ₋ₙ) / (σ_bar · √n)`. This is the n-bar return measured in standard deviations.

**OU z-score and half-life**
- `spread = close − KalmanLevel`, `z = (spread − mean) / stdev`
- Regress `Δspreadₜ = α + β·spreadₜ₋₁`, so `β = cov / var`
- **`half-life = −ln2 / ln(1 + β)`**, valid only when −1 < β < 0

**Position sizing** (four modes)
- Fixed: a set quantity
- Risk %: `qty = equity · risk% / (stopDistance · pointValue)`
- Vol target: `qty = equity · min(targetVol / realizedAnnVol, maxLev) / (price · pointValue)`
- Min of both: the more conservative of risk % and vol target (default)

### Files

| File | Platform | Purpose |
|------|----------|---------|
| `PineScript/QRE_Indicator.pine` | TradingView | Overlay: Kalman line, z-bands, regime background, signals, dashboard, alerts |
| `PineScript/QRE_Strategy.pine` | TradingView | Full backtestable strategy with stops, time stops and sizing |
| `NinjaTrader8/Indicators/QuantRegimeEngine.cs` | NT8 | Indicator with plots, regime shading, arrows, dashboard and public series |
| `NinjaTrader8/Strategies/QuantRegimeEngineStrategy.cs` | NT8 | Self-contained strategy (no dependency on the indicator file) |

### Installation
- **TradingView:** Pine Editor → New → paste the code → Save → Add to chart.
- **NinjaTrader 8:** Copy the `.cs` file into `Documents\NinjaTrader 8\bin\Custom\Indicators\` (or `\Strategies\`). Then open the NinjaScript Editor and press **F5** to compile. NT generates the factory-method region automatically.

### Suggested starting parameters

| Use case | Chart | Mom lookback | Z window | VR k / window | Notes |
|----------|-------|--------------|----------|---------------|-------|
| Swing stocks / ETFs | Daily | 60 | 50 | 10 / 100 | Defaults |
| Index futures intraday (ES/NQ) | 5-min | 48 | 40 | 6 / 120 | Session hours = 23 for futures |
| Position trading | Weekly | 26 | 26 | 4 / 52 | Loosen the trend threshold to H > 0.53 |

### Validation checklist (do this before trading live)
1. **Walk-forward:** optimize on years 1–3, test on year 4, roll forward. Never trust a single in-sample result.
2. **Costs:** the strategies default to 0.02% commission plus 2 ticks of slippage. Raise these for small caps.
3. **Robustness:** a good parameter set sits on a plateau, so performance should not collapse when you move ±20% away from it.
4. **Deflated Sharpe:** if you tried N parameter combinations, the best Sharpe is inflated by roughly √(2·ln N)·σ_SR.
5. **Regime coverage:** test across 2008, 2020, 2022 and the 2023–2025 trend years. A model that only works in one regime is not robust.

> This is educational research and tooling, not investment advice. Backtested performance does not guarantee future results.
