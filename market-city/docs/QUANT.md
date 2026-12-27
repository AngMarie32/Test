# Market intelligence: how it is built and where it stands

As of December 27, 2026, engine version 1.0. Run the tests with `node --test test/*.mjs` from this folder.

**The scores have not been shown to predict prices.** On two years of real daily prices, 0 of 20 leans and scores
passed the page's own test for the next five days. Read them as a description of the market now.

Contents: [Audit](#1-audit-of-what-was-there) · [Architecture](#2-architecture) · [Models](#3-model-inventory) ·
[Departments](#4-department-schema) · [Instruments](#5-instrument-profile-schema) · [Aggregation](#6-central-aggregation) ·
[AI use](#7-ai-use) · [Data](#8-data-sources-and-access) · [Status](#9-status-by-stage) · [Tests](#10-test-results) ·
[Limits](#11-known-limits) · [Next](#12-what-comes-next)

## 1. Audit of what was there

| Part | Found | Decision |
| --- | --- | --- |
| Themes, 3D world, people, sounds, tour | Working, separate from the numbers | Untouched, except a Metals label and office |
| Eight districts | One simple vote each (+1, 0, −1) from about 30 symbols | Votes kept, they still light the city. Full departments added behind them |
| Prices | Loaded in one place, daily bars and quotes | Extended to 60 symbols and two years. Still one shared request |
| Rule scanner and imported trades | Working | Kept. The Research room shows them beside the new tests |
| Strategies (Trade Pulse, inbox) | Working, read-only | Kept in the Great Hall. Research reads closed trades and changes nothing |
| Alerts building and archive | Working, separate | Untouched |
| Risk controls | None in the city. Stops, daily limits, cooldowns and kill switches live in NinjaTrader and on the sites | Nothing to preserve in code, and nothing here can reach them |

Gaps found: no contract details, no trading calendar, no model list, no Metals department, equal votes, the same
evidence counted several times, no briefings, no tests.

## 2. Architecture

| Layer | Files | Job |
| --- | --- | --- |
| 1. Data | `js/app.js` (loading), `js/quant/calendar.js`, `instruments.js`, `feed.js` | One request per price, one table by date, sessions, contracts, how old a price is |
| 2. Mathematics | `js/quant/math.js`, `registry.js` | Every formula once, and where each may be used |
| 3. Departments | `js/quant/departments.js` | Nine sets of written rules that turn numbers into a reading |
| 4. Central engine | `js/quant/engine.js`, `research.js` | Instrument profiles, overall market, tests of its own readings |
| 5. Briefings and AI | `js/quant/briefing.js`, `js/brain.js` | Written briefings from templates. AI explains only when asked |
| Display | `js/desk.js`, `style.css` | Rooms, tabs and monitors. Every theme shows the same output |

Files in `js/quant/` never touch the page, a theme, the network or a language model. A test enforces it. Another price
provider needs one adapter that fills the same store: `bars`, `quotes`, `vixBars`, `index`.

**Computing.** Indicators are kept in a shared cache per symbol. The engine rebuilds when prices change and at
least every five minutes. Shared quotes refresh every 30 seconds, 1, 5 or 15 minutes, set in Data and AI. Track record, pairs and option maths run only
when their tab is opened. GARCH is fitted once per symbol and trading day of data.

## 3. Model inventory

54 of 68 models are built: 31 in use, 15 on request and 8 waiting for data. The Models tab in the Research room shows
each one's inputs, assumptions, history needed, cost, limits and version, from `Registry.LIST`.

| Family | In use | On request | Built, needs data | Planned |
| --- | --- | --- | --- | --- |
| Option pricing | None | Black-Scholes-Merton; Binomial tree, early exercise; Implied volatility solver; Delta, gamma, theta, vega, rho; Put-call parity gap; Volatility skew; Expected move from the straddle | Black-76; Garman-Kohlhagen; Bachelier | Volatility by strike and expiry; Heston; SABR; Monte Carlo pricing |
| Mean reversion and statistics | Z-score, 20 day; Robust z-score, 60 day; Pull to the mean (Ornstein-Uhlenbeck); Hurst exponent; Dickey-Fuller test; KPSS test; Bollinger position | Cointegration (Engle-Granger); Rolling hedge ratio; Kalman hedge ratio; Distance from VWAP | None | None |
| Trend and momentum | Regression slope and R²; ADX and direction lines; Kaufman efficiency; Momentum over 63 days; Rank among all markets; Relative strength; Moving averages, 20 and 50 day; MACD; Donchian channel, 20 day; Trend persistence | None | None | Adaptive trend filter |
| Volatility | Average true range; Close to close; Parkinson; Garman-Klass; Rogers-Satchell; Yang-Zhang; EWMA; GARCH(1,1); Volatility percentile, one year; Volatility acceleration; Compression (Bollinger in Keltner); Implied against realized | None | None | EGARCH |
| Regime and probability | Rule-based regimes | Historical odds by state; Markov transition table; Calibration check (Brier score); Early and late half test | None | Hidden Markov model; Logistic model; Bayesian updating; Change-point detection; Monte Carlo paths |
| Relative value | Credit against equal-duration Treasuries | None | Futures cost of carry; Basis and calendar spreads; Covered interest parity; Perpetual funding; Bond duration, convexity and DV01 | Currency carry; Open interest and liquidations; Yield curve fitting |

Each entry declares: identifier, asset classes, required and optional inputs, assumptions, time frame, least history,
output, update and calibration frequency, cost, limits, data quality and version. `Registry.eligible(model, instrument)`
refuses a model that does not fit and gives the reason. A gap between a model price and the market is never called arbitrage.

## 4. Department schema

`Engine.build(...).dept(id)` returns the same fields for all nine:

| Field | Meaning |
| --- | --- |
| `regime`, `previous`, `turning` | Current state with its start date, the one before, and a new state not yet confirmed. A change needs three days in a row |
| `scores.lead` | The department's own market, −100 to +100 |
| `scores.risk` | What that means for risk-taking, −100 to +100 |
| `scores.momentum`, `stress`, `reversion`, `expansion` | This week, and three 0 to 100 scales |
| `supporting`, `against` | Evidence with code, text, figure, weight, group and the symbols it uses |
| `flags`, `changes` | Active alerts and material changes over three days |
| `confidence`, `data` | How much of its data arrived, what is missing, how old it is |
| `day`, `at`, `version` | Date of the data, time worked out, version |

Direction for each instrument comes from the profile below, which lists every department's push. Evidence groups:

| Department | Evidence groups |
| --- | --- |
| Volatility | `implied-vol`, `implied-move`, `vol-curve`, `realized-vol`, `vol-premium`, `realized-move` |
| Currencies | `dollar`, `dollar-move`, `dollar-breadth`, `fx-risk`, `haven-yen`, `fx-vol` |
| Global Markets | `foreign-shares`, `emerging`, `foreign-breadth`, `china`, `foreign-move`, `foreign-vol` |
| Equities | `us-shares`, `us-move`, `us-breadth`, `small-caps`, `cyclicals`, `chips`, `us-drawdown` |
| Fixed Income | `duration`, `duration-move`, `real-yields`, `curve`, `bond-vol` |
| Credit | `credit-spread`, `credit-move`, `grade-spread`, `emerging-credit`, `banks`, `credit-vol` |
| Metals | `gold`, `silver`, `silver-gold`, `dollar`, `real-yields`, `copper`, `base-metals`, `platinum`, `gold-vol` |
| Energy | `oil`, `oil-move`, `refining`, `energy-shares`, `natural-gas`, `oil-vol` |
| Macro | `copper-gold`, `cyclicals`, `defensives`, `financials`, `inflation`, `commodities`, `policy`, `credit-spread` |

## 5. Instrument profile schema

| Class | Instruments |
| --- | --- |
| Index futures | NQ/MNQ, ES/MES, YM/MYM, RTY/M2K |
| Metal futures | GC/MGC, SI/SIL |
| Energy futures | CL/MCL |
| Currency futures | 6E, 6J, 6B, 6A, 6C |
| Currency pairs | EURUSD, USDJPY, GBPUSD, AUDUSD, USDCAD, USDCHF |
| Spot metals | XAUUSD, XAGUSD |
| Indexes | SPX, NDX, DJX, VIX |
| Funds | EWJ, EWG, EWU, VGK, FXI, EEM, EFA, SPY, QQQ, IWM, TLT |
| Stocks | AAPL, MSFT, NVDA, AMZN, GOOGL, META, TSLA, AVGO |
| Crypto | BTC, ETH |
| Perpetuals | BTC-PERP, ETH-PERP |

Each instrument holds its class, price source, session, tick, dollars per point, contract months, roll rule, micro and
related markets. Micros follow their full-size contract. The watchlist is set in the Markets tab.

`Engine.build(...).profile(id)` returns price and freshness, front contract, state, `direction` (−100 to +100), eight
scales (trend quality, mean reversion, breakout, chop, volatility risk, market stress, event risk, liquidity risk),
expected move for a day and a week, evidence for and against, conflicts, agreement, related markets, each department's
push, confidence, and how well four strategy styles suit it now.

## 6. Central aggregation

1. Each instrument has a relevance weight for every department. 42% of its direction is its own trend and 58% the departments.
2. Evidence that rests on the same thing carries the same group name, such as `real-yields` or `credit-spread`. A group is
   averaged and its weight grows slower than its members, so five signs of one cause do not count as five reasons.
3. Evidence that is only the instrument's own price is dropped from the departments' share.
4. Direction and risk stay separate. Conflicts are listed, not averaged away.
5. The overall market uses the same grouping with its own weights. Stress is a separate number.

Default weights in percent (scaled to 100 per instrument):

| Department | Stock index futures | Stocks | Gold | Oil | Currencies | Crypto | Overall market |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Volatility | 18 | 18 | 6 | 6 | 8 | 17 | 17 |
| Currencies | 7 | 7 | 27 | 13 | 42 | 17 | 7 |
| Global Markets | 9 | 4 | 2 | 12 | 12 | 5 | 10 |
| Equities | 24 | 34 | 1 | 3 | 2 | 24 | 20 |
| Fixed Income | 10 | 10 | 25 | – | 20 | 12 | 8 |
| Credit | 16 | 16 | 3 | 8 | 6 | 15 | 17 |
| Metals | 1 | 1 | 26 | 3 | 4 | 2 | 4 |
| Energy | 3 | 3 | 3 | 38 | – | – | 4 |
| Macro | 12 | 12 | 7 | 17 | 6 | 8 | 13 |

NQ, RTY, USDJPY, USDCAD, USDCHF, 6J, 6C, silver, TLT and VIX have their own changes. All of these are starting guesses,
not findings. Each can be changed on the instrument's page.

## 7. AI use

Layers 1 to 4 and the whole briefing work with no AI. AI is used only when someone presses Explain this briefing, unless
they switch it to every scheduled briefing.

| Control | How it works |
| --- | --- |
| What is sent | A summary with evidence codes, about 620 tokens. Never price series, option chains or trades |
| Nothing changed | The briefing says so, and an earlier explanation of the same readings is reused |
| Duplicate requests | One at a time. A saved explanation is never requested again |
| Daily limits | 8 requests, 20,000 tokens and $0.25 by default, all adjustable. Whichever comes first stops it |
| Refused or off | The written briefing stays complete |
| Tracking | Requests, tokens in and out, reuse, failures and briefings per day |

claude.ai does not report real token counts to a page, so tokens and dollars are estimates at rates you can change. The
requests count against the viewer's own Claude plan. Prompt caching cannot be controlled from a page.

**Briefings.** 7:00, 9:00 and 10:30 AM, 3:00 and 7:00 PM New York time on NYSE trading days, each of which can be
switched off, plus an extra one when something material changes while the market is open, at least 30 minutes apart. Every
line is marked Seen (fact), Worked out (estimate) or Unproven (idea). No line may claim to be a calibrated prediction until a
score passes the track record test. Old prices remove all ideas and style ratings.

## 8. Data sources and access

| Data | Source | State |
| --- | --- | --- |
| US stocks and funds: daily, 5 minute, volume | Robinhood connector | Connected |
| S&P 500, Nasdaq 100, Dow, VIX levels and daily history | Robinhood | Connected. Russell 2000 is restricted |
| Stock and fund options with volatility and Greeks | Robinhood | Connected, loaded on request |
| Bitcoin and Ether spot | Robinhood | Connected, prices only. IBIT and ETHA give the history |
| Company earnings dates | Robinhood | Connected for the large stocks |
| Fed, CPI, jobs and PPI dates | federalreserve.gov, bls.gov | Built in to December 2027. No results or forecasts |
| Futures: NQ, ES, GC, CL and the rest | None | **Missing.** Read through QQQ, SPY, GLD, USO and similar funds, and labelled so |
| Forex spot, gold and silver spot | None | **Missing.** Read through currency and metal funds |
| Perpetual funding, open interest, liquidations | None | **Missing** |
| Treasury yields, credit spreads | None | **Missing.** Read through bond funds |
| Futures and currency options, VVIX, VIX3M, SKEW, MOVE | None | **Missing** |

Fund stand-ins follow the direction of a market well. They are not its price: they trade US stock hours only, some lose
value as contracts roll, and levels differ. The page never shows a fund's price as a futures price.

## 9. Status by stage

| Stage | State |
| --- | --- |
| 1. Unified data | Built for everything connected. Corporate actions rely on split-adjusted bars from the provider |
| 2. Model registry | Built |
| 3. Department schemas | Built |
| 4. Central aggregation | Built |
| 5. Briefings | Built |
| 6. Instrument profiles | Built |
| 7. Department upgrades | First version of all nine. Waiting for the separate requirements |
| 8. Research and validation | Track record, state odds, pairs and strategies by condition are built |
| 9. Advanced models | Not started, as the staged plan asks |

**Strategies by condition.** For every closed trade the market state is worked out again from the last close before the
trade opened, so no snapshot has to be stored and nothing from later can leak in. It covers win rate with its range, profit
factor, average trade, worst drop, time held and sample size, by trend, volatility, whole market, the city's lean, time of day
and major news days (from December 27, 2026, when the calendar starts), corrected for the number of conditions tested. Not
covered: worst and best point during a trade, which need tick or minute data from NinjaTrader; results by chart time frame;
and conditions within the day.

**Risk.** Everything is advisory. There is no order tool in the code, and a test checks that.

## 10. Test results

- `test/quant.test.mjs`: 18 of 18 pass. They cover mathematics against scipy, statsmodels and arch, option models against
  each other, the NYSE calendar, model eligibility, missing data, scoring, double counting, no look-ahead, old prices,
  AI limits, no order tools, and independence from themes.
- Browser checks with a simulated signed-in page pass: prices, rooms, briefings, AI limits, options, strategies, alerts,
  archive, inbox, outages and the tour. These scripts are not in the repository.
- Layout checked in simulated browsers at phone, tablet and desktop widths, covering all three themes, though not every
  theme at every width.
- On real prices, two years of days: **0 of 20** leans and scores predicted the next five days after correcting for the
  number tested. Of 14 related pairs only HYG with JNK kept a clearly stable gap.
- Not tested: the live page with a real account's new tools and a real AI answer, and a real phone.

## 11. Known limits

- The page works only while it is open. A briefing missed while closed is written on the next visit and marked late.
- Two years of history hold few regimes. Rare states have small samples.
- Daily bars drive the departments. During the day the current bar is provisional.
- The weights are guesses until they pass the track record test.
- Options quotes on Robinhood can be wide or delayed. Early exercise needs the tree model.
- The stock list is today's large companies, so tests on it lean toward winners.

## 12. What comes next

1. The separate requirements for each department.
2. Futures and forex prices. The simplest route is a small NinjaTrader add-on that sends bars and quotes to a store the
   page reads. It would replace most fund stand-ins, and could send worst and best point per trade.
3. Treasury yields and credit spreads from a public source, for real curves, carry and duration.
4. Briefings that run while the page is closed, which need a server.
5. Weights reviewed against out-of-sample results. Nothing changes by itself.
6. Hidden Markov, EGARCH, change-point, volatility surface, then Heston and SABR, each only if it beats the simple version.
