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
using NinjaTrader.NinjaScript.Indicators;
using NinjaTrader.NinjaScript.DrawingTools;
#endregion

// ════════════════════════════════════════════════════════════════════════════
//  QUANT REGIME ENGINE [QRE] — NinjaTrader 8 Strategy (self-contained)
//    • Kalman filter fair value (level + slope)
//    • Variance-ratio Hurst regime filter
//    • TREND regime       → time-series momentum entries,
//                           exit on Kalman cross / momentum flip / ATR chandelier stop
//    • MEAN-REVERT regime → OU z-score entries,
//                           exit at mean / half-life time stop / ATR hard stop
//    • Sizing modes: 0 = Fixed, 1 = Risk %, 2 = Vol Target, 3 = Min(Risk, VolTarget)
//  Designed for Calculate.OnBarClose.
// ════════════════════════════════════════════════════════════════════════════
namespace NinjaTrader.NinjaScript.Strategies
{
	public class QuantRegimeEngineStrategy : Strategy
	{
		private const string LongSig  = "QRE_L";
		private const string ShortSig = "QRE_S";

		// Kalman state
		private double cLvl, cSlp, cA, cB, cD;
		private double wLvl, wSlp, wA, wB, wD;

		private Series<double> r1Series, rkSeries, spreadSeries, dSpreadSeries, spreadLagSeries, hurstRawSeries, zSeries;

		private ATR atr;
		private StdDev sdR1Vr, sdRkVr, sdR1Vol, sdSpread;
		private SMA smaSpread;
		private EMA hurstEma;

		private double barsPerYear;
		private int warmup;
		private Brush trendBgBrush, mrBgBrush;

		// Trade state
		private int tradeMode;        // 1 = trend, -1 = mean reversion, 0 = flat
		private double stopPrice;
		private int timeStopBars;

		protected override void OnStateChange()
		{
			if (State == State.SetDefaults)
			{
				Description									= "Quant Regime Engine strategy: regime-switching between time-series momentum and OU mean reversion, with Kalman fair value and volatility-targeted sizing.";
				Name										= "QuantRegimeEngineStrategy";
				Calculate									= Calculate.OnBarClose;
				EntriesPerDirection							= 1;
				EntryHandling								= EntryHandling.AllEntries;
				IsExitOnSessionCloseStrategy				= false;
				ExitOnSessionCloseSeconds					= 30;
				IsFillLimitOnTouch							= false;
				MaximumBarsLookBack							= MaximumBarsLookBack.Infinite;
				OrderFillResolution							= OrderFillResolution.Standard;
				Slippage									= 1;
				StartBehavior								= StartBehavior.WaitUntilFlat;
				TimeInForce									= TimeInForce.Gtc;
				TraceOrders									= false;
				RealtimeErrorHandling						= RealtimeErrorHandling.StopCancelClose;
				StopTargetHandling							= StopTargetHandling.PerEntryExecution;
				BarsRequiredToTrade							= 20;
				IsInstantiatedOnEachOptimizationIteration	= true;
				IsOverlay									= true;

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
				ZExit				= 0.0;
				HlPeriod			= 100;
				HlMin				= 2.0;
				HlMax				= 60.0;
				// Vol targeting
				TargetVolPct		= 15.0;
				MaxLeverage			= 2.0;
				SessionHours		= 6.5;
				BarsPerYearOverride	= 25000;
				// Execution & risk
				AllowLongs			= true;
				AllowShorts			= true;
				TradeTrendRegime	= true;
				TradeMeanRevertRegime = true;
				SizingMode			= 3;
				FixedQuantity		= 1;
				AccountSize			= 100000;
				RiskPercent			= 1.0;
				MaxQuantity			= 10000;
				TrendStopAtr		= 2.5;
				TrendTrailAtr		= 3.0;
				MrStopAtr			= 2.0;
				HalfLifeTimeMult	= 3.0;
				MrMaxHoldBars		= 100;
				UseTimeFilter		= false;
				TradeStartTime		= 93500;
				TradeEndTime		= 155000;
				// Display
				ShowRegimeBackground= true;
				BackgroundOpacity	= 12;

				AddPlot(new Stroke(Brushes.DeepSkyBlue, 2), PlotStyle.Line, "Kalman");
				AddPlot(new Stroke(Brushes.IndianRed, DashStyleHelper.Dash, 1), PlotStyle.Line, "UpperBand");
				AddPlot(new Stroke(Brushes.MediumSeaGreen, DashStyleHelper.Dash, 1), PlotStyle.Line, "LowerBand");
				AddPlot(new Stroke(Brushes.Orange, 1), PlotStyle.Hash, "ActiveStop");
			}
			else if (State == State.DataLoaded)
			{
				r1Series		= new Series<double>(this, MaximumBarsLookBack.Infinite);
				rkSeries		= new Series<double>(this, MaximumBarsLookBack.Infinite);
				spreadSeries	= new Series<double>(this, MaximumBarsLookBack.Infinite);
				dSpreadSeries	= new Series<double>(this, MaximumBarsLookBack.Infinite);
				spreadLagSeries	= new Series<double>(this, MaximumBarsLookBack.Infinite);
				hurstRawSeries	= new Series<double>(this, MaximumBarsLookBack.Infinite);
				zSeries			= new Series<double>(this, MaximumBarsLookBack.Infinite);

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

				tradeMode = 0;
				stopPrice = 0;
				timeStopBars = 0;
			}
		}

