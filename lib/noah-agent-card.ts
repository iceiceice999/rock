/**
 * Agent のカード（X などに貼ると出る絵）の式（作業票 400。設計は docs/noah/agent-card-and-referral-20261225.md の 5・6 章）。
 * 通信しない。設定も DB も読まない。作った数・星・口コミ・お礼は、どこにも入れない。取れなかった数は、札ごと出さない。
 */
import type { NoahLineageCast } from './noah-lineage-cast.ts';
import { noahClip, noahDetailHolders } from './noah-detail-top.ts';
import { noahPhrases } from './noah-phrase.ts';
import { NOAH_PIN_TOPIC_LABELS, noahPinTopic, type NoahPinTopic } from './noah-pins.ts';
import { noahConnectButtonView, noahPriceText, type NoahReadyItem } from './noah-ready-view.ts';
import { noahSpeciesCharacter, noahSpeciesCharacterOf } from './noah-species.ts';

export const NOAH_AGENT_CARD_TYPES = ['a', 'b', 'c', 'd'] as const;
export type NoahAgentCardType = (typeof NOAH_AGENT_CARD_TYPES)[number];
/** 何も付けない時の型。本人が選んだら、ここを替える。 */
export const NOAH_AGENT_CARD_DEFAULT: NoahAgentCardType = 'b';
export const NOAH_AGENT_CARD_HOLDERS_MIN = 10;
export const noahAgentCardParam = (value: unknown): NoahAgentCardType | null =>
  typeof value === 'string' && (NOAH_AGENT_CARD_TYPES as readonly string[]).includes(value) ? value as NoahAgentCardType : null;

/** 詳細の入口（/api/noah/intake）の答えのうち、カードに使う欄。 */
export type NoahAgentCardSource = Pick<NoahReadyItem, 'id' | 'name' | 'summary' | 'summaryJa' | 'host' | 'provider' | 'tools' | 'users' | 'checkedAt'> & {
  connect: Pick<NoahReadyItem['connect'], 'taps' | 'typed' | 'price'>;
  pass?: { holders: number } | null;
  lineageCast?: NoahLineageCast | null;
  explanation?: { steps: readonly NoahCardStep[] } | null;
};
export type NoahCardStep = { id: string; kind: string; label: string; labelJa?: string | null; plainJa?: string | null; after?: readonly string[] };
export type NoahCardLine = { pain: string; give: string; get: string };
export type NoahPartCard = { tool: string; pain: string | null };
export type NoahCardWords = { tier: 1 | 2 | 3; pain: string; does: string; give: string; get: string };

const one = (text: string | null | undefined) => (text ?? '').replace(/\s+/gu, ' ').trim();
/** お金の約束・お礼に読める言葉。元の文にあっても、絵と題に出さない。 */
const NEVER = /ニューロン|お礼|特典|もらえ|稼げ/u;
const fine = (text: string) => !!text && !NEVER.test(text);
const count = (text: string) => Array.from(text).length;
/** 最初の 1 文（「。」まで）。長い時だけ切って「…」。 */
const sentence = (text: string, max: number) => { const all = one(text), end = all.indexOf('。'); return noahClip(end >= 0 ? all.slice(0, end + 1) : all, max); };

/** 言葉の 3 段: ① 書いた言葉 → ② 部品のカードの困りごと → ③ 説明の最初の 1 文。 */
export function noahCardWords(source: NoahAgentCardSource, { line = null, partCard = null }: { line?: NoahCardLine | null; partCard?: NoahPartCard | null } = {}): NoahCardWords {
  if (line && fine(line.pain) && fine(line.give) && fine(line.get)) return { tier: 1, ...line, does: `${line.give}を入れると、${line.get}が返る。` };
  const tools = (source.explanation?.steps ?? []).filter((step) => step.id.startsWith('tool:'));
  const tier = partCard && fine(one(partCard.pain)) ? 2 : 3;
  const tool = (tier === 2 ? tools.find((step) => step.label === partCard!.tool) : undefined) ?? tools.find((step) => step.plainJa);
  const plain = one(tool?.plainJa), given = /^(.+?)を入れると、/u.exec(plain)?.[1] ?? '', got = one(tool?.labelJa);
  const topic = noahPinTopic(source.name, source.summary);
  const said = [sentence(source.summaryJa || '', 44), sentence(source.summary, 44)].find(fine);
  return {
    tier, pain: tier === 2 ? one(partCard!.pain) : said ?? `${NOAH_PIN_TOPIC_LABELS[topic]}の Agent`,
    does: fine(plain) ? sentence(plain, 44) : '', give: fine(given) && count(given) <= 14 ? given : '依頼', get: fine(got) ? noahClip(got, 20) : '成果',
  };
}

