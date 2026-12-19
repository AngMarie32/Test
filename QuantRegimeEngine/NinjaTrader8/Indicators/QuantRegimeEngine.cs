#region Using declarations
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media;
using System.Xml.Serialization;
using NinjaTrader.Cbi;
using NinjaTrader.Gui;
using NinjaTrader.Gui.Chart;
using NinjaTrader.Gui.SuperDom;
using NinjaTrader.Gui.Tools;
using NinjaTrader.Data;
using NinjaTrader.NinjaScript;
using NinjaTrader.Core.FloatingPoint;
using NinjaTrader.NinjaScript.DrawingTools;
#endregion

// ════════════════════════════════════════════════════════════════════════════
//  QUANT REGIME ENGINE [QRE] — NinjaTrader 8 Indicator
//  Institutional quant techniques combined into one model:
//    1. 2-state Kalman filter (level + slope)      → adaptive fair value
//    2. Variance-ratio Hurst exponent             → regime classification
//    3. Time-series momentum t-stat (TSMOM)       → trend signal
//    4. Ornstein-Uhlenbeck z-score + half-life    → mean-reversion signal
//    5. Volatility targeting                      → exposure sizing
//
//  Public series (for use by other scripts / Market Analyzer):
//    Kalman, UpperBand, LowerBand, Hurst, Regime (1/-1/0), MomZ, ZScore,
//    HalfLife (0 = invalid), VolScalar, Signal (2 TL, 1 MRL, -1 MRS, -2 TS, 0 none)
// ════════════════════════════════════════════════════════════════════════════
namespace NinjaTrader.NinjaScript.Indicators
{
	public class QuantRegimeEngine : Indicator
	{
		// Kalman state committed at the end of the previous bar
		private double cLvl, cSlp, cA, cB, cD;
		// Kalman state for the bar currently being calculated (tick-safe)
		private double wLvl, wSlp, wA, wB, wD;

		private Series<double> r1Series, rkSeries, spreadSeries, dSpreadSeries, spreadLagSeries, hurstRawSeries;
		private Series<double> hurstSeries, regimeSeries, momZSeries, zSeries, halfLifeSeries, volScalarSeries, signalSeries;

		private ATR atr;
		private StdDev sdR1Vr, sdRkVr, sdR1Vol, sdSpread;
		private SMA smaSpread;
		private EMA hurstEma;

		private double barsPerYear;
		private int warmup;
		private Brush trendBgBrush, mrBgBrush;

