/**
 * Agent の種族（本人の指示 2026-12-05）。設計は docs/noah/agent-species.md。通信も保存もしない関数だけ。
 *
 * 本人の言葉:
 * 「人間ごとじゃなくて種族はエージェントごと。これの種族をジャンル（健康とかお金とかスポーツとか食とか…）で…亜種作ってやるとかはどう？」
 * 「エージェントの更新履歴をgithubみたいにわかりやすくしたくて、それを視覚的に遍歴がわかるように…種族組み合わさった感じ」
 * 「育つっていうより何代目、みたいな感じ」「代替わりは単に２つのエージェント…が合わさった感じ」
 *
 * 決まり（Claude が決めた。変える時は本人に聞く）:
 * - 種族は、分野（lib/noah-pins.ts の noahPinTopic。カードの分野と同じ）ごとに 1 つ。全部で 11。種族は、体の形と、頭の形（目印）を持つ。
 * - 親のいない Agent は、自分の分野の種族の体と頭になる。目・口・腕は、Agent の ID から決まる（同じ種族の中の、1 体ごとの違い）。
 * - 親のいる Agent（組み合わせて作った物）は、体を 1 番目の親から、頭を最後の親から受け継ぐ（lib/noah-character.ts の noahGenes と同じ向き）。
 *   2 つの種族が合わさった姿になる。目・口・腕は、子の自分の物。
 * - 色は、その Agent の自分の分野の色（lib/noah-agent-character.ts の NOAH_CHARACTER_COLORS。お金・税は黄色）。親の色は受け継がない。
 *   形を見れば「どこから来たか」、色を見れば「今、何の仕事か」が分かる。
 * - 何代目かは、親の代の一番大きい数 + 1。親のいない Agent は 1 代目。親を入れ替えない更新（同じ Agent の新しい版）では、姿も代も変わらない。
 *
 * 種族の名前・形は、Noah 独自の物。もとにしたのは、現実の動物と物（牛・歯車・ミーアキャット・かばん・角帽・家・棒グラフ・絵筆・羽ペン・犬・雲）。
 * 動画のキャラクター（lib/noah-agent-character.ts）の、同じ分野のかたちと食い違わない物を選んだ（お金・税は、どちらも牛）。
 * 他社のキャラクターの名前・形・呼び方の型は使わない。名前は候補（変える時は、下の表の name と roman、辞書 lib/noah-i18n-lineage.ts の 1 行だけ）。
 */
import { NOAH_CHARACTER_COLORS } from './noah-agent-character.ts';
import { noahCharacter, noahGenes, type NoahBody, type NoahCharacter, type NoahEars, type NoahGenes } from './noah-character.ts';
import { NOAH_PIN_TOPIC_LABELS, type NoahPinTopic } from './noah-pins.ts';

export type NoahSpecies = {
  topic: NoahPinTopic;
  /** 種族の名前（Noah 独自）。roman は、日本語でない画面で出す読み。 */
  name: string; roman: string;
  /** もとにした、現実の動物・物。 */
  origin: string;
  body: NoahBody; ears: NoahEars;
  /** 頭の形の呼び名（目印）。 */
  mark: string;
};

const species = (topic: NoahPinTopic, name: string, roman: string, origin: string, body: NoahBody, ears: NoahEars, mark: string): NoahSpecies => ({ topic, name, roman, origin, body, ears, mark });

/** 分野ごとの種族。体と頭の組は、種族ごとに違う。頭の形は、種族ごとに 1 つ（同じ頭の種族は無い）。 */
export const NOAH_SPECIES: Readonly<Record<NoahPinTopic, NoahSpecies>> = {
  money: species('money', 'ツノル', 'Tsunoru', '牛', 'square', 'horn', 'つの'),
  dev: species('dev', 'ピコン', 'Pikon', '歯車', 'round', 'gear', '歯車の歯'),
  research: species('research', 'ミツケ', 'Mitsuke', 'ミーアキャット', 'round', 'bear', '丸い耳'),
  work: species('work', 'テキパ', 'Tekipa', 'かばん', 'square', 'handle', '持ち手'),
  learn: species('learn', 'カクボ', 'Kakubo', '先生の角帽', 'pill', 'cap', '角帽'),
  life: species('life', 'ヤネル', 'Yaneru', '家', 'square', 'roof', '屋根'),
  data: species('data', 'カゾエ', 'Kazoe', '棒グラフ', 'round', 'bars', '棒グラフ'),
  media: species('media', 'フデリ', 'Fuderi', '絵筆', 'pill', 'tuft', '筆の穂先'),
  words: species('words', 'コトバネ', 'Kotobane', '羽ペン', 'ghost', 'quill', '羽'),
  assist: species('assist', 'キキミ', 'Kikimi', '犬', 'ghost', 'flop', 'たれ耳'),
  other: species('other', 'モクモ', 'Mokumo', '雲', 'ghost', 'none', '飾りのない頭'),
};

