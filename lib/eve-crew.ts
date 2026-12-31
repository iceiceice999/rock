// 本人が選ぶ役割表。仕事の種類ごとに頭脳を1つ割り当てる。
// 依頼文・Agentの設計案・モデルの返答は、仕事の種類だけを書ける。モデル名や接続先は書けない。
import { isNoahUnfilteredModelName, NOAH_UNFILTERED_CONSENT, NOAH_MODELS, noahAliasTail } from './noah-model-catalog.mjs';
import type { StepKind } from './eve-engine-router.ts';

export const CREW_WORK = ['design', 'code', 'write', 'search', 'chores'] as const;
export type CrewWork = (typeof CREW_WORK)[number];
export const CREW_WORK_LABEL: Record<CrewWork, string> = {
  design: '設計・判断・見直し',
  code: 'コードと操作手順',
  write: '文章',
  search: '調べ物（百科事典の検索）',
  chores: '抜き出し・分類・整形',
};

// Web の役割表の3つ。文章を返す Agent だけなので、実行は「文章」。
export const EVE_WEB_ROLE_WORK = { design: 'design', build: 'code', run: 'write' } as const satisfies Record<string, CrewWork>;
export type EveWebRole = keyof typeof EVE_WEB_ROLE_WORK;
export const EVE_WEB_ROLES = Object.keys(EVE_WEB_ROLE_WORK) as EveWebRole[];
// 仕事の種類ごとに、Web のどの役が受け持つか。種類を足したら、ここも足す（調べ物と雑用は、Web では実行の中）。
export const WORK_WEB_ROLE: Readonly<Record<CrewWork, EveWebRole>> = {
  design: 'design', code: 'build', write: 'run', search: 'run', chores: 'run',
};

// 操作ごとの、仕事の種類（W-eve-engine-router-1）。仕事の種類の対応の表は、このファイルにだけ置く。
// 操作の選び方（lib/eve-operation-model.ts）と、Web の設計案の手順（lib/eve-step-engine.ts）は、この表を読む。
export const OPERATION_WORK = {
  classify: 'chores',
  extract: 'chores',
  reformat: 'chores',
  code: 'code',
  plan: 'design',
  synthesize: 'write',
  creative: 'write',
  revise: 'write',
} as const satisfies Record<string, CrewWork>;
export type EveOperation = keyof typeof OPERATION_WORK;
export const EVE_OPERATIONS = Object.keys(OPERATION_WORK) as EveOperation[];
// 仕事の種類ごとの、代表の操作。種類を足したら、ここも足す（調べ物は、読んだ資料をまとめる操作で動く）。
export const WORK_OPERATION: Readonly<Record<CrewWork, EveOperation>> = {
  design: 'plan', code: 'code', write: 'synthesize', search: 'synthesize', chores: 'extract',
};
// エンジンの振り分けの工程（lib/eve-engine-router.ts の 8 つ。data/eve/step-profiles.json）ごとの、仕事の種類。工程を足したら、ここも足す（足さないと型が合わない）。
export const STEP_KIND_WORK: Readonly<Record<StepKind, CrewWork>> = {
  research: 'search', harvest: 'search', classify: 'chores', extract: 'chores', format: 'chores', draft: 'write', implement: 'code', review: 'design',
};
/** 操作の名前から、仕事の種類を引く。表に無い名前は null（勝手に種類を作らない）。 */
export function workOfOperation(operation: unknown): CrewWork | null {
  return typeof operation === 'string' && Object.hasOwn(OPERATION_WORK, operation) ? OPERATION_WORK[operation as EveOperation] : null;
}
/** Web の役ごとの、受け持つ仕事の種類（正本の並びの順）。種類を足すと、ここにも出る。 */
export function webRoleWorks(role: EveWebRole): CrewWork[] {
  return CREW_WORK.filter(work => WORK_WEB_ROLE[work] === role);
}

export type CrewEngine = {
  provider: 'local' | 'huihui' | 'codex';
  model: string; // auto は、端末にある通常版のQwenから仕事の種類で選ぶ
  external: boolean;
};
const local = (model: string): CrewEngine => ({ provider: 'local', model, external: false });
export const CREW_ENGINES: Readonly<Record<string, CrewEngine>> = Object.freeze({
  qwen: local('auto'),
  'qwen2.5:1.5b': local('qwen2.5:1.5b'),
  'qwen3:4b': local('qwen3:4b'),
  // 同意と版の照合が済んだ物だけ。ここに書いてあっても、同意がなければ動かない。
  huihui: { provider: 'huihui', model: 'huihui', external: false },
  // 端末にある無検閲のモデルから、仕事の種類で自動で選ぶ。調べ物も、端末の中の資料だけを読む。
  unfiltered: local('unfiltered'),
  codex: { provider: 'codex', model: 'codex', external: true },
});
// ollama/gemma3:4b のように、本人が端末に入れたほかのモデルも名前で選べる。
// 無検閲のモデルは、名前指定でも利用前に本人の許可と版を確認する。-cloud は端末の外で動くため使わない。
export function crewEngine(seat: unknown): CrewEngine | null {
  if (typeof seat !== 'string') return null;
  if (Object.hasOwn(CREW_ENGINES, seat)) return CREW_ENGINES[seat];
  const model = /^ollama\/([a-z0-9][a-z0-9._/-]{0,80}:[a-z0-9][a-z0-9._-]{0,60})$/iu.exec(seat)?.[1];
  return model && !/cloud/iu.test(model) ? local(model) : null;
}

