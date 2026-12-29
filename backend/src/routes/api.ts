import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { db, logExecution } from '../db/database.js';
import { fetchCryptoCandles, fetchCryptoTickers, getSupportedCryptoPairs } from '../markets/cryptoFeed.js';
import { fetchForexCandles, fetchForexTickers, FOREX_PAIRS } from '../markets/forexFeed.js';
import { fetchTrendingMemeCoins } from '../markets/memecoinFeed.js';
import { analyzeCandles, generateTradeSignal } from '../engine/indicators.js';
import {
  approvePendingOrder,
  closePosition,
  executeEmergencyStop,
  placeOrder,
} from '../engine/executionService.js';
import {
  verifyExchangeConnection,
  verifyForexBridgeConnection,
  verifyWalletAddress,
} from '../integrations/connectors.js';
import { handleAiCommand } from '../engine/aiIntelligence.js';
import { encryptSecret, generateSecureToken, maskSecret } from '../utils/crypto.js';

export const apiRouter = Router();

// --- OVERVIEW ---
apiRouter.get('/overview', async (_req, res) => {
  const bot = db.prepare('SELECT * FROM bot_state WHERE id = 1').get() as Record<string, unknown>;
  const paper = db.prepare('SELECT * FROM paper_account WHERE id = 1').get() as {
    initial_balance: number;
    available_balance: number;
    currency: string;
  };
  const openPositions = db.prepare("SELECT * FROM positions WHERE status = 'OPEN'").all() as Array<{
    entry_price: number;
    quantity: number;
    unrealized_pnl: number;
  }>;
  const history = db.prepare('SELECT pnl, closed_at FROM trade_history').all() as Array<{
    pnl: number;
    closed_at: string;
  }>;
  const activeStrategy = bot.active_strategy_id
    ? db.prepare('SELECT id, name, market_type, trading_style, risk_profile FROM strategies WHERE id = ?').get(
        String(bot.active_strategy_id)
      )
    : null;
  const connectedCount = (
    db.prepare("SELECT COUNT(*) as cnt FROM connections WHERE status = 'CONNECTED'").get() as { cnt: number }
  ).cnt;

  const unrealizedPnl = openPositions.reduce((s, p) => s + p.unrealized_pnl, 0);
  const lockedMargin = openPositions.reduce((s, p) => s + p.entry_price * p.quantity, 0);
  const totalEquity = paper.available_balance + lockedMargin + unrealizedPnl;
  const totalRealizedPnl = history.reduce((s, h) => s + h.pnl, 0);
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const todayRealized = history
    .filter((h) => h.closed_at.startsWith(todayPrefix))
    .reduce((s, h) => s + h.pnl, 0);

  const wins = history.filter((h) => h.pnl > 0);
  const losses = history.filter((h) => h.pnl <= 0);
  const winRate = history.length > 0 ? Number(((wins.length / history.length) * 100).toFixed(1)) : 0;
  const avgProfit = wins.length > 0 ? wins.reduce((s, w) => s + w.pnl, 0) / wins.length : 0;
  const avgLoss = losses.length > 0 ? losses.reduce((s, l) => s + l.pnl, 0) / losses.length : 0;

  const cryptoTickers = await fetchCryptoTickers();

  res.json({
    account: {
      totalBalance: Number((paper.available_balance + lockedMargin).toFixed(2)),
      availableBalance: Number(paper.available_balance.toFixed(2)),
      totalEquity: Number(totalEquity.toFixed(2)),
      totalPnl: Number((totalRealizedPnl + unrealizedPnl).toFixed(2)),
      todayPnl: Number((todayRealized + unrealizedPnl).toFixed(2)),
      unrealizedPnl: Number(unrealizedPnl.toFixed(2)),
      currency: paper.currency,
    },
    stats: {
      totalTrades: history.length,
      winningTrades: wins.length,
      losingTrades: losses.length,
      winRate,
      avgProfit: Number(avgProfit.toFixed(2)),
      avgLoss: Number(avgLoss.toFixed(2)),
    },
    bot: {
      ...bot,
      connectedAccounts: connectedCount,
      activeStrategy,
    },
    markets: cryptoTickers.slice(0, 6),
  });
});

// --- MARKETS ---
apiRouter.get('/markets/crypto', async (_req, res) => {
  const tickers = await fetchCryptoTickers();
  res.json({ pairs: getSupportedCryptoPairs(), tickers });
});

