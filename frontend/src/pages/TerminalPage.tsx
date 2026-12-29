import { useEffect, useState } from 'react';
import { CandlestickChart } from '../components/CandlestickChart';
import { apiGet, apiPost, fmtPrice, fmtUsd } from '../lib/api';
import { Candle, Order, Position, TechnicalIndicators, TradeSignal } from '../types/trading';

interface Props {
  initialSymbol?: string;
  availableBalance: number;
  onOrderComplete: () => void;
}

const PAIRS = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'ADAUSDT',
  'DOGEUSDT',
  'EUR/USD',
  'GBP/USD',
  'USD/JPY',
];

const TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d'];

export function TerminalPage({ initialSymbol = 'BTCUSDT', availableBalance, onOrderComplete }: Props) {
  const [symbol, setSymbol] = useState(initialSymbol);
  const [timeframe, setTimeframe] = useState('15m');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [indicators, setIndicators] = useState<TechnicalIndicators | null>(null);
  const [signal, setSignal] = useState<TradeSignal | null>(null);
  const [sourceInfo, setSourceInfo] = useState<{ source: string; isDelayed: boolean }>({
    source: 'Loading...',
    isDelayed: false,
  });
  const [showEma, setShowEma] = useState(true);
  const [showBb, setShowBb] = useState(false);

  // Order ticket state
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT' | 'STOP'>('MARKET');
  const [quantity, setQuantity] = useState('0.05');
  const [limitPrice, setLimitPrice] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [orderMsg, setOrderMsg] = useState('');

  // Bottom tables
  const [bottomTab, setBottomTab] = useState<'ACTIVE' | 'OPEN_ORDERS' | 'CLOSED' | 'HISTORY'>('ACTIVE');
  const [positions, setPositions] = useState<Position[]>([]);
  const [closedPositions, setClosedPositions] = useState<Position[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);

  useEffect(() => {
    if (initialSymbol) setSymbol(initialSymbol);
  }, [initialSymbol]);

  const loadChartAndTables = async () => {
    const marketType = symbol.includes('/') ? 'FOREX' : 'CRYPTO';
    const [chartRes, posOpen, posClosed, ordRes] = await Promise.all([
      apiGet<{
        candles: Candle[];
        indicators: TechnicalIndicators | null;
        signal: TradeSignal | null;
        source: string;
        isDelayed: boolean;
      }>(`/markets/candles?symbol=${encodeURIComponent(symbol)}&marketType=${marketType}&timeframe=${timeframe}`),
      apiGet<{ positions: Position[] }>('/positions?status=OPEN'),
      apiGet<{ positions: Position[] }>('/positions?status=CLOSED'),
      apiGet<{ orders: Order[] }>('/orders'),
    ]);

    setCandles(chartRes.candles);
    setIndicators(chartRes.indicators);
    setSignal(chartRes.signal);
    setSourceInfo({ source: chartRes.source, isDelayed: chartRes.isDelayed });
    setPositions(posOpen.positions);
    setClosedPositions(posClosed.positions);
    setOrders(ordRes.orders);

    const lastClose = chartRes.candles[chartRes.candles.length - 1]?.close;
    if (lastClose && !limitPrice) {
      setLimitPrice(String(lastClose));
    }
  };

  useEffect(() => {
    setLimitPrice('');
    void loadChartAndTables();
    const id = setInterval(() => void loadChartAndTables(), 8000);
    return () => clearInterval(id);
  }, [symbol, timeframe]);

  const lastPrice = candles[candles.length - 1]?.close ?? 0;
  const execPrice = orderType === 'MARKET' ? lastPrice : Number(limitPrice) || lastPrice;
  const qtyNum = Number(quantity) || 0;
  const estNotional = qtyNum * execPrice;
  const estFee = estNotional * 0.001;

  const submitOrder = async () => {
    if (qtyNum <= 0 || execPrice <= 0) {
      setOrderMsg('Enter a valid quantity and price.');
      return;
    }
    const defaultSl = side === 'BUY' ? execPrice * 0.985 : execPrice * 1.015;
    const defaultTp = side === 'BUY' ? execPrice * 1.03 : execPrice * 0.97;
    const res = await apiPost<{ ok: boolean; message: string }>('/orders', {
      symbol,
      marketType: symbol.includes('/') ? 'FOREX' : 'CRYPTO',
      side,
      orderType,
      quantity: qtyNum,
      price: execPrice,
      stopLoss: stopLoss ? Number(stopLoss) : Number(defaultSl.toFixed(5)),
      takeProfit: takeProfit ? Number(takeProfit) : Number(defaultTp.toFixed(5)),
      isManualOverride: true,
    });
    setOrderMsg(res.message);
    void loadChartAndTables();
    onOrderComplete();
  };

  const handleClosePosition = async (posId: string) => {
    const res = await apiPost<{ ok: boolean; message: string }>(`/positions/${posId}/close`);
    setOrderMsg(res.message);
    void loadChartAndTables();
    onOrderComplete();
  };

  const handleCancelOrder = async (ordId: string) => {
    await apiPost(`/orders/${ordId}/cancel`);
    void loadChartAndTables();
  };

  return (
    <div className="space-y-4">
      {/* Top Pair & Indicator Bar */}
      <div className="bg-[#11141A] border border-[#1E232E] rounded p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className="bg-[#090B0E] border border-[#262D3B] rounded px-3 py-1.5 text-sm font-semibold text-white"
          >
            {PAIRS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <div className="font-mono-num text-base font-semibold text-white">{fmtPrice(lastPrice)}</div>
          <span className="text-[11px] text-[#8B95A5]">{sourceInfo.source}</span>
          {sourceInfo.isDelayed && (
            <span className="text-[10px] px-1.5 py-0.5 bg-amber-500/15 text-amber-400 rounded">DELAYED</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!symbol.includes('/') &&
            TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-2 py-1 text-[11px] font-mono-num rounded ${
                  timeframe === tf ? 'bg-emerald-500/20 text-[#00E599]' : 'bg-[#0D1016] text-[#8B95A5]'
                }`}
              >
                {tf}
              </button>
            ))}
          <button
            onClick={() => setShowEma(!showEma)}
            className={`px-2 py-1 text-[11px] rounded border ${
              showEma ? 'border-sky-500/40 text-sky-400 bg-sky-500/10' : 'border-[#262D3B] text-[#8B95A5]'
            }`}
          >
            EMA 9/21
          </button>
          <button
            onClick={() => setShowBb(!showBb)}
            className={`px-2 py-1 text-[11px] rounded border ${
              showBb ? 'border-slate-400 text-white bg-slate-500/20' : 'border-[#262D3B] text-[#8B95A5]'
            }`}
          >
            BB(20)
          </button>
        </div>
      </div>

      {/* Main Chart + Order Ticket */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 xl:col-span-9 space-y-3">
          <CandlestickChart candles={candles} showEma={showEma} showBollinger={showBb} height={400} />

          {/* Technical Indicators Strip */}
          {indicators && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-[#11141A] border border-[#1E232E] rounded p-3 text-xs">
              <div>
                <span className="text-[#8B95A5] block text-[10px]">RSI (14)</span>
                <span className="font-mono-num font-semibold">{indicators.rsi14}</span>
              </div>
              <div>
                <span className="text-[#8B95A5] block text-[10px]">MACD Hist</span>
                <span
                  className={`font-mono-num font-semibold ${
                    indicators.macd.histogram >= 0 ? 'text-[#00E599]' : 'text-red-400'
                  }`}
                >
                  {indicators.macd.histogram.toFixed(4)}
                </span>
              </div>
              <div>
                <span className="text-[#8B95A5] block text-[10px]">Support / Resist</span>
                <span className="font-mono-num">
                  {fmtPrice(indicators.support)} / {fmtPrice(indicators.resistance)}
                </span>
              </div>
              <div>
                <span className="text-[#8B95A5] block text-[10px]">Trend / Volatility</span>
                <span className="font-semibold">{indicators.trend}</span>
              </div>
              <div>
                <span className="text-[#8B95A5] block text-[10px]">AI Signal</span>
                <span
                  className={`font-semibold ${
                    signal?.direction === 'BUY'
                      ? 'text-[#00E599]'
                      : signal?.direction === 'SELL'
                        ? 'text-red-400'
                        : 'text-slate-300'
                  }`}
                >
                  {signal ? `${signal.direction} (${signal.confidence}%)` : '—'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Order Execution Ticket */}
        <div className="lg:col-span-4 xl:col-span-3 bg-[#11141A] border border-[#1E232E] rounded p-4 space-y-3 h-fit">
          <div className="grid grid-cols-2 gap-1.5 bg-[#090B0E] p-1 rounded border border-[#1E232E]">
            <button
              onClick={() => setSide('BUY')}
              className={`py-2 text-xs font-semibold rounded ${
                side === 'BUY' ? 'bg-[#00E599] text-[#06120E]' : 'text-[#8B95A5]'
              }`}
            >
              BUY / LONG
            </button>
            <button
              onClick={() => setSide('SELL')}
              className={`py-2 text-xs font-semibold rounded ${
                side === 'SELL' ? 'bg-red-500 text-white' : 'text-[#8B95A5]'
              }`}
            >
              SELL / SHORT
            </button>
          </div>

          <div className="flex gap-1.5">
            {(['MARKET', 'LIMIT', 'STOP'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setOrderType(t)}
                className={`flex-1 py-1 text-[11px] font-medium rounded border ${
                  orderType === t
                    ? 'border-[#00E599]/40 bg-emerald-500/10 text-[#00E599]'
                    : 'border-[#1E232E] text-[#8B95A5]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {orderType !== 'MARKET' && (
            <div>
              <label className="text-[11px] text-[#8B95A5] block mb-1">Trigger / Limit Price</label>
              <input
                type="number"
                step="any"
                value={limitPrice}
                onChange={(e) => setLimitPrice(e.target.value)}
                className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs font-mono-num text-white"
              />
            </div>
          )}

          <div>
            <label className="text-[11px] text-[#8B95A5] block mb-1">Order Quantity ({symbol})</label>
            <input
              type="number"
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs font-mono-num text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] text-[#8B95A5] block mb-1">Stop Loss</label>
              <input
                type="number"
                step="any"
                placeholder="Auto 1.5%"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-2.5 py-1.5 text-xs font-mono-num text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#8B95A5] block mb-1">Take Profit</label>
              <input
                type="number"
                step="any"
                placeholder="Auto 3.0%"
                value={takeProfit}
                onChange={(e) => setTakeProfit(e.target.value)}
                className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-2.5 py-1.5 text-xs font-mono-num text-white"
              />
            </div>
          </div>

          <div className="text-[11px] space-y-1 pt-2 border-t border-[#1E232E]">
            <div className="flex justify-between">
              <span className="text-[#8B95A5]">Available Balance</span>
              <span className="font-mono-num">{fmtUsd(availableBalance)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8B95A5]">Order Notional</span>
              <span className="font-mono-num">{fmtUsd(estNotional)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8B95A5]">Est. Fee (0.10%)</span>
              <span className="font-mono-num">{fmtUsd(estFee)}</span>
            </div>
          </div>

          <button
            onClick={submitOrder}
            className={`w-full py-2.5 text-xs font-semibold rounded transition-colors ${
              side === 'BUY'
                ? 'bg-[#00E599] text-[#06120E] hover:bg-emerald-400'
                : 'bg-red-500 text-white hover:bg-red-400'
            }`}
          >
            {side} {symbol} ({orderType})
          </button>

          {orderMsg && <div className="text-[11px] text-emerald-300 bg-[#0D1016] p-2 rounded">{orderMsg}</div>}
        </div>
      </div>

      {/* Bottom Positions & Orders Panel */}
      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4">
        <div className="flex flex-wrap gap-2 border-b border-[#1E232E] pb-2.5 mb-3">
          {(
            [
              ['ACTIVE', `Active Positions (${positions.length})`],
              ['OPEN_ORDERS', `Open Orders (${orders.filter((o) => o.status === 'OPEN' || o.status === 'PENDING_APPROVAL').length})`],
              ['CLOSED', `Closed Positions (${closedPositions.length})`],
              ['HISTORY', `Order History (${orders.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setBottomTab(key)}
              className={`px-3 py-1 text-xs font-medium rounded ${
                bottomTab === key ? 'bg-[#181D26] text-[#00E599]' : 'text-[#8B95A5] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          {bottomTab === 'ACTIVE' && (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[#8B95A5] border-b border-[#1E232E]">
                  <th className="pb-2">Symbol</th>
                  <th className="pb-2">Side</th>
                  <th className="pb-2 text-right">Qty</th>
                  <th className="pb-2 text-right">Entry</th>
                  <th className="pb-2 text-right">Mark</th>
                  <th className="pb-2 text-right">SL / TP</th>
                  <th className="pb-2 text-right">Unrealized PnL</th>
                  <th className="pb-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171C25]">
                {positions.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 font-semibold">{p.symbol}</td>
                    <td className={`py-2 font-semibold ${p.side === 'BUY' ? 'text-[#00E599]' : 'text-red-400'}`}>
                      {p.side}
                    </td>
                    <td className="py-2 text-right font-mono-num">{p.quantity}</td>
                    <td className="py-2 text-right font-mono-num">{fmtPrice(p.entry_price)}</td>
                    <td className="py-2 text-right font-mono-num">{fmtPrice(p.current_price)}</td>
                    <td className="py-2 text-right font-mono-num text-[#8B95A5]">
                      {p.stop_loss ? fmtPrice(p.stop_loss) : '—'} / {p.take_profit ? fmtPrice(p.take_profit) : '—'}
                    </td>
                    <td
                      className={`py-2 text-right font-mono-num ${
                        p.unrealized_pnl >= 0 ? 'text-[#00E599]' : 'text-red-400'
                      }`}
                    >
                      {fmtUsd(p.unrealized_pnl)} ({p.unrealized_pnl_pct}%)
                    </td>
                    <td className="py-2 text-right">
                      <button
                        onClick={() => handleClosePosition(p.id)}
                        className="px-2.5 py-1 text-[11px] bg-red-500/15 text-red-400 rounded hover:bg-red-500/25"
                      >
                        Close
                      </button>
                    </td>
                  </tr>
                ))}
                {positions.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-4 text-center text-[#8B95A5]">
                      No active positions.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {(bottomTab === 'OPEN_ORDERS' || bottomTab === 'HISTORY') && (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[#8B95A5] border-b border-[#1E232E]">
                  <th className="pb-2">Symbol</th>
                  <th className="pb-2">Type / Side</th>
                  <th className="pb-2 text-right">Qty</th>
                  <th className="pb-2 text-right">Price</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171C25]">
                {(bottomTab === 'OPEN_ORDERS'
                  ? orders.filter((o) => o.status === 'OPEN' || o.status === 'PENDING_APPROVAL')
                  : orders
                ).map((o) => (
                  <tr key={o.id}>
                    <td className="py-2 font-semibold">{o.symbol}</td>
                    <td className="py-2">
                      {o.order_type}{' '}
                      <span className={o.side === 'BUY' ? 'text-[#00E599]' : 'text-red-400'}>{o.side}</span>
                    </td>
                    <td className="py-2 text-right font-mono-num">{o.quantity}</td>
                    <td className="py-2 text-right font-mono-num">{fmtPrice(o.price)}</td>
                    <td className="py-2 text-[11px] text-[#8B95A5]">{o.status}</td>
                    <td className="py-2 text-right">
                      {(o.status === 'OPEN' || o.status === 'PENDING_APPROVAL') && (
                        <button
                          onClick={() => handleCancelOrder(o.id)}
                          className="px-2 py-0.5 text-[11px] text-red-400 bg-red-500/10 rounded"
                        >
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {bottomTab === 'CLOSED' && (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[#8B95A5] border-b border-[#1E232E]">
                  <th className="pb-2">Symbol</th>
                  <th className="pb-2">Side</th>
                  <th className="pb-2 text-right">Entry</th>
                  <th className="pb-2 text-right">Exit</th>
                  <th className="pb-2 text-right">Closed At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171C25]">
                {closedPositions.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 font-semibold">{p.symbol}</td>
                    <td className="py-2">{p.side}</td>
                    <td className="py-2 text-right font-mono-num">{fmtPrice(p.entry_price)}</td>
                    <td className="py-2 text-right font-mono-num">{fmtPrice(p.current_price)}</td>
                    <td className="py-2 text-right text-[#8B95A5]">{p.closed_at?.slice(0, 19).replace('T', ' ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
