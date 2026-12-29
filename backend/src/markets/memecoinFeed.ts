import { MemeCoinToken } from './types.js';

let memeCache: { data: MemeCoinToken[]; ts: number } = { data: [], ts: 0 };

interface DexPairRaw {
  chainId: string;
  dexId: string;
  url: string;
  pairAddress: string;
  baseToken: { address: string; name: string; symbol: string };
  priceUsd?: string;
  txns?: { h24?: { buys?: number; sells?: number } };
  volume?: { h24?: number };
  priceChange?: { m5?: number; h1?: number; h24?: number };
  liquidity?: { usd?: number };
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
}

function assessTokenRisk(pair: DexPairRaw): {
  riskScore: number;
  riskLevel: MemeCoinToken['riskLevel'];
  riskFlags: string[];
} {
  const flags: string[] = [];
  let score = 15;

  const liq = pair.liquidity?.usd ?? 0;
  const vol = pair.volume?.h24 ?? 0;
  const fdv = pair.fdv ?? pair.marketCap ?? 0;
  const buys = pair.txns?.h24?.buys ?? 0;
  const sells = pair.txns?.h24?.sells ?? 0;

  if (liq < 25000) {
    score += 35;
    flags.push('Critical low liquidity (<$25k)');
  } else if (liq < 100000) {
    score += 18;
    flags.push('Moderate liquidity (<$100k)');
  }

  if (vol < 20000) {
    score += 15;
    flags.push('Low 24h volume (<$20k)');
  }

  if (buys > 50 && sells === 0) {
    score += 40;
    flags.push('Zero sell transactions detected (potential honeypot)');
  } else if (buys > 0 && sells > 0 && buys / sells > 8) {
    score += 20;
    flags.push('Extreme buy/sell imbalance');
  }

  if (fdv > 0 && liq > 0 && fdv / liq > 100) {
    score += 15;
    flags.push('High FDV-to-liquidity ratio');
  }

  if (pair.pairCreatedAt && Date.now() - pair.pairCreatedAt < 24 * 3600_000) {
    score += 12;
    flags.push('Newly deployed pair (<24h)');
  }

  const clamped = Math.min(100, score);
  const riskLevel: MemeCoinToken['riskLevel'] =
    clamped >= 70 ? 'CRITICAL' : clamped >= 45 ? 'HIGH' : clamped >= 25 ? 'MEDIUM' : 'LOW';

  if (flags.length === 0) {
    flags.push('Liquidity & transaction ratio within standard thresholds');
  }

  return { riskScore: clamped, riskLevel, riskFlags: flags };
}

export async function fetchTrendingMemeCoins(
  chainFilter?: 'solana' | 'ethereum' | 'base',
  query?: string
): Promise<MemeCoinToken[]> {
  const now = Date.now();
  if (!query && !chainFilter && memeCache.data.length > 0 && now - memeCache.ts < 20000) {
    return memeCache.data;
  }

  try {
    let pairs: DexPairRaw[] = [];

    if (query && query.trim().length > 0) {
      const res = await fetch(
        `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(query.trim())}`,
        { signal: AbortSignal.timeout(7000) }
      );
      if (res.ok) {
        const json = (await res.json()) as { pairs?: DexPairRaw[] };
        pairs = json.pairs ?? [];
      }
    } else {
      // Fetch top boosted tokens on DexScreener, then resolve pair metrics
      const boostRes = await fetch('https://api.dexscreener.com/token-boosts/top/v1', {
        signal: AbortSignal.timeout(7000),
      });
      if (boostRes.ok) {
        const boosts = (await boostRes.json()) as Array<{ chainId: string; tokenAddress: string }>;
        const targetChains = new Set(['solana', 'ethereum', 'base']);
        const grouped = new Map<string, string[]>();

        for (const b of boosts) {
          if (!targetChains.has(b.chainId)) continue;
          const arr = grouped.get(b.chainId) ?? [];
          if (arr.length < 10 && !arr.includes(b.tokenAddress)) {
            arr.push(b.tokenAddress);
            grouped.set(b.chainId, arr);
          }
        }

        const fetches = Array.from(grouped.entries()).map(async ([chain, addrs]) => {
          const r = await fetch(
            `https://api.dexscreener.com/tokens/v1/${chain}/${addrs.join(',')}`,
            { signal: AbortSignal.timeout(7000) }
          );
          if (!r.ok) return [];
          return (await r.json()) as DexPairRaw[];
        });

        const results = await Promise.all(fetches);
        pairs = results.flat();
      }
    }

    const supported = new Set(['solana', 'ethereum', 'base']);
    const seen = new Set<string>();
    const tokens: MemeCoinToken[] = [];

    for (const p of pairs) {
      if (!supported.has(p.chainId)) continue;
      if (chainFilter && p.chainId !== chainFilter) continue;
      const key = `${p.chainId}:${p.baseToken.address}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const priceUsd = Number(p.priceUsd ?? 0);
      if (!Number.isFinite(priceUsd) || priceUsd <= 0) continue;

      const risk = assessTokenRisk(p);
      tokens.push({
        address: p.baseToken.address,
        chain: p.chainId as 'solana' | 'ethereum' | 'base',
        symbol: p.baseToken.symbol,
        name: p.baseToken.name,
        priceUsd,
        priceChange5m: p.priceChange?.m5 ?? 0,
        priceChange1h: p.priceChange?.h1 ?? 0,
        priceChange24h: p.priceChange?.h24 ?? 0,
        volume24h: p.volume?.h24 ?? 0,
        liquidityUsd: p.liquidity?.usd ?? 0,
        fdv: p.fdv ?? 0,
        marketCap: p.marketCap ?? p.fdv ?? 0,
        txns24hBuys: p.txns?.h24?.buys ?? 0,
        txns24hSells: p.txns?.h24?.sells ?? 0,
        pairAddress: p.pairAddress,
        dexId: p.dexId,
        url: p.url,
        pairCreatedAt: p.pairCreatedAt,
        riskScore: risk.riskScore,
        riskLevel: risk.riskLevel,
        riskFlags: risk.riskFlags,
        contractVerifiedNote: 'Requires RPC / explorer verification key for bytecode audit',
        honeypotNote:
          (p.txns?.h24?.sells ?? 0) > 0
            ? 'Active two-way sells observed on-chain'
            : 'No recent sells observed — treat as high risk',
      });
    }

    tokens.sort((a, b) => b.volume24h - a.volume24h);
    const sliced = tokens.slice(0, 30);

    if (!query && !chainFilter && sliced.length > 0) {
      memeCache = { data: sliced, ts: now };
    }
    return sliced;
  } catch {
    if (!query && memeCache.data.length > 0) {
      return chainFilter ? memeCache.data.filter((t) => t.chain === chainFilter) : memeCache.data;
    }
    return [];
  }
}
