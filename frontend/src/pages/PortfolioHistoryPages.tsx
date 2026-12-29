import { useEffect, useState } from 'react';
import { apiGet, fmtPrice, fmtUsd } from '../lib/api';

export function PortfolioPage() {
  const [data, setData] = useState<{
    totalValue: number;
    availableFunds: number;
    realizedPnl: number;
    unrealizedPnl: number;
    allocation: Array<{ asset: string; value: number }>;
  } | null>(null);

  useEffect(() => {
    void apiGet<typeof data>('/portfolio').then(setData);
  }, []);

  if (!data) return <div className="p-4 text-xs text-[#8B95A5]">Loading portfolio...</div>;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#11141A] border border-[#1E232E] rounded p-4">
          <div className="text-[11px] text-[#8B95A5]">Total Portfolio Value</div>
          <div className="text-lg font-semibold font-mono-num mt-1">{fmtUsd(data.totalValue)}</div>
        </div>
        <div className="bg-[#11141A] border border-[#1E232E] rounded p-4">
          <div className="text-[11px] text-[#8B95A5]">Available Funds</div>
          <div className="text-lg font-semibold font-mono-num mt-1">{fmtUsd(data.availableFunds)}</div>
        </div>
        <div className="bg-[#11141A] border border-[#1E232E] rounded p-4">
          <div className="text-[11px] text-[#8B95A5]">Realized PnL</div>
          <div className={`text-lg font-semibold font-mono-num mt-1 ${data.realizedPnl >= 0 ? 'text-[#00E599]' : 'text-red-400'}`}>
            {fmtUsd(data.realizedPnl)}
          </div>
        </div>
        <div className="bg-[#11141A] border border-[#1E232E] rounded p-4">
          <div className="text-[11px] text-[#8B95A5]">Unrealized PnL</div>
          <div className={`text-lg font-semibold font-mono-num mt-1 ${data.unrealizedPnl >= 0 ? 'text-[#00E599]' : 'text-red-400'}`}>
            {fmtUsd(data.unrealizedPnl)}
          </div>
        </div>
      </div>

      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4">
        <h2 className="text-sm font-semibold mb-3">Asset Allocation</h2>
        <div className="space-y-2.5">
          {data.allocation.map((a) => {
            const pct = data.totalValue > 0 ? Math.max(0, (a.value / data.totalValue) * 100) : 0;
            return (
              <div key={a.asset} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium">{a.asset}</span>
                  <span className="font-mono-num">
                    {fmtUsd(a.value)} ({pct.toFixed(1)}%)
                  </span>
                </div>
                <div className="w-full h-1.5 bg-[#090B0E] rounded overflow-hidden">
                  <div className="h-full bg-[#00E599]" style={{ width: `${Math.min(100, pct)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function HistoryPage() {
  const [trades, setTrades] = useState<Array<Record<string, unknown>>>([]);
  const [market, setMarket] = useState('');
  const [result, setResult] = useState('');

  const load = async () => {
    const p = new URLSearchParams();
    if (market) p.set('market', market);
    if (result) p.set('result', result);
    const res = await apiGet<{ trades: Array<Record<string, unknown>> }>(`/history?${p.toString()}`);
    setTrades(res.trades);
  };

  useEffect(() => {
    void load();
  }, [market, result]);

  return (
    <div className="space-y-4">
      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4 flex flex-wrap items-center gap-3">
        <h1 className="text-sm font-semibold mr-auto">Execution &amp; Trade History</h1>
        <select
          value={market}
          onChange={(e) => setMarket(e.target.value)}
          className="bg-[#090B0E] border border-[#262D3B] rounded px-3 py-1.5 text-xs text-white"
        >
          <option value="">All Markets</option>
          <option value="CRYPTO">Crypto</option>
          <option value="FOREX">Forex</option>
          <option value="MEMECOIN">MemeCoin</option>
        </select>
        <select
          value={result}
          onChange={(e) => setResult(e.target.value)}
          className="bg-[#090B0E] border border-[#262D3B] rounded px-3 py-1.5 text-xs text-white"
        >
          <option value="">All Results</option>
          <option value="WIN">Winning Trades</option>
          <option value="LOSS">Losing Trades</option>
        </select>
      </div>

      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#1E232E] text-[#8B95A5]">
              <th className="pb-2">Pair</th>
              <th className="pb-2">Side</th>
              <th className="pb-2 text-right">Entry</th>
              <th className="pb-2 text-right">Exit</th>
              <th className="pb-2 text-right">Size</th>
              <th className="pb-2 text-right">PnL</th>
              <th className="pb-2 text-right hidden md:table-cell">Fees</th>
              <th className="pb-2 pl-4 hidden lg:table-cell">Provider / Strategy</th>
              <th className="pb-2 text-right">Closed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#171C25]">
            {trades.map((t) => (
              <tr key={String(t.id)} className="hover:bg-[#161A22]">
                <td className="py-2 font-semibold">{String(t.symbol)}</td>
                <td className={`py-2 font-semibold ${t.side === 'BUY' ? 'text-[#00E599]' : 'text-red-400'}`}>
                  {String(t.side)}
                </td>
                <td className="py-2 text-right font-mono-num">{fmtPrice(Number(t.entry_price))}</td>
                <td className="py-2 text-right font-mono-num">{fmtPrice(Number(t.exit_price))}</td>
                <td className="py-2 text-right font-mono-num">{String(t.quantity)}</td>
                <td
                  className={`py-2 text-right font-mono-num ${
                    Number(t.pnl) >= 0 ? 'text-[#00E599]' : 'text-red-400'
                  }`}
                >
                  {fmtUsd(Number(t.pnl))} ({String(t.pnl_pct)}%)
                </td>
                <td className="py-2 text-right font-mono-num text-[#8B95A5] hidden md:table-cell">
                  {fmtUsd(Number(t.fees))}
                </td>
                <td className="py-2 pl-4 text-[#8B95A5] hidden lg:table-cell">
                  {String(t.provider)} • {String(t.strategy_name || 'Manual')}
                </td>
                <td className="py-2 text-right text-[#8B95A5]">{String(t.closed_at).slice(0, 16).replace('T', ' ')}</td>
              </tr>
            ))}
            {trades.length === 0 && (
              <tr>
                <td colSpan={9} className="py-6 text-center text-[#8B95A5]">
                  No closed trades match your filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
