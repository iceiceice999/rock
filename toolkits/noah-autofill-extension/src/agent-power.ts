import { OWNER_SCOPE_HEADER, readOwnerScope } from '../../../lib/owner-intent.ts';
import { chrome } from './chrome.ts';

const origin = 'https://avoado.si';
const preferences = origin + '/noah/preferences';
export const connectedAgentsURL = preferences + '?view=network';

type AgentPower = { ownerScope: string; paused: boolean; revision: number };

function parsePower(value: unknown, expected?: string): AgentPower {
  const state = value as Partial<AgentPower> | null;
  if (!state || !readOwnerScope(state.ownerScope) || (expected && state.ownerScope !== expected)
    || typeof state.paused !== 'boolean' || !Number.isSafeInteger(state.revision)) throw Error('Nöah agent power unavailable');
  return state as AgentPower;
}

export async function readAgentPower(ownerScope?: string): Promise<AgentPower> {
  try {
    const response = await fetch(origin + '/api/noah/profile/agent-power', {
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      headers: ownerScope ? { [OWNER_SCOPE_HEADER]: ownerScope } : undefined,
      signal: AbortSignal.timeout(5_000),
    });
    if (response.ok) return parsePower(await response.json(), ownerScope);
  } catch {
    // The account cookie may only be available in a first-party Noah tab.
  }
  return parsePower(await throughNoahTab({ type: 'noah:agent-power-read', ownerScope }), ownerScope);
}

export async function setAgentPower(state: AgentPower, paused: boolean): Promise<void> {
  if (state.paused === paused) return;
  const updated = parsePower(await throughNoahTab({
    type: 'noah:agent-power-write', ownerScope: state.ownerScope, revision: state.revision, paused,
  }), state.ownerScope);
  if (updated.paused !== paused) throw Error('Nöah agent power did not change');
}

async function throughNoahTab(message: Record<string, unknown>): Promise<unknown> {
  const tabs = await chrome.tabs.query({ url: preferences + '*' });
  const existing = tabs.find(tab => tab.url && new URL(tab.url).pathname.replace(/\/$/, '') === '/noah/preferences');
  const ping = (id: number) => chrome.tabs.sendMessage(id, { type: 'noah:agent-power-ready' }).catch(() => false);
  const existingReady = existing?.id !== undefined && await ping(existing.id) === true;
  const temporary = existingReady ? undefined : await chrome.tabs.create({ url: connectedAgentsURL, active: false });
  const tabId = existingReady ? existing?.id : temporary?.id;
  if (tabId === undefined) throw Error('Nöah tab unavailable');
  try {
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      const ready = await ping(tabId);
      if (ready === true) return await chrome.tabs.sendMessage(tabId, message);
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    throw Error('Nöah tab unavailable');
  } finally {
    if (temporary?.id !== undefined) await chrome.tabs.remove(temporary.id).catch(() => {});
  }
}
