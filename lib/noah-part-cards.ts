/**
 * 部品のカード（data/noah-part-cards.json）。本番で実際に動いた道具を、選択器が使える形にした物。
 *
 * なぜ要るか: 棚の説明は「何ができるか」だけで、何を入れると動き、何が返り、誰の困りごとを消すかが書かれていない
 * （docs/services/agent-engineering-rules.md 4 章。100 件を読んで、困りごとを書いた物は 4 件）。
 * この形が無いと、選択器（lib/sky-recipe-planner.ts）は道具を道に並べられない。
 *
 * 決まり:
 *  - カードにするのは、動かして成果が返った道具だけ（ranAt に、確かめた日を書く）。
 *  - consumes は、相手が「必須」と宣言した入力欄の名前。推測で足さない。
 *  - pain（誰の何の困りごとを消すか）と evidence（返った物が正しいと確かめられる点）は、分からなければ null。空の文字や推測で埋めない。
 *  - 選択器へ渡すのは、読み取りだけと宣言された道具だけ。相手の所を書き換えうる道具は、カードにはするが候補にしない。
 * ここは通信も保存もしない。
 */

import type { RecipeCapability } from './sky-recipe-planner.ts';

export const NOAH_PART_CARDS_SCHEMA = 'noah-part-cards/1';

export type NoahPartCard = {
  /** 相手の id（つなげる道具の一覧の id）。 */
  server: string;
  /** 相手の表示名。 */
  name: string;
  tool: string;
  /** 動かして成果が返った日（YYYY-MM-DD）。 */
  ranAt: string;
  /** 相手が必須と宣言した入力欄の名前。無ければ空。 */
  consumes: readonly string[];
  /** 読み取りだけと宣言された道具か。 */
  readOnly: boolean;
  /** 相手が書いた道具の説明（240 文字まで）。 */
  description: string;
  /** 誰の何の困りごとを消すか。分からなければ null。 */
  pain: string | null;
  /** 返った物が正しいと確かめられる点。分からなければ null。 */
  evidence: string | null;
};

/** カードの形の誤りを、文の一覧で返す。誤りが無ければ空。 */
export function noahPartCardProblems(card: NoahPartCard): string[] {
  const problems: string[] = [];
  const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
  if (!text(card?.server, 200)) problems.push('相手の id が要ります。');
  if (!text(card?.name, 200)) problems.push('相手の名前が要ります。');
  if (!text(card?.tool, 120)) problems.push('道具の名前が要ります。');
  if (typeof card?.ranAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(card.ranAt)) problems.push('動かして確かめた日（YYYY-MM-DD）が要ります。');
  if (!Array.isArray(card?.consumes) || card.consumes.length > 12 || card.consumes.some((name) => !text(name, 120)) || new Set(card.consumes).size !== card.consumes.length)
    problems.push('必須の入力欄は、重複の無い名前で 12 個までです。');
  if (typeof card?.readOnly !== 'boolean') problems.push('読み取りだけかどうか（true / false）が要ります。');
  if (typeof card?.description !== 'string' || card.description.length > 240) problems.push('説明は 240 文字までです。');
  for (const key of ['pain', 'evidence'] as const)
    if (card?.[key] !== null && !text(card?.[key], 200)) problems.push(`${key} は、分からなければ null です。空の文字にしません。`);
  return problems;
}

/** 文字列から、短い決まった印を作る（FNV-1a、32 bit）。同じ入力なら同じ印。 */
function mark(value: string): string {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(value)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0').slice(0, 6);
}
const slug = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '');

/**
 * 名前を、素材の型の書き方（小文字で始まる、英小文字・数字・ハイフン、48 文字まで）に直す。
 * 元の名前を全部は表せない時（長い・英数字でない字がある）は、取り違えないよう、短い印を後ろに付ける。
 */
export function noahMaterialId(prefix: 'in' | 'out', name: string): string {
  const plain = `${prefix}-${slug(name)}`;
  // 英数字を - _ 空白で区切っただけの名前は、そのまま表せる。
  const lossless = /^[a-z0-9]+(?:[-_ ][a-z0-9]+)*$/u.test(name.normalize('NFKC').toLowerCase());
  if (lossless && plain.length <= 48) return plain;
  return `${plain.slice(0, 41).replace(/-+$/u, '')}-${mark(name)}`;
}

/** 入力の要らない道具が受け取る、共通の素材（頼み事そのもの）。 */
export const NOAH_PART_REQUEST = 'request';

/**
 * カードを、選択器の能力にする。読み取りだけの道具だけ。そうでない道具は null（候補にしない）。
 * 実費は、分からないので 0 と置く（相手が無料と言っている道具だけを、つなげる道具の一覧に載せているため）。
 * つなぐ手間は、初回だけ本人の 1 分。素材の型は道具ごとに別なので、今は 1 工程の道だけができる。
 * 道具どうしをつなぐには、素材の型をそろえる作業（つなぎ目）が要る。
 */
export function noahPartCapability(card: NoahPartCard): RecipeCapability | null {
  if (noahPartCardProblems(card).length || !card.readOnly) return null;
  const key = `${card.server}#${card.tool}`;
  const consumes = card.consumes.length ? [...new Set(card.consumes.map((name) => noahMaterialId('in', name)))].slice(0, 6) : [NOAH_PART_REQUEST];
  return {
    id: `part:${slug(key).slice(0, 80)}-${mark(key)}`,
    name: `${card.name}（${card.tool}）`.slice(0, 120),
    kind: 'tool',
    consumes,
    produces: noahMaterialId('out', key),
    available: true,
    costMinor: 0,
    ownerMinutes: 0,
    waitMinutes: 1,
    setupMinor: 0,
    setupOwnerMinutes: 1,
    installed: false,
  };
}

/** カードの束を、選択器の能力の束にする。同じ道具が 2 回あっても 1 つにする。 */
export function noahPartCapabilities(cards: readonly NoahPartCard[]): RecipeCapability[] {
  const byId = new Map<string, RecipeCapability>();
  for (const card of cards) {
    const capability = noahPartCapability(card);
    if (capability && !byId.has(capability.id)) byId.set(capability.id, capability);
  }
  return [...byId.values()];
}