		protected override void OnStateChange()
		{
			if (State == State.SetDefaults)
			{
				Description					= "Quant Regime Engine: Kalman fair value, variance-ratio Hurst regime, TSMOM, OU mean reversion and volatility targeting.";
				Name						= "QuantRegimeEngine";
				Calculate					= Calculate.OnBarClose;
				IsOverlay					= true;
				DisplayInDataBox			= true;
				DrawOnPricePanel			= true;
				DrawHorizontalGridLines		= true;
				DrawVerticalGridLines		= true;
				PaintPriceMarkers			= true;
				ScaleJustification			= NinjaTrader.Gui.Chart.ScaleJustification.Right;
				IsSuspendedWhileInactive	= true;
				MaximumBarsLookBack			= MaximumBarsLookBack.Infinite;

				// Kalman
				KalmanLevelNoise	= 0.01;
				KalmanSlopeNoise	= 0.0005;
				KalmanMeasNoise		= 1.0;
				AtrPeriod			= 14;
				// Regime
				VrHorizon			= 10;
				VrWindow			= 100;
				HurstSmooth			= 10;
				HurstTrend			= 0.55;
				HurstMeanRevert		= 0.45;
				// Momentum
				MomPeriod			= 60;
				VolPeriod			= 60;
				MomEntry			= 1.0;
				// Mean reversion
				ZPeriod				= 50;
				ZEntry				= 2.0;
				HlPeriod			= 100;
				HlMin				= 2.0;
				HlMax				= 60.0;
				// Vol targeting
				TargetVolPct		= 15.0;
				MaxLeverage			= 2.0;
				SessionHours		= 6.5;
				BarsPerYearOverride	= 25000;
				// Display
				ShowBands			= true;
				ShowRegimeBackground= true;
				ShowSignals			= true;
				ShowDashboard		= true;
				BackgroundOpacity	= 12;

				AddPlot(new Stroke(Brushes.DeepSkyBlue, 2), PlotStyle.Line, "Kalman");
				AddPlot(new Stroke(Brushes.IndianRed, DashStyleHelper.Dash, 1), PlotStyle.Line, "UpperBand");
				AddPlot(new Stroke(Brushes.MediumSeaGreen, DashStyleHelper.Dash, 1), PlotStyle.Line, "LowerBand");
			}
			else if (State == State.DataLoaded)
			{
				r1Series		= new Series<double>(this, MaximumBarsLookBack.Infinite);
				rkSeries		= new Series<double>(this, MaximumBarsLookBack.Infinite);
				spreadSeries	= new Series<double>(this, MaximumBarsLookBack.Infinite);
				dSpreadSeries	= new Series<double>(this, MaximumBarsLookBack.Infinite);
				spreadLagSeries	= new Series<double>(this, MaximumBarsLookBack.Infinite);
				hurstRawSeries	= new Series<double>(this, MaximumBarsLookBack.Infinite);
				hurstSeries		= new Series<double>(this, MaximumBarsLookBack.Infinite);
				regimeSeries	= new Series<double>(this, MaximumBarsLookBack.Infinite);
				momZSeries		= new Series<double>(this, MaximumBarsLookBack.Infinite);
				zSeries			= new Series<double>(this, MaximumBarsLookBack.Infinite);
				halfLifeSeries	= new Series<double>(this, MaximumBarsLookBack.Infinite);
				volScalarSeries	= new Series<double>(this, MaximumBarsLookBack.Infinite);
				signalSeries	= new Series<double>(this, MaximumBarsLookBack.Infinite);

				atr			= ATR(AtrPeriod);
				sdR1Vr		= StdDev(r1Series, VrWindow);
				sdRkVr		= StdDev(rkSeries, VrWindow);
				sdR1Vol		= StdDev(r1Series, VolPeriod);
				sdSpread	= StdDev(spreadSeries, ZPeriod);
				smaSpread	= SMA(spreadSeries, ZPeriod);
				hurstEma	= EMA(hurstRawSeries, HurstSmooth);

				barsPerYear	= ComputeBarsPerYear();
				warmup		= Math.Max(Math.Max(VrWindow + VrHorizon, MomPeriod + VolPeriod), Math.Max(HlPeriod + 2, Math.Max(ZPeriod, AtrPeriod))) + HurstSmooth;

				byte alpha = (byte)Math.Max(0, Math.Min(255, BackgroundOpacity * 255 / 100));
				trendBgBrush = new SolidColorBrush(Color.FromArgb(alpha, 41, 98, 255));
				trendBgBrush.Freeze();
				mrBgBrush = new SolidColorBrush(Color.FromArgb(alpha, 156, 39, 176));
				mrBgBrush.Freeze();
			}
		}

