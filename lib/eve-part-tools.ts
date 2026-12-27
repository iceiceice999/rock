/** 作業票415。道具の一覧から一仕事を選ぶ。外から渡されたコード・価格・接続先は使わない。 */
import { eveBuildSmallTool } from './eve-part-extension.ts';
import { eveThinkTools, NOAH_TOOL_COPY, NOAH_TOOL_STORES, type NoahToolPlan } from './noah-small-tools.ts';
import { NOAH_TOOL_ENGINES, NOAH_TOOL_SHELL } from './noah-small-tools-sources.generated.ts';
import { eveStableJson } from './eve-glue.ts';
import evidence from '../data/eve-verifications/415-browser-tools.json' with { type: 'json' };

type Input = Readonly<Record<string, unknown>>;
const record = (v: unknown): Input => v && typeof v === 'object' && !Array.isArray(v) ? v as Input : {};
function fields(input: Input, keys: string[]) {
  if (Object.keys(record(input)).length !== keys.length || keys.some((k) => !Object.hasOwn(input, k))) throw Error('道具の入力欄を確認できません。');
}
const targetOf = (store: string) => store === 'own-site' ? 'web' : 'extension';
const plans = () => eveThinkTools({ engines: Object.keys(NOAH_TOOL_ENGINES) }).filter((t) =>
  t.runs === 'device' && t.buildableNow && !t.excludedBy.length && t.engine && Object.hasOwn(NOAH_TOOL_COPY, t.id));
function options(blueprint: string) {
  const [model, family, store, ...extra] = blueprint.split(':');
  if (model !== 'tool' || extra.length || !NOAH_TOOL_STORES.some((s) => s.buildable && s.id === store)) return [];
  return plans().filter((t) => t.family === family && t.readyStores.includes(store)
    && (store !== 'own-site' || NOAH_TOOL_ENGINES[t.engine!].meta.web));
}
function proof(id: string, target: string, digest?: string) {
  return evidence.checks.find((p) => p.id === id && p.target === target && p.failed === 0 && p.passed > 0 &&
    p.browser && Number.isFinite(Date.parse(p.checkedAt)) && /^[0-9a-f]{64}$/u.test(p.digest) && (!digest || p.digest === digest));
}
export function eveToolReady(blueprint: string) {
  return options(blueprint).some((t) => proof(t.id, targetOf(blueprint.split(':')[2])));
}
function spec(blueprint: string, tool: NoahToolPlan) {
  return { blueprint, id: tool.id, job: tool.job, label: tool.label, target: targetOf(blueprint.split(':')[2]),
    localOnly: true, ownerRequired: true, submissionAllowed: false, saleAllowed: false };
}

/** 端末だけで動く物に限り、調べた言葉を優先する。候補に無い内容をモデルに作らせない。 */
export function eveSpecifyTool(input: Input) {
  fields(input, ['blueprint', '調査結果', '登録要件の確認結果']);
  const { blueprint } = input;
  const { keywords } = record(input['調査結果']);
  const { account, requirements } = record(input['登録要件の確認結果']);
  if (typeof blueprint !== 'string' || !Array.isArray(keywords) || keywords.length < 5 ||
    !keywords.every((k) => typeof k === 'string' && k.trim()) ||
    !Array.isArray(requirements) || requirements.length < 3 ||
    !requirements.every((r) => typeof record(r).item === 'string' && String(record(r).item).trim()) ||
    account !== NOAH_TOOL_STORES.find((s) => s.id === blueprint.split(':')[2])?.account) throw Error('調査結果と登録要件を確認してください。');
  const available = options(blueprint).filter((t) => proof(t.id, targetOf(blueprint.split(':')[2])));
  const choice = available.find((t) => keywords.includes(t.keyword)) ?? available[0];
  if (!choice) throw Error('この分類と配布先の道具は準備中です。');
  return spec(blueprint, choice);
}

function checkedSpec(raw: unknown) {
  const { blueprint, id } = record(raw);
  const tool = typeof blueprint === 'string' && options(blueprint).find((t) => t.id === id);
  if (!tool || !tool.engine || typeof blueprint !== 'string' || !proof(tool.id, targetOf(blueprint.split(':')[2])) ||
      eveStableJson(spec(blueprint, tool)) !== eveStableJson(raw)) throw Error('道具の仕様が一覧の物と違います。');
  return { tool, source: NOAH_TOOL_ENGINES[tool.engine], current: spec(blueprint, tool) };
}
async function fingerprint(files: unknown) {
  const bytes = new TextEncoder().encode(eveStableJson(files));
  const buffer = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** 本人が価格の判断を終えても販売は開始しない。販売設定は既存の仕組みの中だけで決める。 */
export async function eveAssembleTool(input: Input) {
  fields(input, ['道具の仕様', '値段と無料の回数']);
  if (eveStableJson(input['値段と無料の回数']) !== eveStableJson({ note: '済んだ' })) throw Error('価格と無料の回数を決めるのは本人です。');
  const { tool, source, current } = checkedSpec(input['道具の仕様']);
  const built = eveBuildSmallTool({ tool, sources: { ...source, shell: NOAH_TOOL_SHELL }, mode: 'release', version: '0.1.0',
    hosted: { base: '/tools', configUrl: '/api/tools/config' }, license: null, priceLabel: null, storeUrl: null, seller: null });
  if (built.problems.length > 0 || built.id !== tool.id) throw Error('作った道具が既存の検査に通りません。');
  const selected = current.target === 'web' ? built.site : built.extension;
  const files = Object.fromEntries(Object.entries(selected).map(([path, value]) => [path,
    typeof value === 'string' ? value : { base64: btoa(Array.from(value, (byte) => String.fromCharCode(byte)).join('')) }]));
  return { spec: current, files, digest: await fingerprint(files), assembled: true, saleAllowed: false, submissionAllowed: false };
}

/** 動かした版の全ファイルの指紋で照合する。動作未確認の版は合格にしない。 */
export async function eveTestTool(input: Input) {
  fields(input, ['道具の一式']);
  const build = record(input['道具の一式']);
  fields(build, ['spec', 'files', 'digest', 'assembled', 'saleAllowed', 'submissionAllowed']);
  const { current } = checkedSpec(build.spec);
  const digest = await fingerprint(build.files);
  const checked = proof(current.id, current.target, digest);
  if (!checked || build.digest !== digest || build.assembled !== true || build.saleAllowed !== false ||
    build.submissionAllowed !== false) throw Error('ブラウザで動いた版と一致しません。');
  return { id: current.id, target: current.target, digest, browser: checked.browser, checkedAt: checked.checkedAt,
    checks: checked.passed, ok: true, saleAllowed: false, submissionAllowed: false };
}
