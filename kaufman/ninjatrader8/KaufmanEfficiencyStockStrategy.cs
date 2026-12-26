#region Using declarations
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using System.Linq;
using System.Windows.Media;
using System.Xml.Serialization;
using NinjaTrader.Cbi;
using NinjaTrader.Gui;
using NinjaTrader.Gui.Chart;
using NinjaTrader.Gui.Tools;
using NinjaTrader.Data;
using NinjaTrader.NinjaScript;
using NinjaTrader.Core.FloatingPoint;
using NinjaTrader.NinjaScript.DrawingTools;
using NinjaTrader.NinjaScript.Indicators;
using NinjaTrader.NinjaScript.Strategies;
#endregion

public enum KaufmanStockSetups { Both, Trend, Pullback }
public enum KaufmanStockSide   { LongOnly, ShortOnly, LongAndShort }

// Kaufman Efficiency Strategy for stocks and ETFs (daily bars, long only by default).
// Self-contained; can be installed next to the futures version.
// Shares are sized by risk, then capped by position value. AccountSize is a fixed input, so
// simulated profits never change live position size.
// Trend:    KAMA turns by more than its filter, ER is high, price agrees with the long-term trend.
// Pullback: ER is low (noise), price stretches away from KAMA against the long-term trend; exit at KAMA.
// Decisions on bar close, market orders at the next open, ATR stop fixed at entry.
namespace NinjaTrader.NinjaScript.Strategies
{
    public class KaufmanEfficiencyStockStrategy : Strategy
    {
        private const string TrendL = "TrendL";
        private const string TrendS = "TrendS";
        private const string PullL  = "PullL";
        private const string PullS  = "PullS";

        private Series<double> er;
        private Series<double> kama;
        private Series<double> dir;      // 1 up, -1 down, 0 undefined
        private Series<double> extreme;  // KAMA extreme since the last turn
        private Series<double> used;     // 1 once this KAMA turn has produced a trend signal
        private SMA trendSma;
        private ATR atr;
        private string activeSignal = string.Empty;

        protected override void OnStateChange()
        {
            if (State == State.SetDefaults)
            {
                Description                  = "Kaufman KAMA / Efficiency Ratio trend and pullback strategy for stocks and ETFs.";
                Name                         = "KaufmanEfficiencyStockStrategy";
                Calculate                    = Calculate.OnBarClose;
                EntriesPerDirection          = 1;
                EntryHandling                = EntryHandling.AllEntries;
                IsExitOnSessionCloseStrategy = false; // swing strategy: positions are held overnight
                IsFillLimitOnTouch           = false;
                OrderFillResolution          = OrderFillResolution.Standard;
                Slippage                     = 0; // ticks distort old split-adjusted prices; use a commission template
                StartBehavior                = StartBehavior.WaitUntilFlat;
                TimeInForce                  = TimeInForce.Gtc;
                RealtimeErrorHandling        = RealtimeErrorHandling.StopCancelClose;
                StopTargetHandling           = StopTargetHandling.PerEntryExecution;
                BarsRequiredToTrade          = 20;
                IsInstantiatedOnEachOptimizationIteration = true;

                SetupMode     = KaufmanStockSetups.Both;
                TradeSide     = KaufmanStockSide.LongOnly;
                ErLength      = 10;
                FastLength    = 2;
                SlowLength    = 30;
                FilterLength  = 20;
                FilterMult    = 1.0;
                ErTrend       = 0.30;
                ErNoise       = 0.30;
                TrendLength   = 200;
                PullbackAtr   = 1.0;
                AtrLength     = 20;
                PullbackMaxBars = 10;
                StopAtr       = 3.0;
                AccountSize   = 100000;
                RiskPercent   = 1.0;
                MaxPositionPercent = 25.0;

                AddPlot(new Stroke(Brushes.Gray, 2), PlotStyle.Line, "KAMA");
                AddPlot(new Stroke(Brushes.DodgerBlue, 1), PlotStyle.Line, "TrendAverage");
            }
            else if (State == State.DataLoaded)
            {
                er       = new Series<double>(this, MaximumBarsLookBack.Infinite);
                kama     = new Series<double>(this, MaximumBarsLookBack.Infinite);
                dir      = new Series<double>(this, MaximumBarsLookBack.Infinite);
                extreme  = new Series<double>(this, MaximumBarsLookBack.Infinite);
                used     = new Series<double>(this, MaximumBarsLookBack.Infinite);
                trendSma = SMA(Close, Math.Max(TrendLength, 1));
                atr      = ATR(AtrLength);
            }
        }

