import { Activity, ArrowUpRight, Bot, Pause, Play, ShieldAlert, Square, TrendingDown, TrendingUp } from 'lucide-react';
import { fmtPrice, fmtUsd } from '../lib/api';
import { BotStatus, NavTab, Ticker, TradingMode } from '../types/trading';

interface OverviewData {
  account: {
    totalBalance: number;
    availableBalance: number;
    totalEquity: number;
    totalPnl: number;
    todayPnl: number;
    unrealizedPnl: number;
    currency: string;
  };
  stats: {
    totalTrades: number;
    winningTrades: number;
    losingTrades: number;
    winRate: number;
    avgProfit: number;
    avgLoss: number;
  };
  bot: {
    status: BotStatus;
    mode: TradingMode;
    connectedAccounts: number;
    activeStrategy: { id: string; name: string; market_type: string; trading_style: string; risk_profile: string } | null;
  };
  markets: Ticker[];
}

interface Props {
  data: OverviewData | null;
  onNavigate: (tab: NavTab, symbol?: string) => void;
  onBotAction: (action: 'start' | 'pause' | 'stop') => void;
  onModeChange: (mode: TradingMode) => void;
}

export function OverviewPage({ data, onNavigate, onBotAction, onModeChange }: Props) {
  if (!data) {
    return (
      <div className="p-6 text-sm text-[#8B95A5]">Loading live trading overview...</div>
    );
  }

  const { account, stats, bot, markets } = data;

  return (
    <div className="space-y-4">
      {/* Top Status & Control Strip */}
      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                bot.status === 'RUNNING'
                  ? 'bg-[#00E599] animate-pulse'
                  : bot.status === 'PAUSED'
                    ? 'bg-amber-400'
                    : bot.status === 'EMERGENCY_STOP'
                      ? 'bg-red-500'
                      : 'bg-slate-500'
              }`}
            />
            <span className="text-xs uppercase tracking-wider text-[#8B95A5]">Engine</span>
            <span className="text-sm font-semibold font-mono-num">{bot.status}</span>
          </div>
          <span className="text-[#232936]">|</span>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-[#8B95A5]">Strategy:</span>
            <span className="text-xs font-medium text-white">
              {bot.activeStrategy?.name || 'None Selected'}
            </span>
          </div>
          <span className="text-[#232936]">|</span>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-[#8B95A5]">Connected Accounts:</span>
            <span className="text-xs font-mono-num text-emerald-400">{bot.connectedAccounts}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-[#090B0E] border border-[#1E232E] rounded p-0.5">
            {(['PAPER', 'ASSISTED', 'AUTONOMOUS'] as TradingMode[]).map((m) => (
              <button
                key={m}
                onClick={() => onModeChange(m)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                  bot.mode === m
                    ? 'bg-emerald-500/20 text-[#00E599] border border-emerald-500/30'
                    : 'text-[#8B95A5] hover:text-white'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <button
            onClick={() => onBotAction('start')}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#00E599] text-[#06120E] rounded hover:bg-emerald-400 transition-colors"
          >
            <Play className="w-3.5 h-3.5" /> Start
          </button>
          <button
            onClick={() => onBotAction('pause')}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#181D26] border border-[#262D3B] text-amber-300 rounded hover:bg-[#202632]"
          >
            <Pause className="w-3.5 h-3.5" /> Pause
          </button>
          <button
            onClick={() => onBotAction('stop')}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#181D26] border border-[#262D3B] text-slate-300 rounded hover:bg-[#202632]"
          >
            <Square className="w-3.5 h-3.5" /> Stop
          </button>
        </div>
      </div>

      {/* Account Overview KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-[#11141A] border border-[#1E232E] rounded p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-[#8B95A5]">Total Equity</div>
          <div className="text-lg font-semibold font-mono-num mt-1">{fmtUsd(account.totalEquity)}</div>
          <div className="text-[11px] text-[#8B95A5] mt-0.5">{account.currency} Valuation</div>
        </div>
        <div className="bg-[#11141A] border border-[#1E232E] rounded p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-[#8B95A5]">Total Balance</div>
          <div className="text-lg font-semibold font-mono-num mt-1">{fmtUsd(account.totalBalance)}</div>
          <div className="text-[11px] text-[#8B95A5] mt-0.5">Avail: {fmtUsd(account.availableBalance)}</div>
        </div>
        <div className="bg-[#11141A] border border-[#1E232E] rounded p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-[#8B95A5]">Total PnL</div>
          <div
            className={`text-lg font-semibold font-mono-num mt-1 ${
              account.totalPnl >= 0 ? 'text-[#00E599]' : 'text-red-400'
            }`}
          >
            {account.totalPnl >= 0 ? '+' : ''}
            {fmtUsd(account.totalPnl)}
          </div>
          <div className="text-[11px] text-[#8B95A5] mt-0.5">Unrealized: {fmtUsd(account.unrealizedPnl)}</div>
        </div>
        <div className="bg-[#11141A] border border-[#1E232E] rounded p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-[#8B95A5]">Today&apos;s PnL</div>
          <div
            className={`text-lg font-semibold font-mono-num mt-1 ${
              account.todayPnl >= 0 ? 'text-[#00E599]' : 'text-red-400'
            }`}
          >
            {account.todayPnl >= 0 ? '+' : ''}
            {fmtUsd(account.todayPnl)}
          </div>
          <div className="text-[11px] text-[#8B95A5] mt-0.5">Session Mark-to-Market</div>
        </div>
        <div className="bg-[#11141A] border border-[#1E232E] rounded p-3.5 col-span-2 lg:col-span-1">
          <div className="text-[11px] uppercase tracking-wider text-[#8B95A5]">Win Rate</div>
          <div className="text-lg font-semibold font-mono-num mt-1">{stats.winRate}%</div>
          <div className="text-[11px] text-[#8B95A5] mt-0.5">
            {stats.winningTrades}W / {stats.losingTrades}L ({stats.totalTrades} total)
          </div>
        </div>
      </div>

      {/* Trading Statistics & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-[#11141A] border border-[#1E232E] rounded p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#00E599]" /> Live Market Overview
            </h2>
            <button
              onClick={() => onNavigate('markets')}
              className="text-xs text-[#00E599] hover:underline flex items-center gap-1"
            >
              All Markets <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1E232E] text-[#8B95A5]">
                  <th className="pb-2 font-medium">Asset</th>
                  <th className="pb-2 font-medium text-right">Last Price</th>
                  <th className="pb-2 font-medium text-right">24h Change</th>
                  <th className="pb-2 font-medium text-right hidden sm:table-cell">24h Volume</th>
                  <th className="pb-2 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171C25]">
                {markets.map((m) => (
                  <tr key={m.symbol} className="hover:bg-[#161A22]">
                    <td className="py-2.5 font-medium">
                      <div className="flex items-center gap-2">
                        <span>{m.baseAsset}</span>
                        <span className="text-[10px] text-[#8B95A5]">/{m.quoteAsset}</span>
                        {m.isDelayed && (
                          <span className="text-[9px] px-1 py-0.5 bg-amber-500/10 text-amber-400 rounded">
                            DELAYED
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 text-right font-mono-num">${fmtPrice(m.price)}</td>
                    <td
                      className={`py-2.5 text-right font-mono-num ${
                        m.change24hPct >= 0 ? 'text-[#00E599]' : 'text-red-400'
                      }`}
                    >
                      <span className="inline-flex items-center gap-0.5">
                        {m.change24hPct >= 0 ? (
                          <TrendingUp className="w-3 h-3" />
                        ) : (
                          <TrendingDown className="w-3 h-3" />
                        )}
                        {m.change24hPct >= 0 ? '+' : ''}
                        {m.change24hPct}%
                      </span>
                    </td>
                    <td className="py-2.5 text-right font-mono-num text-[#8B95A5] hidden sm:table-cell">
                      ${Math.round(m.volume24h).toLocaleString()}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        onClick={() => onNavigate('terminal', m.symbol)}
                        className="px-2.5 py-1 text-[11px] bg-[#181D26] hover:bg-emerald-500/20 hover:text-[#00E599] border border-[#262D3B] rounded transition-colors"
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

        <div className="bg-[#11141A] border border-[#1E232E] rounded p-4 flex flex-col justify-between space-y-4">
          <div>
            <h2 className="text-sm font-semibold flex items-center gap-2 mb-3">
              <Bot className="w-4 h-4 text-[#00E599]" /> Execution Summary
            </h2>
            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1.5 border-b border-[#171C25]">
                <span className="text-[#8B95A5]">Total Executed Trades</span>
                <span className="font-mono-num">{stats.totalTrades}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#171C25]">
                <span className="text-[#8B95A5]">Average Winning Trade</span>
                <span className="font-mono-num text-[#00E599]">{fmtUsd(stats.avgProfit)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#171C25]">
                <span className="text-[#8B95A5]">Average Losing Trade</span>
                <span className="font-mono-num text-red-400">{fmtUsd(stats.avgLoss)}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-[#8B95A5]">Operating Mode</span>
                <span className="font-mono-num text-emerald-400">{bot.mode}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              onClick={() => onNavigate('terminal')}
              className="py-2 px-3 text-xs font-medium bg-[#181D26] border border-[#262D3B] rounded hover:border-emerald-500/40 text-center"
            >
              Open Terminal
            </button>
            <button
              onClick={() => onNavigate('ai')}
              className="py-2 px-3 text-xs font-medium bg-emerald-500/15 border border-emerald-500/30 text-[#00E599] rounded hover:bg-emerald-500/25 text-center"
            >
              AI Intelligence
            </button>
          </div>
        </div>
      </div>

      {bot.status === 'EMERGENCY_STOP' && (
        <div className="bg-red-500/10 border border-red-500/30 rounded p-3 flex items-center gap-3 text-xs text-red-300">
          <ShieldAlert className="w-4 h-4 shrink-0 text-red-400" />
          <span>
            Emergency Stop is active. All new orders are blocked. Click <strong>Start</strong> when ready to resume operations.
          </span>
        </div>
      )}
    </div>
  );
}
