import { EVE_GIG_DESIGN, EVE_GIG_DESTINATIONS, type EveButtonMandate } from './eve-earn-mandate.ts';
import { checkPersonalPlanHands } from './noah-personal-agents.ts';
import { NOAH_HANDS_LIMITS, NOAH_MANDATE_TEXT_VERSION, handMonthsLater, type HandConnected, type HandName } from './noah-hands.ts';
import { NOAH_MANDATE_TERMS, mandateWorkKinds } from './noah-hand-terms.ts';
import type { HandRegistration } from './noah-hands-registration.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';

const ORIGIN = 'https://avoado.si';
const GIG_HANDS: readonly HandName[] = ['earn.sources.read', 'earn.proposal.send'];

type HandsResponse = {
  open?: unknown;
  scope?: { workKinds?: unknown; priceCapYenDefault?: unknown };
  mandate?: { textVersion?: unknown };
  mandates?: unknown;
  calls?: unknown;
  dove?: { sentToday?: unknown; waiting?: unknown };
};

/** Injectable only for local tests; production defaults use the existing HTTP hand API. */
export type EveButtonMandateServerDeps = {
  hands?: (owner: string, request: Request) => Promise<Response> | Response;
  handsOpen?: (owner: string) => Promise<boolean>;
  doveOpen?: (owner: string) => Promise<boolean>;
  connected?: HandConnected;
  registration?: (owner: string, hand: HandName, destination: string) => Promise<HandRegistration>;
  now?: () => number;
  origin?: string;
};

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const finiteCount = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : 0;
const sameSet = (left: readonly string[], right: readonly string[]) => left.length === right.length && left.every((value, index) => value === right[index]);
const AGREE_LOCKS = new Map<string, Promise<boolean>>();
const GIG_WORK_KINDS = mandateWorkKinds().map((kind) => kind.id).sort();

function mandateIsActive(value: unknown, agentId: string, now: number): value is Record<string, unknown> {
  if (!object(value) || value.agentId !== agentId || value.revokedAt !== null) return false;
  return Number.isSafeInteger(value.expiresAt) && (value.expiresAt as number) > now;
}

function sameGigMandate(value: unknown, agentId: string, now: number, view: HandsResponse): boolean {
  if (!mandateIsActive(value, agentId, now)) return false;
  const hands = Array.isArray(value.hands) ? value.hands.filter((item): item is string => typeof item === 'string').sort() : [];
  const destinations = Array.isArray(value.destinations) ? value.destinations.filter((item): item is string => typeof item === 'string').sort() : [];
  const currentTextVersion = object(view.mandate) ? view.mandate.textVersion : undefined;
  const scope = object(value.scope) ? value.scope : null;
  const rawWorkKinds = scope?.workKinds ?? value.workKinds;
  const workKinds = Array.isArray(rawWorkKinds) ? rawWorkKinds.filter((item): item is string => typeof item === 'string').sort() : [];
  const priceCapYen = scope?.priceCapYen ?? value.priceCapYen;
  const term = scope?.term ?? value.term;
  const agreedAt = value.agreedAt;
  const expiresAt = value.expiresAt;
  return sameSet(hands, [...GIG_HANDS].sort()) && sameSet(destinations, [...EVE_GIG_DESTINATIONS].sort())
    && value.level === 'none' && value.future === 'ask'
    && value.sendsPerDay === NOAH_HANDS_LIMITS.sendsPerDayDefault && value.signupsPerMonth === 0
    && value.mode === 'auto' && Array.isArray(value.acks) && value.acks.length === 0
    && value.reagree !== true && (value.textVersion ?? currentTextVersion) === NOAH_MANDATE_TEXT_VERSION
    && Number.isSafeInteger(agreedAt) && Number.isSafeInteger(expiresAt)
    && expiresAt === handMonthsLater(agreedAt as number, 1)
    && (view.scope == null && !scope && rawWorkKinds === undefined && priceCapYen === undefined && term === undefined ||
        sameSet(workKinds, GIG_WORK_KINDS) && priceCapYen === NOAH_MANDATE_TERMS.priceCapYenDefault && term === 1);
}

function statusFromView(view: HandsResponse, agentId: string, now: number) {
  const mandates = Array.isArray(view.mandates) ? view.mandates : [];
  // A live mandate for the same Agent is not enough: the button may reuse only
  // the exact gig paper (hands, venue, scope/cap, limits, mode, text version,
  // and one-month term).
  const active = mandates.find((mandate) => sameGigMandate(mandate, agentId, now, view));
  const dove = object(view.dove) ? view.dove : {};
  // These are the existing Dove rolling-window counters.  Do not infer them
  // from recent calls or from a missing summary.
  const sent = finiteCount(dove.sentToday), waiting = finiteCount(dove.waiting);
  return {
    active: !!active,
    until: active && Number.isSafeInteger(active.expiresAt) ? active.expiresAt as number : null,
    sent,
    waiting,
  };
}

/**
 * Connect the fixed gig design to the existing hand HTTP API.  The default
 * path creates an internal request whose owner is already supplied by the
 * authenticated server caller; it never accepts a credential or a profile
 * value.  Tests can inject the same HTTP handler without any Worker runtime.
 */
