import { useEffect, useState } from 'react';
import { Bot, Check, OctagonAlert, Pause, Play, Square, X } from 'lucide-react';
import { apiGet, apiPost, fmtPrice } from '../lib/api';
import { BotStatus, Order, TradingMode } from '../types/trading';

interface Props {
  botState: { status: BotStatus; mode: TradingMode; emergency_policy: string } | null;
  onRefresh: () => void;
}

export function BotPage({ botState, onRefresh }: Props) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [signals, setSignals] = useState<Array<Record<string, unknown>>>([]);
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [emergencyPolicy, setEmergencyPolicy] = useState<'HOLD_WITH_SL' | 'CLOSE_ALL' | 'CANCEL_ORDERS_ONLY'>(
    'HOLD_WITH_SL'
  );
  const [feedback, setFeedback] = useState<string>('');

  const loadData = async () => {
    const [ordRes, sigRes, logRes] = await Promise.all([
      apiGet<{ orders: Order[] }>('/orders'),
      apiGet<{ signals: Array<Record<string, unknown>> }>('/ai/signals'),
      apiGet<{ logs: Array<Record<string, unknown>> }>('/logs'),
    ]);
    setOrders(ordRes.orders);
    setSignals(sigRes.signals);
    setLogs(logRes.logs);
  };

  useEffect(() => {
    void loadData();
    const id = setInterval(() => void loadData(), 6000);
    return () => clearInterval(id);
  }, []);

  const pendingOrders = orders.filter((o) => o.status === 'PENDING_APPROVAL');

  const handleBotCmd = async (endpoint: string, body?: unknown) => {
    await apiPost(`/bot/${endpoint}`, body);
    onRefresh();
    void loadData();
  };

  const handleApprove = async (id: string) => {
    const res = await apiPost<{ ok: boolean; message: string }>(`/orders/${id}/approve`);
    setFeedback(res.message);
    void loadData();
    onRefresh();
  };

  const handleCancel = async (id: string) => {
    const res = await apiPost<{ ok: boolean; message: string }>(`/orders/${id}/cancel`);
    setFeedback(res.message);
    void loadData();
  };

  return (
    <div className="space-y-4">
      {/* Control Panel */}
      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-base font-semibold flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#00E599]" /> Autonomous AI Trading Engine
            </h1>
            <p className="text-xs text-[#8B95A5] mt-0.5">
              Runs continuously on the backend across configured markets, enforcing risk limits and SL/TP levels.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => handleBotCmd('start')}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#00E599] text-[#06120E] rounded hover:bg-emerald-400"
            >
              <Play className="w-3.5 h-3.5" /> START BOT
            </button>
            <button
              onClick={() => handleBotCmd('pause')}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#181D26] border border-[#262D3B] text-amber-300 rounded hover:bg-[#202632]"
            >
              <Pause className="w-3.5 h-3.5" /> PAUSE BOT
            </button>
            <button
              onClick={() => handleBotCmd('stop')}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#181D26] border border-[#262D3B] text-slate-200 rounded hover:bg-[#202632]"
            >
              <Square className="w-3.5 h-3.5" /> STOP BOT
            </button>
          </div>
        </div>

        {/* Operating Modes */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-[#1E232E]">
          {(
            [
              {
                mode: 'PAPER' as TradingMode,
                title: 'PAPER TRADING',
                desc: 'Simulated $100,000 USDT funds using live real-time market prices.',
              },
              {
                mode: 'ASSISTED' as TradingMode,
                title: 'ASSISTED TRADING',
                desc: 'AI identifies setups & prepares orders. You approve before execution.',
              },
              {
                mode: 'AUTONOMOUS' as TradingMode,
                title: 'AUTONOMOUS TRADING',
                desc: 'AI independently executes authorized trades on connected accounts.',
              },
            ] as const
          ).map((item) => {
            const active = botState?.mode === item.mode;
            return (
              <button
                key={item.mode}
                onClick={() => handleBotCmd('mode', { mode: item.mode })}
                className={`text-left p-3 rounded border transition-colors ${
                  active
                    ? 'bg-emerald-500/10 border-[#00E599]/50'
                    : 'bg-[#0D1016] border-[#1E232E] hover:border-[#2E3748]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-semibold ${active ? 'text-[#00E599]' : 'text-white'}`}>
                    {item.title}
                  </span>
                  {active && (
                    <span className="text-[10px] px-1.5 py-0.5 bg-[#00E599] text-[#06120E] font-semibold rounded">
                      ACTIVE
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#8B95A5] mt-1">{item.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Emergency Stop Policy */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#1E232E]">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#8B95A5]">Emergency Stop Policy:</span>
            <select
              value={emergencyPolicy}
              onChange={(e) => setEmergencyPolicy(e.target.value as typeof emergencyPolicy)}
              className="bg-[#090B0E] border border-[#262D3B] rounded px-2.5 py-1 text-xs text-white"
            >
              <option value="HOLD_WITH_SL">Cancel pending & hold open positions with SL</option>
              <option value="CLOSE_ALL">Cancel pending & close all open positions</option>
              <option value="CANCEL_ORDERS_ONLY">Cancel pending orders only</option>
            </select>
          </div>
          <button
            onClick={() => handleBotCmd('emergency-stop', { policy: emergencyPolicy })}
            className="flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-red-600 hover:bg-red-500 text-white rounded"
          >
            <OctagonAlert className="w-4 h-4" /> TRIGGER EMERGENCY STOP
          </button>
        </div>
      </div>

      {feedback && (
        <div className="bg-[#11141A] border border-emerald-500/30 text-emerald-300 text-xs px-3 py-2 rounded">
          {feedback}
        </div>
      )}

      {/* Assisted Approval Queue */}
      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4">
        <h2 className="text-sm font-semibold mb-3">
          Assisted Trade Approval Queue ({pendingOrders.length})
        </h2>
        {pendingOrders.length === 0 ? (
          <p className="text-xs text-[#8B95A5]">No trades awaiting approval.</p>
        ) : (
          <div className="space-y-2">
            {pendingOrders.map((o) => (
              <div
                key={o.id}
                className="bg-[#0D1016] border border-[#1E232E] rounded p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span className={o.side === 'BUY' ? 'text-[#00E599]' : 'text-red-400'}>{o.side}</span>
                    <span>{o.symbol}</span>
                    <span className="font-mono-num text-[#8B95A5]">
                      Qty: {o.quantity} @ ${fmtPrice(o.price)}
                    </span>
                    {o.confidence && (
                      <span className="text-[10px] px-1.5 py-0.5 bg-emerald-500/10 text-emerald-400 rounded">
                        {o.confidence}% conf
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#8B95A5]">{o.ai_reasoning || 'Prepared trade signal'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleApprove(o.id)}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#00E599] text-[#06120E] rounded hover:bg-emerald-400"
                  >
                    <Check className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    onClick={() => handleCancel(o.id)}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#181D26] border border-[#262D3B] text-red-400 rounded hover:bg-red-500/10"
                  >
                    <X className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live AI Signals & Execution Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#11141A] border border-[#1E232E] rounded p-4">
          <h2 className="text-sm font-semibold mb-3">Recent AI Market Signals</h2>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {signals.length === 0 ? (
              <p className="text-xs text-[#8B95A5]">Start the bot to begin autonomous signal generation.</p>
            ) : (
              signals.map((s) => (
                <div key={String(s.id)} className="bg-[#0D1016] border border-[#1E232E] rounded p-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-semibold">
                      <span
                        className={
                          s.direction === 'BUY'
                            ? 'text-[#00E599]'
                            : s.direction === 'SELL'
                              ? 'text-red-400'
                              : 'text-slate-400'
                        }
                      >
                        {String(s.direction)}
                      </span>
                      <span>{String(s.symbol)}</span>
                      <span className="font-mono-num text-[#8B95A5]">({String(s.confidence)}%)</span>
                    </div>
                    <span className="text-[10px] px-1.5 py-0.5 bg-[#181D26] text-slate-300 rounded">
                      {String(s.action_taken)}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#8B95A5] mt-1">{String(s.reasoning)}</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-[#11141A] border border-[#1E232E] rounded p-4">
          <h2 className="text-sm font-semibold mb-3">Execution & Risk Audit Logs</h2>
          <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1 font-mono-num text-[11px]">
            {logs.map((l) => (
              <div key={String(l.id)} className="flex gap-2 py-1 border-b border-[#171C25]">
                <span
                  className={`shrink-0 px-1 rounded text-[10px] ${
                    l.level === 'RISK' || l.level === 'ERROR'
                      ? 'bg-red-500/15 text-red-400'
                      : l.level === 'TRADE'
                        ? 'bg-emerald-500/15 text-[#00E599]'
                        : 'bg-slate-700/40 text-slate-300'
                  }`}
                >
                  {String(l.level)}
                </span>
                <span className="text-[#8B95A5] shrink-0">{String(l.created_at).slice(11, 19)}</span>
                <span className="text-slate-200 break-words">{String(l.message)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
