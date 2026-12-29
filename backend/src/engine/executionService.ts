import { v4 as uuidv4 } from 'uuid';
import { db, logExecution } from '../db/database.js';
import { checkRiskLimits, getSetting } from './riskManager.js';
import { MarketType, TradeSide, TradingMode } from '../markets/types.js';

export interface PlaceOrderRequest {
  symbol: string;
  marketType: MarketType;
  side: TradeSide;
  orderType: 'MARKET' | 'LIMIT' | 'STOP';
  quantity: number;
  price: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  strategyId?: string | null;
  strategyName?: string | null;
  aiReasoning?: string | null;
  riskReward?: number | null;
  confidence?: number | null;
  forceApprovalQueue?: boolean;
  isManualOverride?: boolean;
}

export interface ExecutionOutcome {
  ok: boolean;
  orderId?: string;
  positionId?: string;
  status?: string;
  message: string;
}

export function placeOrder(req: PlaceOrderRequest): ExecutionOutcome {
  const bot = db.prepare('SELECT status, mode FROM bot_state WHERE id = 1').get() as {
    status: string;
    mode: TradingMode;
  };

  const risk = checkRiskLimits({
    symbol: req.symbol,
    marketType: req.marketType,
    side: req.side,
    quantity: req.quantity,
    price: req.price,
    stopLoss: req.stopLoss,
    takeProfit: req.takeProfit,
    strategyId: req.strategyId,
    isManualOverride: req.isManualOverride,
  });

  if (!risk.allowed) {
    logExecution('RISK', 'RISK_GATE', `Order blocked for ${req.symbol}: ${risk.reason}`, req);
    return { ok: false, status: 'REJECTED', message: risk.reason || 'Risk check failed' };
  }

  const orderId = `ord-${uuidv4().slice(0, 10)}`;
  const clientOrderId = `cli-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  const feeBps = Number(getSetting('paper_fee_bps', '10'));
  const notional = req.quantity * req.price;
  const fees = Number(((notional * feeBps) / 10000).toFixed(4));

  // Assisted mode or explicit approval queue
  if (req.forceApprovalQueue || (bot.mode === 'ASSISTED' && !req.isManualOverride)) {
    db.prepare(`
      INSERT INTO orders (
        id, client_order_id, symbol, market_type, side, order_type, quantity, price,
        stop_loss, take_profit, status, mode, provider, strategy_id, ai_reasoning,
        risk_reward, confidence, fees, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderId,
      clientOrderId,
      req.symbol,
      req.marketType,
      req.side,
      req.orderType,
      req.quantity,
      req.price,
      req.stopLoss ?? null,
      req.takeProfit ?? null,
      bot.mode,
      bot.mode === 'PAPER' ? 'PAPER_ENGINE' : 'ASSISTED_QUEUE',
      req.strategyId ?? null,
      req.aiReasoning ?? null,
      req.riskReward ?? null,
      req.confidence ?? null,
      fees,
      now
    );

    logExecution('INFO', 'ASSISTED_ORDER', `Prepared ${req.side} ${req.symbol} awaiting user approval`, {
      orderId,
      quantity: req.quantity,
      price: req.price,
    });

    return {
      ok: true,
      orderId,
      status: 'PENDING_APPROVAL',
      message: `Order queued for user approval (${req.side} ${req.quantity} ${req.symbol}).`,
    };
  }

  // Check if autonomous live mode has a connected provider for this market
  let provider = 'PAPER_ENGINE';
  if (bot.mode === 'AUTONOMOUS') {
    const category =
      req.marketType === 'CRYPTO' ? 'EXCHANGE' : req.marketType === 'FOREX' ? 'FOREX' : 'WALLET';
    const conn = db
      .prepare("SELECT provider FROM connections WHERE category = ? AND status = 'CONNECTED' LIMIT 1")
      .get(category) as { provider: string } | undefined;

    if (!conn) {
      logExecution(
        'WARN',
        'EXECUTION',
        `Autonomous live execution requested for ${req.symbol}, but no ${category} is connected.`,
        req
      );
      return {
        ok: false,
        status: 'REJECTED',
        message: `No connected ${category} account for AUTONOMOUS mode. Connect an account or switch to PAPER mode.`,
      };
    }
    if (req.marketType === 'MEMECOIN') {
      return {
        ok: false,
        status: 'PENDING_APPROVAL',
        message: 'MemeCoin trades require explicit wallet transaction authorization.',
      };
    }
    provider = conn.provider;
  }

  // For PAPER mode, deduct notional + fee from paper_account available_balance
  if (bot.mode === 'PAPER') {
    const acct = db.prepare('SELECT available_balance FROM paper_account WHERE id = 1').get() as {
      available_balance: number;
    };
    if (acct.available_balance < notional + fees) {
      return {
        ok: false,
        status: 'REJECTED',
        message: `Insufficient paper balance ($${acct.available_balance.toFixed(2)} < $${(notional + fees).toFixed(2)}).`,
      };
    }
    db.prepare('UPDATE paper_account SET available_balance = available_balance - ?, updated_at = ? WHERE id = 1').run(
      notional + fees,
      now
    );
  }

  // Limit/Stop orders remain OPEN until triggered
  if (req.orderType !== 'MARKET') {
    db.prepare(`
      INSERT INTO orders (
        id, client_order_id, symbol, market_type, side, order_type, quantity, price,
        stop_loss, take_profit, status, mode, provider, strategy_id, ai_reasoning,
        risk_reward, confidence, fees, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderId,
      clientOrderId,
      req.symbol,
      req.marketType,
      req.side,
      req.orderType,
      req.quantity,
      req.price,
      req.stopLoss ?? null,
      req.takeProfit ?? null,
      bot.mode,
      provider,
      req.strategyId ?? null,
      req.aiReasoning ?? null,
      req.riskReward ?? null,
      req.confidence ?? null,
      fees,
      now
    );

    logExecution('TRADE', 'ORDER_OPEN', `Placed ${req.orderType} ${req.side} ${req.symbol} @ ${req.price}`, {
      orderId,
    });
    return { ok: true, orderId, status: 'OPEN', message: `${req.orderType} order placed.` };
  }

  // Market order fills immediately and opens position
  db.prepare(`
    INSERT INTO orders (
      id, client_order_id, symbol, market_type, side, order_type, quantity, price,
      stop_loss, take_profit, status, mode, provider, strategy_id, ai_reasoning,
      risk_reward, confidence, fees, created_at, filled_at
    ) VALUES (?, ?, ?, ?, ?, 'MARKET', ?, ?, ?, ?, 'FILLED', ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    orderId,
    clientOrderId,
    req.symbol,
    req.marketType,
    req.side,
    req.quantity,
    req.price,
    req.stopLoss ?? null,
    req.takeProfit ?? null,
    bot.mode,
    provider,
    req.strategyId ?? null,
    req.aiReasoning ?? null,
    req.riskReward ?? null,
    req.confidence ?? null,
    fees,
    now,
    now
  );

  const positionId = `pos-${uuidv4().slice(0, 10)}`;
  db.prepare(`
    INSERT INTO positions (
      id, symbol, market_type, side, quantity, entry_price, current_price,
      stop_loss, take_profit, unrealized_pnl, unrealized_pnl_pct, fees,
      mode, provider, strategy_id, strategy_name, ai_reasoning, status, opened_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
  `).run(
    positionId,
    req.symbol,
    req.marketType,
    req.side,
    req.quantity,
    req.price,
    req.price,
    req.stopLoss ?? null,
    req.takeProfit ?? null,
    fees,
    bot.mode,
    provider,
    req.strategyId ?? null,
    req.strategyName ?? 'Manual / Direct',
    req.aiReasoning ?? null,
    now
  );

  logExecution(
    'TRADE',
    'ORDER_FILLED',
    `Executed ${req.side} ${req.quantity} ${req.symbol} @ ${req.price} (${bot.mode})`,
    { orderId, positionId, provider }
  );

  return {
    ok: true,
    orderId,
    positionId,
    status: 'FILLED',
    message: `Executed ${req.side} ${req.quantity} ${req.symbol} @ ${req.price}.`,
  };
}

export function approvePendingOrder(orderId: string): ExecutionOutcome {
  const order = db.prepare("SELECT * FROM orders WHERE id = ? AND status = 'PENDING_APPROVAL'").get(orderId) as
    | {
        id: string;
        symbol: string;
        market_type: MarketType;
        side: TradeSide;
        order_type: 'MARKET' | 'LIMIT' | 'STOP';
        quantity: number;
        price: number;
        stop_loss: number | null;
        take_profit: number | null;
        strategy_id: string | null;
        ai_reasoning: string | null;
        risk_reward: number | null;
        confidence: number | null;
      }
    | undefined;

  if (!order) {
    return { ok: false, message: 'Pending order not found.' };
  }

  db.prepare("UPDATE orders SET status = 'CANCELLED' WHERE id = ?").run(orderId);
  return placeOrder({
    symbol: order.symbol,
    marketType: order.market_type,
    side: order.side,
    orderType: order.order_type,
    quantity: order.quantity,
    price: order.price,
    stopLoss: order.stop_loss,
    takeProfit: order.take_profit,
    strategyId: order.strategy_id,
    aiReasoning: order.ai_reasoning,
    riskReward: order.risk_reward,
    confidence: order.confidence,
    isManualOverride: true,
  });
}

export function closePosition(positionId: string, exitPrice: number, reason = 'Manual close'): ExecutionOutcome {
  const pos = db.prepare("SELECT * FROM positions WHERE id = ? AND status = 'OPEN'").get(positionId) as
    | {
        id: string;
        symbol: string;
        market_type: MarketType;
        side: TradeSide;
        quantity: number;
        entry_price: number;
        fees: number;
        mode: TradingMode;
        provider: string;
        strategy_id: string | null;
        strategy_name: string | null;
        ai_reasoning: string | null;
        opened_at: string;
      }
    | undefined;

  if (!pos) return { ok: false, message: 'Open position not found.' };

  const now = new Date().toISOString();
  const diff = pos.side === 'BUY' ? exitPrice - pos.entry_price : pos.entry_price - exitPrice;
  const grossPnl = diff * pos.quantity;
  const exitFee = Number((((pos.quantity * exitPrice) * 10) / 10000).toFixed(4));
  const totalFees = pos.fees + exitFee;
  const netPnl = Number((grossPnl - exitFee).toFixed(4));
  const notional = pos.entry_price * pos.quantity;
  const pnlPct = notional > 0 ? Number(((netPnl / notional) * 100).toFixed(2)) : 0;

  db.prepare(`
    UPDATE positions
    SET status = 'CLOSED', current_price = ?, unrealized_pnl = 0, closed_at = ?
    WHERE id = ?
  `).run(exitPrice, now, pos.id);

  const histId = `trd-${uuidv4().slice(0, 10)}`;
  db.prepare(`
    INSERT INTO trade_history (
      id, symbol, market_type, side, entry_price, exit_price, quantity,
      pnl, pnl_pct, fees, mode, provider, strategy_id, strategy_name, ai_reasoning,
      opened_at, closed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    histId,
    pos.symbol,
    pos.market_type,
    pos.side,
    pos.entry_price,
    exitPrice,
    pos.quantity,
    netPnl,
    pnlPct,
    totalFees,
    pos.mode,
    pos.provider,
    pos.strategy_id,
    pos.strategy_name,
    pos.ai_reasoning,
    pos.opened_at,
    now
  );

  if (pos.mode === 'PAPER') {
    const returnCapital = pos.entry_price * pos.quantity + netPnl;
    db.prepare('UPDATE paper_account SET available_balance = available_balance + ?, updated_at = ? WHERE id = 1').run(
      returnCapital,
      now
    );
  }

  logExecution(
    'TRADE',
    'POSITION_CLOSED',
    `Closed ${pos.side} ${pos.symbol} @ ${exitPrice} | PnL: $${netPnl.toFixed(2)} (${reason})`,
    { positionId: pos.id, histId, netPnl }
  );

  return { ok: true, message: `Position closed. Net PnL: $${netPnl.toFixed(2)}` };
}

export function executeEmergencyStop(policy: 'CLOSE_ALL' | 'HOLD_WITH_SL' | 'CANCEL_ORDERS_ONLY'): void {
  const now = new Date().toISOString();
  db.prepare("UPDATE bot_state SET status = 'EMERGENCY_STOP', emergency_policy = ?, updated_at = ? WHERE id = 1").run(
    policy,
    now
  );

  // Cancel all pending / open orders immediately
  db.prepare("UPDATE orders SET status = 'CANCELLED' WHERE status IN ('OPEN', 'PENDING_APPROVAL')").run();

  if (policy === 'CLOSE_ALL') {
    const openPositions = db.prepare("SELECT id, current_price FROM positions WHERE status = 'OPEN'").all() as Array<{
      id: string;
      current_price: number;
    }>;
    for (const p of openPositions) {
      closePosition(p.id, p.current_price, 'Emergency Stop CLOSE_ALL policy');
    }
  }

  logExecution('RISK', 'EMERGENCY_STOP', `EMERGENCY STOP triggered with policy: ${policy}`);
}
