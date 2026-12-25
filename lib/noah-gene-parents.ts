/**
 * 合わせる 2 つの Agent を、記録から引く（W-noah-gene-3）。読むだけ。通信・保存・LLM は使わない。式は lib/noah-gene.ts。
 *
 * 親にできる物と、使ってよい範囲（lib/noah-gene.ts の NoahGeneScope）:
 * - 本人の自分用 Agent（鍵は personal:<番号>。本人だけが引ける）… open
 * - 公開した包み（鍵は tool_id）… 本人の物は open。ほかの人の物は、作者の印（lib/noah-gene-permission.ts）がある時だけ、ライセンスの文で open か part。
 *   印が無い時は blocked。公開していない物は、本人だけが引ける
 * - 登録した Eve の組み合わせ（鍵は組み合わせの id）と、Noah の一覧に載っている Agent（鍵は系列の id）… blocked。
 *   仮の決め: 作者が Noah の本人と結び付いていないので、許した記録を持てない。鍵は引けるようにして、選べない理由を出す
 * 作者（ownerId）は、記録から分かる時だけ入れる。画面には渡さない。
 */
import { eveCombinationFiles } from './eve-combination-catalog.ts';
import type { EveCombination } from './eve-combination.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { isNoahGenePersonalKey, noahGeneLicenseScope, noahGenePersonalKey, type NoahGeneParent } from './noah-gene.ts';
import { NOAH_GENE_ALLOWED_SQL } from './noah-gene-permission.ts';
import { intakeStatement } from './noah-intake-db.ts';
import { NOAH_LISTING_SQL } from './noah-intake-listing.ts';
import { personalAgents, type SavedPersonalPlan } from './noah-personal-agents.ts';
import type { SkyToolPackage } from './sky-tool-package.ts';

type Db = Pick<D1Database, 'prepare' | 'batch'>;
/** 相手を選ぶ一覧で、種類ごとに出す数（候補）。残りは、名前で探す。 */
export const NOAH_GENE_CHOICES = 12;
export { noahGenePersonalKey };
export const isNoahGeneKey = (value: unknown): value is string => typeof value === 'string' && /^[^\s\p{Cc}]{1,300}$/u.test(value);

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

function fromPersonal(owner: string, id: string, plan: SavedPersonalPlan): NoahGeneParent {
  return { key: noahGenePersonalKey(id), name: plan.name, summary: plan.summary, scope: 'open', ownerId: owner,
    units: plan.steps.map(({ role, output }) => ({ role, output })), input: plan.input, outcome: plan.outcome, acceptance: plan.acceptance };
}
function fromCombination(c: EveCombination): NoahGeneParent {
  // 本人が手で行う工程（登録・申請）は、Agent の働きではないので、受け継ぐ単位にしない。
  const units = c.steps.filter((step) => step.kind === 'auto').map((step) => ({ role: step.label, output: step.flow?.outputs?.join('・') || c.exit.material }));
  // 作者の名前は組み合わせのファイルに書いた物で、Noah の本人と同じかは記録から分からない（lib/noah-lineage-creators.ts と同じ決まり）。
  return { key: c.id, name: c.title, summary: '', scope: 'blocked', ownerId: null, units, input: null, outcome: c.exit.material, acceptance: null };
}
type ToolRow = { tool_id: string; user_id: string; manifest: string; allowed: number; creator: string | null };
function fromTool(row: ToolRow, owner: string): NoahGeneParent {
  const m = JSON.parse(row.manifest) as SkyToolPackage;
  const role = text(m.llm?.purpose), output = text(m.verification?.successCondition);
  return { key: row.tool_id, name: m.name, summary: text(m.summary), scope: row.user_id === owner ? 'open' : Number(row.allowed) === 1 ? noahGeneLicenseScope(m.source?.license) : 'blocked',
    ownerId: row.creator, units: role && output ? [{ role, output }] : [], input: null, outcome: null, acceptance: output || null };
}
type ListedRow = { id: string; name: string; summary: string };
const fromListed = (row: ListedRow): NoahGeneParent =>
  ({ key: row.id, name: row.name, summary: row.summary, scope: 'blocked', ownerId: null, units: [], input: null, outcome: null, acceptance: null });

/** ほかの人に見せてよい版: 審査を通って、期限内の物だけ（条件は lib/noah-gene-store.ts の OPEN_PACKAGES と同じ）。審査待ちの名前と中身は出さない。1 つ目の値は今の時刻。 */
const opened = (p: 'p' | 'n') => `(${p}.status='verified' AND ${p}.published_at IS NOT NULL AND EXISTS (SELECT 1 FROM sky_tool_package_reviews r
    WHERE r.package_key=${p}.package_key AND r.manifest_sha256=${p}.manifest_sha256 AND r.decision='verified' AND (r.expires_at IS NULL OR r.expires_at>?)))`;
/** 本人には、提出した後の自分の版を全部。 */
const mine = (p: 'p' | 'n') => `(${p}.user_id=? AND ${p}.status IN ('submitted','published_declared','verified'))`;
/** その包みの、使える一番新しい版。値は（今の時刻・本人）。 */
const TOOL = `SELECT p.tool_id, p.user_id, p.manifest, ${NOAH_GENE_ALLOWED_SQL} AS allowed FROM sky_tool_packages p
  WHERE (${opened('p')} OR ${mine('p')})`;
const NEWEST = `NOT EXISTS (SELECT 1 FROM sky_tool_packages n WHERE n.tool_id=p.tool_id AND (n.created_at>p.created_at OR (n.created_at=p.created_at AND n.package_key>p.package_key))
    AND (${opened('n')} OR ${mine('n')}))`;
