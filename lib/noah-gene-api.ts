/**
 * 「ほかの Agent と合わせる」の入口（W-noah-gene-3。/api/noah/gene）。設定 NOAH_GENE_MERGE が閉じている間は、何も読まず、何も作らない。
 * - GET ?q=&with=       相手を選ぶ一覧。with は、もう選んである Agent の鍵。選べない物は、理由つきで、選べる物の後に返す。
 *                       with の Agent を親にできない時は、一覧の代わりに、その理由（baseReason）を返す。
 * - GET ?a=&b=          両方から何を受け継ぐか（保存しない）。
 * - POST {birthId,parents:[a,b],confirm:true}  1 つ生む。同じ birthId は、何回送っても 1 回分。作者の許しは、ここでもう 1 度確かめる。
 * 作者の内部の番号は、どの返事にも入れない。
 */
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { noahCloudId } from './noah-cloud-contract.ts';
import { isNoahGenePersonalKey, NOAH_GENE_BLOCKED, NOAH_GENE_SAME, noahGeneDesign, noahGenePairProblem, type NoahGeneParent, type NoahGeneScope, type NoahGeneUnit } from './noah-gene.ts';
import type { NoahGeneParents } from './noah-gene-parents.ts';
import { NOAH_GENE_KIN, type NoahGeneBirth, type NoahGeneStore } from './noah-gene-store.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';

export type NoahGeneChoice = { key: string; name: string; summary: string; scope: NoahGeneScope; own: boolean; /** 選べない理由。選べる時は null。 */ reason: string | null };
export type NoahGenePreview = { name: string; parents: { key: string; name: string; scope: NoahGeneScope; units: NoahGeneUnit[]; resting: NoahGeneUnit[]; /** 本人だけの Agent。名前と中身が設計に入る事を、生む前に知らせる。 */ private: boolean }[] };
export type NoahGeneBorn = NoahGeneBirth & { href: string };

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
const MISSING = 'Agentが見つかりません。';

export function createNoahGeneApi(deps: {
  open: boolean; authenticate: (request: Request) => Promise<string>; parents: () => NoahGeneParents; store: () => NoahGeneStore;
}) {
  async function pairOf(owner: string, keys: readonly unknown[]): Promise<NoahGeneParent[]> {
    const problem = noahGenePairProblem(keys);
    if (problem) throw new NoahAgentError(problem);
    const parents = deps.parents(), pair: NoahGeneParent[] = [];
    for (const key of keys as string[]) {
      const parent = await parents.find(owner, key);
      if (!parent) throw new NoahAgentError(MISSING, 404);
      if (parent.scope === 'blocked') throw new NoahAgentError(NOAH_GENE_BLOCKED, 403);
      pair.push(parent);
    }
    const kin = await deps.store().kinProblem(pair[0].key, pair[1].key, owner);
    if (kin) throw new NoahAgentError(kin, 409);
    return pair;
  }
  async function choices(owner: string, url: URL): Promise<{ choices: NoahGeneChoice[]; baseReason?: string }> {
    const base = url.searchParams.get('with'), parents = deps.parents();
    if (base) {
      const parent = await parents.find(owner, base);
      if (!parent || parent.scope === 'blocked') return { choices: [], baseReason: parent ? NOAH_GENE_BLOCKED : MISSING };
    }
    const found = await parents.search(owner, url.searchParams.get('q') ?? '');
    const store = deps.store();
    const related = base ? [await store.kin(base, 'up', owner), await store.kin(base, 'down', owner)] : [];
    const rows = found.map((parent): NoahGeneChoice => ({
      key: parent.key, name: parent.name, summary: parent.scope === 'blocked' ? '' : parent.summary, scope: parent.scope, own: parent.ownerId === owner,
      reason: parent.key === base ? NOAH_GENE_SAME : parent.scope === 'blocked' ? NOAH_GENE_BLOCKED : related.some(({ keys }) => keys.has(parent.key)) ? NOAH_GENE_KIN : null,
    }));
    return { choices: [...rows.filter((row) => row.reason === null), ...rows.filter((row) => row.reason !== null)] };
  }
  return async (request: Request): Promise<Response> => {
    if (!deps.open) return json({ error: '見つかりません。' }, 404);
    try {
      const url = new URL(request.url);
      if (!['GET', 'POST'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      const owner = await deps.authenticate(request), ownerScope = await ownerScopeFor(owner);
      if (request.method === 'GET') {
        if (!url.searchParams.has('a') && !url.searchParams.has('b')) return json({ ownerScope, ...await choices(owner, url) });
        const design = noahGeneDesign(await pairOf(owner, [url.searchParams.get('a'), url.searchParams.get('b')]));
        return json({ ownerScope, preview: { name: design.plan.name, parents: design.inherited.map((parent) => ({ ...parent, private: isNoahGenePersonalKey(parent.key) })) } satisfies NoahGenePreview });
      }
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') throw new NoahAgentError('同じNoahから操作してください。', 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) throw new NoahAgentError('利用者が変わりました。読み直してください。', 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) throw new NoahAgentError('JSONで操作してください。', 415);
      const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 4096))) as { birthId?: unknown; parents?: unknown; confirm?: unknown } | null;
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => !['birthId', 'parents', 'confirm'].includes(key))
        || !noahCloudId(body.birthId) || !Array.isArray(body.parents) || body.confirm !== true) throw new NoahAgentError('入力形式を確認してください。');
      const birthId = body.birthId.toLowerCase(), problem = noahGenePairProblem(body.parents);
      if (problem) throw new NoahAgentError(problem);
      const store = deps.store();
      // もう生んである番号は、親が後で一覧から外れていても、同じ結果を返す。下書きがもう無い時は、行き先を返さずに断る。
      const birth = await store.settled(owner, birthId, body.parents as string[]);
      if (birth) return json({ ownerScope, birth: born(birth) });
      const pair = await pairOf(owner, body.parents);
      return json({ ownerScope, birth: born(await store.give(owner, birthId, pair, noahGeneDesign(pair))) }, 201);
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインしてください。' }, 401);
      return json({ error: '今は合わせられません。少し待ってから、もう一度押してください。' }, 503);
    }
  };
}
/** 生んだ設計を開く所（Eve の設計を下書きに保存した時と同じ画面）。 */
const born = (birth: NoahGeneBirth): NoahGeneBorn => ({ ...birth, href: `/noah/engineering?step=create&draft=${birth.draftId}#engineering-work` });