		protected override void OnBarUpdate()
		{
			double atrV = atr[0];
			if (atrV <= 0 || double.IsNaN(atrV))
				atrV = Math.Max(High[0] - Low[0], TickSize);
			double noise = Math.Max(atrV * atrV, 1e-12);

			// ───────────── Bar 0: initialise ─────────────
			if (CurrentBar == 0)
			{
				wLvl = Close[0]; wSlp = 0; wA = KalmanMeasNoise * noise; wB = 0; wD = KalmanSlopeNoise * noise;
				cLvl = wLvl; cSlp = wSlp; cA = wA; cB = wB; cD = wD;
				Kalman[0] = wLvl;
				r1Series[0] = 0; rkSeries[0] = 0; spreadSeries[0] = 0; dSpreadSeries[0] = 0; spreadLagSeries[0] = 0;
				hurstRawSeries[0] = 0.5; hurstSeries[0] = 0.5; regimeSeries[0] = 0; momZSeries[0] = 0;
				zSeries[0] = 0; halfLifeSeries[0] = 0; volScalarSeries[0] = 0; signalSeries[0] = 0;
				return;
			}

			// Commit the previous bar's Kalman state once per bar (makes OnEachTick / OnPriceChange safe)
			if (IsFirstTickOfBar)
			{
				cLvl = wLvl; cSlp = wSlp; cA = wA; cB = wB; cD = wD;
			}

			// ───────────── 1. Kalman filter (level + slope) ─────────────
			double lvlP = cLvl + cSlp;
			double slpP = cSlp;
			double aP = cA + 2.0 * cB + cD + KalmanLevelNoise * noise;
			double bP = cB + cD;
			double dP = cD + KalmanSlopeNoise * noise;
			double innov = Close[0] - lvlP;
			double S = aP + KalmanMeasNoise * noise;
			double k1 = aP / S;
			double k2 = bP / S;
			wLvl = lvlP + k1 * innov;
			wSlp = slpP + k2 * innov;
			wA = (1.0 - k1) * aP;
			wB = (1.0 - k1) * bP;
			wD = dP - k2 * bP;
			Kalman[0] = wLvl;

			// ───────────── Base series ─────────────
			r1Series[0]			= SafeLogRatio(Close[0], Close[1]);
			rkSeries[0]			= CurrentBar >= VrHorizon ? SafeLogRatio(Close[0], Close[VrHorizon]) : 0;
			spreadSeries[0]		= Close[0] - wLvl;
			spreadLagSeries[0]	= spreadSeries[1];
			dSpreadSeries[0]	= spreadSeries[0] - spreadSeries[1];

			// ───────────── 2. Regime: variance ratio → Hurst ─────────────
			double hRaw = 0.5;
			double vr = 0;
			if (CurrentBar > VrWindow + VrHorizon)
			{
				double sd1 = sdR1Vr[0];
				double sdk = sdRkVr[0];
				double v1 = sd1 * sd1;
				double vk = sdk * sdk;
				if (v1 > 0 && vk > 0)
				{
					vr = vk / (VrHorizon * v1);
					hRaw = Clamp(0.5 + Math.Log(vr) / (2.0 * Math.Log(VrHorizon)), 0.0, 1.0);
				}
			}
			hurstRawSeries[0] = hRaw;
			double hurst = hurstEma[0];
			hurstSeries[0] = hurst;
			int regime = hurst > HurstTrend ? 1 : (hurst < HurstMeanRevert ? -1 : 0);
			regimeSeries[0] = regime;

			// ───────────── 3. Time-series momentum t-stat ─────────────
			double sigma = sdR1Vol[0];
			double momZ = 0;
			if (CurrentBar >= MomPeriod && sigma > 0)
				momZ = SafeLogRatio(Close[0], Close[MomPeriod]) / (sigma * Math.Sqrt(MomPeriod));
			momZSeries[0] = momZ;

			// ───────────── 4. OU z-score + half-life ─────────────
			double sMean = smaSpread[0];
			double sSd = sdSpread[0];
			double z = sSd > 0 ? (spreadSeries[0] - sMean) / sSd : 0;
			zSeries[0] = z;

			double halfLife = 0;
			if (CurrentBar > HlPeriod + 2)
			{
				double mx = 0, my = 0;
				for (int i = 0; i < HlPeriod; i++)
				{
					mx += spreadLagSeries[i];
					my += dSpreadSeries[i];
				}
				mx /= HlPeriod;
				my /= HlPeriod;
				double cov = 0, varX = 0;
				for (int i = 0; i < HlPeriod; i++)
				{
					double dx = spreadLagSeries[i] - mx;
					cov += dx * (dSpreadSeries[i] - my);
					varX += dx * dx;
				}
				if (varX > 0)
				{
					double beta = cov / varX;
					if (beta < 0 && beta > -1)
						halfLife = -Math.Log(2.0) / Math.Log(1.0 + beta);
				}
			}
			halfLifeSeries[0] = halfLife;
			bool okHL = halfLife >= HlMin && halfLife <= HlMax;

			// ───────────── 5. Volatility targeting ─────────────
			double annVol = sigma * Math.Sqrt(barsPerYear) * 100.0;
			double volScalar = annVol > 0 ? Math.Min(TargetVolPct / annVol, MaxLeverage) : 0;
			volScalarSeries[0] = volScalar;

			// ───────────── Bands ─────────────
			bool ready = CurrentBar > warmup;
			if (ShowBands && ready)
			{
				UpperBand[0] = wLvl + sMean + ZEntry * sSd;
				LowerBand[0] = wLvl + sMean - ZEntry * sSd;
			}
			else
			{
				UpperBand.Reset();
				LowerBand.Reset();
			}
			PlotBrushes[0][0] = wSlp >= 0 ? Plots[0].Brush : Brushes.OrangeRed;

			// ───────────── Signals ─────────────
			bool trendLong	= ready && regime == 1 && momZ > MomEntry && wSlp > 0 && Close[0] > wLvl;
			bool trendShort	= ready && regime == 1 && momZ < -MomEntry && wSlp < 0 && Close[0] < wLvl;
			bool mrLong		= ready && regime == -1 && okHL && zSeries[1] < -ZEntry && z > zSeries[1];
			bool mrShort	= ready && regime == -1 && okHL && zSeries[1] > ZEntry && z < zSeries[1];

			int signal = trendLong ? 2 : (mrLong ? 1 : (mrShort ? -1 : (trendShort ? -2 : 0)));
			signalSeries[0] = signal;

			// ───────────── Visuals ─────────────
			if (ShowRegimeBackground && ready)
				BackBrush = regime == 1 ? trendBgBrush : (regime == -1 ? mrBgBrush : null);
			else
				BackBrush = null;

			if (ShowSignals)
			{
				string tag = "QRE_Sig_" + CurrentBar;
				bool newSignal = signal != 0 && signal != (int)signalSeries[1];
				if (newSignal || Math.Abs(signal) == 1)
				{
					double off = atrV * 0.6;
					if (signal == 2)
						Draw.ArrowUp(this, tag, false, 0, Low[0] - off, Brushes.Lime);
					else if (signal == -2)
						Draw.ArrowDown(this, tag, false, 0, High[0] + off, Brushes.Red);
					else if (signal == 1)
						Draw.TriangleUp(this, tag, false, 0, Low[0] - off, Brushes.Aqua);
					else if (signal == -1)
						Draw.TriangleDown(this, tag, false, 0, High[0] + off, Brushes.Magenta);
				}
				else
				{
					RemoveDrawObject(tag);
				}
			}

			if (ShowDashboard && (State == State.Realtime || CurrentBar >= Count - 2))
			{
				string regTxt = !ready ? "WARMING UP" : (regime == 1 ? "TREND" : (regime == -1 ? "MEAN-REVERT" : "NEUTRAL"));
				string sigTxt = signal == 2 ? "TREND LONG" : (signal == 1 ? "MR LONG" : (signal == -1 ? "MR SHORT" : (signal == -2 ? "TREND SHORT" : "-")));
				StringBuilder sb = new StringBuilder();
				sb.AppendLine("QUANT REGIME ENGINE");
				sb.AppendLine("Regime:         " + regTxt);
				sb.AppendLine("Hurst (VR):     " + hurst.ToString("0.000") + "  (" + vr.ToString("0.00") + ")");
				sb.AppendLine("Momentum t:     " + momZ.ToString("0.00"));
				sb.AppendLine("Z-score:        " + z.ToString("0.00"));
				sb.AppendLine("OU half-life:   " + (halfLife > 0 ? halfLife.ToString("0.0") + " bars" : "n/a"));
				sb.AppendLine("Kalman slope:   " + (wSlp / atrV).ToString("0.000") + " ATR");
				sb.AppendLine("Realized vol:   " + annVol.ToString("0.0") + "%");
				sb.AppendLine("Vol-target exp: " + (volScalar * 100).ToString("0") + "% of equity");
				sb.Append("Signal:         " + sigTxt);
				Draw.TextFixed(this, "QRE_Dashboard", sb.ToString(), TextPosition.TopRight,
					Brushes.WhiteSmoke, new SimpleFont("Consolas", 11), Brushes.DimGray, Brushes.Black, 70);
			}
		}