		protected override void OnBarUpdate()
		{
			if (BarsInProgress != 0)
				return;

			double atrV = atr[0];
			if (atrV <= 0 || double.IsNaN(atrV))
				atrV = Math.Max(High[0] - Low[0], TickSize);
			double noise = Math.Max(atrV * atrV, 1e-12);

			// ───────────── Bar 0: initialise ─────────────
			if (CurrentBar == 0)
			{
				wLvl = Close[0]; wSlp = 0; wA = KalmanMeasNoise * noise; wB = 0; wD = KalmanSlopeNoise * noise;
				cLvl = wLvl; cSlp = wSlp; cA = wA; cB = wB; cD = wD;
				Values[0][0] = wLvl;
				r1Series[0] = 0; rkSeries[0] = 0; spreadSeries[0] = 0; dSpreadSeries[0] = 0; spreadLagSeries[0] = 0;
				hurstRawSeries[0] = 0.5; zSeries[0] = 0;
				return;
			}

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
			Values[0][0] = wLvl;

			// ───────────── Base series ─────────────
			r1Series[0]			= SafeLogRatio(Close[0], Close[1]);
			rkSeries[0]			= CurrentBar >= VrHorizon ? SafeLogRatio(Close[0], Close[VrHorizon]) : 0;
			spreadSeries[0]		= Close[0] - wLvl;
			spreadLagSeries[0]	= spreadSeries[1];
			dSpreadSeries[0]	= spreadSeries[0] - spreadSeries[1];

			// ───────────── 2. Regime: variance ratio → Hurst ─────────────
			double hRaw = 0.5;
			if (CurrentBar > VrWindow + VrHorizon)
			{
				double sd1 = sdR1Vr[0];
				double sdk = sdRkVr[0];
				double v1 = sd1 * sd1;
				double vk = sdk * sdk;
				if (v1 > 0 && vk > 0)
				{
					double vr = vk / (VrHorizon * v1);
					hRaw = Clamp(0.5 + Math.Log(vr) / (2.0 * Math.Log(VrHorizon)), 0.0, 1.0);
				}
			}
			hurstRawSeries[0] = hRaw;
			double hurst = hurstEma[0];
			int regime = hurst > HurstTrend ? 1 : (hurst < HurstMeanRevert ? -1 : 0);

			// ───────────── 3. Time-series momentum t-stat ─────────────
			double sigma = sdR1Vol[0];
			double momZ = 0;
			if (CurrentBar >= MomPeriod && sigma > 0)
				momZ = SafeLogRatio(Close[0], Close[MomPeriod]) / (sigma * Math.Sqrt(MomPeriod));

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
			bool okHL = halfLife >= HlMin && halfLife <= HlMax;

			// ───────────── 5. Volatility targeting ─────────────
			double annVol = sigma * Math.Sqrt(barsPerYear) * 100.0;
			double volScalar = annVol > 0 ? Math.Min(TargetVolPct / annVol, MaxLeverage) : 0;

			// ───────────── Plots / visuals ─────────────
			bool ready = CurrentBar > Math.Max(warmup, BarsRequiredToTrade);
			if (ready)
			{
				Values[1][0] = wLvl + sMean + ZEntry * sSd;
				Values[2][0] = wLvl + sMean - ZEntry * sSd;
			}
			PlotBrushes[0][0] = wSlp >= 0 ? Plots[0].Brush : Brushes.OrangeRed;

			if (ShowRegimeBackground && ready)
				BackBrush = regime == 1 ? trendBgBrush : (regime == -1 ? mrBgBrush : null);

			if (!ready)
				return;

			// ───────────── Signals ─────────────
			bool trendLong	= TradeTrendRegime && regime == 1 && momZ > MomEntry && wSlp > 0 && Close[0] > wLvl;
			bool trendShort	= TradeTrendRegime && regime == 1 && momZ < -MomEntry && wSlp < 0 && Close[0] < wLvl;
			bool mrLong		= TradeMeanRevertRegime && regime == -1 && okHL && zSeries[1] < -ZEntry && z > zSeries[1];
			bool mrShort	= TradeMeanRevertRegime && regime == -1 && okHL && zSeries[1] > ZEntry && z < zSeries[1];

			// ───────────── Exit management ─────────────
			if (Position.MarketPosition == MarketPosition.Flat)
			{
				tradeMode = 0;
			}
			else if (Position.MarketPosition == MarketPosition.Long)
			{
				if (tradeMode == 1)
				{
					stopPrice = Math.Max(stopPrice, Close[0] - TrendTrailAtr * atrV);
					SetStopLoss(LongSig, CalculationMode.Price, stopPrice, false);
					if (Close[0] < wLvl || momZ < 0)
						ExitLong("Trend Exit", LongSig);
				}
				else
				{
					if (z >= ZExit)
						ExitLong("MR Target", LongSig);
					else if (timeStopBars > 0 && BarsSinceEntryExecution(LongSig) >= timeStopBars)
						ExitLong("MR Time Stop", LongSig);
				}
				Values[3][0] = stopPrice;
			}
			else if (Position.MarketPosition == MarketPosition.Short)
			{
				if (tradeMode == 1)
				{
					stopPrice = Math.Min(stopPrice, Close[0] + TrendTrailAtr * atrV);
					SetStopLoss(ShortSig, CalculationMode.Price, stopPrice, false);
					if (Close[0] > wLvl || momZ > 0)
						ExitShort("Trend Exit", ShortSig);
				}
				else
				{
					if (z <= -ZExit)
						ExitShort("MR Target", ShortSig);
					else if (timeStopBars > 0 && BarsSinceEntryExecution(ShortSig) >= timeStopBars)
						ExitShort("MR Time Stop", ShortSig);
				}
				Values[3][0] = stopPrice;
			}

			// ───────────── Entries ─────────────
			if (Position.MarketPosition != MarketPosition.Flat)
				return;
			if (UseTimeFilter)
			{
				int t = ToTime(Time[0]);
				if (t < TradeStartTime || t > TradeEndTime)
					return;
			}

			if (AllowLongs && (trendLong || mrLong))
			{
				int mode = trendLong ? 1 : -1;
				double stopDist = (mode == 1 ? TrendStopAtr : MrStopAtr) * atrV;
				int qty = CalcQuantity(stopDist, volScalar);
				if (qty > 0)
				{
					tradeMode = mode;
					stopPrice = Close[0] - stopDist;
					timeStopBars = mode == -1 ? Math.Min((int)Math.Ceiling(HalfLifeTimeMult * halfLife), MrMaxHoldBars) : 0;
					SetStopLoss(LongSig, CalculationMode.Price, stopPrice, false);
					EnterLong(qty, LongSig);
				}
			}
			else if (AllowShorts && (trendShort || mrShort))
			{
				int mode = trendShort ? 1 : -1;
				double stopDist = (mode == 1 ? TrendStopAtr : MrStopAtr) * atrV;
				int qty = CalcQuantity(stopDist, volScalar);
				if (qty > 0)
				{
					tradeMode = mode;
					stopPrice = Close[0] + stopDist;
					timeStopBars = mode == -1 ? Math.Min((int)Math.Ceiling(HalfLifeTimeMult * halfLife), MrMaxHoldBars) : 0;
					SetStopLoss(ShortSig, CalculationMode.Price, stopPrice, false);
					EnterShort(qty, ShortSig);
				}
			}
		}

