import { useState } from 'react';
import { BrainCircuit, Send } from 'lucide-react';
import { apiPost } from '../lib/api';

interface Message {
  role: 'user' | 'assistant';
  text: string;
  time: string;
}

const QUICK_COMMANDS = [
  'Analyse Bitcoin',
  'Find potential trading opportunities',
  'Start my configured trading strategy',
  'Stop opening new positions',
  'Show my current open trades',
  'Why did you enter this trade?',
  'Analyse the Forex market',
  'Find promising Solana memecoins',
  'Show my trading performance today',
];

export function AiIntelligencePage({ onBotUpdated }: { onBotUpdated: () => void }) {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      text: 'AI INTELLIGENCE online. All responses are grounded in live market feeds and your verified account/engine state. Select a command below or type your instruction.',
      time: new Date().toLocaleTimeString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const sendCommand = async (cmd: string) => {
    const trimmed = cmd.trim();
    if (!trimmed || loading) return;
    setMessages((prev) => [...prev, { role: 'user', text: trimmed, time: new Date().toLocaleTimeString() }]);
    setInput('');
    setLoading(true);
    try {
      const res = await apiPost<{ reply: string; actionPerformed?: string }>('/ai/command', { prompt: trimmed });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: res.reply, time: new Date().toLocaleTimeString() },
      ]);
      if (res.actionPerformed) onBotUpdated();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="bg-[#11141A] border border-[#1E232E] rounded p-4">
        <h1 className="text-base font-semibold flex items-center gap-2">
          <BrainCircuit className="w-4 h-4 text-[#00E599]" /> AI INTELLIGENCE
        </h1>
        <p className="text-xs text-[#8B95A5] mt-0.5">
          Direct operational interface to the quantitative analysis engine, market scanners, and bot controls.
        </p>

        <div className="flex flex-wrap gap-1.5 mt-3">
          {QUICK_COMMANDS.map((cmd) => (
            <button
              key={cmd}
              onClick={() => void sendCommand(cmd)}
              className="px-2.5 py-1 text-[11px] bg-[#0D1016] border border-[#1E232E] hover:border-[#00E599]/50 rounded text-slate-300 hover:text-white transition-colors"
            >
              {cmd}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-[#11141A] border border-[#1E232E] rounded flex flex-col h-[460px]">
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.map((m, i) => (
            <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[85%] rounded p-3 text-xs whitespace-pre-wrap leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-emerald-500/15 border border-emerald-500/30 text-white'
                    : 'bg-[#090B0E] border border-[#1E232E] text-slate-200 font-mono-num'
                }`}
              >
                {m.text}
              </div>
              <span className="text-[10px] text-[#8B95A5] mt-1">{m.time}</span>
            </div>
          ))}
          {loading && <div className="text-xs text-[#00E599]">Analyzing live market &amp; account state...</div>}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendCommand(input);
          }}
          className="border-t border-[#1E232E] p-3 flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask AI INTELLIGENCE (e.g. Analyse Bitcoin, Find promising Solana memecoins)..."
            className="flex-1 bg-[#090B0E] border border-[#262D3B] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00E599]"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 bg-[#00E599] text-[#06120E] text-xs font-semibold rounded hover:bg-emerald-400 flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" /> Execute
          </button>
        </form>
      </div>
    </div>
  );
}