apiRouter.get('/markets/forex', async (_req, res) => {
  const tickers = await fetchForexTickers();
  res.json({ pairs: FOREX_PAIRS, tickers });
});

apiRouter.get('/markets/memecoins', async (req, res) => {
  const chain = req.query.chain as 'solana' | 'ethereum' | 'base' | undefined;
  const q = req.query.q as string | undefined;
  const tokens = await fetchTrendingMemeCoins(chain, q);
  res.json({ tokens });
});

apiRouter.get('/markets/candles', async (req, res) => {
  const symbol = String(req.query.symbol || 'BTCUSDT');
  const marketType = String(req.query.marketType || (symbol.includes('/') ? 'FOREX' : 'CRYPTO'));
  const timeframe = String(req.query.timeframe || '15m');

  const data =
    marketType === 'FOREX'
      ? await fetchForexCandles(symbol, 90)
      : await fetchCryptoCandles(symbol, timeframe, 120);

  const indicators = data.candles.length >= 15 ? analyzeCandles(data.candles) : null;
  const signal =
    data.candles.length >= 26
      ? generateTradeSignal(symbol, marketType as 'CRYPTO' | 'FOREX', data.candles, 1.5, 3.0)
      : null;

  res.json({
    symbol,
    marketType,
    timeframe,
    ...data,
    indicators,
    signal,
  });
});

// --- BOT CONTROLS ---
apiRouter.get('/bot/state', (_req, res) => {
  const bot = db.prepare('SELECT * FROM bot_state WHERE id = 1').get();
  res.json(bot);
});

apiRouter.post('/bot/start', (_req, res) => {
  const now = new Date().toISOString();
  db.prepare("UPDATE bot_state SET status = 'RUNNING', started_at = ?, updated_at = ? WHERE id = 1").run(now, now);
  logExecution('INFO', 'BOT_CONTROL', 'Trading bot STARTED');
  res.json(db.prepare('SELECT * FROM bot_state WHERE id = 1').get());
});

apiRouter.post('/bot/pause', (_req, res) => {
  const now = new Date().toISOString();
  db.prepare("UPDATE bot_state SET status = 'PAUSED', updated_at = ? WHERE id = 1").run(now);
  logExecution('INFO', 'BOT_CONTROL', 'Trading bot PAUSED');
  res.json(db.prepare('SELECT * FROM bot_state WHERE id = 1').get());
});

apiRouter.post('/bot/stop', (_req, res) => {
  const now = new Date().toISOString();
  db.prepare("UPDATE bot_state SET status = 'STOPPED', updated_at = ? WHERE id = 1").run(now);
  logExecution('INFO', 'BOT_CONTROL', 'Trading bot STOPPED');
  res.json(db.prepare('SELECT * FROM bot_state WHERE id = 1').get());
});

apiRouter.post('/bot/emergency-stop', (req, res) => {
  const policy = (req.body?.policy as 'CLOSE_ALL' | 'HOLD_WITH_SL' | 'CANCEL_ORDERS_ONLY') || 'HOLD_WITH_SL';
  executeEmergencyStop(policy);
  res.json(db.prepare('SELECT * FROM bot_state WHERE id = 1').get());
});

apiRouter.post('/bot/mode', (req, res) => {
  const mode = String(req.body?.mode || '').toUpperCase();
  if (!['PAPER', 'ASSISTED', 'AUTONOMOUS'].includes(mode)) {
    res.status(400).json({ error: 'Invalid mode. Must be PAPER, ASSISTED, or AUTONOMOUS.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE bot_state SET mode = ?, updated_at = ? WHERE id = 1').run(mode, now);
  logExecution('INFO', 'BOT_CONTROL', `Trading mode switched to ${mode}`);
  res.json(db.prepare('SELECT * FROM bot_state WHERE id = 1').get());
});

// --- ORDERS & POSITIONS ---
const OrderSchema = z.object({
  symbol: z.string().min(2),
  marketType: z.enum(['CRYPTO', 'FOREX', 'MEMECOIN']).default('CRYPTO'),
  side: z.enum(['BUY', 'SELL']),
  orderType: z.enum(['MARKET', 'LIMIT', 'STOP']).default('MARKET'),
  quantity: z.number().positive(),
  price: z.number().positive(),
  stopLoss: z.number().positive().nullable().optional(),
  takeProfit: z.number().positive().nullable().optional(),
  isManualOverride: z.boolean().optional(),
});

apiRouter.get('/orders', (_req, res) => {
  const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 100').all();
  res.json({ orders });
});

apiRouter.post('/orders', (req, res) => {
  const parsed = OrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, message: parsed.error.issues[0]?.message || 'Invalid order payload' });
    return;
  }
  const outcome = placeOrder({
    ...parsed.data,
    isManualOverride: parsed.data.isManualOverride ?? true,
  });
  res.status(outcome.ok ? 200 : 400).json(outcome);
});