		#region Helpers
		private int CalcQuantity(double stopDist, double volScalar)
		{
			if (SizingMode == 0)
				return Math.Min(FixedQuantity, MaxQuantity);

			double pointValue = Instrument.MasterInstrument.PointValue;
			if (pointValue <= 0)
				pointValue = 1;
			double equity = AccountSize + SystemPerformance.AllTrades.TradesPerformance.Currency.CumProfit;
			if (equity <= 0)
				return 0;

			double riskQty = stopDist > 0 ? equity * RiskPercent / 100.0 / (stopDist * pointValue) : 0;
			double volQty = Close[0] > 0 ? equity * volScalar / (Close[0] * pointValue) : 0;

			double q;
			switch (SizingMode)
			{
				case 1:  q = riskQty; break;
				case 2:  q = volQty; break;
				default: q = Math.Min(riskQty, volQty); break;
			}
			return (int)Math.Max(0, Math.Min(MaxQuantity, Math.Floor(q)));
		}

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

		#region Properties
		// 1. Kalman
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

		// 2. Regime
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

		// 3. Momentum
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

		// 4. Mean reversion
		[NinjaScriptProperty]
		[Range(10, int.MaxValue)]
		[Display(Name = "Z-score window", Order = 1, GroupName = "4. Mean Reversion (OU)")]
		public int ZPeriod { get; set; }

