import { useEffect, useState } from 'react';
import { CheckCircle2, Layers, Plus } from 'lucide-react';
import { apiGet, apiPost, fmtUsd } from '../lib/api';
import { Strategy } from '../types/trading';

export function StrategiesPage({ onActivated }: { onActivated: () => void }) {
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [performance, setPerformance] = useState<Array<Record<string, unknown>>>([]);
  const [showCreate, setShowCreate] = useState(false);

  const [name, setName] = useState('');
  const [marketType, setMarketType] = useState<'CRYPTO' | 'FOREX' | 'MEMECOIN'>('CRYPTO');
  const [style, setStyle] = useState<'SCALPING' | 'DAY_TRADING' | 'SWING_TRADING'>('DAY_TRADING');
  const [risk, setRisk] = useState<'CONSERVATIVE' | 'MODERATE' | 'AGGRESSIVE'>('MODERATE');
  const [pairs, setPairs] = useState('BTCUSDT,ETHUSDT,SOLUSDT');
  const [slPct, setSlPct] = useState('1.5');
  const [tpPct, setTpPct] = useState('3.0');
  const [maxPosUsd, setMaxPosUsd] = useState('5000');

  const load = async () => {
    const [sRes, pRes] = await Promise.all([
      apiGet<{ strategies: Strategy[] }>('/strategies'),
      apiGet<{ performance: Array<Record<string, unknown>> }>('/strategies/performance'),
    ]);
    setStrategies(sRes.strategies);
    setPerformance(pRes.performance);
  };

  useEffect(() => {
    void load();
  }, []);

  const activate = async (id: string) => {
    await apiPost(`/strategies/${id}/activate`);
    void load();
    onActivated();
  };

  const createCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiPost('/strategies', {
      name: name || 'Custom Quant Strategy',
      market_type: marketType,
      trading_style: style,
      risk_profile: risk,
      pairs: pairs.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean),
      stop_loss_pct: Number(slPct),
      take_profit_pct: Number(tpPct),
      max_position_size_usd: Number(maxPosUsd),
    });
    setShowCreate(false);
    setName('');
    void load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between bg-[#11141A] border border-[#1E232E] rounded p-4">
        <div>
          <h1 className="text-base font-semibold flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#00E599]" /> AI Trading Strategies &amp; Risk Templates
          </h1>
          <p className="text-xs text-[#8B95A5]">
            Select an institutional template or configure a custom quantitative strategy.
          </p>
        </div>
        <button
          onClick={() => setShowCreate(!showCreate)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#00E599] text-[#06120E] rounded hover:bg-emerald-400"
        >
          <Plus className="w-3.5 h-3.5" /> New Strategy
        </button>
      </div>

      {showCreate && (
        <form onSubmit={createCustom} className="bg-[#11141A] border border-[#1E232E] rounded p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <input
            required
            placeholder="Strategy Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-white"
          />
          <select
            value={marketType}
            onChange={(e) => setMarketType(e.target.value as typeof marketType)}
            className="bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-white"
          >
            <option value="CRYPTO">CRYPTO</option>
            <option value="FOREX">FOREX</option>
            <option value="MEMECOIN">MEMECOIN</option>
          </select>
          <select
            value={style}
            onChange={(e) => setStyle(e.target.value as typeof style)}
            className="bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-white"
          >
            <option value="SCALPING">Scalping</option>
            <option value="DAY_TRADING">Day Trading</option>
            <option value="SWING_TRADING">Swing Trading</option>
          </select>
          <select
            value={risk}
            onChange={(e) => setRisk(e.target.value as typeof risk)}
            className="bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-white"
          >
            <option value="CONSERVATIVE">Conservative</option>
            <option value="MODERATE">Moderate</option>
            <option value="AGGRESSIVE">Aggressive</option>
          </select>
          <input
            placeholder="Pairs (comma separated)"
            value={pairs}
            onChange={(e) => setPairs(e.target.value)}
            className="bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-white"
          />
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              step="0.1"
              placeholder="SL %"
              value={slPct}
              onChange={(e) => setSlPct(e.target.value)}
              className="bg-[#090B0E] border border-[#262D3B] rounded px-2 py-2 text-white"
            />
            <input
              type="number"
              step="0.1"
              placeholder="TP %"
              value={tpPct}
              onChange={(e) => setTpPct(e.target.value)}
              className="bg-[#090B0E] border border-[#262D3B] rounded px-2 py-2 text-white"
            />
            <input
              type="number"
              placeholder="Max USD"
              value={maxPosUsd}
              onChange={(e) => setMaxPosUsd(e.target.value)}
              className="bg-[#090B0E] border border-[#262D3B] rounded px-2 py-2 text-white"
            />
          </div>
          <div className="md:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-3 py-1.5 text-[#8B95A5]">
              Cancel
            </button>
            <button type="submit" className="px-4 py-1.5 bg-[#00E599] text-[#06120E] font-semibold rounded">
              Save Strategy
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {strategies.map((s) => (
          <div
            key={s.id}
            className={`bg-[#11141A] border rounded p-4 space-y-3 ${
              s.is_active ? 'border-[#00E599]/50' : 'border-[#1E232E]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold">{s.name}</h3>
                  {s.is_active && (
                    <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 bg-[#00E599]/15 text-[#00E599] rounded font-semibold">
                      <CheckCircle2 className="w-3 h-3" /> ACTIVE
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[#8B95A5] mt-1">{s.description}</div>
              </div>
              {!s.is_active && (
                <button
                  onClick={() => activate(s.id)}
                  className="shrink-0 px-3 py-1.5 text-xs font-medium bg-[#181D26] border border-[#262D3B] hover:border-[#00E599] rounded"
                >
                  Activate
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-[11px] bg-[#0D1016] p-2.5 rounded border border-[#1E232E]">
              <div>
                <span className="text-[#8B95A5] block">Style / Risk</span>
                <span className="font-medium">
                  {s.trading_style} • {s.risk_profile}
                </span>
              </div>
              <div>
                <span className="text-[#8B95A5] block">SL / TP / R:R</span>
                <span className="font-mono-num">
                  {s.stop_loss_pct}% / {s.take_profit_pct}% / {s.min_risk_reward}x
                </span>
              </div>
              <div>
                <span className="text-[#8B95A5] block">Max Pos / Daily</span>
                <span className="font-mono-num">
                  ${s.max_position_size_usd} / {s.max_daily_trades}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Strategy Performance */}
      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4">
        <h2 className="text-sm font-semibold mb-3">Historical Strategy Performance</h2>
        {performance.length === 0 ? (
          <p className="text-xs text-[#8B95A5]">No closed trades recorded yet.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E232E] text-[#8B95A5]">
                <th className="pb-2">Strategy</th>
                <th className="pb-2 text-right">Trades</th>
                <th className="pb-2 text-right">Wins</th>
                <th className="pb-2 text-right">Net PnL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#171C25]">
              {performance.map((p, idx) => (
                <tr key={idx}>
                  <td className="py-2 font-medium">{String(p.strategy_name)}</td>
                  <td className="py-2 text-right font-mono-num">{String(p.total_trades)}</td>
                  <td className="py-2 text-right font-mono-num">{String(p.wins)}</td>
                  <td
                    className={`py-2 text-right font-mono-num ${
                      Number(p.net_pnl) >= 0 ? 'text-[#00E599]' : 'text-red-400'
                    }`}
                  >
                    {fmtUsd(Number(p.net_pnl))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
