/**
 * 2 つの Agent を合わせて、新しい Agent の設計を 1 つ作る式（R-noah-gene-02・03・05。作業 W-noah-gene-3）。
 * 通信・保存・LLM は使わない。同じ 2 つからは、いつも同じ設計。保存は lib/noah-gene-store.ts、入口は lib/noah-gene-api.ts。
 *
 * 決まり:
 * - 1 回に 2 つ。どの 2 つでも選べる（「オス・メス」のような属性で断らない）。同じ Agent を 2 回は選べない。
 * - 使ってよいと決まっている範囲だけを使う。範囲は 3 つ:
 *   open ＝ 本人の Agent・Eve の組み合わせ・中身を使ってよいライセンスの物。公開の説明と工程を使う。
 *   part ＝ それ以外の、Noah に載っている物。名前だけを使い、工程の 1 つとして「その Agent に頼む」と書く。説明もコードも写さない。
 *   blocked ＝ 作者が、作り替えや転用を断っている物。選べない理由を出す。
 * - 設計の工程は 4 つまで（lib/eve-chat.ts の設計の形）。どちらの親からも、必ず 1 つは受け継ぐ。使わなかった工程は「眠っている単位」に残る。
 * - 血の割合は lib/noah-genome.ts の計算（単位の数）。質の数は、ここでは受け取らない。
 */
import type { EveChatPlan } from './eve-chat.ts';
import { noahGenomeBook, noahGenomeFuse, type NoahGenome } from './noah-genome.ts';
import { noahGenomeParentShares } from './noah-lineage-creators.ts';

export const NOAH_GENE_PAIR = 2;
/** 設計の工程の数の上限（lib/eve-chat.ts の parseEveChatReply と同じ）。 */
const STEPS_MAX = 4;
export const NOAH_GENE_SAME = '同じ Agent は、2 回選べません。別の Agent を選んでください。';
export const NOAH_GENE_COUNT = '1 回に合わせる Agent は 2 つです。3 つ以上は、先に 2 つを合わせてください。';
export const NOAH_GENE_BLOCKED = 'この Agent は、作者がほかの Agent の元にする事を許していないので、選べません。';

export type NoahGeneScope = 'open' | 'part' | 'blocked';
export type NoahGeneUnit = { role: string; output: string };
/** 親にする Agent。ownerId は、記録から分かっている作者（画面には渡さない）。 */
export type NoahGeneParent = {
  key: string; name: string; summary: string; scope: NoahGeneScope; ownerId: string | null;
  units: readonly NoahGeneUnit[]; input: string | null; outcome: string | null; acceptance: string | null;
};
export type NoahGeneInherited = { key: string; name: string; scope: NoahGeneScope; units: NoahGeneUnit[]; resting: NoahGeneUnit[] };
export type NoahGeneDesign = {
  plan: EveChatPlan;
  inherited: NoahGeneInherited[];
  /** 親ごとの血の割合（親子の表の行になる）。 */
  weights: { key: string; num: number; den: number }[];
};

const OPEN_LICENSE = /^(?:MIT|MIT-0|Apache(?:-| License,? (?:Version )?)2\.0|BSD(?:-[023]-Clause)?|0BSD|ISC|Unlicense|CC0(?:-1\.0)?|CC-BY-4\.0|Zlib)$/iu;
const BLOCKED_LICENSE = /(?:^|[-\s])ND(?:[-\s]|$)|no[-\s]?deriv|all rights reserved|^(?:private|proprietary|非公開)$|(?:改変|転用|複製|再利用)(?:は|を)?(?:禁止|不可)/iu;
/** ライセンスの文から、使ってよい範囲を決める。読めない文は、名前だけ（part）。説明とコードを使うのは、使ってよいと分かっている時だけ。 */
export function noahGeneLicenseScope(license: unknown): NoahGeneScope {
  const text = typeof license === 'string' ? license.trim() : '';
  if (BLOCKED_LICENSE.test(text)) return 'blocked';
  return OPEN_LICENSE.test(text) ? 'open' : 'part';
}

/** 長さを文字の数で切る（切った所は「…」）。改行は空白にする。 */
const cut = (value: string, max: number) => {
  const text = value.replace(/\s+/gu, ' ').trim();
  if (text.length <= max) return text;
  let out = '';
  for (const char of text) { if (out.length + char.length > max - 1) break; out += char; }
  return `${out}…`;
};

/** 親から受け継げる工程。名前だけを使う親は、「その Agent に頼む」の 1 つ。 */
function unitsOf(parent: NoahGeneParent): NoahGeneUnit[] {
  const units = parent.scope === 'open' ? parent.units.filter((unit) => unit.role.trim() && unit.output.trim()) : [];
  if (units.length) return units.map((unit) => ({ role: cut(unit.role, 180), output: cut(unit.output, 180) }));
  return [{ role: cut(`「${cut(parent.name, 100)}」に頼む`, 180), output: cut(`「${cut(parent.name, 100)}」が返した成果`, 180) }];
}