export function eveButtonMandate(overrides: EveButtonMandateServerDeps = {}): EveButtonMandate {
  const now = overrides.now ?? Date.now;
  const origin = overrides.origin ?? ORIGIN;

  const defaultHandsOpen = async (owner: string) => (await import('./noah-hands-server.ts')).noahHandsOpenFor(owner);
  const defaultDoveOpen = async (owner: string) => (await import('./noah-hands-server.ts')).noahDoveOpenFor(owner);
  const defaultConnected = async (hand: HandName) => (await import('./noah-hands-server.ts')).noahHandConnected(hand);
  const defaultRegistration = async (owner: string, _hand: HandName, destination: string) =>
    (await import('./noah-hands-server.ts')).noahProposalRegistration(owner, destination);
  const defaultHands = async (owner: string, request: Request) => (await import('./noah-hands-server.ts')).noahHandsServiceFor(owner)(request);

  const handsCall = async (owner: string, method: 'GET' | 'POST', query: Record<string, string> = {}, body?: Record<string, unknown>) => {
    const url = new URL('/api/noah/hands', origin);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    const headers = new Headers({
      [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner),
    });
    if (method === 'POST') {
      headers.set('Origin', url.origin);
      headers.set('Content-Type', 'application/json');
    }
    const request = new Request(url, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
    return await (overrides.hands ?? defaultHands)(owner, request);
  };

  const read = async (owner: string, agentId?: string): Promise<HandsResponse | null> => {
    try {
      const response = await handsCall(owner, 'GET', agentId ? { agentId } : {});
      const body = await response.json().catch(() => null) as unknown;
      return response.ok && object(body) && body.open === true && Array.isArray(body.mandates) ? body as HandsResponse : null;
    } catch { return null; }
  };

  const open = async (owner: string) => {
    if (!owner) return false;
    try {
      const hands = overrides.handsOpen ? await overrides.handsOpen(owner) : await defaultHandsOpen(owner);
      const dove = overrides.doveOpen ? await overrides.doveOpen(owner) : await defaultDoveOpen(owner);
      return hands && dove;
    } catch { return false; }
  };

  const missing = async (owner: string) => {
    if (!owner) return ['登録情報の確認'];
    try {
      const registration = overrides.registration ?? defaultRegistration;
      const results = await Promise.all(EVE_GIG_DESTINATIONS.map((destination) => registration(owner, 'earn.proposal.send', destination)));
      if (!results.length || results.some((r) => !r.attached && !r.missing.length)) return ['登録情報の確認'];
      return [...new Set(results.flatMap((result) => result.missing.filter((item): item is string => typeof item === 'string' && item.length > 0)))];
    } catch {
      // An unreadable registration store is not permission to proceed.  Do not
      // expose an exception or any profile value to the button.
      return ['登録情報の確認'];
    }
  };

  const permitted = async (owner: string) => {
    if (!await open(owner)) return false;
    let handsCheck;
    try {
      if (overrides.connected) {
        handsCheck = checkPersonalPlanHands(EVE_GIG_DESIGN, overrides.connected);
      } else {
        const actual = await Promise.all(GIG_HANDS.map(async hand => [hand, await defaultConnected(hand)] as const));
        const map = new Map(actual);
        handsCheck = checkPersonalPlanHands(EVE_GIG_DESIGN, hand => map.get(hand) === true);
      }
    } catch { return false; }
    return handsCheck.valid && (await missing(owner)).length === 0;
  };

  const status = async (owner: string, agentId: string) => {
    const view = await read(owner, agentId);
    return view ? statusFromView(view, agentId, now()) : { active: false, until: null, sent: 0, waiting: 0 };
  };

  const agreeOnce = async (owner: string, agentId: string): Promise<boolean> => {
    if (!owner || !agentId) return false;
    if (!await permitted(owner)) return false;
    const latest = await read(owner, agentId);
    if (!latest) return false;
    if (statusFromView(latest, agentId, now()).active) return true;
    const body: Record<string, unknown> = {
      action: 'mandate.agree', agentId, hands: [...GIG_HANDS], level: 'none', destinations: [...EVE_GIG_DESTINATIONS], future: 'ask',
      sendsPerDay: NOAH_HANDS_LIMITS.sendsPerDayDefault, signupsPerMonth: 0, months: 1, mode: 'auto', acks: [], textVersion: NOAH_MANDATE_TEXT_VERSION,
    };
    const scope = latest?.scope;
    if (object(scope)) {
      const workKinds = Array.isArray(scope.workKinds)
        ? scope.workKinds.map(item => object(item) ? item.id : item).filter((item): item is string => typeof item === 'string')
        : [];
      if (!sameSet([...workKinds].sort(), GIG_WORK_KINDS) || scope.priceCapYenDefault !== NOAH_MANDATE_TERMS.priceCapYenDefault) return false;
      body.workKinds = workKinds;
      body.priceCapYen = scope.priceCapYenDefault;
    }
    try {
      const response = await handsCall(owner, 'POST', {}, body);
      return response.ok;
    } catch { return false; }
  };

  const agree = async (owner: string, agentId: string) => {
    const key = `${owner}\u0000${agentId}`;
    const prior = AGREE_LOCKS.get(key);
    if (prior) return prior;
    const current = agreeOnce(owner, agentId);
    AGREE_LOCKS.set(key, current);
    try { return await current; } finally { if (AGREE_LOCKS.get(key) === current) AGREE_LOCKS.delete(key); }
  };

  const revoke = async (owner: string, agentId: string, ensureStopped = false) => {
    if (!owner || !agentId) return false;
    try {
      const response = await handsCall(owner, 'POST', {}, { action: 'mandate.revoke', agentId });
      if (!ensureStopped || response.status !== 404) return response.ok;
      // 開始の途中やすでに取り消した時も止められる。閉じた口の404を成功と見なさない。
      const latest = await read(owner, agentId);
      return !!latest && Array.isArray(latest.mandates) && !latest.mandates.some((m) => mandateIsActive(m, agentId, now()));
    } catch { return false; }
  };

  return { open, missing, permitted, status, agree, revoke };
}