		[NinjaScriptProperty]
		[Range(0.5, double.MaxValue)]
		[Display(Name = "Entry |z| >", Order = 2, GroupName = "4. Mean Reversion (OU)")]
		public double ZEntry { get; set; }

		[NinjaScriptProperty]
		[Range(-5.0, 5.0)]
		[Display(Name = "Exit when z crosses", Description = "0 = exit at the mean", Order = 3, GroupName = "4. Mean Reversion (OU)")]
		public double ZExit { get; set; }

		[NinjaScriptProperty]
		[Range(20, int.MaxValue)]
		[Display(Name = "Half-life window", Order = 4, GroupName = "4. Mean Reversion (OU)")]
		public int HlPeriod { get; set; }

		[NinjaScriptProperty]
		[Range(0.5, double.MaxValue)]
		[Display(Name = "Min valid half-life", Order = 5, GroupName = "4. Mean Reversion (OU)")]
		public double HlMin { get; set; }

		[NinjaScriptProperty]
		[Range(1.0, double.MaxValue)]
		[Display(Name = "Max valid half-life", Order = 6, GroupName = "4. Mean Reversion (OU)")]
		public double HlMax { get; set; }

		// 5. Vol targeting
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

		// 6. Execution & risk
		[NinjaScriptProperty]
		[Display(Name = "Allow longs", Order = 1, GroupName = "6. Execution & Risk")]
		public bool AllowLongs { get; set; }

		[NinjaScriptProperty]
		[Display(Name = "Allow shorts", Order = 2, GroupName = "6. Execution & Risk")]
		public bool AllowShorts { get; set; }

