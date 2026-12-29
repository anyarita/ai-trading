export type MarketType = 'CRYPTO' | 'FOREX' | 'MEMECOIN';
export type TradingMode = 'PAPER' | 'ASSISTED' | 'AUTONOMOUS';
export type BotStatus = 'RUNNING' | 'PAUSED' | 'STOPPED' | 'EMERGENCY_STOP';
export type EmergencyPolicy = 'CLOSE_ALL' | 'HOLD_WITH_SL' | 'CANCEL_ORDERS_ONLY';
export type TradeSide = 'BUY' | 'SELL';

export interface Candle {
  time: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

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
  pairCreatedAt?: number;
  riskScore: number; // 0 (low risk) to 100 (high risk)
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  riskFlags: string[];
  contractVerifiedNote: string;
  honeypotNote: string;
}

export interface TechnicalIndicators {
  rsi14: number;
  ema9: number;
  ema21: number;
  ema50: number;
  sma20: number;
  macd: {
    line: number;
    signal: number;
    histogram: number;
  };
  bollinger: {
    upper: number;
    middle: number;
    lower: number;
    bandwidthPct: number;
  };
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
  confidence: number; // 0 - 100
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  riskReward: number;
  indicators: TechnicalIndicators;
  reasoning: string;
}

export interface StrategyConfig {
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
  created_at: string;
}