apiRouter.post('/orders/:id/approve', (req, res) => {
  const outcome = approvePendingOrder(req.params.id);
  res.status(outcome.ok ? 200 : 400).json(outcome);
});

apiRouter.post('/orders/:id/cancel', (req, res) => {
  const info = db
    .prepare("UPDATE orders SET status = 'CANCELLED' WHERE id = ? AND status IN ('OPEN', 'PENDING_APPROVAL')")
    .run(req.params.id);
  if (info.changes === 0) {
    res.status(404).json({ ok: false, message: 'Active or pending order not found' });
    return;
  }
  logExecution('INFO', 'ORDER_CANCELLED', `Cancelled order ${req.params.id}`);
  res.json({ ok: true, message: 'Order cancelled.' });
});

apiRouter.get('/positions', (req, res) => {
  const status = req.query.status ? String(req.query.status).toUpperCase() : 'OPEN';
  const positions = db
    .prepare('SELECT * FROM positions WHERE status = ? ORDER BY opened_at DESC LIMIT 100')
    .all(status);
  res.json({ positions });
});

apiRouter.post('/positions/:id/close', async (req, res) => {
  const pos = db.prepare("SELECT * FROM positions WHERE id = ? AND status = 'OPEN'").get(req.params.id) as
    | { id: string; symbol: string; market_type: string; current_price: number }
    | undefined;
  if (!pos) {
    res.status(404).json({ ok: false, message: 'Open position not found' });
    return;
  }
  let exitPrice = Number(req.body?.exitPrice) || pos.current_price;
  if (pos.market_type === 'CRYPTO') {
    const tickers = await fetchCryptoTickers();
    const match = tickers.find((t) => t.symbol === pos.symbol);
    if (match) exitPrice = match.price;
  }
  const outcome = closePosition(pos.id, exitPrice, 'Manual close from terminal');
  res.status(outcome.ok ? 200 : 400).json(outcome);
});

// --- STRATEGIES ---
apiRouter.get('/strategies', (_req, res) => {
  const rows = db.prepare('SELECT * FROM strategies ORDER BY is_active DESC, created_at ASC').all() as Array<
    Record<string, unknown>
  >;
  const strategies = rows.map((r) => ({
    ...r,
    pairs: JSON.parse(String(r.pairs || '[]')),
    is_active: Boolean(r.is_active),
    is_template: Boolean(r.is_template),
  }));
  res.json({ strategies });
});

apiRouter.post('/strategies', (req, res) => {
  const b = req.body;
  const id = `strat-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO strategies (
      id, name, description, market_type, trading_style, risk_profile, pairs,
      max_daily_trades, max_daily_loss_pct, max_position_size_usd,
      stop_loss_pct, take_profit_pct, min_risk_reward, max_open_positions,
      trading_hours, timeframe, is_active, is_template, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
  `).run(
    id,
    b.name || 'Custom Strategy',
    b.description || 'User-configured autonomous strategy',
    b.market_type || 'CRYPTO',
    b.trading_style || 'DAY_TRADING',
    b.risk_profile || 'MODERATE',
    JSON.stringify(b.pairs || ['BTCUSDT', 'ETHUSDT']),
    Number(b.max_daily_trades ?? 10),
    Number(b.max_daily_loss_pct ?? 3.0),
    Number(b.max_position_size_usd ?? 3000),
    Number(b.stop_loss_pct ?? 1.5),
    Number(b.take_profit_pct ?? 3.0),
    Number(b.min_risk_reward ?? 1.8),
    Number(b.max_open_positions ?? 4),
    b.trading_hours || '24/7',
    b.timeframe || '15m',
    now
  );
  res.status(201).json({ ok: true, id });
});

