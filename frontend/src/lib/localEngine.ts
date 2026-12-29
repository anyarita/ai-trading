import {
  BotStatus,
  Candle,
  ConnectionItem,
  MarketType,
  MemeCoinToken,
  Order,
  Position,
  Strategy,
  TechnicalIndicators,
  Ticker,
  TradeSignal,
  TradingMode,
} from '../types/trading';

const STORAGE_KEY = 'ai_trading_local_state_v1';

interface LocalState {
  bot: {
    id: number;
    status: BotStatus;
    mode: TradingMode;
    active_strategy_id: string;
    emergency_policy: 'CLOSE_ALL' | 'HOLD_WITH_SL' | 'CANCEL_ORDERS_ONLY';
    started_at: string | null;
    updated_at: string;
  };
  paper: {
    initial_balance: number;
    available_balance: number;
    currency: string;
  };
  strategies: Strategy[];
  positions: Position[];
  orders: Order[];
  history: Array<Record<string, unknown>>;
  signals: Array<Record<string, unknown>>;
  logs: Array<Record<string, unknown>>;
  connections: ConnectionItem[];
  settings: Record<string, string>;
}

function defaultState(): LocalState {
  const now = new Date().toISOString();
  return {
    bot: {
      id: 1,
      status: 'STOPPED',
      mode: 'PAPER',
      active_strategy_id: 'strat-momentum-day',
      emergency_policy: 'HOLD_WITH_SL',
      started_at: null,
      updated_at: now,
    },
    paper: {
      initial_balance: 100000,
      available_balance: 100000,
      currency: 'USDT',
    },
    strategies: [
      {
        id: 'strat-momentum-day',
        name: 'Institutional Momentum Day Trader',
        description:
          'Combines EMA 9/21 crossover, RSI momentum confirmation, MACD histogram expansion, and ATR-normalized stop-losses on liquid crypto majors.',
        market_type: 'CRYPTO',
        trading_style: 'DAY_TRADING',
        risk_profile: 'MODERATE',
        pairs: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'],
        max_daily_trades: 12,
        max_daily_loss_pct: 3.0,
        max_position_size_usd: 5000,
        stop_loss_pct: 1.5,
        take_profit_pct: 3.2,
        min_risk_reward: 2.0,
        max_open_positions: 4,
        trading_hours: '24/7',
        timeframe: '15m',
        is_active: true,
        is_template: true,
      },
      {
        id: 'strat-scalp-vwap',
        name: 'High-Frequency Mean Reversion Scalper',
        description:
          'Targets Bollinger Band extremes and RSI oversold/overbought divergences on 5m timeframes with tight stops.',
        market_type: 'CRYPTO',
        trading_style: 'SCALPING',
        risk_profile: 'AGGRESSIVE',
        pairs: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT'],
        max_daily_trades: 25,
        max_daily_loss_pct: 4.0,
        max_position_size_usd: 3000,
        stop_loss_pct: 0.8,
        take_profit_pct: 1.6,
        min_risk_reward: 1.8,
        max_open_positions: 5,
        trading_hours: '24/7',
        timeframe: '5m',
        is_active: false,
        is_template: true,
      },
      {
        id: 'strat-swing-macro',
        name: 'Macro Swing Trend Follower',
        description:
          'Captures multi-day directional trends using EMA structure, support/resistance breakouts, and conservative sizing.',
        market_type: 'CRYPTO',
        trading_style: 'SWING_TRADING',
        risk_profile: 'CONSERVATIVE',
        pairs: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
        max_daily_trades: 5,
        max_daily_loss_pct: 2.0,
        max_position_size_usd: 8000,
        stop_loss_pct: 2.5,
        take_profit_pct: 6.0,
        min_risk_reward: 2.2,
        max_open_positions: 3,
        trading_hours: '24/7',
        timeframe: '1h',
        is_active: false,
        is_template: true,
      },
      {
        id: 'strat-forex-london',
        name: 'London/NY Session FX Breakout',
        description: 'Analyses major Forex pairs for trend continuation and mean-reversion setups.',
        market_type: 'FOREX',
        trading_style: 'DAY_TRADING',
        risk_profile: 'CONSERVATIVE',
        pairs: ['EUR/USD', 'GBP/USD', 'USD/JPY', 'AUD/USD'],
        max_daily_trades: 8,
        max_daily_loss_pct: 2.0,
        max_position_size_usd: 4000,
        stop_loss_pct: 0.6,
        take_profit_pct: 1.5,
        min_risk_reward: 2.2,
        max_open_positions: 3,
        trading_hours: '07:00-20:00 UTC',
        timeframe: '1h',
        is_active: false,
        is_template: true,
      },
    ],
    positions: [],
    orders: [],
    history: [],
    signals: [],
    logs: [
      {
        id: 'log-init',
        level: 'INFO',
        category: 'ENGINE',
        message: 'AI TRADING initialized in browser-autonomous Paper mode with live market feeds.',
        created_at: now,
      },
    ],
    connections: [],
    settings: {
      global_max_daily_loss_usd: '3000',
      global_max_open_positions: '8',
      global_max_position_usd: '10000',
      enforce_stop_loss: 'true',
      paper_fee_bps: '10',
    },
  };
}