export function noahGenePairProblem(keys: readonly unknown[]): string | null {
  if (keys.length !== NOAH_GENE_PAIR || keys.some((key) => typeof key !== 'string' || !key)) return NOAH_GENE_COUNT;
  return keys[0] === keys[1] ? NOAH_GENE_SAME : null;
}

/** 2 つの Agent から、設計・受け継ぐ物・血の割合を作る。親は、どちらも変えない。 */
export function noahGeneDesign(pair: readonly NoahGeneParent[]): NoahGeneDesign {
  const problem = noahGenePairProblem(pair.map((parent) => parent.key));
  if (problem) throw new RangeError(problem);
  if (pair.some((parent) => parent.scope === 'blocked')) throw new RangeError(NOAH_GENE_BLOCKED);
  const all = pair.map(unitsOf);
  // 2 つずつが基本。片方が少ない時は、もう片方が残りを使う。
  const half = STEPS_MAX / NOAH_GENE_PAIR;
  const takes = all.map((units, i) => Math.min(units.length, Math.max(half, STEPS_MAX - Math.min(half, all[1 - i].length))));
  const inherited = pair.map((parent, i): NoahGeneInherited => ({
    key: parent.key, name: parent.name, scope: parent.scope, units: all[i].slice(0, takes[i]), resting: all[i].slice(takes[i]),
  }));
  const [a, b] = pair.map((parent) => cut(parent.name, 45));
  const both = (pick: (parent: NoahGeneParent) => string | null, otherwise: string) => {
    const words = [...new Set(pair.map((parent) => (parent.scope === 'open' ? pick(parent)?.trim() : '') || '').filter(Boolean))];
    return words.length ? words.map((word) => cut(word, 145)).join(' / ') : otherwise;
  };
  const about = pair.filter((parent) => parent.scope === 'open' && parent.summary.trim()).map((parent) => cut(parent.summary, 180));
  return {
    inherited,
    plan: {
      name: `${a} × ${b}`,
      summary: [`「${a}」と「${b}」のアイデアを重ねた Agent です。`, ...about].join(' '),
      input: both((parent) => parent.input, '頼みたい事の文と、使う資料'),
      outcome: both((parent) => parent.outcome, `「${a}」と「${b}」の成果を 1 つにまとめた物`),
      acceptance: both((parent) => parent.acceptance, '両方の成果が 1 つにまとまっていて、足りない情報は「不明」と書いてある'),
      steps: inherited.flatMap((parent) => parent.units.map((unit) => ({ agentId: null, ...unit }))),
    },
    weights: weightsOf(inherited),
  };
}

/** 血の割合。遺伝子の記録（合体の式）を作り、親子の表と同じ数え方で出す。鍵は長い事があるので、記録の中では短い名前を使う。 */
function weightsOf(inherited: readonly NoahGeneInherited[]) {
  const header = { born: '2026-12-01', maker: 'eve', topic: 'other' };
  const bases = inherited.map((parent, i): NoahGenome => noahGenomeFuse({
    ...header, ref: `p:${i}@1`, units: [...parent.units, ...parent.resting].map((_, n) => ({ key: `${i}:${n}` })),
  }));
  const child = noahGenomeFuse({
    ...header, ref: 'p:child@1', bases,
    units: inherited.flatMap((parent, i) => parent.units.map((_, n) => ({ key: `${i}:${n}`, inherit: bases[i].ref }))),
  });
  return noahGenomeParentShares(child, noahGenomeBook([...bases, child]).lookup)
    .map(({ familyKey, share }) => ({ key: inherited[Number(familyKey)].key, num: Number(share.n), den: Number(share.d) }));
}

/** 本人の自分用 Agent（本人だけが見られる）の鍵。personal:<番号>。 */
const PERSONAL = 'personal:';
export const noahGenePersonalKey = (id: string) => `${PERSONAL}${id}`;
export const isNoahGenePersonalKey = (key: string) => key.startsWith(PERSONAL);

/** 設計から作った下書きの識別名に付ける印。公開の時に、合わせた記録をたどる（lib/noah-gene-store.ts）。 */
const MARK = /^eve-gene-([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/u;
export const noahGeneManifestId = (birthId: string) => `eve-gene-${birthId}`;
export const noahGeneBirthOf = (manifestId: unknown): string | null =>
  typeof manifestId === 'string' ? MARK.exec(manifestId)?.[1] ?? null : null;

/** 設定 NOAH_GENE_MERGE。`on` の時だけ開く。ほかの値・空・未設定は閉（既定）。開けるのは本人。 */
export const noahGeneMergeOpen = (value: string | undefined) => value === 'on';
