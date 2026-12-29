import { db } from '../db/database.js';
import { MarketType, TradeSide } from '../markets/types.js';

export interface RiskCheckInput {
  symbol: string;
  marketType: MarketType;
  side: TradeSide;
  quantity: number;
  price: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  strategyId?: string | null;
  isManualOverride?: boolean;
}

export interface RiskCheckResult {
  allowed: boolean;
  reason?: string;
}

const recentOrderFingerprints = new Map<string, number>();

export function getSetting(key: string, fallback: string): string {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function checkRiskLimits(input: RiskCheckInput): RiskCheckResult {
  const bot = db.prepare('SELECT status, mode FROM bot_state WHERE id = 1').get() as {
    status: string;
    mode: string;
  };

  if (bot.status === 'EMERGENCY_STOP') {
    return { allowed: false, reason: 'Emergency Stop is active. New orders are blocked.' };
  }

  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    return { allowed: false, reason: 'Order quantity must be positive.' };
  }

  if (!Number.isFinite(input.price) || input.price <= 0) {
    return { allowed: false, reason: 'Invalid market or limit price.' };
  }

  const notionalUsd = input.quantity * input.price;
  const globalMaxPosUsd = Number(getSetting('global_max_position_usd', '10000'));
  if (notionalUsd > globalMaxPosUsd) {
    return {
      allowed: false,
      reason: `Order notional ($${notionalUsd.toFixed(2)}) exceeds global max position limit ($${globalMaxPosUsd}).`,
    };
  }

  const enforceSl = getSetting('enforce_stop_loss', 'true') === 'true';
  if (enforceSl && (!input.stopLoss || input.stopLoss <= 0)) {
    return { allowed: false, reason: 'Stop-loss is mandatory under active risk policy.' };
  }

  // Open positions cap
  const globalMaxOpen = Number(getSetting('global_max_open_positions', '8'));
  const openCount = (
    db.prepare("SELECT COUNT(*) as cnt FROM positions WHERE status = 'OPEN'").get() as { cnt: number }
  ).cnt;
  if (openCount >= globalMaxOpen) {
    return {
      allowed: false,
      reason: `Maximum open positions limit reached (${openCount}/${globalMaxOpen}).`,
    };
  }

  // Daily loss cap
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const realizedToday = (
    db
      .prepare("SELECT COALESCE(SUM(pnl), 0) as total FROM trade_history WHERE closed_at LIKE ?")
      .get(`${todayPrefix}%`) as { total: number }
  ).total;
  const unrealized = (
    db
      .prepare("SELECT COALESCE(SUM(unrealized_pnl), 0) as total FROM positions WHERE status = 'OPEN'")
      .get() as { total: number }
  ).total;
  const todayPnl = realizedToday + unrealized;
  const maxDailyLossUsd = Number(getSetting('global_max_daily_loss_usd', '3000'));
  if (todayPnl <= -Math.abs(maxDailyLossUsd)) {
    return {
      allowed: false,
      reason: `Daily loss limit reached ($${todayPnl.toFixed(2)} <= -$${maxDailyLossUsd}).`,
    };
  }

  // Strategy-specific limits
  if (input.strategyId) {
    const strat = db.prepare('SELECT * FROM strategies WHERE id = ?').get(input.strategyId) as
      | {
          max_daily_trades: number;
          max_position_size_usd: number;
          max_open_positions: number;
        }
      | undefined;

    if (strat) {
      if (notionalUsd > strat.max_position_size_usd && !input.isManualOverride) {
        return {
          allowed: false,
          reason: `Notional ($${notionalUsd.toFixed(2)}) exceeds strategy cap ($${strat.max_position_size_usd}).`,
        };
      }
      const todayTrades = (
        db
          .prepare("SELECT COUNT(*) as cnt FROM orders WHERE created_at LIKE ? AND status != 'REJECTED'")
          .get(`${todayPrefix}%`) as { cnt: number }
      ).cnt;
      if (todayTrades >= strat.max_daily_trades && !input.isManualOverride) {
        return {
          allowed: false,
          reason: `Strategy daily trade limit reached (${todayTrades}/${strat.max_daily_trades}).`,
        };
      }
    }
  }

  // Duplicate order protection (5 second window for identical symbol+side)
  if (!input.isManualOverride) {
    const fp = `${input.symbol}:${input.side}`;
    const lastTs = recentOrderFingerprints.get(fp);
    const now = Date.now();
    if (lastTs && now - lastTs < 5000) {
      return { allowed: false, reason: 'Duplicate order prevented within 5s cooldown window.' };
    }
    recentOrderFingerprints.set(fp, now);
  }

  return { allowed: true };
}

export function calculatePositionSize(
  accountBalanceUsd: number,
  riskPct: number,
  entryPrice: number,
  stopLoss: number,
  maxPositionUsd: number
): number {
  if (entryPrice <= 0) return 0;
  const riskUsd = accountBalanceUsd * (riskPct / 100);
  const slDist = Math.abs(entryPrice - stopLoss);
  let notional = slDist > 0 ? (riskUsd / slDist) * entryPrice : maxPositionUsd;
  notional = Math.min(notional, maxPositionUsd, accountBalanceUsd * 0.25);
  return Math.max(0, Number((notional / entryPrice).toFixed(6)));
}