apiRouter.post('/strategies/:id/activate', (req, res) => {
  const exists = db.prepare('SELECT id, name FROM strategies WHERE id = ?').get(req.params.id) as
    | { id: string; name: string }
    | undefined;
  if (!exists) {
    res.status(404).json({ ok: false, message: 'Strategy not found' });
    return;
  }
  db.prepare('UPDATE strategies SET is_active = 0').run();
  db.prepare('UPDATE strategies SET is_active = 1 WHERE id = ?').run(req.params.id);
  db.prepare('UPDATE bot_state SET active_strategy_id = ?, updated_at = ? WHERE id = 1').run(
    req.params.id,
    new Date().toISOString()
  );
  logExecution('INFO', 'STRATEGY', `Activated strategy: ${exists.name}`);
  res.json({ ok: true });
});

apiRouter.get('/strategies/performance', (_req, res) => {
  const perf = db
    .prepare(`
      SELECT
        COALESCE(strategy_name, 'Manual / Direct') as strategy_name,
        COUNT(*) as total_trades,
        SUM(CASE WHEN pnl > 0 THEN 1 ELSE 0 END) as wins,
        SUM(pnl) as net_pnl,
        AVG(pnl) as avg_pnl
      FROM trade_history
      GROUP BY COALESCE(strategy_name, 'Manual / Direct')
    `)
    .all();
  res.json({ performance: perf });
});

// --- PORTFOLIO & TRADE HISTORY ---
apiRouter.get('/portfolio', (_req, res) => {
  const paper = db.prepare('SELECT * FROM paper_account WHERE id = 1').get() as {
    initial_balance: number;
    available_balance: number;
  };
  const openPositions = db.prepare("SELECT * FROM positions WHERE status = 'OPEN'").all() as Array<{
    symbol: string;
    market_type: string;
    entry_price: number;
    quantity: number;
    unrealized_pnl: number;
  }>;
  const history = db.prepare('SELECT pnl, closed_at FROM trade_history ORDER BY closed_at ASC').all() as Array<{
    pnl: number;
    closed_at: string;
  }>;

  const unrealizedPnl = openPositions.reduce((s, p) => s + p.unrealized_pnl, 0);
  const realizedPnl = history.reduce((s, h) => s + h.pnl, 0);
  const lockedCapital = openPositions.reduce((s, p) => s + p.entry_price * p.quantity, 0);
  const totalValue = paper.available_balance + lockedCapital + unrealizedPnl;

  const allocationMap = new Map<string, number>();
  allocationMap.set('USDT (Available)', paper.available_balance);
  for (const p of openPositions) {
    allocationMap.set(p.symbol, (allocationMap.get(p.symbol) || 0) + p.entry_price * p.quantity + p.unrealized_pnl);
  }

  let runningEquity = paper.initial_balance;
  const equityCurve = [{ time: 'Start', equity: runningEquity }];
  for (const h of history) {
    runningEquity += h.pnl;
    equityCurve.push({ time: h.closed_at.slice(0, 16).replace('T', ' '), equity: Number(runningEquity.toFixed(2)) });
  }

  res.json({
    totalValue: Number(totalValue.toFixed(2)),
    availableFunds: Number(paper.available_balance.toFixed(2)),
    realizedPnl: Number(realizedPnl.toFixed(2)),
    unrealizedPnl: Number(unrealizedPnl.toFixed(2)),
    allocation: Array.from(allocationMap.entries()).map(([asset, value]) => ({
      asset,
      value: Number(value.toFixed(2)),
    })),
    openPositions,
    equityCurve,
  });
});

apiRouter.get('/history', (req, res) => {
  const market = req.query.market ? String(req.query.market).toUpperCase() : '';
  const result = req.query.result ? String(req.query.result).toUpperCase() : '';
  const dateFrom = req.query.dateFrom ? String(req.query.dateFrom) : '';

  let sql = 'SELECT * FROM trade_history WHERE 1=1';
  const params: string[] = [];
  if (market) {
    sql += ' AND market_type = ?';
    params.push(market);
  }
  if (result === 'WIN') {
    sql += ' AND pnl > 0';
  } else if (result === 'LOSS') {
    sql += ' AND pnl <= 0';
  }
  if (dateFrom) {
    sql += ' AND closed_at >= ?';
    params.push(dateFrom);
  }
  sql += ' ORDER BY closed_at DESC LIMIT 200';
  const trades = db.prepare(sql).all(...params);
  res.json({ trades });
});