export type NoahCardFact = { key: 'holders' | 'tools' | 'effort' | 'price' | 'checked'; label: string; value: string; text: string };
/** 事実の札。順番は設計 5.6 の表のとおり。確かめた日は、型 C だけが使う。 */
export function noahCardFacts(source: NoahAgentCardSource): NoahCardFact[] {
  const holders = noahDetailHolders({ pass: source.pass, users: source.users }), { taps, typed, price } = source.connect, list: NoahCardFact[] = [];
  const add = (key: NoahCardFact['key'], label: string, value: string, text = `${label} ${value}`) => list.push({ key, label, value, text });
  if (holders !== null && holders >= NOAH_AGENT_CARD_HOLDERS_MIN) add('holders', 'つないだ人', holders.toLocaleString('en-US'));
  if (source.tools >= 1) add('tools', '道具', String(source.tools));
  if (typed > 0) add('effort', 'つなぐまで', `入力 ${typed}`, `入力 ${typed} つでつながる`);
  else add('effort', 'つなぐまで', `${taps} タップ`, `${taps} タップでつながる`);
  add('price', '料金', noahPriceText(price), noahPriceText(price));
  if (source.checkedAt !== null) {
    const day = new Date(source.checkedAt + 9 * 3_600_000);
    if (Number.isFinite(day.getTime())) add('checked', '動く事を確かめた日', `${day.getUTCMonth() + 1}/${day.getUTCDate()}`);
  }
  return list;
}

export type NoahCardPathStep = { auto: boolean; label: string };
/** 成果までの道のり。after をたどって一番長い道を取る。どれか 1 つを選ぶ道具は、まとめて「Agent が動く」。 */
export function noahCardPath(steps: readonly NoahCardStep[]): NoahCardPathStep[] {
  if (!steps.length) return [];
  const byId = new Map(steps.map((step) => [step.id, step])), depth = new Map<string, number>();
  const before = (step: NoahCardStep) => (step.after ?? []).flatMap((id) => byId.get(id) ?? []);
  const depthOf = (step: NoahCardStep, seen: ReadonlySet<string> = new Set()): number => {
    const known = depth.get(step.id);
    if (known !== undefined) return known;
    // 壊れた工程（輪になった after）でも止まる。
    if (seen.has(step.id)) return 0;
    const here = new Set([...seen, step.id]), value = 1 + Math.max(0, ...before(step).map((prev) => depthOf(prev, here)));
    depth.set(step.id, value);
    return value;
  };
  const chain: NoahCardStep[] = [], used = new Set<string>();
  for (let step: NoahCardStep | undefined = steps.reduce((best, next) => (depthOf(next) > depthOf(best) ? next : best)); step && !used.has(step.id);) {
    chain.unshift(step); used.add(step.id);
    step = before(step).sort((a, b) => depthOf(b) - depthOf(a))[0];
  }
  return chain.map((step) => step.id.startsWith('tool:') ? { auto: true, label: 'Agent が動く' } : { auto: step.kind === 'auto', label: one(step.labelJa || step.label) })
    .filter((step, at, all) => !(step.auto && at > 0 && all[at - 1].auto && all[at - 1].label === step.label));
}

// 字の幅と折り方 ----------------------------------------------------------
/** 見た目の幅（全角 1。英字・数字・記号は細い）。 */
export function noahCardWidth(text: string): number {
  let width = 0;
  for (const ch of text) width += ch.codePointAt(0)! >= 128 ? 1 : ch === ' ' ? 0.3 : /[A-Z]/u.test(ch) ? 0.68 : /[0-9]/u.test(ch) ? 0.58 : /[.,:;'|!il]/u.test(ch) ? 0.3 : 0.56;
  return width;
}
/** 文節で折る。1 つの文節が 1 行より長い時（長い英語の名前など）だけ、字の間で折る。 */
export function noahCardWrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  const parts = noahPhrases(text).flatMap((phrase) => noahCardWidth(phrase) <= max ? [phrase] : phrase.split(/(?<=[ /-])/u).flatMap((word) => noahCardWidth(word) <= max ? [word] : Array.from(word)));
  for (const part of parts) {
    if (line && noahCardWidth(line + part) > max) { lines.push(line.trimEnd()); line = part.trimStart(); } else line += part;
  }
  return line ? [...lines, line] : lines;
}
export type NoahCardFitted = { size: number; lines: string[] };
/** 箱の幅と行の数に収まる、一番大きい字。2 行の時は、行の長さがそろう所で折る。どの大きさでも入らない時は、最後の行を「…」で終える。 */
export function noahCardFit(text: string, { boxWidth, maxLines, sizes }: { boxWidth: number; maxLines: number; sizes: readonly number[] }): NoahCardFitted {
  const gap = (lines: readonly string[]) => Math.abs(noahCardWidth(lines[0]) - noahCardWidth(lines[1]));
  for (const size of sizes) {
    const max = boxWidth / size;
    let lines = noahCardWrap(text, max);
    if (lines.length > maxLines) continue;
    if (lines.length === 2) for (let m = max - 0.5; m > max * 0.5; m -= 0.5) {
      const next = noahCardWrap(text, m);
      if (next.length !== 2) break;
      if (gap(next) < gap(lines)) lines = next;
    }
    return { size, lines };
  }
  const size = sizes.at(-1)!, all = noahCardWrap(text, boxWidth / size), lines = all.slice(0, maxLines);
  let last = lines.at(-1) ?? '';
  while (last && noahCardWidth(`${last}…`) * size > boxWidth) last = Array.from(last).slice(0, -1).join('');
  return { size, lines: [...lines.slice(0, -1), `${last.replace(/[。、\s]+$/u, '')}…`] };
}
/** 1 行に収める。長い時は字を小さくし、それでも入らない時は「…」。太い英字は広いので、幅を 1.14 倍に見積もる。 */
export function noahCardOneLine(text: string, boxWidth: number, sizes: readonly number[]): { size: number; text: string } {
  const wide = (value: string) => noahCardWidth(value) * 1.14;
  for (const size of sizes) if (wide(text) * size <= boxWidth) return { size, text };
  const size = sizes.at(-1)!;
  let out = '';
  for (const ch of text) { if (wide(`${out}${ch}…`) * size > boxWidth) break; out += ch; }
  return { size, text: `${out.trimEnd()}…` };
}