		[NinjaScriptProperty]
		[Display(Name = "Trade TREND regime", Order = 3, GroupName = "6. Execution & Risk")]
		public bool TradeTrendRegime { get; set; }

		[NinjaScriptProperty]
		[Display(Name = "Trade MEAN-REVERT regime", Order = 4, GroupName = "6. Execution & Risk")]
		public bool TradeMeanRevertRegime { get; set; }

		[NinjaScriptProperty]
		[Range(0, 3)]
		[Display(Name = "Sizing mode", Description = "0 = Fixed, 1 = Risk %, 2 = Vol Target, 3 = Min(Risk, VolTarget)", Order = 5, GroupName = "6. Execution & Risk")]
		public int SizingMode { get; set; }

		[NinjaScriptProperty]
		[Range(1, int.MaxValue)]
		[Display(Name = "Fixed quantity", Order = 6, GroupName = "6. Execution & Risk")]
		public int FixedQuantity { get; set; }

		[NinjaScriptProperty]
		[Range(1.0, double.MaxValue)]
		[Display(Name = "Account size ($)", Description = "Starting equity used for sizing (closed P&L is added)", Order = 7, GroupName = "6. Execution & Risk")]
		public double AccountSize { get; set; }

		[NinjaScriptProperty]
		[Range(0.01, 10.0)]
		[Display(Name = "Risk per trade %", Order = 8, GroupName = "6. Execution & Risk")]
		public double RiskPercent { get; set; }

		[NinjaScriptProperty]
		[Range(1, int.MaxValue)]
		[Display(Name = "Max quantity", Order = 9, GroupName = "6. Execution & Risk")]
		public int MaxQuantity { get; set; }

		[NinjaScriptProperty]
		[Range(0.1, double.MaxValue)]
		[Display(Name = "Trend initial stop (x ATR)", Order = 10, GroupName = "6. Execution & Risk")]
		public double TrendStopAtr { get; set; }

		[NinjaScriptProperty]
		[Range(0.1, double.MaxValue)]
		[Display(Name = "Trend chandelier trail (x ATR)", Order = 11, GroupName = "6. Execution & Risk")]
		public double TrendTrailAtr { get; set; }

		[NinjaScriptProperty]
		[Range(0.1, double.MaxValue)]
		[Display(Name = "MR hard stop (x ATR)", Order = 12, GroupName = "6. Execution & Risk")]
		public double MrStopAtr { get; set; }

		[NinjaScriptProperty]
		[Range(0.5, double.MaxValue)]
		[Display(Name = "MR time stop (x half-life)", Order = 13, GroupName = "6. Execution & Risk")]
		public double HalfLifeTimeMult { get; set; }

		[NinjaScriptProperty]
		[Range(1, int.MaxValue)]
		[Display(Name = "MR max holding bars", Order = 14, GroupName = "6. Execution & Risk")]
		public int MrMaxHoldBars { get; set; }

		[NinjaScriptProperty]
		[Display(Name = "Use entry time filter", Order = 15, GroupName = "6. Execution & Risk")]
		public bool UseTimeFilter { get; set; }

		[NinjaScriptProperty]
		[Range(0, 235959)]
		[Display(Name = "Entry start time (HHmmss)", Order = 16, GroupName = "6. Execution & Risk")]
		public int TradeStartTime { get; set; }

		[NinjaScriptProperty]
		[Range(0, 235959)]
		[Display(Name = "Entry end time (HHmmss)", Order = 17, GroupName = "6. Execution & Risk")]
		public int TradeEndTime { get; set; }

		// 7. Display
		[Display(Name = "Shade regime background", Order = 1, GroupName = "7. Display")]
		public bool ShowRegimeBackground { get; set; }

		[Range(0, 100)]
		[Display(Name = "Background opacity %", Order = 2, GroupName = "7. Display")]
		public int BackgroundOpacity { get; set; }
		#endregion
	}
}