/** 端末の中で動く無検閲のモデルの名前か。版（:の後ろ）が無い名前と、端末の外で動く物は選ばない。 */
export const isLocalUnfiltered = (name: unknown): name is string =>
  typeof name === 'string' && crewEngine('ollama/' + name) !== null && isNoahUnfilteredModelName(name);

/** 本人が端末上で明示した名前・版と同意版の組に限る。Noah 専用の別名は従来の huihui 席だけで扱う。 */
export function approvedUnfiltered(name: unknown, digest: unknown, approvals: unknown): boolean {
  if (!isLocalUnfiltered(name) || typeof digest !== 'string' || !Array.isArray(approvals)) return false;
  if (NOAH_MODELS.some(m => 'unfiltered' in m && m.unfiltered && (name === m.id || name.endsWith('/' + noahAliasTail(m))))) return false;
  const version = digest.replace(/^sha256:/u, '');
  return /^[0-9a-f]{64}$/u.test(version) && approvals.some(grant =>
    grant?.name === name && grant.digest === version && grant.consent === NOAH_UNFILTERED_CONSENT);
}
const CODER = /cod(?:e|er|ing)/iu;
const LIGHT_BYTES = 1_500_000_000; // これより小さい物は、ほかに無い時だけ使う（候補）

/**
 * 仕事の種類に合う無検閲のモデルを1つ選ぶ。同じ一覧なら、並びが違っても同じ物を選ぶ。
 * コードはコード用、雑用は軽い物、ほかは入る中で一番大きい物。
 */
export function pickUnfiltered(work: CrewWork, installed: readonly { name: string; size: number; digest: string }[], maxBytes: number, approvals: unknown = []) {
  const names = new Set<string>(), duplicates = new Set<string>();
  for (const { name } of installed) {
    if (names.has(name)) duplicates.add(name);
    names.add(name);
  }
  const fit = installed.filter(m => !duplicates.has(m.name) && approvedUnfiltered(m.name, m.digest, approvals) &&
    Number.isSafeInteger(m.size) && m.size > 0 && m.size <= maxBytes)
    .sort((a, b) => b.size - a.size || (a.name < b.name ? -1 : 1));
  if (!fit.length) return null;
  const coders = fit.filter(m => CODER.test(m.name)), others = fit.filter(m => !CODER.test(m.name));
  const pool = work === 'code' ? (coders.length ? coders : fit) : (others.length ? others : fit);
  const model = work === 'chores' ? pool.findLast(m => m.size >= LIGHT_BYTES) ?? pool[0] : pool[0];
  const why = work === 'code' && coders.length ? 'コード用の無検閲' : work === 'chores' ? '軽い無検閲' : '入る中で一番大きい無検閲';
  return { model: model.name, digest: model.digest, reason: why + '（例題では測っていない）' };
}

export type Crew = { name: string; seats: Record<CrewWork, string> };
const all = (seat: string) => Object.fromEntries(CREW_WORK.map(work => [work, seat])) as Crew['seats'];
export const CREWS: Readonly<Record<string, Crew['seats']>> = Object.freeze({
  qwen: all('qwen'),
  huihui: { ...all('qwen'), design: 'huihui' },
  // 全部無検閲・全部端末の中（2026-12-29 本人の決め）。
  unfiltered: all('unfiltered'),
});

export const isCrewWork = (value: unknown): value is CrewWork =>
  typeof value === 'string' && (CREW_WORK as readonly string[]).includes(value);

/** 全部を端末の中で動かす役割表か。`unfiltered+code=ollama/…` のように、1つだけ替えた物も含む。 */
export const isOfflineCrew = (crew: Crew | undefined | null): boolean => crew?.name.split('+')[0] === 'unfiltered';

export function checkCrew(crew: Crew): Crew {
  if (!crew || typeof crew !== 'object' || typeof crew.name !== 'string' || !crew.seats ||
      Object.keys(crew).length !== 2) throw Error('役割表の形を確認してください。');
  if (Object.keys(crew.seats).length !== CREW_WORK.length || !CREW_WORK.every(work => Object.hasOwn(crew.seats, work)))
    throw Error('役割は ' + CREW_WORK.join(' / ') + ' を1つずつ指定してください。');
  for (const work of CREW_WORK) if (!crewEngine(crew.seats[work]))
    throw Error('モデルは ' + Object.keys(CREW_ENGINES).join(' / ') + ' / ollama/モデル名:版 から選んでください。');
  if (isOfflineCrew(crew) && CREW_WORK.some(work => crewEngine(crew.seats[work])!.external))
    throw Error('役割表 unfiltered では、端末の外のモデルを使えません。');
  if (isOfflineCrew(crew) && CREW_WORK.some(work => {
    const { provider, model } = crewEngine(crew.seats[work])!;
    return provider !== 'huihui' && model !== 'unfiltered' && !isLocalUnfiltered(model);
  })) throw Error('役割表 unfiltered では、本人が許可した無検閲モデルだけを使います。');
  return crew;
}

// 例: qwen ／ huihui ／ qwen+code=ollama/qwen2.5-coder:7b
export function readCrew(spec: string): Crew {
  const [name, ...changes] = spec.split('+');
  if (!Object.hasOwn(CREWS, name)) throw Error('役割表は ' + Object.keys(CREWS).join(' / ') + ' から選んでください。');
  const seats = { ...CREWS[name] };
  for (const change of changes) {
    const [work, engine, ...rest] = change.split('=');
    if (!isCrewWork(work) || !engine || rest.length) throw Error('入れ替えは +code=qwen3:4b の形で指定してください。');
    seats[work] = engine;
  }
  return checkCrew({ name: spec, seats });
}
