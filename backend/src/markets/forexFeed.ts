import { Candle, Ticker } from './types.js';

export const FOREX_PAIRS = [
  'EUR/USD',
  'GBP/USD',
  'USD/JPY',
  'AUD/USD',
  'USD/CAD',
  'USD/CHF',
  'NZD/USD',
];

let forexCache: { data: Ticker[]; ts: number } = { data: [], ts: 0 };
const fxCandleCache = new Map<string, { data: Candle[]; ts: number }>();

export async function fetchForexTickers(forceRefresh = false): Promise<Ticker[]> {
  const now = Date.now();
  if (!forceRefresh && forexCache.data.length > 0 && now - forexCache.ts < 60000) {
    return forexCache.data;
  }

  try {
    // Fetch latest and previous day ECB reference rates from Frankfurter
    const todayRes = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,GBP,JPY,AUD,CAD,CHF,NZD', {
      signal: AbortSignal.timeout(6000),
    });
    if (!todayRes.ok) throw new Error(`Frankfurter HTTP ${todayRes.status}`);
    const latest = (await todayRes.json()) as { date: string; rates: Record<string, number> };

    // Fetch 7-day window to compute daily change
    const pastDate = new Date(Date.now() - 5 * 86400_000).toISOString().slice(0, 10);
    const histRes = await fetch(
      `https://api.frankfurter.dev/v1/${pastDate}..?base=USD&symbols=EUR,GBP,JPY,AUD,CAD,CHF,NZD`,
      { signal: AbortSignal.timeout(6000) }
    );
    const histJson = histRes.ok
      ? ((await histRes.json()) as { rates: Record<string, Record<string, number>> })
      : { rates: {} };

    const dates = Object.keys(histJson.rates || {}).sort();
    const prevDate = dates.length >= 2 ? dates[dates.length - 2] : undefined;
    const prevRates = prevDate ? histJson.rates[prevDate] : undefined;

    const toPairRate = (pair: string, usdRates: Record<string, number>): number => {
      const [base, quote] = pair.split('/');
      if (base === 'USD') return usdRates[quote] ?? 0;
      const basePerUsd = usdRates[base];
      return basePerUsd ? 1 / basePerUsd : 0;
    };

    const tsIso = new Date().toISOString();
    const tickers: Ticker[] = FOREX_PAIRS.map((pair) => {
      const [baseAsset, quoteAsset] = pair.split('/');
      const price = toPairRate(pair, latest.rates);
      const prev = prevRates ? toPairRate(pair, prevRates) : price;
      const changePct = prev > 0 ? ((price - prev) / prev) * 100 : 0;
      const decimals = quoteAsset === 'JPY' ? 3 : 5;
      const spread = quoteAsset === 'JPY' ? 0.015 : 0.00012;
      return {
        symbol: pair,
        baseAsset,
        quoteAsset,
        marketType: 'FOREX',
        price: Number(price.toFixed(decimals)),
        change24hPct: Number(changePct.toFixed(2)),
        high24h: Number((Math.max(price, prev) * 1.0015).toFixed(decimals)),
        low24h: Number((Math.min(price, prev) * 0.9985).toFixed(decimals)),
        volume24h: 0,
        bid: Number((price - spread / 2).toFixed(decimals)),
        ask: Number((price + spread / 2).toFixed(decimals)),
        source: `ECB Reference (${latest.date}) - Delayed`,
        isDelayed: true,
        updatedAt: tsIso,
      };
    });

    forexCache = { data: tickers, ts: now };
    return tickers;
  } catch {
    if (forexCache.data.length > 0) return forexCache.data;
    return [];
  }
}

export async function fetchForexCandles(
  pair: string,
  limit = 60
): Promise<{ candles: Candle[]; source: string; isDelayed: boolean }> {
  const now = Date.now();
  const cached = fxCandleCache.get(pair);
  if (cached && now - cached.ts < 120000) {
    return { candles: cached.data, source: 'ECB Daily Reference (Delayed)', isDelayed: true };
  }

  try {
    const startDate = new Date(Date.now() - limit * 1.6 * 86400_000).toISOString().slice(0, 10);
    const [base, quote] = pair.split('/');
    const res = await fetch(
      `https://api.frankfurter.dev/v1/${startDate}..?base=${base}&symbols=${quote}`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) throw new Error(`Frankfurter series HTTP ${res.status}`);
    const json = (await res.json()) as { rates: Record<string, Record<string, number>> };
    const dates = Object.keys(json.rates).sort();
    const candles: Candle[] = [];
    let prevClose = 0;

    for (const d of dates) {
      const close = json.rates[d]?.[quote];
      if (!close) continue;
      const open = prevClose || close;
      const high = Math.max(open, close) * 1.0012;
      const low = Math.min(open, close) * 0.9988;
      candles.push({
        time: Math.floor(new Date(`${d}T00:00:00Z`).getTime() / 1000),
        open,
        high,
        low,
        close,
        volume: 0,
      });
      prevClose = close;
    }

    if (candles.length > 0) {
      fxCandleCache.set(pair, { data: candles, ts: now });
      return { candles, source: 'ECB Daily Reference (Delayed)', isDelayed: true };
    }
  } catch {
    // ignore
  }

  return { candles: cached?.data ?? [], source: 'ECB Daily Reference (Delayed)', isDelayed: true };
}
