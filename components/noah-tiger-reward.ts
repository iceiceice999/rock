'use client';

import { useEffect } from 'react';
import {
  TIGER_DEVICE, TIGER_REWARD_FRAMES, TIGER_REWARD_RUNS, TIGER_REWARD_TICKET, tigerTicketDate,
  type TigerClaim,
} from '@/lib/noah-tiger-reward';
import { useNoahIdle } from './use-noah-idle';

const URL = '/api/noah/tiger-reward';
const DEVICE_KEY = 'noah-tiger-reward-device';
const TICKET_KEY = 'noah-tiger-reward-ticket';
const CLAIM_PREFIX = 'noah-tiger-reward-claim:';
export const TIGER_REWARD_SYNCED = 'noah-tiger-reward-synced';
const ownerId = /^[a-f0-9]{64}$/u;
type Ticket = { ticket: string; owner: string; next: number };
type Play = { owner: string; claim: TigerClaim };

function ticketIsValid(value: unknown): value is Ticket {
  if (!value || typeof value !== 'object') return false;
  const { ticket, owner, next } = value as Ticket;
  return typeof ticket === 'string' && TIGER_REWARD_TICKET.test(ticket) && !!tigerTicketDate(ticket, Date.now())
    && typeof owner === 'string' && ownerId.test(owner) && Number.isSafeInteger(next) && next >= 0;
}

export function startTigerRewardRun(): Play | null {
  try {
    const ticket: unknown = JSON.parse(localStorage.getItem(TICKET_KEY) ?? 'null');
    if (!ticketIsValid(ticket) || ticket.next >= TIGER_REWARD_RUNS) return null;
    const run = ticket.next++;
    localStorage.setItem(TICKET_KEY, JSON.stringify(ticket));
    return { owner: ticket.owner, claim: { ticket: ticket.ticket, run, frames: 0, inputs: [] } };
  } catch { return null; }
}

export function saveTigerRewardRun(play: Play, frames: number) {
  if (frames > TIGER_REWARD_FRAMES || play.claim.inputs.length > 512) return;
  const { ticket, run } = play.claim;
  try {
    localStorage.setItem(`${CLAIM_PREFIX}${play.owner}:${ticket}:${run}`,
      JSON.stringify({ ...play.claim, frames }));
  } catch { /* local storage can be disabled or full */ }
}

let syncing: Promise<void> | null = null;

async function sync() {
  let device = localStorage.getItem(DEVICE_KEY) ?? '';
  if (!TIGER_DEVICE.test(device)) {
    device = crypto.randomUUID().replaceAll('-', '');
    localStorage.setItem(DEVICE_KEY, device);
  }
  const response = await fetch(`${URL}?device=${device}`, { cache: 'no-store' });
  if (response.status === 204 || response.status === 401) {
    localStorage.removeItem(TICKET_KEY);
    return;
  }
  if (!response.ok) return;
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || !('ticket' in data) || !('owner' in data)) return;
  const ticket: unknown = { ticket: data.ticket, owner: data.owner, next: 0 };
  if (!ticketIsValid(ticket)) return;
  const previous: unknown = JSON.parse(localStorage.getItem(TICKET_KEY) ?? 'null');
  if (!ticketIsValid(previous) || previous.ticket !== ticket.ticket || previous.owner !== ticket.owner) {
    localStorage.setItem(TICKET_KEY, JSON.stringify(ticket));
  }

  let changed = false;
  const keys = Object.keys(localStorage).filter(key => key.startsWith(CLAIM_PREFIX));
  for (const key of keys) {
    const [owner, signed] = key.slice(CLAIM_PREFIX.length).split(':');
    if (!tigerTicketDate(signed ?? '', Date.now())) { localStorage.removeItem(key); continue; }
    if (owner !== ticket.owner) continue;
    const body = localStorage.getItem(key);
    if (!body) continue;
    const result = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    if (result.ok) changed = true;
    if (!result.ok && ![400, 403, 410].includes(result.status)) break;
    if (localStorage.getItem(key) === body) localStorage.removeItem(key);
  }
  if (changed) window.dispatchEvent(new Event(TIGER_REWARD_SYNCED));
}

export function useTigerRewardSync(enabled: boolean) {
  const idle = useNoahIdle();
  useEffect(() => {
    if (!enabled || !idle) return;
    const refresh = () => {
      if (!navigator.onLine || document.hidden || syncing) return;
      syncing = sync().catch(() => {}).finally(() => { syncing = null; });
    };
    refresh();
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled, idle]);
}