// --- CONNECTIONS ---
apiRouter.get('/connections', (_req, res) => {
  const rows = db.prepare('SELECT * FROM connections ORDER BY created_at DESC').all() as Array<
    Record<string, unknown>
  >;
  const safe = rows.map((r) => ({
    id: r.id,
    provider: r.provider,
    category: r.category,
    label: r.label,
    status: r.status,
    maskedKey: r.encrypted_api_key ? maskSecret('••••' + String(r.encrypted_api_key).slice(-6)) : null,
    metadata: JSON.parse(String(r.metadata || '{}')),
    permissions: JSON.parse(String(r.permissions || '{}')),
    lastVerifiedAt: r.last_verified_at,
    lastError: r.last_error,
    createdAt: r.created_at,
  }));
  res.json({ connections: safe });
});

apiRouter.post('/connections', async (req, res) => {
  const { provider, category, label, apiKey, apiSecret, passphrase, bridgeUrl, accountId, walletAddress } = req.body;
  if (!provider || !category) {
    res.status(400).json({ ok: false, message: 'Provider and category are required.' });
    return;
  }

  let verification;
  const metadata: Record<string, unknown> = {};

  if (category === 'EXCHANGE') {
    verification = await verifyExchangeConnection(provider, apiKey || '', apiSecret || '', passphrase);
    if (verification.balances) metadata.balances = verification.balances;
  } else if (category === 'FOREX') {
    verification = await verifyForexBridgeConnection(provider, bridgeUrl || '', apiKey || '', accountId || '');
    metadata.bridgeUrl = bridgeUrl;
    metadata.accountId = accountId;
  } else if (category === 'WALLET') {
    verification = verifyWalletAddress(provider, walletAddress || apiKey || '');
    metadata.walletAddress = walletAddress || apiKey;
  } else {
    res.status(400).json({ ok: false, message: 'Invalid connection category.' });
    return;
  }

  const id = `conn-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO connections (
      id, provider, category, label, status, encrypted_api_key, encrypted_api_secret,
      encrypted_passphrase, metadata, permissions, last_verified_at, last_error, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(provider).toUpperCase(),
    category,
    label || `${provider} Account`,
    verification.status,
    apiKey ? encryptSecret(apiKey) : null,
    apiSecret ? encryptSecret(apiSecret) : null,
    passphrase ? encryptSecret(passphrase) : null,
    JSON.stringify(metadata),
    JSON.stringify(verification.permissions || { read: true, trade: true, withdraw: false }),
    now,
    verification.status === 'CONNECTED' ? null : verification.message,
    now
  );

  logExecution(
    verification.status === 'CONNECTED' ? 'INFO' : 'WARN',
    'CONNECTION',
    `${provider} (${category}) -> ${verification.status}: ${verification.message}`
  );

  res.json({
    ok: verification.status === 'CONNECTED',
    id,
    status: verification.status,
    message: verification.message,
  });
});

apiRouter.delete('/connections/:id', (req, res) => {
  db.prepare('DELETE FROM connections WHERE id = ?').run(req.params.id);
  logExecution('INFO', 'CONNECTION', `Disconnected integration ${req.params.id}`);
  res.json({ ok: true });
});

// --- TRADINGVIEW WEBHOOKS ---
apiRouter.get('/webhooks/configs', (_req, res) => {
  const configs = db.prepare('SELECT * FROM webhook_configs ORDER BY created_at DESC').all();
  res.json({ configs });
});

apiRouter.post('/webhooks/configs', (req, res) => {
  const id = `wh-${uuidv4().slice(0, 8)}`;
  const token = generateSecureToken(20);
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO webhook_configs (id, name, token, enabled, auto_execute, default_mode, created_at)
    VALUES (?, ?, ?, 1, ?, ?, ?)
  `).run(id, req.body?.name || 'TradingView Webhook', token, req.body?.autoExecute ? 1 : 0, 'ASSISTED', now);
  res.status(201).json({ ok: true, id, token });
});

