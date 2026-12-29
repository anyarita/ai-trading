export type NavTab =
  | 'overview'
  | 'bot'
  | 'markets'
  | 'terminal'
  | 'memecoin'
  | 'forex'
  | 'strategies'
  | 'portfolio'
  | 'history'
  | 'connections'
  | 'ai'
  | 'settings';

export type MarketType = 'CRYPTO' | 'FOREX' | 'MEMECOIN';
export type TradingMode = 'PAPER' | 'ASSISTED' | 'AUTONOMOUS';
export type BotStatus = 'RUNNING' | 'PAUSED' | 'STOPPED' | 'EMERGENCY_STOP';

export interface Ticker {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  marketType: MarketType;
  price: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  bid?: number;
  ask?: number;
  source: string;
  isDelayed: boolean;
  updatedAt: string;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TechnicalIndicators {
  rsi14: number;
  ema9: number;
  ema21: number;
  ema50: number;
  sma20: number;
  macd: { line: number; signal: number; histogram: number };
  bollinger: { upper: number; middle: number; lower: number; bandwidthPct: number };
  atr14: number;
  atrPct: number;
  support: number;
  resistance: number;
  trend: 'BULLISH' | 'BEARISH' | 'SIDEWAYS';
  volatility: 'LOW' | 'MODERATE' | 'HIGH';
}

export interface TradeSignal {
  symbol: string;
  marketType: MarketType;
  direction: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  riskReward: number;
  indicators: TechnicalIndicators;
  reasoning: string;
}

export interface Position {
  id: string;
  symbol: string;
  market_type: MarketType;
  side: 'BUY' | 'SELL';
  quantity: number;
  entry_price: number;
  current_price: number;
  stop_loss: number | null;
  take_profit: number | null;
  unrealized_pnl: number;
  unrealized_pnl_pct: number;
  fees: number;
  mode: TradingMode;
  provider: string;
  strategy_name: string | null;
  ai_reasoning: string | null;
  status: 'OPEN' | 'CLOSED';
  opened_at: string;
  closed_at: string | null;
}

export interface Order {
  id: string;
  client_order_id: string;
  symbol: string;
  market_type: MarketType;
  side: 'BUY' | 'SELL';
  order_type: 'MARKET' | 'LIMIT' | 'STOP';
  quantity: number;
  price: number;
  stop_loss: number | null;
  take_profit: number | null;
  status: 'PENDING_APPROVAL' | 'OPEN' | 'FILLED' | 'CANCELLED' | 'REJECTED';
  mode: TradingMode;
  provider: string;
  ai_reasoning: string | null;
  risk_reward: number | null;
  confidence: number | null;
  fees: number;
  created_at: string;
  filled_at: string | null;
}

export interface Strategy {
  id: string;
  name: string;
  description: string;
  market_type: MarketType;
  trading_style: 'SCALPING' | 'DAY_TRADING' | 'SWING_TRADING';
  risk_profile: 'CONSERVATIVE' | 'MODERATE' | 'AGGRESSIVE';
  pairs: string[];
  max_daily_trades: number;
  max_daily_loss_pct: number;
  max_position_size_usd: number;
  stop_loss_pct: number;
  take_profit_pct: number;
  min_risk_reward: number;
  max_open_positions: number;
  trading_hours: string;
  timeframe: string;
  is_active: boolean;
  is_template: boolean;
}

export interface MemeCoinToken {
  address: string;
  chain: 'solana' | 'ethereum' | 'base';
  symbol: string;
  name: string;
  priceUsd: number;
  priceChange5m: number;
  priceChange1h: number;
  priceChange24h: number;
  volume24h: number;
  liquidityUsd: number;
  fdv: number;
  marketCap: number;
  txns24hBuys: number;
  txns24hSells: number;
  pairAddress: string;
  dexId: string;
  url: string;
  riskScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  riskFlags: string[];
  contractVerifiedNote: string;
  honeypotNote: string;
}

export interface ConnectionItem {
  id: string;
  provider: string;
  category: 'EXCHANGE' | 'FOREX' | 'WALLET';
  label: string;
  status: 'CONNECTED' | 'DISCONNECTED' | 'AUTH_FAILED' | 'PENDING' | 'UNAVAILABLE';
  maskedKey: string | null;
  metadata: Record<string, unknown>;
  permissions: { read?: boolean; trade?: boolean; withdraw?: boolean };
  lastVerifiedAt: string | null;
  lastError: string | null;
  createdAt: string;
}