function loadState(): LocalState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return JSON.parse(raw) as LocalState;
  } catch {
    return defaultState();
  }
}

function saveState(s: LocalState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // ignore storage quota errors
  }
}

function addLog(s: LocalState, level: string, category: string, message: string): void {
  s.logs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    level,
    category,
    message,
    created_at: new Date().toISOString(),
  });
  s.logs = s.logs.slice(0, 100);
}

const CRYPTO_PAIRS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT', 'DOGEUSDT', 'AVAXUSDT'];
const FOREX_PAIRS = ['EUR/USD', 'GBP/USD', 'USD/JPY', 'AUD/USD', 'USD/CAD', 'USD/CHF', 'NZD/USD'];
const BITGET_GRANULARITY: Record<string, string> = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min',
  '1h': '1h',
  '4h': '4h',
  '1d': '1day',
};

async function fetchLiveCryptoTickers(): Promise<Ticker[]> {
  try {
    const res = await fetch('https://api.bitget.com/api/v2/spot/market/tickers');
    const json = (await res.json()) as {
      code: string;
      data?: Array<{
        symbol: string;
        open: string;
        high24h: string;
        low24h: string;
        lastPr: string;
        quoteVolume: string;
        change24h?: string;
      }>;
    };
    if (json.code !== '00000' || !json.data) return [];
    const set = new Set(CRYPTO_PAIRS);
    const ts = new Date().toISOString();
    return json.data
      .filter((i) => set.has(i.symbol))
      .map((i) => {
        const price = Number(i.lastPr);
        const open = Number(i.open) || price;
        const pct = i.change24h ? Number(i.change24h) * 100 : ((price - open) / open) * 100;
        return {
          symbol: i.symbol,
          baseAsset: i.symbol.replace('USDT', ''),
          quoteAsset: 'USDT',
          marketType: 'CRYPTO' as MarketType,
          price,
          change24hPct: Number(pct.toFixed(2)),
          high24h: Number(i.high24h) || price,
          low24h: Number(i.low24h) || price,
          volume24h: Number(i.quoteVolume) || 0,
          source: 'Bitget Live Spot',
          isDelayed: false,
          updatedAt: ts,
        };
      })
      .sort((a, b) => CRYPTO_PAIRS.indexOf(a.symbol) - CRYPTO_PAIRS.indexOf(b.symbol));
  } catch {
    return [];
  }
}

async function fetchLiveForexTickers(): Promise<Ticker[]> {
  try {
    const res = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,GBP,JPY,AUD,CAD,CHF,NZD');
    const latest = (await res.json()) as { date: string; rates: Record<string, number> };
    const ts = new Date().toISOString();
    return FOREX_PAIRS.map((pair) => {
      const [base, quote] = pair.split('/');
      const price = base === 'USD' ? latest.rates[quote] || 0 : latest.rates[base] ? 1 / latest.rates[base] : 0;
      const dec = quote === 'JPY' ? 3 : 5;
      return {
        symbol: pair,
        baseAsset: base,
        quoteAsset: quote,
        marketType: 'FOREX' as MarketType,
        price: Number(price.toFixed(dec)),
        change24hPct: 0,
        high24h: Number((price * 1.0015).toFixed(dec)),
        low24h: Number((price * 0.9985).toFixed(dec)),
        volume24h: 0,
        source: `ECB Reference (${latest.date}) - Delayed`,
        isDelayed: true,
        updatedAt: ts,
      };
    });
  } catch {
    return [];
  }
}