apiRouter.post('/webhooks/tradingview', async (req, res) => {
  const token = String(req.headers['x-webhook-token'] || req.body?.token || '');
  if (!token) {
    res.status(401).json({ ok: false, message: 'Missing webhook authentication token' });
    return;
  }

  const config = db
    .prepare('SELECT * FROM webhook_configs WHERE token = ? AND enabled = 1')
    .get(token) as { id: string; auto_execute: number } | undefined;

  if (!config) {
    logExecution('WARN', 'WEBHOOK', 'Rejected TradingView webhook with invalid or disabled token');
    res.status(403).json({ ok: false, message: 'Invalid or disabled webhook token' });
    return;
  }

  const symbol = String(req.body?.symbol || '').toUpperCase();
  const side = String(req.body?.side || req.body?.action || '').toUpperCase() as 'BUY' | 'SELL';
  const sizeUsd = Number(req.body?.sizeUsd || req.body?.size || 500);
  let price = Number(req.body?.price || 0);
  const stopLoss = req.body?.stopLoss ? Number(req.body.stopLoss) : undefined;
  const takeProfit = req.body?.takeProfit ? Number(req.body.takeProfit) : undefined;

  if (!symbol || !['BUY', 'SELL'].includes(side)) {
    res.status(400).json({ ok: false, message: 'Webhook requires valid symbol and side (BUY/SELL).' });
    return;
  }

  if (price <= 0) {
    const tickers = await fetchCryptoTickers();
    const t = tickers.find((x) => x.symbol === symbol);
    price = t?.price || 0;
  }

  if (price <= 0) {
    res.status(400).json({ ok: false, message: `Unable to resolve market price for ${symbol}` });
    return;
  }

  const quantity = Number((sizeUsd / price).toFixed(6));
  const sl = stopLoss || (side === 'BUY' ? price * 0.985 : price * 1.015);
  const tp = takeProfit || (side === 'BUY' ? price * 1.03 : price * 0.97);

  db.prepare('UPDATE webhook_configs SET last_triggered_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    config.id
  );

  const outcome = placeOrder({
    symbol,
    marketType: symbol.includes('/') ? 'FOREX' : 'CRYPTO',
    side,
    orderType: 'MARKET',
    quantity,
    price,
    stopLoss: sl,
    takeProfit: tp,
    aiReasoning: 'Triggered via authenticated TradingView Webhook alert',
    forceApprovalQueue: config.auto_execute === 0,
    isManualOverride: config.auto_execute === 1,
  });

  res.status(outcome.ok ? 200 : 400).json(outcome);
});

// --- AI INTELLIGENCE & SIGNALS ---
apiRouter.post('/ai/command', async (req, res) => {
  const prompt = String(req.body?.prompt || '');
  if (!prompt.trim()) {
    res.status(400).json({ error: 'Prompt is required' });
    return;
  }
  const result = await handleAiCommand(prompt);
  res.json(result);
});

apiRouter.get('/ai/signals', (_req, res) => {
  const rows = db.prepare('SELECT * FROM ai_signals ORDER BY created_at DESC LIMIT 50').all() as Array<
    Record<string, unknown>
  >;
  res.json({
    signals: rows.map((r) => ({
      ...r,
      indicators: JSON.parse(String(r.indicators || '{}')),
    })),
  });
});

// --- SETTINGS & LOGS ---
apiRouter.get('/settings', (_req, res) => {
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{ key: string; value: string }>;
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ settings });
});

apiRouter.post('/settings', (req, res) => {
  const updates = req.body?.settings as Record<string, string> | undefined;
  if (!updates || typeof updates !== 'object') {
    res.status(400).json({ ok: false });
    return;
  }
  const now = new Date().toISOString();
  const stmt = db.prepare(
    'INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  );
  for (const [k, v] of Object.entries(updates)) {
    stmt.run(k, String(v), now);
  }
  logExecution('INFO', 'SETTINGS', 'Updated system & risk settings');
  res.json({ ok: true });
});

apiRouter.post('/settings/reset-paper', (_req, res) => {
  const now = new Date().toISOString();
  db.prepare('UPDATE paper_account SET available_balance = initial_balance, updated_at = ? WHERE id = 1').run(now);
  db.prepare("UPDATE positions SET status = 'CLOSED', closed_at = ? WHERE status = 'OPEN'").run(now);
  db.prepare("UPDATE orders SET status = 'CANCELLED' WHERE status IN ('OPEN', 'PENDING_APPROVAL')").run();
  logExecution('INFO', 'PAPER_RESET', 'Paper trading account reset to $100,000 USDT');
  res.json({ ok: true });
});

apiRouter.get('/logs', (_req, res) => {
  const logs = db.prepare('SELECT * FROM execution_logs ORDER BY created_at DESC LIMIT 100').all();
  res.json({ logs });
});
