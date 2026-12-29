/// <reference types="vite/client" />
import { handleLocalApi } from './localEngine';

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') || '/api';

let forceLocalMode = false;

async function tryFetchJson<T>(url: string, init?: RequestInit): Promise<T | null> {
  if (forceLocalMode) return null;
  try {
    const res = await fetch(url, init);
    const contentType = res.headers.get('content-type') || '';
    // On static Vercel hosting without a backend, /api/* rewrites to index.html (text/html)
    if (!contentType.includes('application/json')) {
      forceLocalMode = true;
      return null;
    }
    const data = await res.json();
    if (!res.ok && data && typeof data === 'object' && 'message' in data) {
      return data as T;
    }
    if (!res.ok) {
      throw new Error((data as { error?: string })?.error || `HTTP ${res.status}`);
    }
    return data as T;
  } catch {
    forceLocalMode = true;
    return null;
  }
}

export async function apiGet<T>(path: string): Promise<T> {
  const remote = await tryFetchJson<T>(`${BASE}${path}`);
  if (remote !== null) return remote;
  return (await handleLocalApi('GET', path)) as T;
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const remote = await tryFetchJson<T>(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (remote !== null) return remote;
  return (await handleLocalApi('POST', path, body as Record<string, unknown> | undefined)) as T;
}

export async function apiDelete<T>(path: string): Promise<T> {
  const remote = await tryFetchJson<T>(`${BASE}${path}`, { method: 'DELETE' });
  if (remote !== null) return remote;
  return (await handleLocalApi('DELETE', path)) as T;
}

export function fmtUsd(val: number, decimals = 2): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function fmtPrice(val: number): string {
  if (!Number.isFinite(val)) return '0.00';
  if (val >= 1000) return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (val >= 1) return val.toFixed(4);
  if (val >= 0.001) return val.toFixed(6);
  return val.toFixed(8);
}