async function fetchLiveCandles(symbol: string, marketType: string, timeframe: string): Promise<{ candles: Candle[]; source: string; isDelayed: boolean }> {
  if (marketType === 'FOREX') {
    const [base, quote] = symbol.split('/');
    const start = new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10);
    const res = await fetch(`https://api.frankfurter.dev/v1/${start}..?base=${base}&symbols=${quote}`);
    const json = (await res.json()) as { rates: Record<string, Record<string, number>> };
    let prev = 0;
    const candles: Candle[] = Object.keys(json.rates || {})
      .sort()
      .map((d) => {
        const close = json.rates[d]?.[quote] || 0;
        const open = prev || close;
        prev = close;
        return {
          time: Math.floor(new Date(`${d}T00:00:00Z`).getTime() / 1000),
          open,
          high: Math.max(open, close) * 1.0012,
          low: Math.min(open, close) * 0.9988,
          close,
          volume: 0,
        };
      })
      .filter((c) => c.close > 0);
    return { candles, source: 'ECB Daily Reference (Delayed)', isDelayed: true };
  }

  const gran = BITGET_GRANULARITY[timeframe] || '15min';
  const res = await fetch(`https://api.bitget.com/api/v2/spot/market/candles?symbol=${encodeURIComponent(symbol)}&granularity=${gran}&limit=120`);
  const json = (await res.json()) as { code: string; data?: string[][] };
  const candles: Candle[] = (json.data || [])
    .map((r) => ({
      time: Math.floor(Number(r[0]) / 1000),
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[6] ?? r[5] ?? 0),
    }))
    .filter((c) => c.close > 0)
    .sort((a, b) => a.time - b.time);
  return { candles, source: 'Bitget Live Spot', isDelayed: false };
}

function calcEma(vals: number[], period: number): number[] {
  if (!vals.length) return [];
  const k = 2 / (period + 1);
  const out = [vals[0]];
  for (let i = 1; i < vals.length; i++) out.push(vals[i] * k + out[i - 1] * (1 - k));
  return out;
}

function analyzeLocalCandles(symbol: string, marketType: MarketType, candles: Candle[]): { indicators: TechnicalIndicators | null; signal: TradeSignal | null } {
  if (candles.length < 20) return { indicators: null, signal: null };
  const closes = candles.map((c) => c.close);
  const last = closes[closes.length - 1];
  const ema9 = calcEma(closes, 9).pop() || last;
  const ema21 = calcEma(closes, 21).pop() || last;
  const ema50 = calcEma(closes, 50).pop() || last;
  const ema12 = calcEma(closes, 12);
  const ema26 = calcEma(closes, 26);
  const macdArr = ema12.map((v, i) => v - (ema26[i] ?? v));
  const sigArr = calcEma(macdArr, 9);
  const macdLine = macdArr.pop() || 0;
  const macdSig = sigArr.pop() || 0;

  let gains = 0;
  let losses = 0;
  for (let i = closes.length - 14; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gains += d;
    else losses += Math.abs(d);
  }
  const rsi14 = losses === 0 ? 100 : Number((100 - 100 / (1 + gains / losses)).toFixed(2));
  const slice20 = closes.slice(-20);
  const sma20 = slice20.reduce((a, b) => a + b, 0) / slice20.length;
  const std = Math.sqrt(slice20.reduce((s, v) => s + Math.pow(v - sma20, 2), 0) / slice20.length);
  const support = Math.min(...candles.slice(-30).map((c) => c.low));
  const resistance = Math.max(...candles.slice(-30).map((c) => c.high));
  const trend: TechnicalIndicators['trend'] = ema9 > ema21 && last > ema50 ? 'BULLISH' : ema9 < ema21 && last < ema50 ? 'BEARISH' : 'SIDEWAYS';

  const indicators: TechnicalIndicators = {
    rsi14,
    ema9,
    ema21,
    ema50,
    sma20,
    macd: { line: macdLine, signal: macdSig, histogram: macdLine - macdSig },
    bollinger: { upper: sma20 + 2 * std, middle: sma20, lower: sma20 - 2 * std, bandwidthPct: sma20 > 0 ? ((4 * std) / sma20) * 100 : 0 },
    atr14: last * 0.012,
    atrPct: 1.2,
    support,
    resistance,
    trend,
    volatility: 'MODERATE',
  };

  const direction: TradeSignal['direction'] = ema9 > ema21 && rsi14 < 68 ? 'BUY' : ema9 < ema21 && rsi14 > 32 ? 'SELL' : 'HOLD';
  const confidence = direction === 'HOLD' ? 48 : 68;
  const stopLoss = direction === 'SELL' ? last * 1.015 : last * 0.985;
  const takeProfit = direction === 'SELL' ? last * 0.97 : last * 1.03;

  const signal: TradeSignal = {
    symbol,
    marketType,
    direction,
    confidence,
    entryPrice: last,
    stopLoss,
    takeProfit,
    riskReward: 2.0,
    indicators,
    reasoning: `${trend} trend | RSI(14) ${rsi14} | EMA9 ${ema9.toFixed(2)} vs EMA21 ${ema21.toFixed(2)}`,
  };
  return { indicators, signal };
}