		#region Helpers
		private static double SafeLogRatio(double a, double b)
		{
			return (a > 0 && b > 0) ? Math.Log(a / b) : 0.0;
		}

		private static double Clamp(double v, double lo, double hi)
		{
			return v < lo ? lo : (v > hi ? hi : v);
		}

		private double ComputeBarsPerYear()
		{
			int v = Math.Max(1, BarsPeriod.Value);
			switch (BarsPeriod.BarsPeriodType)
			{
				case BarsPeriodType.Second:	return 252.0 * SessionHours * 3600.0 / v;
				case BarsPeriodType.Minute:	return 252.0 * SessionHours * 60.0 / v;
				case BarsPeriodType.Day:	return 252.0 / v;
				case BarsPeriodType.Week:	return 52.0 / v;
				case BarsPeriodType.Month:	return 12.0 / v;
				case BarsPeriodType.Year:	return 1.0 / v;
				default:					return BarsPerYearOverride;
			}
		}
		#endregion

		#region Public series
		[Browsable(false)]
		[XmlIgnore]
		public Series<double> Kalman { get { return Values[0]; } }

		[Browsable(false)]
		[XmlIgnore]
		public Series<double> UpperBand { get { return Values[1]; } }

		[Browsable(false)]
		[XmlIgnore]
		public Series<double> LowerBand { get { return Values[2]; } }

