import { useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink, Search, ShieldCheck, Wallet } from 'lucide-react';
import { apiGet, apiPost, fmtPrice } from '../lib/api';
import { MemeCoinToken } from '../types/trading';

export function MemeCoinPage() {
  const [chain, setChain] = useState<'all' | 'solana' | 'ethereum' | 'base'>('all');
  const [query, setQuery] = useState('');
  const [tokens, setTokens] = useState<MemeCoinToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [slippageBps, setSlippageBps] = useState(150); // 1.5%
  const [selectedToken, setSelectedToken] = useState<MemeCoinToken | null>(null);
  const [buyAmountUsd, setBuyAmountUsd] = useState('250');
  const [txMsg, setTxMsg] = useState('');

  const loadTokens = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (chain !== 'all') params.set('chain', chain);
      if (query.trim()) params.set('q', query.trim());
      const res = await apiGet<{ tokens: MemeCoinToken[] }>(`/markets/memecoins?${params.toString()}`);
      setTokens(res.tokens);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTokens();
  }, [chain]);

  const handleAuthorizeSwap = async (side: 'BUY' | 'SELL') => {
    if (!selectedToken) return;
    const usd = Number(buyAmountUsd) || 0;
    if (usd <= 0 || selectedToken.priceUsd <= 0) return;
    const qty = Number((usd / selectedToken.priceUsd).toFixed(4));
    const res = await apiPost<{ ok: boolean; message: string }>('/orders', {
      symbol: `${selectedToken.symbol}/USD`,
      marketType: 'MEMECOIN',
      side,
      orderType: 'MARKET',
      quantity: qty,
      price: selectedToken.priceUsd,
      stopLoss: Number((selectedToken.priceUsd * 0.92).toFixed(8)),
      takeProfit: Number((selectedToken.priceUsd * 1.18).toFixed(8)),
      isManualOverride: true,
    });
    setTxMsg(res.message);
    setSelectedToken(null);
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'solana', 'ethereum', 'base'] as const).map((c) => (
            <button
              key={c}
              onClick={() => setChain(c)}
              className={`px-3 py-1.5 text-xs font-medium uppercase rounded ${
                chain === c
                  ? 'bg-emerald-500/20 text-[#00E599] border border-emerald-500/30'
                  : 'bg-[#0D1016] text-[#8B95A5] border border-[#1E232E]'
              }`}
            >
              {c}
            </button>
          ))}
          <div className="flex items-center gap-1.5 ml-2 text-xs text-[#8B95A5]">
            <span>Max Slippage:</span>
            <select
              value={slippageBps}
              onChange={(e) => setSlippageBps(Number(e.target.value))}
              className="bg-[#090B0E] border border-[#262D3B] rounded px-2 py-1 text-xs text-white"
            >
              <option value={50}>0.5%</option>
              <option value={150}>1.5%</option>
              <option value={300}>3.0%</option>
              <option value={500}>5.0%</option>
            </select>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadTokens();
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#8B95A5] absolute left-3 top-2.5" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search token symbol or contract..."
              className="bg-[#090B0E] border border-[#262D3B] rounded pl-8 pr-3 py-1.5 text-xs text-white w-full sm:w-64"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-medium bg-[#181D26] border border-[#262D3B] rounded hover:border-[#00E599]"
          >
            Scan
          </button>
        </form>
      </div>

      {txMsg && (
        <div className="bg-[#11141A] border border-emerald-500/30 text-emerald-300 text-xs px-3 py-2 rounded">
          {txMsg}
        </div>
      )}

      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4 overflow-x-auto">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold">Live On-Chain DEX Token Scanner (DexScreener)</h2>
          <span className="text-[11px] text-[#8B95A5]">
            Explicit wallet authorization required • Never auto-buys on hype alone
          </span>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-[#8B95A5]">Scanning Solana, Ethereum &amp; Base DEX pools...</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E232E] text-[#8B95A5]">
                <th className="pb-2">Token</th>
                <th className="pb-2">Chain / DEX</th>
                <th className="pb-2 text-right">Price USD</th>
                <th className="pb-2 text-right">1h / 24h</th>
                <th className="pb-2 text-right">Liquidity</th>
                <th className="pb-2 text-right hidden md:table-cell">24h Vol</th>
                <th className="pb-2 text-right hidden lg:table-cell">FDV / MC</th>
                <th className="pb-2 pl-4">Scam-Risk</th>
                <th className="pb-2 text-right">Execute</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#171C25]">
              {tokens.map((t) => (
                <tr key={`${t.chain}:${t.pairAddress}`} className="hover:bg-[#161A22]">
                  <td className="py-2.5">
                    <div className="font-semibold flex items-center gap-1.5">
                      <span>{t.symbol}</span>
                      <a href={t.url} target="_blank" rel="noreferrer" className="text-[#8B95A5] hover:text-white">
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <div className="text-[10px] text-[#8B95A5] truncate max-w-[140px]">{t.name}</div>
                  </td>
                  <td className="py-2.5 uppercase text-[10px] text-[#8B95A5]">
                    {t.chain} <span className="text-slate-500">({t.dexId})</span>
                  </td>
                  <td className="py-2.5 text-right font-mono-num">${fmtPrice(t.priceUsd)}</td>
                  <td className="py-2.5 text-right font-mono-num">
                    <span className={t.priceChange1h >= 0 ? 'text-[#00E599]' : 'text-red-400'}>
                      {t.priceChange1h >= 0 ? '+' : ''}
                      {t.priceChange1h}%
                    </span>
                    <span className="text-[#8B95A5]"> / </span>
                    <span className={t.priceChange24h >= 0 ? 'text-[#00E599]' : 'text-red-400'}>
                      {t.priceChange24h >= 0 ? '+' : ''}
                      {t.priceChange24h}%
                    </span>
                  </td>
                  <td className="py-2.5 text-right font-mono-num">${Math.round(t.liquidityUsd).toLocaleString()}</td>
                  <td className="py-2.5 text-right font-mono-num hidden md:table-cell">
                    ${Math.round(t.volume24h).toLocaleString()}
                  </td>
                  <td className="py-2.5 text-right font-mono-num text-[#8B95A5] hidden lg:table-cell">
                    ${Math.round(t.marketCap).toLocaleString()}
                  </td>
                  <td className="py-2.5 pl-4">
                    <span
                      title={t.riskFlags.join(' • ')}
                      className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                        t.riskLevel === 'LOW'
                          ? 'bg-emerald-500/15 text-[#00E599]'
                          : t.riskLevel === 'MEDIUM'
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-red-500/15 text-red-400'
                      }`}
                    >
                      {t.riskLevel === 'LOW' ? <ShieldCheck className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                      {t.riskLevel} ({t.riskScore})
                    </span>
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      onClick={() => setSelectedToken(t)}
                      className="px-2.5 py-1 text-[11px] bg-[#181D26] border border-[#262D3B] hover:border-[#00E599] rounded text-white"
                    >
                      Simulate / Trade
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Explicit Wallet Transaction Authorization Modal */}
      {selectedToken && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
          <div className="bg-[#11141A] border border-[#262D3B] rounded max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#00E599]" /> Transaction Simulation &amp; Authorization
              </h3>
              <button onClick={() => setSelectedToken(null)} className="text-xs text-[#8B95A5] hover:text-white">
                Close
              </button>
            </div>
            <div className="bg-[#090B0E] border border-[#1E232E] rounded p-3 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#8B95A5]">Token</span>
                <span className="font-semibold">
                  {selectedToken.symbol} ({selectedToken.chain.toUpperCase()})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8B95A5]">Spot Price</span>
                <span className="font-mono-num">${fmtPrice(selectedToken.priceUsd)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8B95A5]">Pool Liquidity</span>
                <span className="font-mono-num">${Math.round(selectedToken.liquidityUsd).toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8B95A5]">Honeypot / Sells Check</span>
                <span className="text-slate-300">{selectedToken.honeypotNote}</span>
              </div>
              <div className="pt-1 border-t border-[#171C25] text-[11px] text-amber-300">
                Risk Flags: {selectedToken.riskFlags.join('; ')}
              </div>
            </div>

            <div>
              <label className="text-xs text-[#8B95A5] block mb-1">Order Size (USD)</label>
              <input
                type="number"
                value={buyAmountUsd}
                onChange={(e) => setBuyAmountUsd(e.target.value)}
                className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs font-mono-num text-white"
              />
              <div className="text-[11px] text-[#8B95A5] mt-1">
                Simulated Output: {((Number(buyAmountUsd) || 0) / selectedToken.priceUsd).toFixed(2)} {selectedToken.symbol} (Slippage {(slippageBps / 100).toFixed(1)}%)
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => handleAuthorizeSwap('BUY')}
                className="py-2 text-xs font-semibold bg-[#00E599] text-[#06120E] rounded hover:bg-emerald-400"
              >
                Authorize BUY
              </button>
              <button
                onClick={() => handleAuthorizeSwap('SELL')}
                className="py-2 text-xs font-semibold bg-red-500 text-white rounded hover:bg-red-400"
              >
                Authorize SELL
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
