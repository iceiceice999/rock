import { OWNER_SCOPE_HEADER, readOwnerScope } from '../../../lib/owner-intent.ts';
import { chrome } from './chrome.ts';

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(`chrome-extension://${chrome.runtime.id}/`)) return;
  if (location.origin !== 'https://avoado.si' || !/^\/noah\/preferences\/?$/.test(location.pathname)) return;
  const input = message as { type?: string; ownerScope?: unknown; revision?: unknown; paused?: unknown } | null;
  if (input?.type === 'noah:agent-power-ready') {
    reply(true);
    return;
  }
  const scope = readOwnerScope(input?.ownerScope);
  const read = input?.type === 'noah:agent-power-read' && (input.ownerScope === undefined || scope !== null);
  const write = input?.type === 'noah:agent-power-write' && scope && Number.isSafeInteger(input.revision) && typeof input.paused === 'boolean';
  if (!read && !write) return;
  const headers = new Headers();
  if (scope) headers.set(OWNER_SCOPE_HEADER, scope);
  if (write) headers.set('Content-Type', 'application/json');
  void fetch('/api/noah/profile/agent-power', {
    method: write ? 'POST' : 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers,
    body: write ? JSON.stringify({ revision: input.revision, paused: input.paused }) : undefined,
    signal: AbortSignal.timeout(5_000),
  }).then(async response => reply(response.ok ? await response.json() : null)).catch(() => reply(null));
  return true;
});
