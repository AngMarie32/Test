#region Using declarations
using System;
using System.Linq;
using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using System.Windows.Media;
using NinjaTrader.Cbi;
using NinjaTrader.Gui;
using NinjaTrader.Gui.Tools;
using NinjaTrader.NinjaScript;
using NinjaTrader.NinjaScript.DrawingTools;
using NinjaTrader.NinjaScript.Indicators;
#endregion

// =====================================================================================
//  MR Edge — RSI(2) + IBS Pullback in an Uptrend   (daily bars, long only)
//  NinjaTrader 8 port of quant-edge/tradingview/MR_Edge_RSI2_IBS.pine
//
//  Entry : Close > SMA(200) AND RSI(2) < 15 AND IBS < 0.25  -> buy next bar open
//  Exit  : Close > prior High (next open) | time stop N bars | stop at fill - k*ATR(14),
//          attached at entry with SetStopLoss so the entry bar is protected
//  Size  : risk % of account on stop distance (uses PointValue, so works for ES/MES/NQ/MNQ
//          and for stocks). Trade is skipped if the risk budget can't afford 1 unit.
//  Guards: trailing max drawdown halt, daily loss halt.
//  Cap   : max open positions across the WHOLE ACCOUNT (live/sim). Counts real open positions
//          and working MR entry orders on other instruments, plus a manual extra count.
//          Several instances signalling on the same bar close can still race each other:
//          keep 'Max open positions' one below your hard limit if that matters.
//
//  Install: NinjaScript Editor -> Strategies -> New -> paste this file -> F5 to compile.
//  Run on a DAILY data series. Index futures (ES/NQ) map to the SPY/QQQ research results.
// =====================================================================================
namespace NinjaTrader.NinjaScript.Strategies
{
    public class MREdgeRSI2IBS : Strategy
    {
        private RSI    rsi;
        private SMA    smaTrend;
        private ATR    atr;

        private double peakEquity;
        private double dayStartEquity;
        private bool   ddHalt;
        private bool   dayHalt;
        private double entryAtr;
        private const string EntryName = "MR Long";

        protected override void OnStateChange()
        {
            if (State == State.SetDefaults)
            {
                Description                  = "RSI(2) + IBS mean-reversion pullback in an uptrend, with prop-firm risk guards.";
                Name                         = "MREdgeRSI2IBS";
                Calculate                    = Calculate.OnBarClose;
                EntriesPerDirection          = 1;
                EntryHandling                = EntryHandling.AllEntries;
                IsExitOnSessionCloseStrategy = false;   // swing strategy: holds overnight
                IsFillLimitOnTouch           = false;
                MaximumBarsLookBack          = MaximumBarsLookBack.TwoHundredFiftySix;
                OrderFillResolution          = OrderFillResolution.Standard;
                Slippage                     = 1;
                StartBehavior                = StartBehavior.WaitUntilFlat;
                TimeInForce                  = TimeInForce.Gtc;
                TraceOrders                  = false;
                RealtimeErrorHandling        = RealtimeErrorHandling.StopCancelClose;
                StopTargetHandling           = StopTargetHandling.PerEntryExecution;
                BarsRequiredToTrade          = 210;
                IsInstantiatedOnEachOptimizationIteration = true;

                // Signal
                RsiLength        = 2;
                RsiThreshold     = 15;
                IbsThreshold     = 0.25;
                TrendLength      = 200;
                UseTrendFilter   = true;
                // Exits
                MaxBarsInTrade   = 10;
                UseStop          = true;
                AtrLength        = 14;
                StopAtrMult      = 3.0;
                // Sizing
                AccountSize      = 50000;
                RiskPercent      = 0.5;
                MaxQuantity      = 10;
                // Prop guards
                UseDrawdownHalt  = true;
                MaxDrawdownPct   = 4.0;
                UseDailyLossHalt = true;
                DailyLossPct     = 2.0;
                // Position cap
                MaxOpenPositions = 4;
                CountAccountPositions = true;
                ExtraOpenPositions = 0;
            }
            else if (State == State.DataLoaded)
            {
                rsi      = RSI(Close, RsiLength, 1);
                smaTrend = SMA(Close, TrendLength);
                atr      = ATR(AtrLength);

                AddChartIndicator(smaTrend);

                peakEquity     = AccountSize;
                dayStartEquity = AccountSize;
                ddHalt         = false;
                dayHalt        = false;
            }
        }

