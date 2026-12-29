import { Candle, MarketType, TechnicalIndicators, TradeSignal } from '../markets/types.js';

export function calculateEMA(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const ema: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    ema.push(values[i] * k + ema[i - 1] * (1 - k));
  }
  return ema;
}

export function calculateSMA(values: number[], period: number): number[] {
  const sma: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (i < period - 1) {
      const slice = values.slice(0, i + 1);
      sma.push(slice.reduce((a, b) => a + b, 0) / slice.length);
    } else {
      const slice = values.slice(i - period + 1, i + 1);
      sma.push(slice.reduce((a, b) => a + b, 0) / period);
    }
  }
  return sma;
}

export function calculateRSI(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(2));
}

export function calculateMACD(closes: number[]): { line: number; signal: number; histogram: number } {
  if (closes.length < 26) return { line: 0, signal: 0, histogram: 0 };
  const ema12 = calculateEMA(closes, 12);
  const ema26 = calculateEMA(closes, 26);
  const macdSeries = ema12.map((v, i) => v - ema26[i]);
  const signalSeries = calculateEMA(macdSeries, 9);
  const last = macdSeries.length - 1;
  const line = macdSeries[last];
  const signal = signalSeries[last];
  return {
    line,
    signal,
    histogram: line - signal,
  };
}

export function calculateBollingerBands(closes: number[], period = 20, stdDevMult = 2) {
  const slice = closes.slice(-period);
  const middle = slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
  const variance =
    slice.reduce((sum, val) => sum + Math.pow(val - middle, 2), 0) / Math.max(1, slice.length);
  const stdDev = Math.sqrt(variance);
  const upper = middle + stdDevMult * stdDev;
  const lower = middle - stdDevMult * stdDev;
  const bandwidthPct = middle > 0 ? ((upper - lower) / middle) * 100 : 0;
  return { upper, middle, lower, bandwidthPct };
}

export function calculateATR(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
    trs.push(tr);
  }
  const recent = trs.slice(-period);
  return recent.reduce((a, b) => a + b, 0) / Math.max(1, recent.length);
}

export function analyzeCandles(candles: Candle[]): TechnicalIndicators {
  const closes = candles.map((c) => c.close);
  const lastClose = closes[closes.length - 1] ?? 0;

  const ema9Arr = calculateEMA(closes, 9);
  const ema21Arr = calculateEMA(closes, 21);
  const ema50Arr = calculateEMA(closes, 50);
  const sma20Arr = calculateSMA(closes, 20);

  const ema9 = ema9Arr[ema9Arr.length - 1] ?? lastClose;
  const ema21 = ema21Arr[ema21Arr.length - 1] ?? lastClose;
  const ema50 = ema50Arr[ema50Arr.length - 1] ?? lastClose;
  const sma20 = sma20Arr[sma20Arr.length - 1] ?? lastClose;

  const rsi14 = calculateRSI(closes, 14);
  const macd = calculateMACD(closes);
  const bollinger = calculateBollingerBands(closes, 20, 2);
  const atr14 = calculateATR(candles, 14);
  const atrPct = lastClose > 0 ? (atr14 / lastClose) * 100 : 0;

  const lookback = candles.slice(-30);
  const support = lookback.length > 0 ? Math.min(...lookback.map((c) => c.low)) : lastClose * 0.98;
  const resistance = lookback.length > 0 ? Math.max(...lookback.map((c) => c.high)) : lastClose * 1.02;

  let trend: TechnicalIndicators['trend'] = 'SIDEWAYS';
  if (ema9 > ema21 && lastClose > ema50) trend = 'BULLISH';
  else if (ema9 < ema21 && lastClose < ema50) trend = 'BEARISH';

  const volatility: TechnicalIndicators['volatility'] =
    atrPct >= 2.0 ? 'HIGH' : atrPct >= 0.7 ? 'MODERATE' : 'LOW';

  return {
    rsi14,
    ema9,
    ema21,
    ema50,
    sma20,
    macd,
    bollinger,
    atr14,
    atrPct: Number(atrPct.toFixed(3)),
    support,
    resistance,
    trend,
    volatility,
  };
}

