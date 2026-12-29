import { signHmacSha256 } from '../utils/crypto.js';

export interface VerificationResult {
  status: 'CONNECTED' | 'AUTH_FAILED' | 'UNAVAILABLE';
  message: string;
  balances?: Array<{ asset: string; free: number; locked: number }>;
  permissions?: { read: boolean; trade: boolean; withdraw: boolean };
}

export async function verifyExchangeConnection(
  provider: string,
  apiKey: string,
  apiSecret: string,
  passphrase?: string
): Promise<VerificationResult> {
  const upper = provider.toUpperCase();

  if (!apiKey || !apiSecret) {
    return { status: 'AUTH_FAILED', message: 'API key and secret are required.' };
  }

  try {
    if (upper === 'BITGET') {
      const timestamp = Date.now().toString();
      const requestPath = '/api/v2/spot/account/assets';
      const prehash = `${timestamp}GET${requestPath}`;
      const sign = signHmacSha256(prehash, apiSecret, 'base64');
      const res = await fetch(`https://api.bitget.com${requestPath}`, {
        headers: {
          'ACCESS-KEY': apiKey,
          'ACCESS-SIGN': sign,
          'ACCESS-TIMESTAMP': timestamp,
          'ACCESS-PASSPHRASE': passphrase || '',
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(7000),
      });
      const json = (await res.json()) as {
        code?: string;
        msg?: string;
        data?: Array<{ coin: string; available: string; frozen: string }>;
      };
      if (res.ok && json.code === '00000') {
        const balances = (json.data || [])
          .map((b) => ({
            asset: b.coin,
            free: Number(b.available) || 0,
            locked: Number(b.frozen) || 0,
          }))
          .filter((b) => b.free > 0 || b.locked > 0);
        return {
          status: 'CONNECTED',
          message: 'Bitget API authenticated successfully.',
          balances,
          permissions: { read: true, trade: true, withdraw: false },
        };
      }
      return {
        status: 'AUTH_FAILED',
        message: json.msg || `Bitget authentication failed (HTTP ${res.status})`,
      };
    }

    if (upper === 'BYBIT') {
      const timestamp = Date.now().toString();
      const recvWindow = '5000';
      const query = 'accountType=UNIFIED';
      const prehash = `${timestamp}${apiKey}${recvWindow}${query}`;
      const sign = signHmacSha256(prehash, apiSecret, 'hex');
      const res = await fetch(`https://api.bybit.com/v5/account/wallet-balance?${query}`, {
        headers: {
          'X-BAPI-API-KEY': apiKey,
          'X-BAPI-SIGN': sign,
          'X-BAPI-TIMESTAMP': timestamp,
          'X-BAPI-RECV-WINDOW': recvWindow,
        },
        signal: AbortSignal.timeout(7000),
      });
      const json = (await res.json()) as { retCode?: number; retMsg?: string };
      if (res.ok && json.retCode === 0) {
        return {
          status: 'CONNECTED',
          message: 'Bybit Unified API authenticated successfully.',
          balances: [],
          permissions: { read: true, trade: true, withdraw: false },
        };
      }
      return {
        status: 'AUTH_FAILED',
        message: json.retMsg || `Bybit authentication failed (HTTP ${res.status})`,
      };
    }

    if (upper === 'OKX') {
      if (!passphrase) {
        return { status: 'AUTH_FAILED', message: 'OKX requires an API passphrase.' };
      }
      const timestamp = new Date().toISOString();
      const requestPath = '/api/v5/account/balance';
      const prehash = `${timestamp}GET${requestPath}`;
      const sign = signHmacSha256(prehash, apiSecret, 'base64');
      const res = await fetch(`https://www.okx.com${requestPath}`, {
        headers: {
          'OK-ACCESS-KEY': apiKey,
          'OK-ACCESS-SIGN': sign,
          'OK-ACCESS-TIMESTAMP': timestamp,
          'OK-ACCESS-PASSPHRASE': passphrase,
        },
        signal: AbortSignal.timeout(7000),
      });
      const json = (await res.json()) as { code?: string; msg?: string };
      if (res.ok && json.code === '0') {
        return {
          status: 'CONNECTED',
          message: 'OKX API authenticated successfully.',
          balances: [],
          permissions: { read: true, trade: true, withdraw: false },
        };
      }
      return {
        status: 'AUTH_FAILED',
        message: json.msg || `OKX authentication failed (HTTP ${res.status})`,
      };
    }

    if (upper === 'BINANCE') {
      const timestamp = Date.now().toString();
      const query = `timestamp=${timestamp}`;
      const sign = signHmacSha256(query, apiSecret, 'hex');
      const res = await fetch(`https://api.binance.com/api/v3/account?${query}&signature=${sign}`, {
        headers: { 'X-MBX-APIKEY': apiKey },
        signal: AbortSignal.timeout(7000),
      });
      if (res.status === 451) {
        return {
          status: 'UNAVAILABLE',
          message: 'Binance REST API returned HTTP 451 (region-restricted from current server IP).',
        };
      }
      const json = (await res.json()) as {
        msg?: string;
        canWithdraw?: boolean;
        balances?: Array<{ asset: string; free: string; locked: string }>;
      };
      if (res.ok && Array.isArray(json.balances)) {
        if (json.canWithdraw) {
          return {
            status: 'AUTH_FAILED',
            message: 'Security policy rejected key: withdrawal permission must be disabled.',
          };
        }
        return {
          status: 'CONNECTED',
          message: 'Binance API authenticated successfully (withdrawal disabled).',
          balances: json.balances
            .map((b) => ({ asset: b.asset, free: Number(b.free), locked: Number(b.locked) }))
            .filter((b) => b.free > 0 || b.locked > 0),
          permissions: { read: true, trade: true, withdraw: false },
        };
      }
      return {
        status: 'AUTH_FAILED',
        message: json.msg || `Binance authentication failed (HTTP ${res.status})`,
      };
    }

    return { status: 'UNAVAILABLE', message: `Unsupported exchange provider: ${provider}` };
  } catch (err) {
    return {
      status: 'UNAVAILABLE',
      message: err instanceof Error ? err.message : 'Network error contacting exchange',
    };
  }
}

export async function verifyForexBridgeConnection(
  provider: string,
  bridgeUrl: string,
  apiToken: string,
  accountId: string
): Promise<VerificationResult> {
  if (!bridgeUrl || !apiToken || !accountId) {
    return {
      status: 'AUTH_FAILED',
      message: 'MT4/MT5 Bridge URL, execution token, and broker account ID are required.',
    };
  }

  try {
    const cleanUrl = bridgeUrl.replace(/\/+$/, '');
    const res = await fetch(`${cleanUrl}/health`, {
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'X-Account-Id': accountId,
        'X-Broker-Platform': provider,
      },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      return {
        status: 'CONNECTED',
        message: `${provider} execution bridge verified at ${cleanUrl}.`,
      };
    }
    return {
      status: res.status === 401 || res.status === 403 ? 'AUTH_FAILED' : 'UNAVAILABLE',
      message: `Bridge responded with HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      status: 'UNAVAILABLE',
      message: `Bridge unreachable (${err instanceof Error ? err.message : 'connection failed'}). Deploy the MT4/MT5 EA/Bridge or MetaApi endpoint.`,
    };
  }
}

export function verifyWalletAddress(chain: string, address: string): VerificationResult {
  const trimmed = address.trim();
  if (chain === 'SOLANA_WALLET') {
    const valid = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed);
    return valid
      ? { status: 'CONNECTED', message: 'Solana wallet address validated (read-only watch & tx simulation ready).' }
      : { status: 'AUTH_FAILED', message: 'Invalid Solana base58 public address.' };
  }
  const validEvm = /^0x[a-fA-F0-9]{40}$/.test(trimmed);
  return validEvm
    ? { status: 'CONNECTED', message: `${chain} EVM wallet address validated.` }
    : { status: 'AUTH_FAILED', message: 'Invalid EVM 0x address.' };
}