        private double CurrentEquity()
        {
            double realized   = SystemPerformance.AllTrades.TradesPerformance.Currency.CumProfit;
            double unrealized = Position.MarketPosition != MarketPosition.Flat
                                ? Position.GetUnrealizedProfitLoss(PerformanceUnit.Currency, Close[0])
                                : 0;
            return AccountSize + realized + unrealized;
        }

        // Positions (and working MR entry orders) on OTHER instruments in this account.
        private int OtherOpenOnAccount()
        {
            if (Account == null || State != State.Realtime)
                return 0;   // backtest/historical: this instrument only

            int n = 0;
            lock (Account.Positions)
                n += Account.Positions.Count(p => p.MarketPosition != MarketPosition.Flat
                                               && p.Instrument.FullName != Instrument.FullName);
            lock (Account.Orders)
                n += Account.Orders.Count(o => o.Name == EntryName
                                            && o.Instrument.FullName != Instrument.FullName
                                            && (o.OrderState == OrderState.Working
                                                || o.OrderState == OrderState.Accepted
                                                || o.OrderState == OrderState.Submitted));
            return n;
        }

        protected override void OnBarUpdate()
        {
            if (BarsInProgress != 0 || CurrentBar < BarsRequiredToTrade)
                return;

            // ── Prop-firm guards ──────────────────────────────────────────
            double eq = CurrentEquity();
            peakEquity = Math.Max(peakEquity, eq);

            if (Bars.IsFirstBarOfSession)
            {
                dayStartEquity = eq;
                dayHalt        = false;
            }

            double ddPct  = peakEquity     > 0 ? (peakEquity - eq)     / peakEquity     * 100.0 : 0;
            double dayPct = dayStartEquity > 0 ? (dayStartEquity - eq) / dayStartEquity * 100.0 : 0;

            if (UseDrawdownHalt  && ddPct  >= MaxDrawdownPct) ddHalt  = true;
            if (UseDailyLossHalt && dayPct >= DailyLossPct)   dayHalt = true;

            bool halted = ddHalt || dayHalt;
            if (halted && Position.MarketPosition == MarketPosition.Long)
            {
                ExitLong(ddHalt ? "DD halt" : "Daily halt", EntryName);
                return;
            }

            // ── Indicators ────────────────────────────────────────────────
            double range = High[0] - Low[0];
            double ibs   = range > 0 ? (Close[0] - Low[0]) / range : 0.5;
            bool trendOk = !UseTrendFilter || Close[0] > smaTrend[0];

            // ── Manage open position ──────────────────────────────────────
            if (Position.MarketPosition == MarketPosition.Long)
            {
                // Protective stop is attached at entry via SetStopLoss (see New entry).

                int barsIn = BarsSinceEntryExecution(0, EntryName, 0);

                if (Close[0] > High[1])
                    ExitLong("Strength exit", EntryName);
                else if (barsIn >= MaxBarsInTrade - 1)
                    ExitLong("Time exit", EntryName);

                return;
            }

            // ── New entry ─────────────────────────────────────────────────
            if (halted || Position.MarketPosition != MarketPosition.Flat)
                return;

            bool setup = trendOk && rsi[0] < RsiThreshold && ibs < IbsThreshold;
            if (!setup)
                return;

            // ── Portfolio position cap ────────────────────────────────────
            if (MaxOpenPositions > 0)
            {
                int others = (CountAccountPositions ? OtherOpenOnAccount() : 0)
                             + (State == State.Realtime ? ExtraOpenPositions : 0);
                if (others >= MaxOpenPositions)
                {
                    Print(string.Format("{0} MR Edge setup skipped on {1}: position cap full ({2}/{3})",
                          Time[0], Instrument.FullName, others, MaxOpenPositions));
                    return;
                }
            }

            double stopDist   = (UseStop ? StopAtrMult : 2.0) * atr[0];
            double pointValue = Instrument.MasterInstrument.PointValue;
            double riskCash   = eq * RiskPercent / 100.0;
            int    qty        = stopDist > 0 ? (int)Math.Floor(riskCash / (stopDist * pointValue)) : 0;
            qty = Math.Min(qty, MaxQuantity);

            if (qty < 1)
            {
                Print(string.Format("{0} MR Edge setup skipped: risk budget {1:C} < 1 unit risk {2:C}",
                      Time[0], riskCash, stopDist * pointValue));
                return;
            }

            entryAtr = atr[0];

            // Attach the stop BEFORE entering so it is live from the fill (protects the entry bar).
            // Ticks mode anchors the stop to the actual fill price.
            if (UseStop)
            {
                int stopTicks = Math.Max(1, (int)Math.Round(StopAtrMult * entryAtr / TickSize));
                SetStopLoss(EntryName, CalculationMode.Ticks, stopTicks, false);
            }

            Draw.ArrowUp(this, "MRsetup" + CurrentBar, true, 0, Low[0] - atr[0] * 0.3, Brushes.Teal);
            EnterLong(qty, EntryName);
        }

