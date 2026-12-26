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
#endregion

// Kaufman Efficiency Suite - price panel indicator.
// KAMA coloured by filtered direction, long-term trend average, noisy-regime shading,
// T = trend signal, P = pullback signal. Pair with KaufmanEfficiencyRatio for the ER panel.
namespace NinjaTrader.NinjaScript.Indicators
{
    public class KaufmanEfficiencySuite : Indicator
    {
        private Series<double> er;
        private Series<double> kama;
        private Series<double> dir;      // 1 up, -1 down, 0 undefined
        private Series<double> extreme;  // KAMA extreme since the last turn
        private Series<double> used;     // 1 once this KAMA turn has produced a trend signal
        private SMA trendSma;
        private ATR atr;
        private Series<double> pullState; // side of an active pullback condition
        private Brush noiseBrush;

        protected override void OnStateChange()
        {
            if (State == State.SetDefaults)
            {
                Description   = "KAMA, Efficiency Ratio regime and long-term trend, with trend and pullback signals.";
                Name          = "KaufmanEfficiencySuite";
                Calculate     = Calculate.OnBarClose;
                IsOverlay     = true;
                IsSuspendedWhileInactive = true;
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
                ShowLongs     = true;
                ShowShorts    = true;
                ShadeNoise    = true;
                AlertsOn      = false;
                AddPlot(new Stroke(Brushes.Gray, 2), PlotStyle.Line, "KAMA");
                AddPlot(new Stroke(Brushes.DodgerBlue, 1), PlotStyle.Line, "TrendAverage");
            }
            else if (State == State.Configure)
            {
                noiseBrush = new SolidColorBrush(Color.FromArgb(25, 128, 128, 128));
                noiseBrush.Freeze();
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
                pullState = new Series<double>(this, MaximumBarsLookBack.Infinite);
            }
        }

        protected override void OnBarUpdate()
        {
            UpdateCore();
            pullState[0] = 0;

            Values[0][0] = kama[0];
            PlotBrushes[0][0] = dir[0] > 0 ? Brushes.MediumSeaGreen : dir[0] < 0 ? Brushes.IndianRed : Brushes.Gray;
            if (TrendLength > 0 && CurrentBar >= TrendLength)
                Values[1][0] = trendSma[0];

            if (CurrentBar <= Math.Max(TrendLength, ErLength + FilterLength) + 10)
                return;

            BackBrush = ShadeNoise && er[0] < ErNoise ? noiseBrush : null;

            for (int side = 1; side >= -1; side -= 2)
            {
                if (side > 0 ? !ShowLongs : !ShowShorts)
                    continue;

                if (TrendSetup(side))
                {
                    used[0] = 1;
                    Mark(side, "T");
                }
                if (PullbackSetup(side))
                {
                    pullState[0] = side;
                    if (pullState[1] != side)
                        Mark(side, "P");
                }
            }
        }

        private void Mark(int side, string label)
        {
            Brush  brush = side > 0 ? Brushes.MediumSeaGreen : Brushes.IndianRed;
            double y     = side > 0 ? Low[0] - 0.5 * atr[0] : High[0] + 0.5 * atr[0];
            string tag   = "Kauf" + label + CurrentBar;
            if (label == "T")
            {
                if (side > 0) Draw.ArrowUp(this, tag, true, 0, y, brush);
                else          Draw.ArrowDown(this, tag, true, 0, y, brush);
            }
            else
                Draw.Dot(this, tag, true, 0, y, brush);

            if (AlertsOn && State == State.Realtime)
                Alert(tag, Priority.Medium,
                    (label == "T" ? "Kaufman trend " : "Kaufman pullback ") + (side > 0 ? "LONG" : "SHORT") + " " + Instrument.FullName,
                    NinjaTrader.Core.Globals.InstallDir + @"\sounds\Alert1.wav", 10, Brushes.Black, Brushes.White);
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
        [Display(Name = "ATR length", GroupName = "4. Pullback", Order = 2)]
        public int AtrLength { get; set; }

        [NinjaScriptProperty]
        [Display(Name = "Show long signals", GroupName = "5. Display", Order = 1)]
        public bool ShowLongs { get; set; }

        [NinjaScriptProperty]
        [Display(Name = "Show short signals", GroupName = "5. Display", Order = 2)]
        public bool ShowShorts { get; set; }

        [NinjaScriptProperty]
        [Display(Name = "Shade noisy regime", GroupName = "5. Display", Order = 3)]
        public bool ShadeNoise { get; set; }

        [NinjaScriptProperty]
        [Display(Name = "Alerts on signals", GroupName = "5. Display", Order = 4)]
        public bool AlertsOn { get; set; }

        [Browsable(false)]
        [XmlIgnore]
        public Series<double> Kama { get { return Values[0]; } }

        [Browsable(false)]
        [XmlIgnore]
        public Series<double> TrendAverage { get { return Values[1]; } }
        #endregion
    }
}
