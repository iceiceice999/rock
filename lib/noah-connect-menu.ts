import type { NoahAskTool } from './noah-ask-view.ts';

export const NOAH_CONNECT_MENU_HEADER = 'X-Noah-Connect-Menu';
const CACHE_MS = 300_000;

export type NoahConnectMenu = { host: string; tools: NoahAskTool[] };
const cacheKey = (connectionId: string, ownerScope: string) => `noah-tools:${ownerScope}:${connectionId}`;

export function readNoahConnectMenu(connectionId: string, ownerScope: string | null): NoahConnectMenu | null {
  if (!ownerScope) return null;
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(cacheKey(connectionId, ownerScope)) ?? 'null') as (NoahConnectMenu & { at: number }) | null;
    const age = Date.now() - (kept?.at ?? 0);
    return kept && age >= 0 && age < CACHE_MS && typeof kept.host === 'string' && Array.isArray(kept.tools)
      ? { host: kept.host, tools: kept.tools } : null;
  } catch {
    return null;
  }
}

export function keepNoahConnectMenu(connectionId: string, ownerScope: string | null, menu: NoahConnectMenu): void {
  if (!ownerScope || typeof menu.host !== 'string' || !Array.isArray(menu.tools)) return;
  try {
    window.sessionStorage.setItem(cacheKey(connectionId, ownerScope), JSON.stringify({ ...menu, at: Date.now() }));
  } catch { /* Storage is optional. */ }
}

export function forgetNoahConnectMenu(connectionId: string, ownerScope: string | null): void {
  if (!ownerScope) return;
  try { window.sessionStorage.removeItem(cacheKey(connectionId, ownerScope)); } catch { /* The entry expires after five minutes. */ }
}