        #region Properties
        [NinjaScriptProperty][Range(1, int.MaxValue)]
        [Display(Name = "RSI length", Order = 1, GroupName = "1. Signal")]
        public int RsiLength { get; set; }

        [NinjaScriptProperty][Range(1, 50)]
        [Display(Name = "RSI below", Order = 2, GroupName = "1. Signal")]
        public double RsiThreshold { get; set; }

        [NinjaScriptProperty][Range(0.05, 0.6)]
        [Display(Name = "IBS below (0-1)", Order = 3, GroupName = "1. Signal")]
        public double IbsThreshold { get; set; }

        [NinjaScriptProperty][Range(20, int.MaxValue)]
        [Display(Name = "Trend SMA length", Order = 4, GroupName = "1. Signal")]
        public int TrendLength { get; set; }

        [NinjaScriptProperty]
        [Display(Name = "Require close above trend SMA", Order = 5, GroupName = "1. Signal")]
        public bool UseTrendFilter { get; set; }

        [NinjaScriptProperty][Range(1, int.MaxValue)]
        [Display(Name = "Time stop (bars)", Order = 1, GroupName = "2. Exits")]
        public int MaxBarsInTrade { get; set; }

        [NinjaScriptProperty]
        [Display(Name = "Use ATR stop", Order = 2, GroupName = "2. Exits")]
        public bool UseStop { get; set; }

        [NinjaScriptProperty][Range(1, int.MaxValue)]
        [Display(Name = "ATR length", Order = 3, GroupName = "2. Exits")]
        public int AtrLength { get; set; }

        [NinjaScriptProperty][Range(0.5, 10)]
        [Display(Name = "Stop distance (x ATR)", Order = 4, GroupName = "2. Exits")]
        public double StopAtrMult { get; set; }

        [NinjaScriptProperty][Range(100, double.MaxValue)]
        [Display(Name = "Account size ($)", Order = 1, GroupName = "3. Sizing")]
        public double AccountSize { get; set; }

        [NinjaScriptProperty][Range(0.05, 5)]
        [Display(Name = "Risk per trade (%)", Order = 2, GroupName = "3. Sizing")]
        public double RiskPercent { get; set; }

        [NinjaScriptProperty][Range(1, int.MaxValue)]
        [Display(Name = "Max quantity", Order = 3, GroupName = "3. Sizing")]
        public int MaxQuantity { get; set; }

        [NinjaScriptProperty]
        [Display(Name = "Halt on trailing drawdown", Order = 1, GroupName = "4. Prop guards")]
        public bool UseDrawdownHalt { get; set; }

        [NinjaScriptProperty][Range(0.5, 100)]
        [Display(Name = "Max trailing drawdown (%)", Order = 2, GroupName = "4. Prop guards")]
        public double MaxDrawdownPct { get; set; }

        [NinjaScriptProperty]
        [Display(Name = "Halt on daily loss", Order = 3, GroupName = "4. Prop guards")]
        public bool UseDailyLossHalt { get; set; }

        [NinjaScriptProperty][Range(0.25, 100)]
        [Display(Name = "Daily loss limit (%)", Order = 4, GroupName = "4. Prop guards")]
        public double DailyLossPct { get; set; }

        [NinjaScriptProperty][Range(0, 50)]
        [Display(Name = "Max open positions (0 = no cap)", Order = 1, GroupName = "5. Position cap",
                 Description = "Total positions allowed across the account, including this one.")]
        public int MaxOpenPositions { get; set; }

        [NinjaScriptProperty]
        [Display(Name = "Count other positions in account", Order = 2, GroupName = "5. Position cap",
                 Description = "Live/sim only: counts open positions and working MR entries on other instruments.")]
        public bool CountAccountPositions { get; set; }

        [NinjaScriptProperty][Range(0, 50)]
        [Display(Name = "Extra positions held elsewhere", Order = 3, GroupName = "5. Position cap",
                 Description = "Manual count of positions in OTHER accounts/platforms that should use slots. Live only.")]
        public int ExtraOpenPositions { get; set; }
        #endregion
    }
}