// 絵とタグの材料 ----------------------------------------------------------
export type NoahAgentCard = {
  id: string; name: string; host: string; topic: NoahPinTopic; topicLabel: string; words: NoahCardWords; facts: NoahCardFact[]; path: NoahCardPathStep[];
  connect: string; face: { sprite: readonly string[]; ground: string; color: string; tone: number };
};
export function noahAgentCard(source: NoahAgentCardSource, words: Parameters<typeof noahCardWords>[1] = {}): NoahAgentCard {
  const topic = noahPinTopic(source.name, source.summary), born = source.lineageCast?.faces[`p:${source.id}`];
  const face = born ? noahSpeciesCharacter(born) : noahSpeciesCharacterOf(source.id, topic);
  return {
    id: source.id, name: one(source.name) || 'Agent', host: one(source.host || source.provider), topic, topicLabel: NOAH_PIN_TOPIC_LABELS[topic],
    words: noahCardWords(source, words), facts: noahCardFacts(source), path: noahCardPath(source.explanation?.steps ?? []),
    connect: noahConnectButtonView({ connection: null, busy: false, listed: true }).label ?? '接続',
    face: { sprite: face.sprite, ground: face.colors!.ground, color: face.colors!.color, tone: face.tone },
  };
}
const shown = (card: NoahAgentCard) => card.facts.filter((fact) => fact.key !== 'checked').slice(0, 3).map((fact) => fact.text);
/** タグの題。X は、絵の上に題だけを出す。サイトの名前は入れない。 */
export const noahCardTitle = (card: NoahAgentCard) => noahClip(`${card.name}：${card.words.pain.replace(/。$/u, '')}`, 60);
export const noahCardDescription = (card: NoahAgentCard) => noahClip(card.words.tier === 1
  ? `${card.words.give}を入れると、${card.words.get}が返ります。${shown(card).join('・')}` : card.words.does || card.words.pain, 110);
export const noahCardAlt = (card: NoahAgentCard) => `${card.name}。${card.words.pain.replace(/。$/u, '')}。${card.words.give}を入れると、${card.words.get}が返る。`;
/** 貼った先のタグに渡す物。type は、ページの URL で型を選んだ時だけ付ける（本人が、開ける前に見比べるため）。 */
export type NoahAgentCardTags = { title: string; description: string; alt: string; image: Record<string, string> };
export const noahAgentCardTags = (card: NoahAgentCard, type: NoahAgentCardType | null = null): NoahAgentCardTags => ({
  title: noahCardTitle(card), description: noahCardDescription(card), alt: noahCardAlt(card),
  image: { id: card.id, v: '3', h: noahCardHash(card), ...(type ? { card: type } : {}) },
});
/** 詳細の画面へ渡す物（設定が開いている時だけ）。押した先に、カードと同じ困りごとの 1 行を出すため。pain は、書いた言葉か部品のカードの物だけ（説明から取った文は、画面に同じ文がある）。 */
export type NoahAgentShareCard = NoahAgentCardTags & { pain: string | null; io: { give: string; get: string } | null };
export const noahAgentShareCardOf = (card: NoahAgentCard): NoahAgentShareCard => ({
  ...noahAgentCardTags(card), pain: card.words.tier === 3 ? null : card.words.pain, io: card.words.tier === 1 ? { give: card.words.give, get: card.words.get } : null,
});
/** 絵に出る言葉と数の印（英数 8 字）。中身が変わると絵の URL が変わり、SNS が古い絵を持ち続けない。 */
export function noahCardHash(card: NoahAgentCard): string {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(JSON.stringify([card.name, card.host, card.topicLabel, card.words, card.facts, card.path, card.connect, card.face]))) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, '0');
}
