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

// Kaufman Efficiency Ratio - lower panel.
// |net change over N bars| / sum of |bar-to-bar changes|. 1 = straight line, 0 = pure noise.
namespace NinjaTrader.NinjaScript.Indicators
{
    public class KaufmanEfficiencyRatio : Indicator
    {
        protected override void OnStateChange()
        {
            if (State == State.SetDefaults)
            {
                Description = "Kaufman Efficiency Ratio: net price change divided by total path travelled.";
                Name        = "KaufmanEfficiencyRatio";
                Calculate   = Calculate.OnBarClose;
                IsOverlay   = false;
                IsSuspendedWhileInactive = true;
                Period      = 10;
                Threshold   = 0.30;
                AddPlot(new Stroke(Brushes.Gray, 3), PlotStyle.Bar, "ER");
                AddPlot(new Stroke(Brushes.Orange, 1), PlotStyle.Line, "ThresholdLine");
            }
        }

        protected override void OnBarUpdate()
        {
            if (CurrentBar < Period)
                return;

            double path = 0;
            for (int i = 0; i < Period; i++)
                path += Math.Abs(Input[i] - Input[i + 1]);

            double net = Input[0] - Input[Period];
            Values[0][0] = path > 0 ? Math.Abs(net) / path : 0;
            Values[1][0] = Threshold;
            PlotBrushes[0][0] = Values[0][0] < Threshold ? Brushes.Gray
                : net >= 0 ? Brushes.MediumSeaGreen : Brushes.IndianRed;
        }

        #region Properties
        [NinjaScriptProperty]
        [Range(2, int.MaxValue)]
        [Display(Name = "Period", GroupName = "Parameters", Order = 1)]
        public int Period { get; set; }

        [NinjaScriptProperty]
        [Range(0.0, 1.0)]
        [Display(Name = "Trend threshold", GroupName = "Parameters", Order = 2)]
        public double Threshold { get; set; }

        [Browsable(false)]
        [XmlIgnore]
        public Series<double> ER { get { return Values[0]; } }
        #endregion
    }
}
