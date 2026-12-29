/** Only parse a public reference. Never clone a repository or fetch user-supplied URLs. */
export function modelReference(input: string) {
  const value = input.trim();
  if (value.length > 256) return null;
  const github = /^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+)\/([\w.-]+)\/?$/i.exec(value);
  const hub = /^(?:https:\/\/(?:www\.)?huggingface\.co\/)?([\w.-]+)\/([\w.-]+)\/?$/i.exec(value);
  const parts = github ?? hub;
  if (!parts) return null;
  const owner = parts[1], repo = parts[2].replace(/\.git$/i, '');
  if (![owner, repo].every(part => /^[a-z0-9_][\w.-]{0,95}$/i.test(part) && !part.includes('..') && !part.endsWith('.'))) return null;
  if (!github && /^(spaces|datasets|organizations|collections|models|api|settings)$/i.test(owner)) return null;
  const id = owner + '/' + repo;
  return github ? { source: 'github' as const, id, url: 'https://github.com/' + id }
    : { source: 'huggingface' as const, id, url: 'https://huggingface.co/' + id };
}

import type { NoahAskTool, NoahAskItem } from './noah-ask-view.ts';
import type { NoahConnectionView } from './noah-connect.ts';

export type ModelConnection = Pick<NoahConnectionView, 'id' | 'agentId' | 'name' | 'state' | 'revision'>;
export type McpChoice = { owner: string; connection: ModelConnection; host: string; tool: NoahAskTool; field: string };
export type McpBuild = { source: 'mcp'; model: string; instructions: string; askId: string };

export function generationField(tool: NoahAskTool) {
  if (!tool.usable || !tool.form?.usable || !/(?:^|[._-])(?:chat(?:gpt)?|generate(?:[._-]?text|[._-]?content)?|completion[s]?|inference|ask|llm|claude|gemini)(?:[._-]|$)/i.test(tool.name)) return;
  const secret = /password|secret|token$|api[._-]?key|credential|authorization|cookie|bearer/i;
  if (tool.form.fields.some(f => secret.test(f.name)) || Object.keys(tool.form.fixed ?? {}).some(name => secret.test(name))) return;
  return tool.form.fields.find(f => f.kind === 'text' && /^(prompt|message|query|input|text|question|content)$/i.test(f.name))?.name;
}

/** Only the owner's live connection, never credentials or an inferred provider based on a display name. */
export function generationChoices(owner: string, connection: ModelConnection, data: DirectoryReply): McpChoice[] {
  const { host, tools } = data;
  if (!owner || data.ownerScope !== owner || connection.state !== 'connected' || !host || !tools) return [];
  return tools.flatMap(tool => {
    const field = generationField(tool);
    return field ? [{ owner, connection, host, tool, field }] : [];
  });
}

export function mcpBuildResult(ask: Partial<NoahAskItem>, id: string): McpBuild | null {
  const result = ask.result;
  if (ask.mode !== 'form' || ask.id !== id || ask.state !== 'succeeded' || !ask.tool || !ask.host || !result || result.truncated ||
      typeof result.text !== 'string' || !result.text.trim() || result.text.length > 900 || result.attachments) return null;
  return { source: 'mcp', model: ask.host + ' · ' + ask.tool, askId: id, instructions: result.text.trim() };
}

// In-memory only. Coalesce concurrent reads, expire errors immediately, and never cache results or prompts.
export function modelDirectory(fetcher: typeof fetch = fetch) {
  const cache = new Map<string, { until: number; task: Promise<DirectoryReply> }>();
  const path = '/api/noah/connect';

  async function read(path: string, owner: string, signal: AbortSignal) {
    signal.throwIfAborted();
    const response = await fetcher(path, { cache: 'no-store', signal });
    const data = await response.json() as DirectoryReply;
    signal.throwIfAborted();
    if (data?.ownerScope !== owner) throw Error('unavailable');
    return { response, data };
  }

  async function connectionsFor(owner: string, signal: AbortSignal): Promise<DirectoryReply> {
    // A stale cursor invalidates the collected pages. Retry the list once from the start.
    for (let attempt = 0; attempt < 2; attempt++) {
      const connections = new Map<string, ModelConnection>();
      const seenCursors = new Set<string>();
      let cursor: string | null = null;
      for (;;) {
        const pagePath = cursor === null ? path : `${path}?${new URLSearchParams({ cursor })}`;
        const { response, data } = await read(pagePath, owner, signal);
        if (response.status === 409 && data.restart === true) break;
        if (!response.ok || !Array.isArray(data.connections)) throw Error('unavailable');
        const before = connections.size;
        for (const row of data.connections) {
          if (!row || typeof row.id !== 'string' || !row.id) throw Error('unavailable');
          if (!connections.has(row.id)) connections.set(row.id, row);
        }
        const next = data.nextCursor;
        if (next == null) return { ...data, connections: [...connections.values()] };
        if (typeof next !== 'string' || !next || seenCursors.has(next) || connections.size === before) throw Error('unavailable');
        seenCursors.add(next);
        cursor = next;
      }
    }
    throw Error('unavailable');
  }

  async function toolsFor(owner: string, id: string, signal: AbortSignal): Promise<DirectoryReply> {
    const { response, data } = await read(`${path}/${encodeURIComponent(id)}/tools`, owner, signal);
    if (!response.ok || !data.host || !Array.isArray(data.tools)) throw Error('unavailable');
    return data;
  }

  function load(owner: string, connection?: ModelConnection, force = false) {
    const key = JSON.stringify([owner, connection?.id, connection?.revision]);
    const hit = cache.get(key);
    if (!force && hit && hit.until > Date.now()) return hit.task;
    const signal = AbortSignal.timeout(12000);
    const task = connection ? toolsFor(owner, connection.id, signal) : connectionsFor(owner, signal);
    if (cache.size >= 24) cache.delete(cache.keys().next().value!);
    cache.set(key, { task, until: Date.now() + (connection ? 300000 : 30000) });
    void task.catch(() => { if (cache.get(key)?.task === task) cache.delete(key); });
    return task;
  }
  return load;
}
type DirectoryReply = { ownerScope: string; host?: string; tools?: NoahAskTool[]; connections?: ModelConnection[]; nextCursor?: string | null; restart?: boolean };

// One pending round trip per tab. No prompts, credentials or provider tool definitions.
export type TimelineModel = { model: string } | { connectionId: string };
export type TimelineVisit = {
  token: string; owner: string; chat: string; design?: string; expires: number;
  /** provider は、一覧に出す提供元の名前（W-eve-engine-router-4）。ここに並ぶのは、準備が済んで選べる物だけ。 */
  available: { id: string; label: string; provider?: string }[]; selection?: TimelineModel;
};
export const timelineVisitKey = 'noah.eve.timeline-model';
export function timelineVisit(token: string | null, storage: Storage): TimelineVisit | undefined {
  if (!token) return;
  try {
    const visit = JSON.parse(storage.getItem(timelineVisitKey) ?? 'null') as TimelineVisit | null;
    if (visit?.token === token && visit.expires > Date.now() && Array.isArray(visit.available)
        && /^[a-zA-Z0-9-]{8,64}$/.test(visit.chat) && visit.owner) return visit;
  } catch { /* An expired or inaccessible visit cannot select a model. */ }
}
