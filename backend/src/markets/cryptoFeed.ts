import { Candle, Ticker } from './types.js';

const CRYPTO_PAIRS = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'ADAUSDT',
  'DOGEUSDT',
  'AVAXUSDT',
  'LINKUSDT',
  'SUIUSDT',
];

const BITGET_GRANULARITY: Record<string, string> = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min',
  '1h': '1h',
  '4h': '4h',
  '1d': '1day',
};

let tickerCache: { data: Ticker[]; ts: number } = { data: [], ts: 0 };
const candleCache = new Map<string, { data: Candle[]; ts: number }>();

export function getSupportedCryptoPairs(): string[] {
  return CRYPTO_PAIRS;
}

export async function fetchCryptoTickers(forceRefresh = false): Promise<Ticker[]> {
  const now = Date.now();
  if (!forceRefresh && tickerCache.data.length > 0 && now - tickerCache.ts < 4000) {
    return tickerCache.data;
  }

  try {
    const res = await fetch('https://api.bitget.com/api/v2/spot/market/tickers', {
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`Bitget HTTP ${res.status}`);
    const json = (await res.json()) as {
      code: string;
      data?: Array<{
        symbol: string;
        open: string;
        high24h: string;
        low24h: string;
        lastPr: string;
        quoteVolume: string;
        bidPr?: string;
        askPr?: string;
        change24h?: string;
      }>;
    };
    if (json.code !== '00000' || !Array.isArray(json.data)) {
      throw new Error('Unexpected Bitget ticker response');
    }

    const pairSet = new Set(CRYPTO_PAIRS);
    const tsIso = new Date().toISOString();
    const mapped: Ticker[] = [];

    for (const item of json.data) {
      if (!pairSet.has(item.symbol)) continue;
      const last = Number(item.lastPr);
      const open = Number(item.open) || last;
      const changePct = item.change24h
        ? Number(item.change24h) * 100
        : open > 0
          ? ((last - open) / open) * 100
          : 0;
      mapped.push({
        symbol: item.symbol,
        baseAsset: item.symbol.replace('USDT', ''),
        quoteAsset: 'USDT',
        marketType: 'CRYPTO',
        price: last,
        change24hPct: Number(changePct.toFixed(2)),
        high24h: Number(item.high24h) || last,
        low24h: Number(item.low24h) || last,
        volume24h: Number(item.quoteVolume) || 0,
        bid: item.bidPr ? Number(item.bidPr) : undefined,
        ask: item.askPr ? Number(item.askPr) : undefined,
        source: 'Bitget Live Spot',
        isDelayed: false,
        updatedAt: tsIso,
      });
    }

    // Sort in canonical CRYPTO_PAIRS order
    mapped.sort((a, b) => CRYPTO_PAIRS.indexOf(a.symbol) - CRYPTO_PAIRS.indexOf(b.symbol));
    if (mapped.length > 0) {
      tickerCache = { data: mapped, ts: now };
      return mapped;
    }
  } catch {
    // Fall through to cached or Kraken fallback
  }

  if (tickerCache.data.length > 0) {
    return tickerCache.data.map((t) => ({ ...t, isDelayed: true, source: 'Bitget Cached (Delayed)' }));
  }

  return [];
}

export async function fetchCryptoCandles(
  symbol: string,
  timeframe = '15m',
  limit = 120
): Promise<{ candles: Candle[]; source: string; isDelayed: boolean }> {
  const key = `${symbol}:${timeframe}`;
  const now = Date.now();
  const cached = candleCache.get(key);
  if (cached && now - cached.ts < 8000) {
    return { candles: cached.data, source: 'Bitget Live Spot', isDelayed: false };
  }

  const granularity = BITGET_GRANULARITY[timeframe] || '15min';
  try {
    const url = `https://api.bitget.com/api/v2/spot/market/candles?symbol=${encodeURIComponent(
      symbol
    )}&granularity=${granularity}&limit=${limit}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`Bitget candles HTTP ${res.status}`);
    const json = (await res.json()) as { code: string; data?: string[][] };
    if (json.code !== '00000' || !Array.isArray(json.data)) {
      throw new Error('Invalid candle payload');
    }

    const candles: Candle[] = json.data
      .map((row) => ({
        time: Math.floor(Number(row[0]) / 1000),
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[6] ?? row[5] ?? 0),
      }))
      .filter((c) => Number.isFinite(c.close) && c.close > 0)
      .sort((a, b) => a.time - b.time);

    if (candles.length > 0) {
      candleCache.set(key, { data: candles, ts: now });
      return { candles, source: 'Bitget Live Spot', isDelayed: false };
    }
  } catch {
    // fallback to cache if available
  }

  if (cached) {
    return { candles: cached.data, source: 'Bitget Cached (Delayed)', isDelayed: true };
  }

  return { candles: [], source: 'Unavailable', isDelayed: true };
}