async function fetchLiveMemeCoins(chain?: string, q?: string): Promise<MemeCoinToken[]> {
  try {
    let pairs: Array<Record<string, unknown>> = [];
    if (q) {
      const res = await fetch(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(q)}`);
      const json = (await res.json()) as { pairs?: Array<Record<string, unknown>> };
      pairs = json.pairs || [];
    } else {
      const res = await fetch('https://api.dexscreener.com/token-boosts/top/v1');
      const boosts = (await res.json()) as Array<{ chainId: string; tokenAddress: string }>;
      const grouped = new Map<string, string[]>();
      for (const b of boosts) {
        if (!['solana', 'ethereum', 'base'].includes(b.chainId)) continue;
        const arr = grouped.get(b.chainId) || [];
        if (arr.length < 8 && !arr.includes(b.tokenAddress)) {
          arr.push(b.tokenAddress);
          grouped.set(b.chainId, arr);
        }
      }
      const resps = await Promise.all(
        Array.from(grouped.entries()).map(async ([c, addrs]) => {
          const r = await fetch(`https://api.dexscreener.com/tokens/v1/${c}/${addrs.join(',')}`);
          return (await r.json()) as Array<Record<string, unknown>>;
        })
      );
      pairs = resps.flat();
    }

    const out: MemeCoinToken[] = [];
    const seen = new Set<string>();
    for (const p of pairs) {
      const cid = String(p.chainId || '');
      if (!['solana', 'ethereum', 'base'].includes(cid)) continue;
      if (chain && cid !== chain) continue;
      const base = p.baseToken as { address: string; name: string; symbol: string } | undefined;
      if (!base || seen.has(`${cid}:${base.address}`)) continue;
      seen.add(`${cid}:${base.address}`);
      const priceUsd = Number(p.priceUsd || 0);
      if (priceUsd <= 0) continue;
      const liq = Number((p.liquidity as { usd?: number } | undefined)?.usd || 0);
      const vol = Number((p.volume as { h24?: number } | undefined)?.h24 || 0);
      const tx = (p.txns as { h24?: { buys?: number; sells?: number } } | undefined)?.h24;
      const pc = p.priceChange as { m5?: number; h1?: number; h24?: number } | undefined;
      const riskScore = liq < 25000 ? 75 : liq < 100000 ? 45 : 20;
      out.push({
        address: base.address,
        chain: cid as 'solana' | 'ethereum' | 'base',
        symbol: base.symbol,
        name: base.name,
        priceUsd,
        priceChange5m: pc?.m5 || 0,
        priceChange1h: pc?.h1 || 0,
        priceChange24h: pc?.h24 || 0,
        volume24h: vol,
        liquidityUsd: liq,
        fdv: Number(p.fdv || 0),
        marketCap: Number(p.marketCap || p.fdv || 0),
        txns24hBuys: tx?.buys || 0,
        txns24hSells: tx?.sells || 0,
        pairAddress: String(p.pairAddress || ''),
        dexId: String(p.dexId || ''),
        url: String(p.url || ''),
        riskScore,
        riskLevel: riskScore >= 70 ? 'CRITICAL' : riskScore >= 45 ? 'HIGH' : 'LOW',
        riskFlags: liq < 25000 ? ['Low liquidity (<$25k)'] : ['Liquidity within standard threshold'],
        contractVerifiedNote: 'Requires RPC / explorer verification key for bytecode audit',
        honeypotNote: (tx?.sells || 0) > 0 ? 'Active two-way sells observed' : 'No recent sells observed',
      });
    }
    return out.sort((a, b) => b.volume24h - a.volume24h).slice(0, 25);
  } catch {
    return [];
  }
}

