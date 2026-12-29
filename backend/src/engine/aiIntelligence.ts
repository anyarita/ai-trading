import { db, logExecution } from '../db/database.js';
import { fetchCryptoCandles, fetchCryptoTickers } from '../markets/cryptoFeed.js';
import { fetchForexCandles, fetchForexTickers } from '../markets/forexFeed.js';
import { fetchTrendingMemeCoins } from '../markets/memecoinFeed.js';
import { generateTradeSignal } from './indicators.js';

export interface AiCommandResponse {
  reply: string;
  actionPerformed?: string;
  data?: unknown;
  timestamp: string;
}

export async function handleAiCommand(prompt: string): Promise<AiCommandResponse> {
  const q = prompt.trim();
  const lower = q.toLowerCase();
  const now = new Date().toISOString();

  // 1. Bot control commands
  if (lower.includes('start') && (lower.includes('strategy') || lower.includes('bot'))) {
    const bot = db.prepare('SELECT active_strategy_id, mode FROM bot_state WHERE id = 1').get() as {
      active_strategy_id: string | null;
      mode: string;
    };
    const strat = bot.active_strategy_id
      ? (db.prepare('SELECT name FROM strategies WHERE id = ?').get(bot.active_strategy_id) as
          | { name: string }
          | undefined)
      : undefined;

    db.prepare("UPDATE bot_state SET status = 'RUNNING', started_at = ?, updated_at = ? WHERE id = 1").run(
      now,
      now
    );
    logExecution('INFO', 'AI_COMMAND', `AI Intelligence started bot (${strat?.name || 'Default'})`);
    return {
      reply: `Trading engine is now RUNNING in ${bot.mode} mode using strategy "${strat?.name || 'Active Strategy'}". Autonomous market scanning and risk-gated execution are active.`,
      actionPerformed: 'BOT_STARTED',
      timestamp: now,
    };
  }

  if (lower.includes('stop opening') || lower.includes('pause')) {
    db.prepare("UPDATE bot_state SET status = 'PAUSED', updated_at = ? WHERE id = 1").run(now);
    logExecution('INFO', 'AI_COMMAND', 'AI Intelligence paused bot (stopped opening new positions)');
    return {
      reply: 'Bot status set to PAUSED. New position entries are halted while existing positions remain monitored for stop-loss and take-profit levels.',
      actionPerformed: 'BOT_PAUSED',
      timestamp: now,
    };
  }

  if (lower === 'stop bot' || (lower.includes('stop') && lower.includes('bot'))) {
    db.prepare("UPDATE bot_state SET status = 'STOPPED', updated_at = ? WHERE id = 1").run(now);
    logExecution('INFO', 'AI_COMMAND', 'AI Intelligence stopped bot');
    return {
      reply: 'Bot status set to STOPPED. Autonomous signal evaluation has been halted.',
      actionPerformed: 'BOT_STOPPED',
      timestamp: now,
    };
  }

  // 2. Open trades query
  if (lower.includes('open trade') || lower.includes('open position') || lower.includes('current trade')) {
    const positions = db.prepare("SELECT * FROM positions WHERE status = 'OPEN' ORDER BY opened_at DESC").all() as Array<{
      symbol: string;
      side: string;
      quantity: number;
      entry_price: number;
      current_price: number;
      unrealized_pnl: number;
      stop_loss: number | null;
      take_profit: number | null;
    }>;

    if (positions.length === 0) {
      return {
        reply: 'There are currently 0 open positions in the account.',
        data: [],
        timestamp: now,
      };
    }

    const lines = positions.map(
      (p) =>
        `• ${p.side} ${p.quantity} ${p.symbol} | Entry: $${p.entry_price} | Mark: $${p.current_price} | Unrealized PnL: $${p.unrealized_pnl.toFixed(2)} | SL: ${p.stop_loss ?? 'None'} | TP: ${p.take_profit ?? 'None'}`
    );
    return {
      reply: `Current Open Positions (${positions.length}):\n${lines.join('\n')}`,
      data: positions,
      timestamp: now,
    };
  }

  // 3. Why did you enter this trade?
  if (lower.includes('why') && (lower.includes('trade') || lower.includes('enter') || lower.includes('position'))) {
    const lastPos = db
      .prepare('SELECT symbol, side, entry_price, strategy_name, ai_reasoning, opened_at FROM positions ORDER BY opened_at DESC LIMIT 1')
      .get() as
      | {
          symbol: string;
          side: string;
          entry_price: number;
          strategy_name: string | null;
          ai_reasoning: string | null;
          opened_at: string;
        }
      | undefined;

    if (!lastPos) {
      const lastSig = db
        .prepare('SELECT symbol, direction, confidence, reasoning, created_at FROM ai_signals ORDER BY created_at DESC LIMIT 1')
        .get() as
        | { symbol: string; direction: string; confidence: number; reasoning: string; created_at: string }
        | undefined;
      if (!lastSig) {
        return {
          reply: 'No trades or AI signals have been recorded yet. Start the bot or run a market scan to generate signals.',
          timestamp: now,
        };
      }
      return {
        reply: `No executed trades yet. Most recent AI signal was ${lastSig.direction} ${lastSig.symbol} (${lastSig.confidence}% confidence): ${lastSig.reasoning}`,
        data: lastSig,
        timestamp: now,
      };
    }

    return {
      reply: `Most recent entry: ${lastPos.side} ${lastPos.symbol} @ $${lastPos.entry_price} via "${lastPos.strategy_name || 'Manual'}".\nReasoning: ${lastPos.ai_reasoning || 'Manual order execution without automated signal note.'}`,
      data: lastPos,
      timestamp: now,
    };
  }

  // 4. Performance today
  if (lower.includes('performance') || lower.includes('pnl') || lower.includes('today')) {
    const todayPrefix = now.slice(0, 10);
    const closedToday = db
      .prepare('SELECT pnl FROM trade_history WHERE closed_at LIKE ?')
      .all(`${todayPrefix}%`) as Array<{ pnl: number }>;
    const openPositions = db
      .prepare("SELECT unrealized_pnl FROM positions WHERE status = 'OPEN'")
      .all() as Array<{ unrealized_pnl: number }>;
    const acct = db.prepare('SELECT initial_balance, available_balance FROM paper_account WHERE id = 1').get() as {
      initial_balance: number;
      available_balance: number;
    };

    const realized = closedToday.reduce((s, r) => s + r.pnl, 0);
    const unrealized = openPositions.reduce((s, r) => s + r.unrealized_pnl, 0);
    const wins = closedToday.filter((r) => r.pnl > 0).length;

    return {
      reply: `Today's Performance (${todayPrefix}):\n• Closed Trades: ${closedToday.length} (${wins} wins)\n• Realized PnL: $${realized.toFixed(2)}\n• Unrealized PnL: $${unrealized.toFixed(2)}\n• Net Today: $${(realized + unrealized).toFixed(2)}\n• Available Paper Balance: $${acct.available_balance.toFixed(2)}`,
      timestamp: now,
    };
  }

  // 5. Solana / MemeCoin scan
  if (lower.includes('memecoin') || lower.includes('solana')) {
    const tokens = await fetchTrendingMemeCoins('solana');
    const safeTop = tokens.filter((t) => t.riskScore < 65 && t.liquidityUsd >= 25000).slice(0, 5);
    if (safeTop.length === 0) {
      return {
        reply: 'Fetched live Solana DEX pairs, but none currently pass the minimum liquidity ($25k+) and risk-score (<65) filter.',
        timestamp: now,
      };
    }
    const lines = safeTop.map(
      (t) =>
        `• ${t.symbol} ($${t.priceUsd.toFixed(6)}) | 1h: ${t.priceChange1h >= 0 ? '+' : ''}${t.priceChange1h}% | Liq: $${Math.round(t.liquidityUsd).toLocaleString()} | Vol 24h: $${Math.round(t.volume24h).toLocaleString()} | Risk: ${t.riskLevel} (${t.riskScore}/100)`
    );
    return {
      reply: `Solana MemeCoin Risk-Filtered Scan (Live DexScreener):\n${lines.join('\n')}\nNote: Wallet authorization is required before any on-chain swap.`,
      data: safeTop,
      timestamp: now,
    };
  }

  // 6. Forex market analysis
  if (lower.includes('forex') || lower.includes('eur/usd') || lower.includes('gbp/usd') || lower.includes('usd/jpy')) {
    const fxTickers = await fetchForexTickers();
    const targetPair = lower.includes('gbp')
      ? 'GBP/USD'
      : lower.includes('jpy')
        ? 'USD/JPY'
        : 'EUR/USD';
    const { candles } = await fetchForexCandles(targetPair, 45);
    if (candles.length < 15) {
      return {
        reply: `Forex ECB reference rates loaded (${fxTickers.length} pairs, delayed daily feed). Insufficient historical bars for ${targetPair} indicator calculation.`,
        data: fxTickers,
        timestamp: now,
      };
    }
    const sig = generateTradeSignal(targetPair, 'FOREX', candles, 0.6, 1.5);
    return {
      reply: `Forex Analysis — ${targetPair} (ECB Daily Reference - Delayed):\n• Rate: ${sig.entryPrice} | Signal: ${sig.direction} (${sig.confidence}% confidence)\n• RSI(14): ${sig.indicators.rsi14} | Trend: ${sig.indicators.trend}\n• Support: ${sig.indicators.support.toFixed(5)} | Resistance: ${sig.indicators.resistance.toFixed(5)}\n• Reasoning: ${sig.reasoning}`,
      data: sig,
      timestamp: now,
    };
  }

  // 7. Find potential trading opportunities (multi-pair crypto scan)
  if (lower.includes('opportunit') || lower.includes('scan') || lower.includes('find')) {
    const pairs = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'];
    const signals = await Promise.all(
      pairs.map(async (sym) => {
        const { candles } = await fetchCryptoCandles(sym, '15m', 80);
        return candles.length >= 26 ? generateTradeSignal(sym, 'CRYPTO', candles, 1.5, 3.0) : null;
      })
    );
    const valid = signals.filter((s): s is NonNullable<typeof s> => s !== null);
    valid.sort((a, b) => b.confidence - a.confidence);
    const lines = valid.map(
      (s) =>
        `• ${s.symbol}: ${s.direction} (${s.confidence}% conf) @ $${s.entryPrice} | SL: $${s.stopLoss.toFixed(2)} | TP: $${s.takeProfit.toFixed(2)} | R:R ${s.riskReward} | RSI ${s.indicators.rsi14}`
    );
    return {
      reply: `Live 15m Quantitative Opportunity Scan:\n${lines.join('\n')}`,
      data: valid,
      timestamp: now,
    };
  }

  // 8. Specific Crypto Asset Analysis (default: Bitcoin / BTCUSDT)
  const symbolMap: Record<string, string> = {
    bitcoin: 'BTCUSDT',
    btc: 'BTCUSDT',
    ethereum: 'ETHUSDT',
    eth: 'ETHUSDT',
    solana: 'SOLUSDT',
    sol: 'SOLUSDT',
    bnb: 'BNBUSDT',
    xrp: 'XRPUSDT',
    doge: 'DOGEUSDT',
    ada: 'ADAUSDT',
    avax: 'AVAXUSDT',
  };
  let targetSymbol = 'BTCUSDT';
  for (const [kw, sym] of Object.entries(symbolMap)) {
    if (lower.includes(kw)) {
      targetSymbol = sym;
      break;
    }
  }

  const [tickers, candleRes] = await Promise.all([
    fetchCryptoTickers(),
    fetchCryptoCandles(targetSymbol, '15m', 100),
  ]);
  const ticker = tickers.find((t) => t.symbol === targetSymbol);

  if (candleRes.candles.length >= 26) {
    const sig = generateTradeSignal(targetSymbol, 'CRYPTO', candleRes.candles, 1.5, 3.0);
    return {
      reply: `${targetSymbol} Live Technical Analysis (${candleRes.source}, 15m):\n• Price: $${sig.entryPrice.toLocaleString()} (${ticker ? `${ticker.change24hPct >= 0 ? '+' : ''}${ticker.change24hPct}% 24h` : 'live'})\n• Signal: ${sig.direction} (${sig.confidence}% confidence) | R:R ${sig.riskReward}\n• Entry: $${sig.entryPrice.toFixed(2)} | Stop-Loss: $${sig.stopLoss.toFixed(2)} | Take-Profit: $${sig.takeProfit.toFixed(2)}\n• Indicators: RSI(14) ${sig.indicators.rsi14} | EMA9 $${sig.indicators.ema9.toFixed(2)} vs EMA21 $${sig.indicators.ema21.toFixed(2)} | Support $${sig.indicators.support.toFixed(2)} | Resistance $${sig.indicators.resistance.toFixed(2)}\n• Summary: ${sig.reasoning}`,
      data: sig,
      timestamp: now,
    };
  }

  return {
    reply: `AI INTELLIGENCE is connected to live market feeds and your trading engine. Try asking: "Analyse Bitcoin", "Find potential trading opportunities", "Show my current open trades", "Analyse the Forex market", "Find promising Solana memecoins", or "Show my trading performance today".`,
    timestamp: now,
  };
}