/** 体の形の呼び名。 */
export const NOAH_BODY_LABELS: Readonly<Record<NoahBody, string>> = { round: 'まるい体', square: 'しかくい体', drop: 'しずくの体', ghost: 'すそ広の体', pill: 'ほそ長い体' };

/** Agent 1 体の、種族の顔。 */
export type NoahSpeciesFace = {
  /** その Agent の自分の分野（色を決める）。 */
  topic: NoahPinTopic;
  genes: NoahGenes;
  /** 体と頭が、どの種族の物か。親のいない Agent は、どちらも自分の分野。 */
  bodyOf: NoahPinTopic; earsOf: NoahPinTopic;
  /** 何代目か。親のいない Agent は 1。 */
  generation: number;
};

/**
 * 種族の顔を決める。parents は、親の顔（1 番目の親が先。並びは、家系図の親の並びと同じ）。
 * 同じ ID・同じ分野・同じ親なら、いつも同じ顔。目・口・腕は、lib/noah-character.ts の noahGenes(id) と同じ決め方（今までの顔の、目・口・腕を残す）。
 */
export function noahSpeciesFace(agent: { id: string; topic: NoahPinTopic }, parents: readonly NoahSpeciesFace[] = []): NoahSpeciesFace {
  const own = NOAH_SPECIES[agent.topic], first = parents[0], last = parents.at(-1);
  const genes: NoahGenes = { ...noahGenes(agent.id), body: first ? first.genes.body : own.body, ears: last ? last.genes.ears : own.ears };
  return {
    topic: agent.topic, genes,
    bodyOf: first ? first.bodyOf : agent.topic, earsOf: last ? last.earsOf : agent.topic,
    generation: 1 + parents.reduce((most, parent) => Math.max(most, parent.generation), 0),
  };
}

const INK = '#202024', CREAM = '#FEF4DF';
function luminance(hex: string): number {
  const channel = (at: number) => { const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255; return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
const contrast = (a: string, b: string) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

/** 札の色。面は分野の色。点は、面の上で見分けられる方（明るいクリーム色が 3 以上で見える面ではクリーム色、ほかは墨色）。 */
export function noahSpeciesColors(topic: NoahPinTopic): { ground: string; color: string } {
  const ground = NOAH_CHARACTER_COLORS[topic].hex;
  return { ground, color: contrast(CREAM, ground) >= 3 ? CREAM : INK };
}

/** 種族の顔から、点の絵を作る（色は、分野の色）。 */
export function noahSpeciesCharacter(face: NoahSpeciesFace): NoahCharacter {
  return { ...noahCharacter(face.genes), colors: noahSpeciesColors(face.topic) };
}

/** 親のいない Agent の、種族の顔の絵（一覧のカードなど。親の記録を読まない所の近道）。 */
export const noahSpeciesCharacterOf = (id: string, topic: NoahPinTopic): NoahCharacter => noahSpeciesCharacter(noahSpeciesFace({ id, topic }));

/** 画面に出す、種族の一言（例: 「ツノル（お金・税）」）。分野の名前は、色だけで伝えないために必ず付ける。 */
export const noahSpeciesTitle = (topic: NoahPinTopic) => `${NOAH_SPECIES[topic].name}（${NOAH_PIN_TOPIC_LABELS[topic]}）`;

/**
 * 能力（lib/noah-business.ts の NOAH_CAPABILITIES のキー）から、分野を決める。
 * カードの無い部品（Eve の部品など。名前と説明から分野を決められない物）の種族に使う。当たらない時は other。
 */
const CAPABILITY_TOPICS: Readonly<Record<string, NoahPinTopic>> = {
  research: 'research', site: 'dev', app: 'dev', tool: 'dev', tracking: 'data', optimize: 'data', budget: 'money', study: 'learn',
  product: 'work', compliance: 'work', publish: 'work', gig: 'work', support: 'work', ads: 'work', order: 'work', shipping: 'work', proxy: 'work',
  oshi: 'life', travel: 'life', life: 'life', calendar: 'assist', notify: 'assist', mail: 'assist',
};
const CONTENT_TOPICS: Readonly<Record<string, NoahPinTopic>> = { script: 'words', article: 'words', image: 'media', video: 'media', voice: 'media' };
export function noahCapabilityTopic(capability: string | null | undefined): NoahPinTopic {
  const [family, kind] = (capability ?? '').split('.');
  if (family === 'content') return CONTENT_TOPICS[kind ?? ''] ?? 'words';
  return CAPABILITY_TOPICS[family ?? ''] ?? 'other';
}
