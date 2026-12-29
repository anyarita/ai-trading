import { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  BrainCircuit,
  CandlestickChart as ChartIcon,
  Flame,
  Globe,
  History,
  Layers,
  LayoutDashboard,
  Link2,
  Menu,
  OctagonAlert,
  PieChart,
  Settings,
  X,
} from 'lucide-react';
import { apiGet, apiPost } from './lib/api';
import { BotStatus, NavTab, Ticker, TradingMode } from './types/trading';
import { OverviewPage } from './pages/OverviewPage';
import { BotPage } from './pages/BotPage';
import { MarketsPage } from './pages/MarketsPage';
import { TerminalPage } from './pages/TerminalPage';
import { MemeCoinPage } from './pages/MemeCoinPage';
import { ForexPage } from './pages/ForexPage';
import { StrategiesPage } from './pages/StrategiesPage';
import { HistoryPage, PortfolioPage } from './pages/PortfolioHistoryPages';
import { ConnectionsPage, SettingsPage } from './pages/ConnectionsSettingsPages';
import { AiIntelligencePage } from './pages/AiIntelligencePage';

interface OverviewResponse {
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
    emergency_policy: string;
    connectedAccounts: number;
    activeStrategy: { id: string; name: string; market_type: string; trading_style: string; risk_profile: string } | null;
  };
  markets: Ticker[];
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'bot', label: 'AI Trading Bot', icon: Bot },
  { id: 'markets', label: 'Markets', icon: Activity },
  { id: 'terminal', label: 'Trading Terminal', icon: ChartIcon },
  { id: 'memecoin', label: 'MemeCoin Trading', icon: Flame },
  { id: 'forex', label: 'Forex Trading', icon: Globe },
  { id: 'strategies', label: 'Strategies', icon: Layers },
  { id: 'portfolio', label: 'Portfolio', icon: PieChart },
  { id: 'history', label: 'Trade History', icon: History },
  { id: 'connections', label: 'Connections', icon: Link2 },
  { id: 'ai', label: 'AI Intelligence', icon: BrainCircuit },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [terminalSymbol, setTerminalSymbol] = useState('BTCUSDT');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const loadOverview = async () => {
    try {
      const res = await apiGet<OverviewResponse>('/overview');
      setOverview(res);
    } catch {
      // retry on next interval
    }
  };

  useEffect(() => {
    void loadOverview();
    const id = setInterval(() => void loadOverview(), 5000);

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    ws.onmessage = () => {
      void loadOverview();
    };

    return () => {
      clearInterval(id);
      ws.close();
    };
  }, []);

  const handleNavigate = (tab: NavTab, symbol?: string) => {
    if (symbol) setTerminalSymbol(symbol);
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const handleBotAction = async (action: 'start' | 'pause' | 'stop') => {
    await apiPost(`/bot/${action}`);
    void loadOverview();
  };

  const handleModeChange = async (mode: TradingMode) => {
    await apiPost('/bot/mode', { mode });
    void loadOverview();
  };

  const handleEmergencyStop = async () => {
    await apiPost('/bot/emergency-stop', { policy: 'HOLD_WITH_SL' });
    void loadOverview();
  };

  const botStatus = overview?.bot.status ?? 'STOPPED';
  const botMode = overview?.bot.mode ?? 'PAPER';

  return (
    <div className="min-h-screen bg-[#090B0E] text-[#F3F5F8] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0D1016] border-r border-[#1E232E]">
        <div className="px-4 py-4 border-b border-[#1E232E]">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded bg-[#00E599] text-[#06120E] flex items-center justify-center font-bold text-xs">
              AI
            </div>
            <div>
              <div className="text-sm font-bold tracking-wide">AI TRADING</div>
              <div className="text-[10px] text-[#8B95A5]">Intelligent Trading. Automated.</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded transition-colors ${
                  active
                    ? 'bg-emerald-500/15 text-[#00E599] border border-emerald-500/25'
                    : 'text-[#8B95A5] hover:text-white hover:bg-[#141820]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#1E232E]">
          <button
            onClick={handleEmergencyStop}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-3 bg-red-600/90 hover:bg-red-500 text-white text-xs font-semibold rounded"
          >
            <OctagonAlert className="w-4 h-4" /> EMERGENCY STOP
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-[80vw] bg-[#0D1016] border-r border-[#1E232E] flex flex-col h-full z-10">
            <div className="p-4 border-b border-[#1E232E] flex items-center justify-between">
              <span className="text-sm font-bold">AI TRADING</span>
              <button onClick={() => setMobileMenuOpen(false)} className="text-[#8B95A5]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-2 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded ${
                      activeTab === item.id ? 'bg-emerald-500/15 text-[#00E599]' : 'text-[#8B95A5]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-60 flex flex-col min-h-screen pb-16 lg:pb-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-[#0D1016]/95 backdrop-blur border-b border-[#1E232E] px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileMenuOpen(true)} className="lg:hidden text-[#8B95A5] hover:text-white">
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs font-semibold uppercase tracking-wider text-white">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden sm:inline-block text-[11px] px-2 py-0.5 rounded bg-[#181D26] border border-[#262D3B] font-mono-num text-[#00E599]">
              {botMode}
            </span>
            <span
              className={`text-[11px] px-2 py-0.5 rounded font-mono-num font-semibold ${
                botStatus === 'RUNNING'
                  ? 'bg-emerald-500/15 text-[#00E599]'
                  : botStatus === 'EMERGENCY_STOP'
                    ? 'bg-red-500/20 text-red-400'
                    : 'bg-slate-700/40 text-slate-300'
              }`}
            >
              {botStatus}
            </span>
            <button
              onClick={handleEmergencyStop}
              className="lg:hidden flex items-center gap-1 px-2.5 py-1 bg-red-600 text-white text-[11px] font-semibold rounded"
            >
              <OctagonAlert className="w-3.5 h-3.5" /> E-STOP
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-4 lg:p-5 max-w-[1600px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewPage
              data={overview}
              onNavigate={handleNavigate}
              onBotAction={handleBotAction}
              onModeChange={handleModeChange}
            />
          )}
          {activeTab === 'bot' && <BotPage botState={overview?.bot ?? null} onRefresh={loadOverview} />}
          {activeTab === 'markets' && <MarketsPage onNavigate={handleNavigate} />}
          {activeTab === 'terminal' && (
            <TerminalPage
              initialSymbol={terminalSymbol}
              availableBalance={overview?.account.availableBalance ?? 100000}
              onOrderComplete={loadOverview}
            />
          )}
          {activeTab === 'memecoin' && <MemeCoinPage />}
          {activeTab === 'forex' && <ForexPage onOrderComplete={loadOverview} />}
          {activeTab === 'strategies' && <StrategiesPage onActivated={loadOverview} />}
          {activeTab === 'portfolio' && <PortfolioPage />}
          {activeTab === 'history' && <HistoryPage />}
          {activeTab === 'connections' && <ConnectionsPage />}
          {activeTab === 'ai' && <AiIntelligencePage onBotUpdated={loadOverview} />}
          {activeTab === 'settings' && <SettingsPage onReset={loadOverview} />}
        </main>
      </div>

      {/* Mobile Bottom Quick Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0D1016] border-t border-[#1E232E] grid grid-cols-5">
        {(
          [
            ['overview', 'Overview', LayoutDashboard],
            ['bot', 'Bot', Bot],
            ['terminal', 'Terminal', ChartIcon],
            ['memecoin', 'Meme', Flame],
            ['ai', 'AI', BrainCircuit],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => handleNavigate(id)}
            className={`py-2 flex flex-col items-center justify-center gap-0.5 text-[10px] ${
              activeTab === id ? 'text-[#00E599]' : 'text-[#8B95A5]'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