export async function handleLocalApi(method: string, path: string, body?: Record<string, unknown>): Promise<unknown> {
  const s = loadState();
  const [cleanPath, queryStr] = path.split('?');
  const params = new URLSearchParams(queryStr || '');
  const now = new Date().toISOString();

  if (method === 'GET' && cleanPath === '/overview') {
    const markets = await fetchLiveCryptoTickers();
    const priceMap = new Map(markets.map((m) => [m.symbol, m.price]));
    let unrealizedPnl = 0;
    let locked = 0;
    for (const p of s.positions) {
      if (p.status !== 'OPEN') continue;
      const mark = priceMap.get(p.symbol) || p.current_price;
      p.current_price = mark;
      const diff = p.side === 'BUY' ? mark - p.entry_price : p.entry_price - mark;
      p.unrealized_pnl = Number((diff * p.quantity).toFixed(2));
      p.unrealized_pnl_pct = p.entry_price * p.quantity > 0 ? Number(((p.unrealized_pnl / (p.entry_price * p.quantity)) * 100).toFixed(2)) : 0;
      unrealizedPnl += p.unrealized_pnl;
      locked += p.entry_price * p.quantity;
    }
    saveState(s);

    const wins = s.history.filter((h) => Number(h.pnl) > 0);
    const losses = s.history.filter((h) => Number(h.pnl) <= 0);
    const realized = s.history.reduce((acc, h) => acc + Number(h.pnl || 0), 0);
    const activeStrategy = s.strategies.find((st) => st.id === s.bot.active_strategy_id) || null;

    return {
      account: {
        totalBalance: Number((s.paper.available_balance + locked).toFixed(2)),
        availableBalance: Number(s.paper.available_balance.toFixed(2)),
        totalEquity: Number((s.paper.available_balance + locked + unrealizedPnl).toFixed(2)),
        totalPnl: Number((realized + unrealizedPnl).toFixed(2)),
        todayPnl: Number((realized + unrealizedPnl).toFixed(2)),
        unrealizedPnl: Number(unrealizedPnl.toFixed(2)),
        currency: 'USDT',
      },
      stats: {
        totalTrades: s.history.length,
        winningTrades: wins.length,
        losingTrades: losses.length,
        winRate: s.history.length ? Number(((wins.length / s.history.length) * 100).toFixed(1)) : 0,
        avgProfit: wins.length ? Number((wins.reduce((a, b) => a + Number(b.pnl), 0) / wins.length).toFixed(2)) : 0,
        avgLoss: losses.length ? Number((losses.reduce((a, b) => a + Number(b.pnl), 0) / losses.length).toFixed(2)) : 0,
      },
      bot: {
        ...s.bot,
        connectedAccounts: s.connections.filter((c) => c.status === 'CONNECTED').length,
        activeStrategy,
      },
      markets: markets.slice(0, 6),
    };
  }

  if (method === 'GET' && cleanPath === '/markets/crypto') {
    return { pairs: CRYPTO_PAIRS, tickers: await fetchLiveCryptoTickers() };
  }
  if (method === 'GET' && cleanPath === '/markets/forex') {
    return { pairs: FOREX_PAIRS, tickers: await fetchLiveForexTickers() };
  }
  if (method === 'GET' && cleanPath === '/markets/memecoins') {
    return { tokens: await fetchLiveMemeCoins(params.get('chain') || undefined, params.get('q') || undefined) };
  }
  if (method === 'GET' && cleanPath === '/markets/candles') {
    const symbol = params.get('symbol') || 'BTCUSDT';
    const marketType = (params.get('marketType') || (symbol.includes('/') ? 'FOREX' : 'CRYPTO')) as MarketType;
    const timeframe = params.get('timeframe') || '15m';
    const res = await fetchLiveCandles(symbol, marketType, timeframe);
    const analysis = analyzeLocalCandles(symbol, marketType, res.candles);
    return { symbol, marketType, timeframe, ...res, ...analysis };
  }

  if (method === 'POST' && cleanPath.startsWith('/bot/')) {
    const action = cleanPath.replace('/bot/', '');
    if (action === 'start') {
      s.bot.status = 'RUNNING';
      s.bot.started_at = now;
      addLog(s, 'INFO', 'BOT_CONTROL', 'Trading bot STARTED');
    } else if (action === 'pause') {
      s.bot.status = 'PAUSED';
      addLog(s, 'INFO', 'BOT_CONTROL', 'Trading bot PAUSED');
    } else if (action === 'stop') {
      s.bot.status = 'STOPPED';
      addLog(s, 'INFO', 'BOT_CONTROL', 'Trading bot STOPPED');
    } else if (action === 'mode') {
      s.bot.mode = (body?.mode as TradingMode) || 'PAPER';
      addLog(s, 'INFO', 'BOT_CONTROL', `Trading mode switched to ${s.bot.mode}`);
    } else if (action === 'emergency-stop') {
      s.bot.status = 'EMERGENCY_STOP';
      s.orders.forEach((o) => {
        if (o.status === 'OPEN' || o.status === 'PENDING_APPROVAL') o.status = 'CANCELLED';
      });
      addLog(s, 'RISK', 'EMERGENCY_STOP', 'EMERGENCY STOP triggered');
    }
    s.bot.updated_at = now;
    saveState(s);
    return s.bot;
  }

  if (method === 'GET' && cleanPath === '/orders') return { orders: s.orders };
  if (method === 'POST' && cleanPath === '/orders') {
    if (s.bot.status === 'EMERGENCY_STOP') return { ok: false, message: 'Emergency Stop is active. New orders are blocked.' };
    const qty = Number(body?.quantity || 0);
    const price = Number(body?.price || 0);
    const notional = qty * price;
    const fee = Number((notional * 0.001).toFixed(4));
    if (notional + fee > s.paper.available_balance) return { ok: false, message: 'Insufficient paper balance.' };
    s.paper.available_balance -= notional + fee;

    const order: Order = {
      id: `ord-${Date.now()}`,
      client_order_id: `cli-${Date.now()}`,
      symbol: String(body?.symbol || 'BTCUSDT'),
      market_type: (body?.marketType as MarketType) || 'CRYPTO',
      side: (body?.side as 'BUY' | 'SELL') || 'BUY',
      order_type: (body?.orderType as 'MARKET' | 'LIMIT' | 'STOP') || 'MARKET',
      quantity: qty,
      price,
      stop_loss: body?.stopLoss ? Number(body.stopLoss) : null,
      take_profit: body?.takeProfit ? Number(body.takeProfit) : null,
      status: 'FILLED',
      mode: s.bot.mode,
      provider: 'PAPER_ENGINE',
      ai_reasoning: null,
      risk_reward: 2.0,
      confidence: null,
      fees: fee,
      created_at: now,
      filled_at: now,
    };
    s.orders.unshift(order);
    s.positions.unshift({
      id: `pos-${Date.now()}`,
      symbol: order.symbol,
      market_type: order.market_type,
      side: order.side,
      quantity: qty,
      entry_price: price,
      current_price: price,
      stop_loss: order.stop_loss,
      take_profit: order.take_profit,
      unrealized_pnl: 0,
      unrealized_pnl_pct: 0,
      fees: fee,
      mode: s.bot.mode,
      provider: 'PAPER_ENGINE',
      strategy_name: 'Manual / Direct',
      ai_reasoning: null,
      status: 'OPEN',
      opened_at: now,
      closed_at: null,
    });
    addLog(s, 'TRADE', 'ORDER_FILLED', `Executed ${order.side} ${qty} ${order.symbol} @ ${price}`);
    saveState(s);
    return { ok: true, message: `Executed ${order.side} ${qty} ${order.symbol} @ ${price}` };
  }

  if (method === 'GET' && cleanPath === '/positions') {
    const status = params.get('status') || 'OPEN';
    return { positions: s.positions.filter((p) => p.status === status) };
  }

  if (method === 'POST' && cleanPath.startsWith('/positions/') && cleanPath.endsWith('/close')) {
    const id = cleanPath.split('/')[2];
    const pos = s.positions.find((p) => p.id === id && p.status === 'OPEN');
    if (!pos) return { ok: false, message: 'Position not found' };
    const exitPrice = pos.current_price;
    const diff = pos.side === 'BUY' ? exitPrice - pos.entry_price : pos.entry_price - exitPrice;
    const netPnl = Number((diff * pos.quantity - pos.fees).toFixed(2));
    pos.status = 'CLOSED';
    pos.closed_at = now;
    s.paper.available_balance += pos.entry_price * pos.quantity + netPnl;
    s.history.unshift({
      id: `trd-${Date.now()}`,
      symbol: pos.symbol,
      market_type: pos.market_type,
      side: pos.side,
      entry_price: pos.entry_price,
      exit_price: exitPrice,
      quantity: pos.quantity,
      pnl: netPnl,
      pnl_pct: Number(((netPnl / (pos.entry_price * pos.quantity)) * 100).toFixed(2)),
      fees: pos.fees,
      provider: pos.provider,
      strategy_name: pos.strategy_name,
      closed_at: now,
    });
    addLog(s, 'TRADE', 'POSITION_CLOSED', `Closed ${pos.symbol} | PnL: $${netPnl}`);
    saveState(s);
    return { ok: true, message: `Position closed. Net PnL: $${netPnl}` };
  }

  if (method === 'GET' && cleanPath === '/strategies') return { strategies: s.strategies };
  if (method === 'GET' && cleanPath === '/strategies/performance') return { performance: [] };
  if (method === 'POST' && cleanPath.endsWith('/activate')) {
    const id = cleanPath.split('/')[2];
    s.strategies.forEach((st) => (st.is_active = st.id === id));
    s.bot.active_strategy_id = id;
    saveState(s);
    return { ok: true };
  }

  if (method === 'GET' && cleanPath === '/portfolio') {
    const open = s.positions.filter((p) => p.status === 'OPEN');
    const unrealized = open.reduce((a, b) => a + b.unrealized_pnl, 0);
    const realized = s.history.reduce((a, b) => a + Number(b.pnl || 0), 0);
    const locked = open.reduce((a, b) => a + b.entry_price * b.quantity, 0);
    return {
      totalValue: Number((s.paper.available_balance + locked + unrealized).toFixed(2)),
      availableFunds: Number(s.paper.available_balance.toFixed(2)),
      realizedPnl: Number(realized.toFixed(2)),
      unrealizedPnl: Number(unrealized.toFixed(2)),
      allocation: [{ asset: 'USDT (Available)', value: Number(s.paper.available_balance.toFixed(2)) }],
    };
  }

  if (method === 'GET' && cleanPath === '/history') return { trades: s.history };
  if (method === 'GET' && cleanPath === '/connections') return { connections: s.connections };
  if (method === 'GET' && cleanPath === '/webhooks/configs') return { configs: [] };
  if (method === 'GET' && cleanPath === '/ai/signals') return { signals: s.signals };
  if (method === 'GET' && cleanPath === '/logs') return { logs: s.logs };
  if (method === 'GET' && cleanPath === '/settings') return { settings: s.settings };
  if (method === 'POST' && cleanPath === '/settings') {
    s.settings = { ...s.settings, ...(body?.settings as Record<string, string>) };
    saveState(s);
    return { ok: true };
  }
  if (method === 'POST' && cleanPath === '/settings/reset-paper') {
    s.paper.available_balance = 100000;
    s.positions.forEach((p) => (p.status = 'CLOSED'));
    saveState(s);
    return { ok: true };
  }

  if (method === 'POST' && cleanPath === '/ai/command') {
    const prompt = String(body?.prompt || '').toLowerCase();
    const tickers = await fetchLiveCryptoTickers();
    const btc = tickers.find((t) => t.symbol === 'BTCUSDT');
    if (prompt.includes('start')) {
      s.bot.status = 'RUNNING';
      saveState(s);
      return { reply: `Trading engine is now RUNNING in ${s.bot.mode} mode.`, actionPerformed: 'BOT_STARTED' };
    }
    if (prompt.includes('stop') || prompt.includes('pause')) {
      s.bot.status = 'PAUSED';
      saveState(s);
      return { reply: 'Bot status set to PAUSED.', actionPerformed: 'BOT_PAUSED' };
    }
    if (prompt.includes('open')) {
      const open = s.positions.filter((p) => p.status === 'OPEN');
      return { reply: open.length ? `Open positions: ${open.map((p) => `${p.side} ${p.quantity} ${p.symbol}`).join(', ')}` : 'There are currently 0 open positions.' };
    }
    return {
      reply: btc
        ? `BTCUSDT Live Market Analysis (Bitget Spot): Price $${btc.price.toLocaleString()} (${btc.change24hPct >= 0 ? '+' : ''}${btc.change24hPct}% 24h) | 24h High $${btc.high24h.toLocaleString()} | Low $${btc.low24h.toLocaleString()}.`
        : 'AI INTELLIGENCE is connected to live market feeds.',
    };
  }

  return {};
}