		[Browsable(false)]
		[XmlIgnore]
		public Series<double> Hurst { get { Update(); return hurstSeries; } }

		[Browsable(false)]
		[XmlIgnore]
		public Series<double> Regime { get { Update(); return regimeSeries; } }

		[Browsable(false)]
		[XmlIgnore]
		public Series<double> MomZ { get { Update(); return momZSeries; } }

		[Browsable(false)]
		[XmlIgnore]
		public Series<double> ZScore { get { Update(); return zSeries; } }

		[Browsable(false)]
		[XmlIgnore]
		public Series<double> HalfLife { get { Update(); return halfLifeSeries; } }

		[Browsable(false)]
		[XmlIgnore]
		public Series<double> VolScalar { get { Update(); return volScalarSeries; } }

		[Browsable(false)]
		[XmlIgnore]
		public Series<double> Signal { get { Update(); return signalSeries; } }
		#endregion

		#region Properties
		[NinjaScriptProperty]
		[Range(0.00001, double.MaxValue)]
		[Display(Name = "Level process noise (x ATR²)", Order = 1, GroupName = "1. Kalman Filter")]
		public double KalmanLevelNoise { get; set; }

		[NinjaScriptProperty]
		[Range(0.000001, double.MaxValue)]
		[Display(Name = "Slope process noise (x ATR²)", Order = 2, GroupName = "1. Kalman Filter")]
		public double KalmanSlopeNoise { get; set; }

		[NinjaScriptProperty]
		[Range(0.0001, double.MaxValue)]
		[Display(Name = "Measurement noise (x ATR²)", Order = 3, GroupName = "1. Kalman Filter")]
		public double KalmanMeasNoise { get; set; }

		[NinjaScriptProperty]
		[Range(1, int.MaxValue)]
		[Display(Name = "ATR period", Order = 4, GroupName = "1. Kalman Filter")]
		public int AtrPeriod { get; set; }

		[NinjaScriptProperty]
		[Range(2, int.MaxValue)]
		[Display(Name = "VR horizon k (bars)", Order = 1, GroupName = "2. Regime (Hurst)")]
		public int VrHorizon { get; set; }

		[NinjaScriptProperty]
		[Range(30, int.MaxValue)]
		[Display(Name = "VR estimation window", Order = 2, GroupName = "2. Regime (Hurst)")]
		public int VrWindow { get; set; }

		[NinjaScriptProperty]
		[Range(1, int.MaxValue)]
		[Display(Name = "Hurst smoothing (EMA)", Order = 3, GroupName = "2. Regime (Hurst)")]
		public int HurstSmooth { get; set; }

