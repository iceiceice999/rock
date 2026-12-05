import { boundedNoahBody } from './noah-bounded-body.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { noahContest, noahContestPhase, type NoahContest } from './noah-editorial.ts';
import { noahContestStore, parseNoahContestEntry } from './noah-contests.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: {
  'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff',
} });

export function createNoahContestApi(deps: {
  db: Pick<D1Database, 'prepare'>;
  authenticate: (request: Request) => Promise<string>;
  contest?: (slug: string) => NoahContest | null;
  now?: () => number;
}) {
  const resolve = deps.contest ?? noahContest, now = deps.now ?? Date.now, store = noahContestStore(deps.db, now);
  async function owner(request: Request, mutation: boolean) {
    const value = await deps.authenticate(request);
    if (mutation) {
      const url = new URL(request.url);
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') throw new NoahAgentError('同じNoahから操作してください。', 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== await ownerScopeFor(value)) throw new NoahAgentError('利用者が変わりました。読み直してください。', 409);
    }
    return value;
  }
  async function respond(work: () => Promise<Response>) {
    try { return await work(); }
    catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError) return json({ error: '応募内容のJSON形式を確認してください。' }, 400);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'Noahの保存先を確認してから応募してください。' }, 401);
      if (error instanceof Error && error.message === 'ORIGIN') return json({ error: '同じNoahから操作してください。' }, 403);
      return json({ error: '企画の記録を読み書きできませんでした。入力を残したまま再試行してください。' }, 503);
    }
  }
  function record(slug: string) {
    const contest = resolve(slug);
    if (!contest) throw new NoahAgentError('企画が見つかりません。', 404);
    return contest;
  }
  return {
    get: (request: Request, slug: string) => respond(async () => {
      const contest = record(slug);
      let own = null, ownerScope = null, eligibleAgents = null;
      try {
        const value = await owner(request, false);
        [own, ownerScope, eligibleAgents] = await Promise.all([store.own(value, contest), ownerScopeFor(value), store.eligibleAgents(value)]);
      } catch (error) {
        if (!(error instanceof Error) || error.message !== 'UNAUTHORIZED') throw error;
      }
      const [entries, results, stats] = await Promise.all([store.publicEntries(contest), store.results(contest), store.stats(contest)]);
      return json({ contest: { slug: contest.slug, phase: noahContestPhase(contest, now()), rulesVersion: contest.rulesVersion }, entries, results, stats, own, ownerScope, eligibleAgents });
    }),
    post: (request: Request, slug: string) => respond(async () => {
      const contest = record(slug), value = await owner(request, true);
      if (!request.headers.get('content-type')?.startsWith('application/json')) throw new NoahAgentError('JSONで応募してください。', 415);
      const input = parseNoahContestEntry(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 16384))));
      const saved = await store.submit(value, contest, input);
      return json({ ...saved, ownerScope: await ownerScopeFor(value) }, saved.created ? 201 : 200);
    }),
    remove: (request: Request, slug: string) => respond(async () => {
      const contest = record(slug), value = await owner(request, true);
      if (!request.headers.get('content-type')?.startsWith('application/json')) throw new NoahAgentError('JSONで取り下げ対象を指定してください。', 415);
      const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 2048)));
      if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['entryId', 'revision'].includes(key))) throw new NoahAgentError('取り下げる応募を確認してください。');
      const body = input as { entryId?: unknown; revision?: unknown };
      if (typeof body.entryId !== 'string' || !/^[0-9a-f-]{36}$/iu.test(body.entryId) || !Number.isSafeInteger(body.revision) || Number(body.revision) < 1) throw new NoahAgentError('取り下げる応募の版を確認してください。');
      return json({ entry: await store.withdraw(value, contest, body.entryId, Number(body.revision)), ownerScope: await ownerScopeFor(value) });
    }),
  };
}
