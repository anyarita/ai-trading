import { useEffect, useState } from 'react';
import { Copy, KeyRound, Link2, RotateCcw, Shield, Trash2, Webhook } from 'lucide-react';
import { apiDelete, apiGet, apiPost } from '../lib/api';
import { ConnectionItem } from '../types/trading';

export function ConnectionsPage() {
  const [connections, setConnections] = useState<ConnectionItem[]>([]);
  const [webhooks, setWebhooks] = useState<Array<Record<string, unknown>>>([]);
  const [category, setCategory] = useState<'EXCHANGE' | 'FOREX' | 'WALLET'>('EXCHANGE');
  const [provider, setProvider] = useState('BITGET');
  const [label, setLabel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [bridgeUrl, setBridgeUrl] = useState('');
  const [accountId, setAccountId] = useState('');
  const [walletAddress, setWalletAddress] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    const [cRes, wRes] = await Promise.all([
      apiGet<{ connections: ConnectionItem[] }>('/connections'),
      apiGet<{ configs: Array<Record<string, unknown>> }>('/webhooks/configs'),
    ]);
    setConnections(cRes.connections);
    setWebhooks(wRes.configs);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCategoryChange = (cat: 'EXCHANGE' | 'FOREX' | 'WALLET') => {
    setCategory(cat);
    if (cat === 'EXCHANGE') setProvider('BITGET');
    else if (cat === 'FOREX') setProvider('MT5_BRIDGE');
    else setProvider('SOLANA_WALLET');
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg('');
    try {
      const res = await apiPost<{ ok: boolean; status: string; message: string }>('/connections', {
        provider,
        category,
        label: label || `${provider} Account`,
        apiKey,
        apiSecret,
        passphrase,
        bridgeUrl,
        accountId,
        walletAddress,
      });
      setStatusMsg(`${res.status}: ${res.message}`);
      setApiKey('');
      setApiSecret('');
      setPassphrase('');
      void load();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisconnect = async (id: string) => {
    await apiDelete(`/connections/${id}`);
    void load();
  };

  const webhookUrl = `${window.location.origin}/api/webhooks/tradingview`;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Add Connection Form */}
        <form onSubmit={handleConnect} className="lg:col-span-5 bg-[#11141A] border border-[#1E232E] rounded p-4 space-y-3">
          <h1 className="text-sm font-semibold flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#00E599]" /> Connect Trading Account or Wallet
          </h1>
          <div className="bg-emerald-500/10 border border-emerald-500/20 rounded p-2.5 text-[11px] text-emerald-300">
            Security Policy: Credentials are AES-256-GCM encrypted server-side. Never enable withdrawal permissions on exchange API keys.
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(['EXCHANGE', 'FOREX', 'WALLET'] as const).map((cat) => (
              <button
                type="button"
                key={cat}
                onClick={() => handleCategoryChange(cat)}
                className={`py-1.5 text-xs font-medium rounded border ${
                  category === cat
                    ? 'bg-emerald-500/15 border-[#00E599]/40 text-[#00E599]'
                    : 'bg-[#090B0E] border-[#1E232E] text-[#8B95A5]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div>
            <label className="text-[11px] text-[#8B95A5] block mb-1">Provider</label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs text-white"
            >
              {category === 'EXCHANGE' && (
                <>
                  <option value="BITGET">Bitget</option>
                  <option value="BYBIT">Bybit</option>
                  <option value="OKX">OKX</option>
                  <option value="BINANCE">Binance</option>
                </>
              )}
              {category === 'FOREX' && (
                <>
                  <option value="MT5_BRIDGE">MT5 Execution Bridge</option>
                  <option value="MT4_BRIDGE">MT4 Execution Bridge</option>
                  <option value="OANDA_API">OANDA REST Bridge</option>
                </>
              )}
              {category === 'WALLET' && (
                <>
                  <option value="SOLANA_WALLET">Solana Wallet</option>
                  <option value="ETHEREUM_WALLET">Ethereum Wallet</option>
                  <option value="BASE_WALLET">Base Wallet</option>
                </>
              )}
            </select>
          </div>

          <input
            placeholder="Account Label (e.g. Main Bitget Spot)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs text-white"
          />

          {category === 'EXCHANGE' && (
            <>
              <input
                required
                placeholder="API Key"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs font-mono-num text-white"
              />
              <input
                required
                type="password"
                placeholder="API Secret"
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
                className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs font-mono-num text-white"
              />
              {(provider === 'BITGET' || provider === 'OKX') && (
                <input
                  required
                  type="password"
                  placeholder="API Passphrase"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs font-mono-num text-white"
                />
              )}
            </>
          )}

          {category === 'FOREX' && (
            <>
              <input
                required
                placeholder="Bridge HTTPS Endpoint (e.g. https://fx-bridge.yourdomain.com)"
                value={bridgeUrl}
                onChange={(e) => setBridgeUrl(e.target.value)}
                className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs text-white"
              />
              <input
                required
                placeholder="Broker Account ID"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs text-white"
              />
              <input
                required
                type="password"
                placeholder="Bridge Auth Token"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs text-white"
              />
            </>
          )}

          {category === 'WALLET' && (
            <input
              required
              placeholder="Public Wallet Address (Solana Base58 or EVM 0x...)"
              value={walletAddress}
              onChange={(e) => setWalletAddress(e.target.value)}
              className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs font-mono-num text-white"
            />
          )}

          <button
            disabled={submitting}
            type="submit"
            className="w-full py-2 text-xs font-semibold bg-[#00E599] text-[#06120E] rounded hover:bg-emerald-400 disabled:opacity-50"
          >
            {submitting ? 'Verifying Credentials...' : 'Verify & Connect'}
          </button>

          {statusMsg && <div className="text-[11px] bg-[#090B0E] border border-[#262D3B] p-2.5 rounded text-slate-200">{statusMsg}</div>}
        </form>

        {/* Connected Accounts List */}
        <div className="lg:col-span-7 bg-[#11141A] border border-[#1E232E] rounded p-4 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#00E599]" /> Active &amp; Configured Integrations ({connections.length})
          </h2>
          {connections.length === 0 ? (
            <p className="text-xs text-[#8B95A5]">
              No external accounts connected yet. Paper trading operates immediately without external keys.
            </p>
          ) : (
            <div className="space-y-2">
              {connections.map((c) => (
                <div key={c.id} className="bg-[#0D1016] border border-[#1E232E] rounded p-3 flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <span>{c.label}</span>
                      <span className="text-[10px] px-1.5 py-0.5 bg-[#181D26] text-[#8B95A5] rounded">
                        {c.provider}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                          c.status === 'CONNECTED'
                            ? 'bg-emerald-500/15 text-[#00E599]'
                            : c.status === 'AUTH_FAILED'
                              ? 'bg-red-500/15 text-red-400'
                              : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    {c.lastError && <div className="text-[11px] text-red-400">{c.lastError}</div>}
                    {c.maskedKey && <div className="text-[11px] font-mono-num text-[#8B95A5]">Key: {c.maskedKey}</div>}
                  </div>
                  <button
                    onClick={() => handleDisconnect(c.id)}
                    className="p-1.5 text-[#8B95A5] hover:text-red-400"
                    title="Disconnect"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* TradingView Webhook Integration */}
      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4 space-y-3">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Webhook className="w-4 h-4 text-[#00E599]" /> TradingView Webhook Receiver
        </h2>
        <div className="text-xs text-[#8B95A5]">
          Send authenticated JSON alerts from TradingView directly to the AI Trading Engine:
        </div>
        <div className="flex flex-wrap items-center gap-2 bg-[#090B0E] border border-[#1E232E] rounded p-2.5 text-xs font-mono-num">
          <span className="text-emerald-400">POST</span>
          <span className="break-all">{webhookUrl}</span>
          <button
            onClick={() => void navigator.clipboard.writeText(webhookUrl)}
            className="ml-auto text-[#8B95A5] hover:text-white flex items-center gap-1 text-[11px]"
          >
            <Copy className="w-3.5 h-3.5" /> Copy URL
          </button>
        </div>
        {webhooks.map((w) => (
          <div key={String(w.id)} className="bg-[#0D1016] border border-[#1E232E] rounded p-3 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{String(w.name)}</span>
              <span className="text-[10px] px-1.5 py-0.5 bg-emerald-500/15 text-[#00E599] rounded">ENABLED</span>
            </div>
            <div className="font-mono-num text-[11px] text-[#8B95A5] break-all">
              Auth Token (X-Webhook-Token): <span className="text-white">{String(w.token)}</span>
            </div>
            <pre className="bg-[#090B0E] p-2 rounded text-[10px] text-slate-300 overflow-x-auto mt-1">
{`{ "token": "${String(w.token)}", "symbol": "BTCUSDT", "side": "BUY", "sizeUsd": 500, "stopLoss": 47000, "takeProfit": 51000 }`}
            </pre>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettingsPage({ onReset }: { onReset: () => void }) {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState('');

  useEffect(() => {
    void apiGet<{ settings: Record<string, string> }>('/settings').then((r) => setSettings(r.settings));
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiPost('/settings', { settings });
    setSaved('Risk & engine settings saved.');
  };

  const resetPaper = async () => {
    await apiPost('/settings/reset-paper');
    setSaved('Paper trading account reset to $100,000 USDT.');
    onReset();
  };

  return (
    <div className="max-w-2xl space-y-4">
      <form onSubmit={save} className="bg-[#11141A] border border-[#1E232E] rounded p-4 space-y-3 text-xs">
        <h1 className="text-sm font-semibold flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#00E599]" /> Global Risk Limits &amp; Engine Settings
        </h1>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[#8B95A5] block mb-1">Max Daily Loss (USD)</label>
            <input
              type="number"
              value={settings.global_max_daily_loss_usd || '3000'}
              onChange={(e) => setSettings({ ...settings, global_max_daily_loss_usd: e.target.value })}
              className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 font-mono-num text-white"
            />
          </div>
          <div>
            <label className="text-[#8B95A5] block mb-1">Max Open Positions</label>
            <input
              type="number"
              value={settings.global_max_open_positions || '8'}
              onChange={(e) => setSettings({ ...settings, global_max_open_positions: e.target.value })}
              className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 font-mono-num text-white"
            />
          </div>
          <div>
            <label className="text-[#8B95A5] block mb-1">Max Position Size (USD)</label>
            <input
              type="number"
              value={settings.global_max_position_usd || '10000'}
              onChange={(e) => setSettings({ ...settings, global_max_position_usd: e.target.value })}
              className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 font-mono-num text-white"
            />
          </div>
          <div>
            <label className="text-[#8B95A5] block mb-1">Mandatory Stop-Loss Enforcement</label>
            <select
              value={settings.enforce_stop_loss || 'true'}
              onChange={(e) => setSettings({ ...settings, enforce_stop_loss: e.target.value })}
              className="w-full bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-white"
            >
              <option value="true">Enforced (Cannot Bypass)</option>
              <option value="false">Optional</option>
            </select>
          </div>
        </div>
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={resetPaper}
            className="flex items-center gap-1.5 px-3 py-2 bg-[#181D26] border border-[#262D3B] text-amber-300 rounded hover:bg-[#202632]"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Paper Account ($100k)
          </button>
          <button type="submit" className="px-4 py-2 bg-[#00E599] text-[#06120E] font-semibold rounded">
            Save Settings
          </button>
        </div>
        {saved && <div className="text-emerald-400">{saved}</div>}
      </form>
    </div>
  );
}
