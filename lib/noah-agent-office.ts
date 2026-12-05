import type { NoahAskItem } from './noah-ask-view.ts';

export const NOAH_AGENT_OFFICE_HREF = '/noah/manage/cloud?view=profile#noah-agent-office';
export const NOAH_SPACE_PRESENCE_CHANNEL = 'noah.space-screen';
export const NOAH_SPACE_HEARTBEAT = 15_000;
export const NOAH_SPACE_PRESENCE_TTL = 75_000;
export const NOAH_PROJECT_ID = /^project-[a-f0-9]{64}$/;

const order = (work: NoahAskItem) =>
  work.finishedAt === undefined && work.state === 'running' ? 2 :
    work.finishedAt === undefined && work.state === 'queued' ? 1 : 0;

export function noahOfficeWorks(works: readonly NoahAskItem[]) {
  const selected = new Map<string, NoahAskItem>();
  for (const work of works) {
    if (!work.agentId) continue;
    const current = selected.get(work.agentId);
    if (!current || order(work) > order(current) ||
        (order(work) === order(current) && work.updatedAt > current.updatedAt)) {
      selected.set(work.agentId, work);
    }
  }
  return selected;
}

type Presence = { id: string; tab: string; open: boolean };
export function noahOfficePresence(value: unknown): Presence | null {
  if (!value || typeof value !== 'object') return null;
  const { id, tab, open } = value as Partial<Presence>;
  return typeof id === 'string' && NOAH_PROJECT_ID.test(id) && typeof tab === 'string' &&
    /^[a-f0-9-]{36}$/.test(tab) && typeof open === 'boolean' ? { id, tab, open } : null;
}

export function announceNoahSpaceScreen(id: string) {
  if (typeof BroadcastChannel !== 'function' || !NOAH_PROJECT_ID.test(id)) return;
  const channel = new BroadcastChannel(NOAH_SPACE_PRESENCE_CHANNEL);
  const tab = crypto.randomUUID();
  const publish = (open: boolean) => channel.postMessage({ id, tab, open });
  const show = () => publish(true);
  const hide = () => publish(false);
  channel.onmessage = ({ data }) => { if (data === 'snapshot') show(); };
  window.addEventListener('pageshow', show);
  window.addEventListener('pagehide', hide);
  show();
  const timer = window.setInterval(show, NOAH_SPACE_HEARTBEAT);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('pageshow', show);
    window.removeEventListener('pagehide', hide);
    hide();
    channel.close();
  };
}