const LISTED = `SELECT f.id, c.name, c.summary FROM noah_intake_families f JOIN noah_intake_candidates c ON c.id=f.representative_id
  WHERE f.listed=1 AND f.level>=1 AND f.withdrawn_at IS NULL AND f.hidden_at IS NULL`;
const like = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

export function createNoahGeneParents(deps: { db: Db; combinations?: () => readonly EveCombination[]; /** 名義の売り場の世界（本番は live）。 */ realm?: 'live' | 'test'; now?: () => number }) {
  const { db } = deps;
  const newest = () => {
    const out = new Map<string, EveCombination>();
    for (const c of (deps.combinations ?? eveCombinationFiles)()) if ((out.get(c.id)?.version ?? 0) < c.version) out.set(c.id, c);
    return out;
  };
  /** 作者。名義を売った後は、包みの持ち主と作者が違うので、名義の最初の記録を先に見る。名義の表が無い DB では、包みの持ち主。 */
  async function creator(row: Pick<ToolRow, 'tool_id' | 'user_id'>): Promise<string> {
    try {
      const first = await db.prepare("SELECT owner_id FROM noah_akira_titles WHERE realm=? AND agent_ref=? AND cause='first' ORDER BY effective_at, created_at LIMIT 1")
        .bind(deps.realm ?? 'live', row.tool_id).first<{ owner_id: string }>();
      return first?.owner_id ?? row.user_id;
    } catch (error) {
      if (error instanceof Error && /no such table:?\s*noah_akira_titles/iu.test(error.message)) return row.user_id;
      throw error;
    }
  }

  /** 鍵 1 つから、親にする Agent を引く。見つからない・見せてよくない物は null。 */
  async function find(owner: string, key: string): Promise<NoahGeneParent | null> {
    if (!isNoahGeneKey(key)) return null;
    if (isNoahGenePersonalKey(key)) {
      const id = key.slice(noahGenePersonalKey('').length), row = await personalAgents(db).get(owner, id);
      return row ? fromPersonal(owner, id, row.noahAutomation.value) : null;
    }
    const combination = newest().get(key);
    if (combination) return fromCombination(combination);
    const listed = await db.prepare(`${LISTED} AND f.id=?`).bind(key).first<ListedRow>();
    if (listed) return fromListed(listed);
    const at = (deps.now ?? Date.now)();
    const tool = await db.prepare(`${TOOL} AND p.tool_id=? AND ${NEWEST} LIMIT 1`).bind(at, owner, key, at, owner).first<Omit<ToolRow, 'creator'>>();
    return tool ? fromTool({ ...tool, creator: await creator(tool) }, owner) : null;
  }

  /** 相手を選ぶ一覧。言葉が無い時は、本人の物・組み合わせ・公開した物（作者が許した物が先）・一覧で動いた物を、少しずつ。 */
  async function search(owner: string, q: string): Promise<NoahGeneParent[]> {
    const words = q.trim().toLowerCase(), length = Array.from(words).length;
    if (length === 1 || length > 80) throw new NoahAgentError('検索は2〜80文字で入力してください。');
    const hit = (parent: NoahGeneParent) => !words || `${parent.name}\n${parent.summary}`.toLowerCase().includes(words);
    const own = (await personalAgents(db).list(owner)).map((row) => fromPersonal(owner, row.id, row.noahAutomation.value)).filter(hit);
    const combinations = [...newest().values()].map(fromCombination).filter(hit);
    const at = (deps.now ?? Date.now)();
    const tools = (await db.prepare(`${TOOL} AND ${NEWEST} AND (?='' OR json_extract(p.manifest,'$.name') LIKE ? ESCAPE '\\' OR json_extract(p.manifest,'$.summary') LIKE ? ESCAPE '\\')
      ORDER BY (p.user_id=?) DESC, allowed DESC, p.created_at DESC, p.tool_id LIMIT ?`).bind(at, owner, at, owner, words, like(words), like(words), owner, NOAH_GENE_CHOICES)
      .all<Omit<ToolRow, 'creator'>>()).results.map((row) => fromTool({ ...row, creator: row.user_id }, owner));
    const listed = (words
      ? (await intakeStatement(db, NOAH_LISTING_SQL.search, { like: like(words), limit: NOAH_GENE_CHOICES, offset: 0 }).all<{ id: string }>())
      : (await intakeStatement(db, NOAH_LISTING_SQL.ran, { before_at: Number.MAX_SAFE_INTEGER, after_id: '', limit: NOAH_GENE_CHOICES }).all<{ id: string }>())).results.map((row) => row.id);
    const rows = listed.length ? (await db.prepare(`${LISTED} AND f.id IN (${listed.map(() => '?').join(',')})`).bind(...listed).all<ListedRow>()).results : [];
    const byId = new Map(rows.map((row) => [row.id, row]));
    const found = [
      ...own.slice(0, NOAH_GENE_CHOICES), ...combinations.slice(0, NOAH_GENE_CHOICES), ...tools,
      ...listed.flatMap((id) => { const row = byId.get(id); return row ? [fromListed(row)] : []; }),
    ];
    // 鍵が同じ物は、find と同じ優先（組み合わせ → 一覧 → 包み）の 1 つだけ。
    const seen = new Set<string>();
    return found.filter((parent) => isNoahGeneKey(parent.key) && !seen.has(parent.key) && !!seen.add(parent.key));
  }
  return { find, search };
}
export type NoahGeneParents = ReturnType<typeof createNoahGeneParents>;
