import type { NoahSnsFetch, NoahSnsSendResult } from './noah-sns-core.ts';

export function providerRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

export function providerText(value: unknown, limit = 20_000): string {
  return typeof value === 'string' ? value.slice(0, limit) : '';
}

export function providerBearer(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

export function providerToken(value: unknown, key = 'accessToken'): string {
  const token = providerRecord(value)?.[key];
  return typeof token === 'string' && token.length <= 4096 && /^[\x21-\x7e]+$/u.test(token)
    ? token : '';
}

/** Restrict upstream errors to status and local codes; response text can contain credentials. */
export async function providerJson(fetcher: NoahSnsFetch, url: string, request?: RequestInit) {
  try {
    const response = await fetcher(url, { ...request, redirect: 'error' });
    return {
      ok: response.ok,
      status: response.status,
      body: providerRecord(await response.json().catch(() => null)),
    };
  } catch {
    return { ok: false, status: 503, body: null };
  }
}

export const providerSendError = (status: number, code: string): NoahSnsSendResult =>
  ({ ok: false, status, code });