        protected override void OnBarUpdate()
        {
            UpdateCore();

            Values[0][0] = kama[0];
            PlotBrushes[0][0] = dir[0] > 0 ? Brushes.MediumSeaGreen : dir[0] < 0 ? Brushes.IndianRed : Brushes.Gray;
            if (TrendLength > 0 && CurrentBar >= TrendLength)
                Values[1][0] = trendSma[0];

            if (CurrentBar < BarsRequiredToTrade || CurrentBar <= Math.Max(TrendLength, ErLength + FilterLength) + 10)
                return;

            int pos = Position.MarketPosition == MarketPosition.Long ? 1
                    : Position.MarketPosition == MarketPosition.Short ? -1 : 0;

            // 1. Trend entries (these also reverse an opposite position)
            if (SetupMode != KaufmanStockSetups.Pullback)
            {
                for (int side = 1; side >= -1; side -= 2)
                {
                    if (!SideAllowed(side) || pos == side || !TrendSetup(side))
                        continue;
                    used[0] = 1;
                    if (Enter(side, side > 0 ? TrendL : TrendS))
                        return;
                }
            }

            // 2. Exits
            if (pos != 0)
            {
                bool isPullback = activeSignal == PullL || activeSignal == PullS;
                if (!isPullback && dir[0] != pos)
                    ExitPosition(pos, "KamaTurn");
                else if (isPullback && pos * (Close[0] - kama[0]) >= 0)
                    ExitPosition(pos, "AtKama");
                else if (isPullback && BarsSinceEntryExecution(0, activeSignal, 0) >= PullbackMaxBars)
                    ExitPosition(pos, "TimeExit");
                return;
            }

            // 3. Pullback entries, only when flat
            if (SetupMode != KaufmanStockSetups.Trend)
            {
                for (int side = 1; side >= -1; side -= 2)
                    if (SideAllowed(side) && PullbackSetup(side) && Enter(side, side > 0 ? PullL : PullS))
                        return;
            }
        }

        private bool SideAllowed(int side)
        {
            return TradeSide == KaufmanStockSide.LongAndShort
                || (side > 0 ? TradeSide == KaufmanStockSide.LongOnly : TradeSide == KaufmanStockSide.ShortOnly);
        }

        // Returns false (no order) when the risk and position limits do not allow one share.
        private bool Enter(int side, string signal)
        {
            double stopDistance = StopAtr * atr[0];
            double pointValue   = Instrument.MasterInstrument.PointValue;
            if (stopDistance <= 0)
                return false;

            double riskShares = AccountSize * RiskPercent / 100.0 / (stopDistance * pointValue);
            double capShares  = AccountSize * MaxPositionPercent / 100.0 / (Close[0] * pointValue);
            int qty = (int)Math.Min(int.MaxValue, Math.Floor(Math.Min(riskShares, capShares)));
            if (qty < 1)
            {
                Print(string.Format("{0} {1}: skipped {2}, limits do not allow one share",
                    Time[0], Instrument.FullName, signal));
                return false;
            }

            double stopPrice = Instrument.MasterInstrument.RoundToTickSize(Close[0] - side * stopDistance);
            SetStopLoss(signal, CalculationMode.Price, stopPrice, false);
            activeSignal = signal;
            if (side > 0) EnterLong(qty, signal);
            else          EnterShort(qty, signal);
            return true;
        }

        private void ExitPosition(int pos, string reason)
        {
            if (pos > 0) ExitLong(reason, activeSignal);
            else         ExitShort(reason, activeSignal);
        }

        // Efficiency Ratio, KAMA and filtered KAMA direction for the current bar.
        // All state lives in Series, so values stay correct if the bar is recalculated.
        private void UpdateCore()
        {
            if (CurrentBar < ErLength)
            {
                er[0]      = 0;
                kama[0]    = Close[0];
                dir[0]     = 0;
                extreme[0] = Close[0];
                used[0]    = 0;
                return;
            }

            double path = 0;
            for (int i = 0; i < ErLength; i++)
                path += Math.Abs(Close[i] - Close[i + 1]);
            er[0] = path > 0 ? Math.Abs(Close[0] - Close[ErLength]) / path : 0;

            double fastSc = 2.0 / (FastLength + 1);
            double slowSc = 2.0 / (SlowLength + 1);
            double sc     = Math.Pow(er[0] * (fastSc - slowSc) + slowSc, 2);
            kama[0]       = kama[1] + sc * (Close[0] - kama[1]);

            double d = dir[1];
            double x = extreme[1];
            if (CurrentBar > ErLength + FilterLength)
            {
                double filter = FilterMult * KamaChangeStdDev();
                if (d == 0)
                {
                    d = Math.Sign(kama[0] - kama[1]);
                    x = kama[0];
                }
                else if (d > 0)
                {
                    x = Math.Max(x, kama[0]);
                    if (x - kama[0] > filter) { d = -1; x = kama[0]; }
                }
                else
                {
                    x = Math.Min(x, kama[0]);
                    if (kama[0] - x > filter) { d = 1; x = kama[0]; }
                }
            }
            dir[0]     = d;
            extreme[0] = x;
            used[0]    = d != dir[1] ? 0 : used[1];
        }

