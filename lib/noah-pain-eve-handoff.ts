import { EVE_PAIN_MAX_CHARS } from './eve-pain-intake.ts';

/** One-shot bridge from the unmatched pain result to the direct Eve composer. */
export const NOAH_PAIN_EVE_KEY = 'noah-pain-eve-handoff-v1';
export const NOAH_PAIN_EVE_MARK = 'painEve';
export const NOAH_PAIN_EVE_TTL_MS = 10 * 60_000;

type PainEveStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type PainEveTicket = { words: string; expiresAt: number };

function cleanWords(value: unknown) {
  return (typeof value === 'string' ? value : '').trim().slice(0, EVE_PAIN_MAX_CHARS);
}

export function noahPainEveTab(): PainEveStorage | null {
  try { return window.sessionStorage; } catch { return null; }
}

export function noahPainEvePut(storage: PainEveStorage | null, words: string, now: number, ttl = NOAH_PAIN_EVE_TTL_MS) {
  const clean = cleanWords(words);
  if (!storage || !clean || !Number.isFinite(now) || !Number.isFinite(ttl) || ttl <= 0) return false;
  try {
    storage.setItem(NOAH_PAIN_EVE_KEY, JSON.stringify({ words: clean, expiresAt: now + ttl } satisfies PainEveTicket));
    return true;
  } catch { return false; }
}

export function noahPainEveTake(storage: PainEveStorage | null, now: number) {
  if (!storage || !Number.isFinite(now)) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(NOAH_PAIN_EVE_KEY);
    storage.removeItem(NOAH_PAIN_EVE_KEY);
  } catch { return null; }
  if (!raw) return null;
  try {
    const ticket = JSON.parse(raw) as Partial<PainEveTicket>;
    const words = cleanWords(ticket.words);
    const expiresAt = ticket.expiresAt;
    if (!words || typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= now) return null;
    return words;
  } catch { return null; }
}

/** Keep the destination link unchanged; the typed words and the handoff marker remain in sessionStorage. */
export function noahPainEveHref(href: string) {
  return href;
}

export function noahPainEveTarget(location: Pick<Location, 'pathname' | 'search' | 'hash'>, storage?: PainEveStorage | null) {
  if (location.pathname !== '/noah/engineering' || location.hash !== '#eve-compose') return false;
  const params = new URLSearchParams(location.search);
  if (params.get('step') !== 'create') return false;
  // Accept links emitted before the URL was made canonical, but new links are
  // scoped by the one-shot same-tab ticket instead of a visible query marker.
  if (params.get(NOAH_PAIN_EVE_MARK) === '1') return true;
  try { return !!storage?.getItem(NOAH_PAIN_EVE_KEY); } catch { return false; }
}

export function noahPainEveApply(current: string, pending: string) {
  return current.trim() ? { value: current, applied: false } : { value: pending, applied: true };
}
