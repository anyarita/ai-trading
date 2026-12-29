import { v4 as uuidv4 } from 'uuid';
import { db, logExecution } from '../db/database.js';
import { fetchCryptoCandles, fetchCryptoTickers } from '../markets/cryptoFeed.js';
import { fetchForexCandles, fetchForexTickers } from '../markets/forexFeed.js';
import { generateTradeSignal } from './indicators.js';
import { calculatePositionSize } from './riskManager.js';
import { closePosition, placeOrder } from './executionService.js';
import { MarketType } from '../markets/types.js';

let loopTimer: NodeJS.Timeout | null = null;
let isTickRunning = false;
let onBroadcastUpdate: ((event: string, payload: unknown) => void) | null = null;

export function registerBotBroadcaster(fn: (event: string, payload: unknown) => void): void {
  onBroadcastUpdate = fn;
}

export function startBotEngineLoop(): void {
  if (loopTimer) return;
  // Run mark-to-market & autonomous evaluation every 12 seconds
  loopTimer = setInterval(() => {
    void runEngineTick();
  }, 12000);
  // Initial tick after 2s
  setTimeout(() => void runEngineTick(), 2000);
}

export async function runEngineTick(): Promise<void> {
  if (isTickRunning) return;
  isTickRunning = true;

  try {
    const [cryptoTickers, forexTickers] = await Promise.all([
      fetchCryptoTickers(),
      fetchForexTickers(),
    ]);

    const priceMap = new Map<string, number>();
    for (const t of [...cryptoTickers, ...forexTickers]) {
      priceMap.set(t.symbol, t.price);
    }

    // 1. Mark-to-market open positions and check SL/TP
    const openPositions = db.prepare("SELECT * FROM positions WHERE status = 'OPEN'").all() as Array<{
      id: string;
      symbol: string;
      side: 'BUY' | 'SELL';
      quantity: number;
      entry_price: number;
      current_price: number;
      stop_loss: number | null;
      take_profit: number | null;
    }>;

    for (const pos of openPositions) {
      const livePrice = priceMap.get(pos.symbol);
      if (!livePrice) continue;

      const diff = pos.side === 'BUY' ? livePrice - pos.entry_price : pos.entry_price - livePrice;
      const unrealizedPnl = Number((diff * pos.quantity).toFixed(4));
      const notional = pos.entry_price * pos.quantity;
      const unrealizedPct = notional > 0 ? Number(((unrealizedPnl / notional) * 100).toFixed(2)) : 0;

      db.prepare('UPDATE positions SET current_price = ?, unrealized_pnl = ?, unrealized_pnl_pct = ? WHERE id = ?').run(
        livePrice,
        unrealizedPnl,
        unrealizedPct,
        pos.id
      );

      // Check Stop-Loss & Take-Profit triggers
      if (pos.stop_loss) {
        const hitSl =
          (pos.side === 'BUY' && livePrice <= pos.stop_loss) ||
          (pos.side === 'SELL' && livePrice >= pos.stop_loss);
        if (hitSl) {
          closePosition(pos.id, livePrice, 'Stop-Loss triggered automatically');
          continue;
        }
      }

      if (pos.take_profit) {
        const hitTp =
          (pos.side === 'BUY' && livePrice >= pos.take_profit) ||
          (pos.side === 'SELL' && livePrice <= pos.take_profit);
        if (hitTp) {
          closePosition(pos.id, livePrice, 'Take-Profit target reached');
        }
      }
    }

    // 2. Check pending limit/stop orders
    const openOrders = db.prepare("SELECT * FROM orders WHERE status = 'OPEN'").all() as Array<{
      id: string;
      symbol: string;
      market_type: MarketType;
      side: 'BUY' | 'SELL';
      order_type: 'LIMIT' | 'STOP';
      quantity: number;
      price: number;
      stop_loss: number | null;
      take_profit: number | null;
      strategy_id: string | null;
      ai_reasoning: string | null;
    }>;

    for (const ord of openOrders) {
      const livePrice = priceMap.get(ord.symbol);
      if (!livePrice) continue;
      const triggered =
        ord.order_type === 'LIMIT'
          ? (ord.side === 'BUY' && livePrice <= ord.price) || (ord.side === 'SELL' && livePrice >= ord.price)
          : (ord.side === 'BUY' && livePrice >= ord.price) || (ord.side === 'SELL' && livePrice <= ord.price);
      if (triggered) {
        db.prepare("UPDATE orders SET status = 'CANCELLED' WHERE id = ?").run(ord.id);
        placeOrder({
          symbol: ord.symbol,
          marketType: ord.market_type,
          side: ord.side,
          orderType: 'MARKET',
          quantity: ord.quantity,
          price: livePrice,
          stopLoss: ord.stop_loss,
          takeProfit: ord.take_profit,
          strategyId: ord.strategy_id,
          aiReasoning: ord.ai_reasoning || 'Triggered limit/stop order',
          isManualOverride: true,
        });
      }
    }

    // 3. Evaluate active AI trading strategy if bot is RUNNING
    const bot = db.prepare('SELECT * FROM bot_state WHERE id = 1').get() as {
      status: string;
      mode: string;
      active_strategy_id: string | null;
    };

    if (bot.status === 'RUNNING' && bot.active_strategy_id) {
      const strat = db.prepare('SELECT * FROM strategies WHERE id = ?').get(bot.active_strategy_id) as
        | {
            id: string;
            name: string;
            market_type: MarketType;
            risk_profile: string;
            pairs: string;
            max_position_size_usd: number;
            stop_loss_pct: number;
            take_profit_pct: number;
            min_risk_reward: number;
            timeframe: string;
          }
        | undefined;

      if (strat && strat.market_type !== 'MEMECOIN') {
        const pairs = JSON.parse(strat.pairs) as string[];
        // Evaluate 1-2 pairs per cycle to stay well within API rate limits
        const targetPair = pairs[Math.floor(Date.now() / 12000) % pairs.length];
        if (targetPair) {
          const candleResp =
            strat.market_type === 'FOREX'
              ? await fetchForexCandles(targetPair, 60)
              : await fetchCryptoCandles(targetPair, strat.timeframe || '15m', 100);

          if (candleResp.candles.length >= 26) {
            const signal = generateTradeSignal(
              targetPair,
              strat.market_type,
              candleResp.candles,
              strat.stop_loss_pct,
              strat.take_profit_pct
            );

            const acct = db.prepare('SELECT available_balance FROM paper_account WHERE id = 1').get() as {
              available_balance: number;
            };
            const riskPct =
              strat.risk_profile === 'CONSERVATIVE' ? 0.75 : strat.risk_profile === 'AGGRESSIVE' ? 2.0 : 1.25;
            const qty = calculatePositionSize(
              acct.available_balance,
              riskPct,
              signal.entryPrice,
              signal.stopLoss,
              strat.max_position_size_usd
            );

            let actionTaken = 'OBSERVED';

            // Avoid stacking identical open position on same symbol
            const existingOpen = db
              .prepare("SELECT id FROM positions WHERE symbol = ? AND status = 'OPEN'")
              .get(targetPair);

            if (
              signal.direction !== 'HOLD' &&
              signal.confidence >= 60 &&
              signal.riskReward >= strat.min_risk_reward &&
              !existingOpen &&
              qty > 0
            ) {
              const outcome = placeOrder({
                symbol: targetPair,
                marketType: strat.market_type,
                side: signal.direction,
                orderType: 'MARKET',
                quantity: qty,
                price: signal.entryPrice,
                stopLoss: signal.stopLoss,
                takeProfit: signal.takeProfit,
                strategyId: strat.id,
                strategyName: strat.name,
                aiReasoning: signal.reasoning,
                riskReward: signal.riskReward,
                confidence: signal.confidence,
              });
              actionTaken = outcome.status || (outcome.ok ? 'EXECUTED' : 'BLOCKED');
            }

            db.prepare(`
              INSERT INTO ai_signals (
                id, symbol, market_type, direction, confidence, entry_price, stop_loss,
                take_profit, risk_reward, position_size_usd, indicators, reasoning, action_taken, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
              `sig-${uuidv4().slice(0, 10)}`,
              signal.symbol,
              signal.marketType,
              signal.direction,
              signal.confidence,
              signal.entryPrice,
              signal.stopLoss,
              signal.takeProfit,
              signal.riskReward,
              Number((qty * signal.entryPrice).toFixed(2)),
              JSON.stringify(signal.indicators),
              signal.reasoning,
              actionTaken,
              new Date().toISOString()
            );
          }
        }
      }
    }

    if (onBroadcastUpdate) {
      onBroadcastUpdate('market_tick', {
        crypto: cryptoTickers,
        forex: forexTickers,
        timestamp: new Date().toISOString(),
      });
    }
  } catch (err) {
    logExecution('ERROR', 'BOT_ENGINE', err instanceof Error ? err.message : 'Engine tick error');
  } finally {
    isTickRunning = false;
  }
}