        private double KamaChangeStdDev()
        {
            double sum = 0;
            for (int i = 0; i < FilterLength; i++)
                sum += kama[i] - kama[i + 1];
            double mean = sum / FilterLength;
            double sq   = 0;
            for (int i = 0; i < FilterLength; i++)
            {
                double dev = kama[i] - kama[i + 1] - mean;
                sq += dev * dev;
            }
            return Math.Sqrt(sq / FilterLength);
        }

        // side = 1 or -1: does the long-term trend agree?
        private bool TrendAgrees(int side)
        {
            return TrendLength == 0
                || (side * (Close[0] - trendSma[0]) > 0 && side * (trendSma[0] - trendSma[1]) > 0);
        }

        private bool TrendSetup(int side)
        {
            return used[0] == 0 && dir[0] == side && er[0] >= ErTrend
                && side * (kama[0] - kama[1]) > 0 && side * (Close[0] - kama[0]) > 0
                && TrendAgrees(side);
        }

        private bool PullbackSetup(int side)
        {
            return er[0] < ErNoise && side * (kama[0] - Close[0]) > PullbackAtr * atr[0] && TrendAgrees(side);
        }

        #region Properties
        [NinjaScriptProperty]
        [Display(Name = "Setups", GroupName = "0. Setups", Order = 1)]
        public KaufmanStockSetups SetupMode { get; set; }

        [NinjaScriptProperty]
        [Display(Name = "Direction", GroupName = "0. Setups", Order = 2)]
        public KaufmanStockSide TradeSide { get; set; }

        [NinjaScriptProperty]
        [Range(2, int.MaxValue)]
        [Display(Name = "Efficiency Ratio length", GroupName = "1. KAMA", Order = 1)]
        public int ErLength { get; set; }

        [NinjaScriptProperty]
        [Range(1, int.MaxValue)]
        [Display(Name = "Fast EMA length", GroupName = "1. KAMA", Order = 2)]
        public int FastLength { get; set; }

        [NinjaScriptProperty]
        [Range(2, int.MaxValue)]
        [Display(Name = "Slow EMA length", GroupName = "1. KAMA", Order = 3)]
        public int SlowLength { get; set; }

        [NinjaScriptProperty]
        [Range(2, int.MaxValue)]
        [Display(Name = "Filter lookback", GroupName = "2. Turn filter", Order = 1)]
        public int FilterLength { get; set; }

        [NinjaScriptProperty]
        [Range(0.0, double.MaxValue)]
        [Display(Name = "Filter (x st.dev. of KAMA changes)", GroupName = "2. Turn filter", Order = 2)]
        public double FilterMult { get; set; }

        [NinjaScriptProperty]
        [Range(0.0, 1.0)]
        [Display(Name = "ER at or above = efficient (trend)", GroupName = "3. Regime and trend", Order = 1)]
        public double ErTrend { get; set; }

        [NinjaScriptProperty]
        [Range(0.0, 1.0)]
        [Display(Name = "ER below = noisy (pullback)", GroupName = "3. Regime and trend", Order = 2)]
        public double ErNoise { get; set; }

        [NinjaScriptProperty]
        [Range(0, int.MaxValue)]
        [Display(Name = "Long-term trend length (0 = off)", GroupName = "3. Regime and trend", Order = 3)]
        public int TrendLength { get; set; }

        [NinjaScriptProperty]
        [Range(0.1, double.MaxValue)]
        [Display(Name = "Distance from KAMA (x ATR)", GroupName = "4. Pullback", Order = 1)]
        public double PullbackAtr { get; set; }

        [NinjaScriptProperty]
        [Range(1, int.MaxValue)]
        [Display(Name = "Pullback time exit (bars)", GroupName = "4. Pullback", Order = 2)]
        public int PullbackMaxBars { get; set; }

        [NinjaScriptProperty]
        [Range(1, int.MaxValue)]
        [Display(Name = "ATR length", GroupName = "5. Risk", Order = 1)]
        public int AtrLength { get; set; }

        [NinjaScriptProperty]
        [Range(0.1, double.MaxValue)]
        [Display(Name = "Stop (x ATR)", GroupName = "5. Risk", Order = 2)]
        public double StopAtr { get; set; }

        [NinjaScriptProperty]
        [Range(1.0, double.MaxValue)]
        [Display(Name = "Account size ($)", GroupName = "5. Risk", Order = 3)]
        public double AccountSize { get; set; }

        [NinjaScriptProperty]
        [Range(0.01, 100.0)]
        [Display(Name = "Risk per trade (% of account)", GroupName = "5. Risk", Order = 4)]
        public double RiskPercent { get; set; }

        [NinjaScriptProperty]
        [Range(0.1, 100.0)]
        [Display(Name = "Maximum position value (% of account)", GroupName = "5. Risk", Order = 5)]
        public double MaxPositionPercent { get; set; }
        #endregion
    }
}
