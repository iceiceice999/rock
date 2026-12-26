import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import type { createNoahMakeCatalog } from './noah-make-catalog.ts';
import { noahMakeAdoptId } from './noah-make-candidates.ts';
import { automationId, type AutomationDb } from './noah-automation-store.ts';
import { saveReusablePersonalAgent } from './noah-personal-agents.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';

export function createNoahMakeAdoptApi(deps: {
  open: boolean;
  authenticate: (request: Request) => Promise<string>;
  catalog: Pick<ReturnType<typeof createNoahMakeCatalog>, 'select'>;
  database: () => AutomationDb;
  now?: () => number;
}) {
  const json = (body: object, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
  return async (request: Request): Promise<Response> => {
    try {
      if (!deps.open) return json({ error: 'not_found' }, 404);
      const url = new URL(request.url);
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: 'forbidden' }, 403);
      if (url.search || request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return json({ error: 'invalid_request' }, 400);
      const owner = await deps.authenticate(request);
      const ownerScope = await ownerScopeFor(owner);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) return json({ error: 'owner_changed' }, 409);
      const bytes = await boundedNoahBody(request, 128);
      let body: Record<string, unknown> | null;
      try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as typeof body; }
      catch { return json({ error: 'invalid_request' }, 400); }
      if (!body || Object.keys(body).join() !== 'typeId' || !noahMakeAdoptId(body.typeId)) return json({ error: 'invalid_request' }, 400);
      const ready = await deps.catalog.select(body.typeId);
      if (!ready) return json({ error: 'type_unavailable' }, 409);
      const id = await automationId(`noah-make-adopt:${owner}:${body.typeId}`);
      const saved = await saveReusablePersonalAgent(deps.database(), owner, id, ready.plan, ready.instructions, deps.now);
      if (saved === 'browser-full') return json({ error: 'browser_agent_limit' }, 429);
      if (saved === 'full') return json({ error: 'agent_limit' }, 409);
      if (saved !== 'saved') return json({ error: 'agent_changed' }, 409);
      return json({ id, ownerScope });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'unauthorized' }, 401);
      return json({ error: 'type_store_unavailable' }, 503);
    }
  };
}
