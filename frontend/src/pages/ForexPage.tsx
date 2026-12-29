import { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import { apiGet, apiPost, fmtPrice, fmtUsd } from '../lib/api';
import { Position, Ticker, TradeSignal } from '../types/trading';

export function ForexPage({ onOrderComplete }: { onOrderComplete: () => void }) {
  const [tickers, setTickers] = useState<Ticker[]>([]);
  const [selectedPair, setSelectedPair] = useState('EUR/USD');
  const [signal, setSignal] = useState<TradeSignal | null>(null);
  const [fxPositions, setFxPositions] = useState<Position[]>([]);
  const [lots, setLots] = useState('1000');
  const [msg, setMsg] = useState('');

  const loadForex = async () => {
    const [fxRes, sigRes, posRes] = await Promise.all([
      apiGet<{ tickers: Ticker[] }>('/markets/forex'),
      apiGet<{ signal: TradeSignal | null }>(`/markets/candles?symbol=${encodeURIComponent(selectedPair)}&marketType=FOREX`),
      apiGet<{ positions: Position[] }>('/positions?status=OPEN'),
    ]);
    setTickers(fxRes.tickers);
    setSignal(sigRes.signal);
    setFxPositions(posRes.positions.filter((p) => p.market_type === 'FOREX'));
  };

  useEffect(() => {
    void loadForex();
  }, [selectedPair]);

  const activeTicker = tickers.find((t) => t.symbol === selectedPair);

  const executeFx = async (side: 'BUY' | 'SELL') => {
    if (!activeTicker) return;
    const qty = Number(lots) || 0;
    const sl = side === 'BUY' ? activeTicker.price * 0.994 : activeTicker.price * 1.006;
    const tp = side === 'BUY' ? activeTicker.price * 1.012 : activeTicker.price * 0.988;
    const res = await apiPost<{ ok: boolean; message: string }>('/orders', {
      symbol: selectedPair,
      marketType: 'FOREX',
      side,
      orderType: 'MARKET',
      quantity: qty,
      price: activeTicker.price,
      stopLoss: Number(sl.toFixed(5)),
      takeProfit: Number(tp.toFixed(5)),
      isManualOverride: true,
    });
    setMsg(res.message);
    void loadForex();
    onOrderComplete();
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#00E599]" /> Institutional Forex Module (MT4 / MT5 Bridge Ready)
          </h1>
          <p className="text-xs text-[#8B95A5] mt-0.5">
            Live ECB Reference Rates (Delayed) • Connect an MT4/MT5 Execution Bridge or OANDA account in Connections for live broker routing.
          </p>
        </div>
        <span className="text-[11px] px-2.5 py-1 bg-amber-500/15 text-amber-300 border border-amber-500/30 rounded w-fit">
          ECB Reference Feed (Delayed)
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-[#11141A] border border-[#1E232E] rounded p-4 overflow-x-auto">
          <h2 className="text-sm font-semibold mb-3">Major Currency Pairs</h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E232E] text-[#8B95A5]">
                <th className="pb-2">Pair</th>
                <th className="pb-2 text-right">Bid</th>
                <th className="pb-2 text-right">Ask</th>
                <th className="pb-2 text-right">Change %</th>
                <th className="pb-2 text-right">Select</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#171C25]">
              {tickers.map((t) => (
                <tr
                  key={t.symbol}
                  className={`hover:bg-[#161A22] ${selectedPair === t.symbol ? 'bg-[#161A22]' : ''}`}
                >
                  <td className="py-2.5 font-semibold">{t.symbol}</td>
                  <td className="py-2.5 text-right font-mono-num">{t.bid ?? fmtPrice(t.price)}</td>
                  <td className="py-2.5 text-right font-mono-num">{t.ask ?? fmtPrice(t.price)}</td>
                  <td
                    className={`py-2.5 text-right font-mono-num ${
                      t.change24hPct >= 0 ? 'text-[#00E599]' : 'text-red-400'
                    }`}
                  >
                    {t.change24hPct >= 0 ? '+' : ''}
                    {t.change24hPct}%
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      onClick={() => setSelectedPair(t.symbol)}
                      className="px-2.5 py-1 text-[11px] bg-[#181D26] border border-[#262D3B] rounded hover:border-[#00E599]"
                    >
                      Analyze
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-5 bg-[#11141A] border border-[#1E232E] rounded p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{selectedPair} Execution &amp; AI Signal</h2>
            <span className="font-mono-num text-sm font-semibold">{activeTicker?.price ?? '—'}</span>
          </div>

          {signal && (
            <div className="bg-[#090B0E] border border-[#1E232E] rounded p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-[#8B95A5]">AI FX Signal</span>
                <span className={signal.direction === 'BUY' ? 'text-[#00E599]' : 'text-red-400'}>
                  {signal.direction} ({signal.confidence}% conf)
                </span>
              </div>
              <div className="text-[11px] text-[#8B95A5]">{signal.reasoning}</div>
            </div>
          )}

          <div>
            <label className="text-xs text-[#8B95A5] block mb-1">Units / Position Size (e.g. 1000 = 0.01 lot)</label>
            <input
              type="number"
              value={lots}
              onChange={(e) => setLots(e.target.value)}
              className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs font-mono-num text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => executeFx('BUY')}
              className="py-2.5 text-xs font-semibold bg-[#00E599] text-[#06120E] rounded hover:bg-emerald-400"
            >
              BUY {selectedPair}
            </button>
            <button
              onClick={() => executeFx('SELL')}
              className="py-2.5 text-xs font-semibold bg-red-500 text-white rounded hover:bg-red-400"
            >
              SELL {selectedPair}
            </button>
          </div>
          {msg && <div className="text-[11px] text-emerald-300 bg-[#0D1016] p-2 rounded">{msg}</div>}
        </div>
      </div>

      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4">
        <h2 className="text-sm font-semibold mb-2">Open Forex Positions ({fxPositions.length})</h2>
        {fxPositions.length === 0 ? (
          <p className="text-xs text-[#8B95A5]">No open Forex positions.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {fxPositions.map((p) => (
              <div key={p.id} className="flex justify-between bg-[#0D1016] p-2.5 rounded border border-[#1E232E]">
                <span>
                  {p.side} {p.quantity} {p.symbol} @ {p.entry_price}
                </span>
                <span className={`font-mono-num ${p.unrealized_pnl >= 0 ? 'text-[#00E599]' : 'text-red-400'}`}>
                  {fmtUsd(p.unrealized_pnl)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
