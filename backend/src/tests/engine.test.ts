import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../db/database.js';
import { encryptSecret, decryptSecret } from '../utils/crypto.js';
import { generateTradeSignal } from '../engine/indicators.js';
import { placeOrder, closePosition, executeEmergencyStop } from '../engine/executionService.js';
import { Candle } from '../markets/types.js';

initDatabase();

describe('AI TRADING Core Engine Tests', () => {
  it('encrypts and decrypts API secrets with AES-256-GCM', () => {
    const raw = 'test-secret-api-key-987654321';
    const enc = encryptSecret(raw);
    assert.notEqual(enc, raw);
    assert.equal(decryptSecret(enc), raw);
  });

  it('generates technical indicators and trade signal from OHLC candles', () => {
    const candles: Candle[] = Array.from({ length: 40 }, (_, i) => {
      const base = 50000 + i * 120;
      return {
        time: 1700000000 + i * 900,
        open: base - 40,
        high: base + 80,
        low: base - 90,
        close: base,
        volume: 100 + i * 5,
      };
    });

    const sig = generateTradeSignal('BTCUSDT', 'CRYPTO', candles, 1.5, 3.0);
    assert.equal(sig.symbol, 'BTCUSDT');
    assert.equal(sig.indicators.trend, 'BULLISH');
    assert.ok(sig.indicators.rsi14 > 50);
    assert.ok(sig.riskReward >= 1.5);
  });

  it('enforces mandatory stop-loss and executes + closes a paper trade', () => {
    const rejected = placeOrder({
      symbol: 'BTCUSDT',
      marketType: 'CRYPTO',
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 0.01,
      price: 50000,
      stopLoss: null,
      isManualOverride: true,
    });
    assert.equal(rejected.ok, false);

    const filled = placeOrder({
      symbol: 'BTCUSDT',
      marketType: 'CRYPTO',
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 0.02,
      price: 50000,
      stopLoss: 49000,
      takeProfit: 52000,
      isManualOverride: true,
    });
    assert.equal(filled.ok, true);
    assert.ok(filled.positionId);

    const closed = closePosition(filled.positionId!, 51000, 'Unit test close');
    assert.equal(closed.ok, true);
  });

  it('blocks new orders when Emergency Stop is triggered', () => {
    executeEmergencyStop('CANCEL_ORDERS_ONLY');
    const blocked = placeOrder({
      symbol: 'ETHUSDT',
      marketType: 'CRYPTO',
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 0.1,
      price: 3000,
      stopLoss: 2900,
      isManualOverride: true,
    });
    assert.equal(blocked.ok, false);
    assert.match(blocked.message, /Emergency Stop/i);
  });
});