export function generateTradeSignal(
  symbol: string,
  marketType: MarketType,
  candles: Candle[],
  stopLossPct: number,
  takeProfitPct: number
): TradeSignal {
  const ind = analyzeCandles(candles);
  const entryPrice = candles[candles.length - 1]?.close ?? 0;

  let bullScore = 0;
  let bearScore = 0;
  const reasons: string[] = [];

  // 1. EMA Trend Alignment
  if (ind.ema9 > ind.ema21) {
    bullScore += 25;
    reasons.push(`EMA9 (${ind.ema9.toFixed(4)}) above EMA21 (${ind.ema21.toFixed(4)})`);
  } else if (ind.ema9 < ind.ema21) {
    bearScore += 25;
    reasons.push(`EMA9 (${ind.ema9.toFixed(4)}) below EMA21 (${ind.ema21.toFixed(4)})`);
  }

  // 2. RSI Momentum / Mean Reversion
  if (ind.rsi14 <= 35) {
    bullScore += 25;
    reasons.push(`RSI(14) oversold at ${ind.rsi14}`);
  } else if (ind.rsi14 >= 65) {
    bearScore += 25;
    reasons.push(`RSI(14) overbought at ${ind.rsi14}`);
  } else if (ind.rsi14 > 52 && ind.rsi14 < 65) {
    bullScore += 12;
    reasons.push(`RSI(14) bullish momentum at ${ind.rsi14}`);
  } else if (ind.rsi14 < 48 && ind.rsi14 > 35) {
    bearScore += 12;
    reasons.push(`RSI(14) bearish momentum at ${ind.rsi14}`);
  }

  // 3. MACD Histogram
  if (ind.macd.histogram > 0 && ind.macd.line > ind.macd.signal) {
    bullScore += 22;
    reasons.push('MACD bullish crossover with positive histogram');
  } else if (ind.macd.histogram < 0 && ind.macd.line < ind.macd.signal) {
    bearScore += 22;
    reasons.push('MACD bearish crossover with negative histogram');
  }

  // 4. Bollinger Band positioning
  if (entryPrice <= ind.bollinger.lower * 1.003) {
    bullScore += 18;
    reasons.push('Price testing lower Bollinger Band support');
  } else if (entryPrice >= ind.bollinger.upper * 0.997) {
    bearScore += 18;
    reasons.push('Price testing upper Bollinger Band resistance');
  }

  // 5. Macro EMA50 filter
  if (entryPrice > ind.ema50) {
    bullScore += 10;
  } else if (entryPrice < ind.ema50) {
    bearScore += 10;
  }

  let direction: TradeSignal['direction'] = 'HOLD';
  let confidence = 45;

  if (bullScore >= 55 && bullScore - bearScore >= 18) {
    direction = 'BUY';
    confidence = Math.min(95, bullScore);
  } else if (bearScore >= 55 && bearScore - bullScore >= 18) {
    direction = 'SELL';
    confidence = Math.min(95, bearScore);
  } else {
    confidence = Math.max(bullScore, bearScore);
  }

  const slDist = Math.max(entryPrice * (stopLossPct / 100), ind.atr14 * 1.5);
  const tpDist = Math.max(entryPrice * (takeProfitPct / 100), slDist * 2.0);

  const stopLoss =
    direction === 'SELL' ? entryPrice + slDist : entryPrice - slDist;
  const takeProfit =
    direction === 'SELL' ? entryPrice - tpDist : entryPrice + tpDist;

  const riskReward = slDist > 0 ? Number((tpDist / slDist).toFixed(2)) : 2.0;

  return {
    symbol,
    marketType,
    direction,
    confidence,
    entryPrice,
    stopLoss,
    takeProfit,
    riskReward,
    indicators: ind,
    reasoning: `${ind.trend} regime (${ind.volatility} volatility, ATR ${ind.atrPct}%). ${reasons.join('; ')}.`,
  };
}
