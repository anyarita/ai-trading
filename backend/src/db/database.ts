import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { generateSecureToken } from '../utils/crypto.js';

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'ai_trading.db');
export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS bot_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      status TEXT NOT NULL DEFAULT 'STOPPED',
      mode TEXT NOT NULL DEFAULT 'PAPER',
      active_strategy_id TEXT,
      emergency_policy TEXT NOT NULL DEFAULT 'HOLD_WITH_SL',
      started_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS paper_account (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      initial_balance REAL NOT NULL DEFAULT 100000,
      available_balance REAL NOT NULL DEFAULT 100000,
      currency TEXT NOT NULL DEFAULT 'USDT',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS strategies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      market_type TEXT NOT NULL,
      trading_style TEXT NOT NULL,
      risk_profile TEXT NOT NULL,
      pairs TEXT NOT NULL,
      max_daily_trades INTEGER NOT NULL DEFAULT 12,
      max_daily_loss_pct REAL NOT NULL DEFAULT 3.0,
      max_position_size_usd REAL NOT NULL DEFAULT 5000,
      stop_loss_pct REAL NOT NULL DEFAULT 1.5,
      take_profit_pct REAL NOT NULL DEFAULT 3.0,
      min_risk_reward REAL NOT NULL DEFAULT 1.8,
      max_open_positions INTEGER NOT NULL DEFAULT 5,
      trading_hours TEXT NOT NULL DEFAULT '24/7',
      timeframe TEXT NOT NULL DEFAULT '15m',
      is_active INTEGER NOT NULL DEFAULT 0,
      is_template INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS connections (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      category TEXT NOT NULL,
      label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'DISCONNECTED',
      encrypted_api_key TEXT,
      encrypted_api_secret TEXT,
      encrypted_passphrase TEXT,
      metadata TEXT NOT NULL DEFAULT '{}',
      permissions TEXT NOT NULL DEFAULT '{"read":true,"trade":true,"withdraw":false}',
      last_verified_at TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS positions (
      id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL,
      market_type TEXT NOT NULL,
      side TEXT NOT NULL,
      quantity REAL NOT NULL,
      entry_price REAL NOT NULL,
      current_price REAL NOT NULL,
      stop_loss REAL,
      take_profit REAL,
      unrealized_pnl REAL NOT NULL DEFAULT 0,
      unrealized_pnl_pct REAL NOT NULL DEFAULT 0,
      fees REAL NOT NULL DEFAULT 0,
      mode TEXT NOT NULL,
      provider TEXT NOT NULL,
      strategy_id TEXT,
      strategy_name TEXT,
      ai_reasoning TEXT,
      status TEXT NOT NULL DEFAULT 'OPEN',
      opened_at TEXT NOT NULL,
      closed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      client_order_id TEXT UNIQUE NOT NULL,
      symbol TEXT NOT NULL,
      market_type TEXT NOT NULL,
      side TEXT NOT NULL,
      order_type TEXT NOT NULL,
      quantity REAL NOT NULL,
      price REAL NOT NULL,
      stop_loss REAL,
      take_profit REAL,
      status TEXT NOT NULL,
      mode TEXT NOT NULL,
      provider TEXT NOT NULL,
      strategy_id TEXT,
      ai_reasoning TEXT,
      risk_reward REAL,
      confidence REAL,
      fees REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      filled_at TEXT
    );

    CREATE TABLE IF NOT EXISTS trade_history (
      id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL,
      market_type TEXT NOT NULL,
      side TEXT NOT NULL,
      entry_price REAL NOT NULL,
      exit_price REAL NOT NULL,
      quantity REAL NOT NULL,
      pnl REAL NOT NULL,
      pnl_pct REAL NOT NULL,
      fees REAL NOT NULL,
      mode TEXT NOT NULL,
      provider TEXT NOT NULL,
      strategy_id TEXT,
      strategy_name TEXT,
      ai_reasoning TEXT,
      opened_at TEXT NOT NULL,
      closed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_signals (
      id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL,
      market_type TEXT NOT NULL,
      direction TEXT NOT NULL,
      confidence REAL NOT NULL,
      entry_price REAL NOT NULL,
      stop_loss REAL NOT NULL,
      take_profit REAL NOT NULL,
      risk_reward REAL NOT NULL,
      position_size_usd REAL NOT NULL,
      indicators TEXT NOT NULL,
      reasoning TEXT NOT NULL,
      action_taken TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS execution_logs (
      id TEXT PRIMARY KEY,
      level TEXT NOT NULL,
      category TEXT NOT NULL,
      message TEXT NOT NULL,
      details TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS webhook_configs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      token TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      auto_execute INTEGER NOT NULL DEFAULT 0,
      default_mode TEXT NOT NULL DEFAULT 'ASSISTED',
      last_triggered_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const now = new Date().toISOString();

  // Seed bot_state if missing
  const botRow = db.prepare('SELECT id FROM bot_state WHERE id = 1').get();
  if (!botRow) {
    db.prepare(`
      INSERT INTO bot_state (id, status, mode, active_strategy_id, emergency_policy, updated_at)
      VALUES (1, 'STOPPED', 'PAPER', 'strat-momentum-day', 'HOLD_WITH_SL', ?)
    `).run(now);
  }

  // Seed paper_account if missing
  const paperRow = db.prepare('SELECT id FROM paper_account WHERE id = 1').get();
  if (!paperRow) {
    db.prepare(`
      INSERT INTO paper_account (id, initial_balance, available_balance, currency, updated_at)
      VALUES (1, 100000, 100000, 'USDT', ?)
    `).run(now);
  }

  // Seed predefined strategy templates if empty
  const stratCount = db.prepare('SELECT COUNT(*) as cnt FROM strategies').get() as { cnt: number };
  if (stratCount.cnt === 0) {
    const insertStrat = db.prepare(`
      INSERT INTO strategies (
        id, name, description, market_type, trading_style, risk_profile, pairs,
        max_daily_trades, max_daily_loss_pct, max_position_size_usd,
        stop_loss_pct, take_profit_pct, min_risk_reward, max_open_positions,
        trading_hours, timeframe, is_active, is_template, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const templates = [
      [
        'strat-momentum-day',
        'Institutional Momentum Day Trader',
        'Combines EMA 9/21 crossover, RSI momentum confirmation, MACD histogram expansion, and ATR-normalized stop-losses on liquid crypto majors.',
        'CRYPTO',
        'DAY_TRADING',
        'MODERATE',
        JSON.stringify(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT']),
        12,
        3.0,
        5000,
        1.5,
        3.2,
        2.0,
        4,
        '24/7',
        '15m',
        1,
        1,
        now,
      ],
      [
        'strat-scalp-vwap',
        'High-Frequency Mean Reversion Scalper',
        'Targets Bollinger Band extremes and RSI oversold/overbought divergences on 5m timeframes with tight stops and rapid profit-taking.',
        'CRYPTO',
        'SCALPING',
        'AGGRESSIVE',
        JSON.stringify(['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT']),
        25,
        4.0,
        3000,
        0.8,
        1.6,
        1.8,
        5,
        '24/7',
        '5m',
        0,
        1,
        now,
      ],
      [
        'strat-swing-macro',
        'Macro Swing Trend Follower',
        'Captures multi-day directional trends using EMA 50/200 structure, support/resistance breakouts, and conservative risk sizing.',
        'CRYPTO',
        'SWING_TRADING',
        'CONSERVATIVE',
        JSON.stringify(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']),
        5,
        2.0,
        8000,
        2.5,
        6.0,
        2.2,
        3,
        '24/7',
        '1h',
        0,
        1,
        now,
      ],
      [
        'strat-forex-london',
        'London/NY Session FX Breakout',
        'Analyses major Forex pairs for trend continuation and mean-reversion setups with strict institutional drawdown caps.',
        'FOREX',
        'DAY_TRADING',
        'CONSERVATIVE',
        JSON.stringify(['EUR/USD', 'GBP/USD', 'USD/JPY', 'AUD/USD']),
        8,
        2.0,
        4000,
        0.6,
        1.5,
        2.2,
        3,
        '07:00-20:00 UTC',
        '1h',
        0,
        1,
        now,
      ],
      [
        'strat-memecoin-guard',
        'Risk-Gated On-Chain MemeCoin Momentum',
        'Filters Solana & Base tokens by minimum liquidity ($150k+), volume velocity, and scam-risk checks before generating assisted signals.',
        'MEMECOIN',
        'SCALPING',
        'AGGRESSIVE',
        JSON.stringify(['SOLANA_DEX', 'BASE_DEX']),
        6,
        2.5,
        1000,
        5.0,
        12.0,
        2.0,
        2,
        '24/7',
        '5m',
        0,
        1,
        now,
      ],
    ];

    for (const t of templates) {
      insertStrat.run(...t);
    }
  }

  // Seed default TradingView webhook config if empty
  const whCount = db.prepare('SELECT COUNT(*) as cnt FROM webhook_configs').get() as { cnt: number };
  if (whCount.cnt === 0) {
    db.prepare(`
      INSERT INTO webhook_configs (id, name, token, enabled, auto_execute, default_mode, created_at)
      VALUES ('wh-primary', 'Primary TradingView Alert Receiver', ?, 1, 0, 'ASSISTED', ?)
    `).run(generateSecureToken(20), now);
  }

  // Seed default risk & AI settings if empty
  const defaultSettings: Record<string, string> = {
    global_max_daily_loss_usd: '3000',
    global_max_open_positions: '8',
    global_max_position_usd: '10000',
    enforce_stop_loss: 'true',
    ai_provider: 'QUANT_ENGINE_LOCAL',
    ai_model: 'gpt-4o-mini',
    paper_fee_bps: '10',
  };
  const upsertSetting = db.prepare(`
    INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
  `);
  for (const [k, v] of Object.entries(defaultSettings)) {
    upsertSetting.run(k, v, now);
  }
}

export function logExecution(
  level: 'INFO' | 'WARN' | 'ERROR' | 'TRADE' | 'RISK',
  category: string,
  message: string,
  details?: unknown
): void {
  const id = `log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  db.prepare(`
    INSERT INTO execution_logs (id, level, category, message, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, level, category, message, details ? JSON.stringify(details) : null, new Date().toISOString());
}
