import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { apiGet, fmtPrice } from '../lib/api';
import { NavTab, Ticker } from '../types/trading';

interface Props {
  onNavigate: (tab: NavTab, symbol?: string) => void;
}

export function MarketsPage({ onNavigate }: Props) {
  const [crypto, setCrypto] = useState<Ticker[]>([]);
  const [forex, setForex] = useState<Ticker[]>([]);
  const [filter, setFilter] = useState('');
  const [tab, setTab] = useState<'ALL' | 'CRYPTO' | 'FOREX'>('ALL');

  useEffect(() => {
    const load = async () => {
      const [c, f] = await Promise.all([
        apiGet<{ tickers: Ticker[] }>('/markets/crypto'),
        apiGet<{ tickers: Ticker[] }>('/markets/forex'),
      ]);
      setCrypto(c.tickers);
      setForex(f.tickers);
    };
    void load();
    const id = setInterval(() => void load(), 10000);
    return () => clearInterval(id);
  }, []);

  const combined = [...(tab !== 'FOREX' ? crypto : []), ...(tab !== 'CRYPTO' ? forex : [])].filter((t) =>
    t.symbol.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {(['ALL', 'CRYPTO', 'FOREX'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded ${
                tab === t
                  ? 'bg-emerald-500/20 text-[#00E599] border border-emerald-500/30'
                  : 'bg-[#0D1016] text-[#8B95A5] border border-[#1E232E]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8B95A5] absolute left-3 top-2.5" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter pair (e.g. BTC, EUR/USD)..."
            className="bg-[#090B0E] border border-[#262D3B] rounded pl-8 pr-3 py-1.5 text-xs text-white w-full sm:w-64 focus:outline-none focus:border-[#00E599]"
          />
        </div>
      </div>

      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#1E232E] text-[#8B95A5]">
              <th className="pb-2.5 font-medium">Symbol</th>
              <th className="pb-2.5 font-medium">Market</th>
              <th className="pb-2.5 font-medium text-right">Price</th>
              <th className="pb-2.5 font-medium text-right">24h %</th>
              <th className="pb-2.5 font-medium text-right hidden md:table-cell">24h High / Low</th>
              <th className="pb-2.5 font-medium text-left pl-4 hidden lg:table-cell">Feed Source</th>
              <th className="pb-2.5 font-medium text-right">Terminal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#171C25]">
            {combined.map((t) => (
              <tr key={t.symbol} className="hover:bg-[#161A22]">
                <td className="py-2.5 font-semibold">{t.symbol}</td>
                <td className="py-2.5">
                  <span className="text-[10px] px-1.5 py-0.5 bg-[#181D26] border border-[#262D3B] rounded text-[#8B95A5]">
                    {t.marketType}
                  </span>
                </td>
                <td className="py-2.5 text-right font-mono-num">{fmtPrice(t.price)}</td>
                <td
                  className={`py-2.5 text-right font-mono-num ${
                    t.change24hPct >= 0 ? 'text-[#00E599]' : 'text-red-400'
                  }`}
                >
                  {t.change24hPct >= 0 ? '+' : ''}
                  {t.change24hPct}%
                </td>
                <td className="py-2.5 text-right font-mono-num text-[#8B95A5] hidden md:table-cell">
                  {fmtPrice(t.high24h)} / {fmtPrice(t.low24h)}
                </td>
                <td className="py-2.5 pl-4 hidden lg:table-cell">
                  <span className="text-[11px] text-[#8B95A5]">{t.source}</span>
                  {t.isDelayed && (
                    <span className="ml-2 text-[9px] px-1 py-0.5 bg-amber-500/15 text-amber-400 rounded">
                      DELAYED
                    </span>
                  )}
                </td>
                <td className="py-2.5 text-right">
                  <button
                    onClick={() => onNavigate('terminal', t.symbol)}
                    className="px-2.5 py-1 text-[11px] bg-emerald-500/15 text-[#00E599] border border-emerald-500/30 rounded hover:bg-emerald-500/25"
                  >
                    Trade
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