		[NinjaScriptProperty]
		[Range(0.5, 1.0)]
		[Display(Name = "Trend regime when H >", Order = 4, GroupName = "2. Regime (Hurst)")]
		public double HurstTrend { get; set; }

		[NinjaScriptProperty]
		[Range(0.0, 0.5)]
		[Display(Name = "Mean-revert regime when H <", Order = 5, GroupName = "2. Regime (Hurst)")]
		public double HurstMeanRevert { get; set; }

		[NinjaScriptProperty]
		[Range(2, int.MaxValue)]
		[Display(Name = "Momentum lookback", Order = 1, GroupName = "3. Time-Series Momentum")]
		public int MomPeriod { get; set; }

		[NinjaScriptProperty]
		[Range(5, int.MaxValue)]
		[Display(Name = "Volatility lookback", Order = 2, GroupName = "3. Time-Series Momentum")]
		public int VolPeriod { get; set; }

		[NinjaScriptProperty]
		[Range(0.0, double.MaxValue)]
		[Display(Name = "Entry threshold (t-stat)", Order = 3, GroupName = "3. Time-Series Momentum")]
		public double MomEntry { get; set; }

		[NinjaScriptProperty]
		[Range(10, int.MaxValue)]
		[Display(Name = "Z-score window", Order = 1, GroupName = "4. Mean Reversion (OU)")]
		public int ZPeriod { get; set; }

		[NinjaScriptProperty]
		[Range(0.5, double.MaxValue)]
		[Display(Name = "Entry |z| >", Order = 2, GroupName = "4. Mean Reversion (OU)")]
		public double ZEntry { get; set; }

		[NinjaScriptProperty]
		[Range(20, int.MaxValue)]
		[Display(Name = "Half-life window", Order = 3, GroupName = "4. Mean Reversion (OU)")]
		public int HlPeriod { get; set; }

		[NinjaScriptProperty]
		[Range(0.5, double.MaxValue)]
		[Display(Name = "Min valid half-life", Order = 4, GroupName = "4. Mean Reversion (OU)")]
		public double HlMin { get; set; }

		[NinjaScriptProperty]
		[Range(1.0, double.MaxValue)]
		[Display(Name = "Max valid half-life", Order = 5, GroupName = "4. Mean Reversion (OU)")]
		public double HlMax { get; set; }

		[NinjaScriptProperty]
		[Range(1.0, double.MaxValue)]
		[Display(Name = "Target annual vol %", Order = 1, GroupName = "5. Volatility Targeting")]
		public double TargetVolPct { get; set; }

		[NinjaScriptProperty]
		[Range(0.1, double.MaxValue)]
		[Display(Name = "Max leverage", Order = 2, GroupName = "5. Volatility Targeting")]
		public double MaxLeverage { get; set; }

		[NinjaScriptProperty]
		[Range(1.0, 24.0)]
		[Display(Name = "Session hours/day", Description = "6.5 for US stocks, 23 for CME futures", Order = 3, GroupName = "5. Volatility Targeting")]
		public double SessionHours { get; set; }

		[NinjaScriptProperty]
		[Range(1.0, double.MaxValue)]
		[Display(Name = "Bars/year (tick, range, renko charts)", Order = 4, GroupName = "5. Volatility Targeting")]
		public double BarsPerYearOverride { get; set; }

		[Display(Name = "Show z-score bands", Order = 1, GroupName = "6. Display")]
		public bool ShowBands { get; set; }

		[Display(Name = "Shade regime background", Order = 2, GroupName = "6. Display")]
		public bool ShowRegimeBackground { get; set; }

		[Display(Name = "Show signals", Order = 3, GroupName = "6. Display")]
		public bool ShowSignals { get; set; }

		[Display(Name = "Show dashboard", Order = 4, GroupName = "6. Display")]
		public bool ShowDashboard { get; set; }

		[Range(0, 100)]
		[Display(Name = "Background opacity %", Order = 5, GroupName = "6. Display")]
		public int BackgroundOpacity { get; set; }
		#endregion
	}
}
