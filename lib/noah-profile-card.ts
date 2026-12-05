import { NOAH_PROFILE_FIELDS } from './noah-profile-contract.ts';
import { NOAH_SHELVES, type NoahShelfId } from './noah-shelf.ts';

/**
 * 人に見せるプロフィールカード（task 150 の第 1 段。設計案は docs/noah/drafts/agent-lineage-support-share-20261203.md）。
 * 登録情報（NOAH_PROFILE_FIELDS: 氏名・住所・電話番号・生年月日・口座・本人確認の書類など）とは別の入れ物で、そこから写さない。
 * 成果の数字（売上・利用人数・連続した日数・順位）は項目に無い。本人が公開を押すまで、他の人には見えない。
 */
export const NOAH_CARD_VERSION = 'noah-profile-card/1';
export const NOAH_CARD_COLOR_VERSION = 'noah-card-color/1';
export const NOAH_CARD_LIMITS = { making: 120, goal: 120, good: { count: 3, chars: 40 }, wants: { count: 3, chars: 60 }, featured: 3 } as const;

export type NoahProfileCard = {
  version: typeof NOAH_CARD_VERSION;
  /** いま作りたい物（1 文） */ making: string;
  /** 得意（3 つまで） */ good: string[];
  /** 欲しい Agent（3 つまで） */ wants: string[];
  /** 目標（1 文） */ goal: string;
  /** 育てている Agent（代表 3 体。本人が選ぶ。公開した物だけが出る） */ featured: string[];
  /** 本人が公開を押すまで false */ public: boolean;
};
export const emptyNoahProfileCard = (): NoahProfileCard =>
  ({ version: NOAH_CARD_VERSION, making: '', good: [], wants: [], goal: '', featured: [], public: false });

// 見た目の 1 文字（絵文字や結合文字を含む）を 1 と数える。
const SEGMENTER = new Intl.Segmenter('ja', { granularity: 'grapheme' });
const graphemes = (text: string): number => { let n = 0; for (const _ of SEGMENTER.segment(text)) n += 1; return n; };
const KEYS: readonly string[] = ['version', 'making', 'good', 'wants', 'goal', 'featured', 'public'];
const AGENT_ID = /^[A-Za-z0-9][A-Za-z0-9:._/-]{0,159}$/u;

function line(value: unknown, chars: number, label: string): string {
  if (value === undefined) return '';
  if (typeof value !== 'string') throw new Error(`${label}は文字で書いてください。`);
  const text = value.normalize('NFC').replace(/\s+/gu, ' ').trim();
  if (graphemes(text) > chars) throw new Error(`${label}は${chars}文字までです。`);
  return text;
}
function lines(value: unknown, count: number, chars: number, label: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${label}は一覧で書いてください。`);
  const out = [...new Set(value.map(v => line(v, chars, label)).filter(Boolean))];
  if (out.length > count) throw new Error(`${label}は${count}つまでです。`);
  return out;
}

/** 本人が保存する時の確かめ。登録情報の項目名・知らない項目・成果の数字の置き場は受け付けない。 */
export function parseNoahProfileCard(input: unknown): NoahProfileCard {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('カードの形を確かめてください。');
  const v = input as Record<string, unknown>;
  if (Object.keys(v).some(k => Object.hasOwn(NOAH_PROFILE_FIELDS, k)))
    throw new Error('登録情報（氏名・住所・電話番号・口座など）は、カードに載せられません。');
  if (Object.keys(v).some(k => !KEYS.includes(k))) throw new Error('カードに無い項目があります。');
  if (v.version !== undefined && v.version !== NOAH_CARD_VERSION) throw new Error('カードの版を確かめてください。');
  if (v.public !== undefined && typeof v.public !== 'boolean') throw new Error('公開するかどうかを確かめてください。');
  const featured = lines(v.featured, NOAH_CARD_LIMITS.featured, 160, '代表の Agent');
  if (featured.some(id => !AGENT_ID.test(id))) throw new Error('代表の Agent を確かめてください。');
  return {
    version: NOAH_CARD_VERSION,
    making: line(v.making, NOAH_CARD_LIMITS.making, 'いま作りたい物'),
    good: lines(v.good, NOAH_CARD_LIMITS.good.count, NOAH_CARD_LIMITS.good.chars, '得意'),
    wants: lines(v.wants, NOAH_CARD_LIMITS.wants.count, NOAH_CARD_LIMITS.wants.chars, '欲しい Agent'),
    goal: line(v.goal, NOAH_CARD_LIMITS.goal, '目標'),
    featured,
    public: v.public === true,
  };
}

// 棚の 3 色（稼ぐ＝黄、教育＝青、暮らし＝赤）。OKLCH（明るさ・鮮やかさ・色相の角度）。色に良い悪いは付けない。
const SHELF_COLORS: Record<NoahShelfId, { l: number; c: number; h: number }> = {
  earn: { l: 0.86, c: 0.16, h: 95 },
  learn: { l: 0.62, c: 0.16, h: 255 },
  life: { l: 0.64, c: 0.2, h: 27 },
};
export type NoahCardColor = { version: typeof NOAH_CARD_COLOR_VERSION; hex: string; shares: Record<NoahShelfId, number>; published: number };

const toSrgb = (l: number, a: number, b: number): [number, number, number] => {
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_];
};
const inGamut = (rgb: number[]) => rgb.every(x => x >= -1e-6 && x <= 1 + 1e-6);
const hex = (rgb: number[]) => '#' + rgb.map(x => {
  const v = Math.min(1, Math.max(0, x));
  return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0');
}).join('');

/**
 * 色の式（noah-card-color/1）。本人が公開した Agent の棚の割合で、3 色の色相を重みつきで平均する（黄＋赤＝橙、
 * 赤＋青＝紫、黄＋青＝青緑）。明るさは重みつきの平均、鮮やかさは偏りが小さいほど少し落とす。画面に出ない色は、
 * 鮮やかさだけを決まった回数で下げて収める。同じ数なら、いつも同じ色。公開した Agent が無ければ色は無い（null）。
 */
export function noahCardColor(published: readonly { shelf: NoahShelfId }[]): NoahCardColor | null {
  const counts = Object.fromEntries(NOAH_SHELVES.map(s => [s.id, 0])) as Record<NoahShelfId, number>;
  for (const agent of published) if (Object.hasOwn(counts, agent.shelf)) counts[agent.shelf]++;
  const total = NOAH_SHELVES.reduce((sum, s) => sum + counts[s.id], 0);
  if (!total) return null;
  let x = 0, y = 0, l = 0, c = 0;
  for (const s of NOAH_SHELVES) {
    const w = counts[s.id] / total, base = SHELF_COLORS[s.id], rad = (base.h * Math.PI) / 180;
    x += w * Math.cos(rad); y += w * Math.sin(rad); l += w * base.l; c += w * base.c;
  }
  const focus = Math.hypot(x, y), hue = Math.atan2(y, x);
  let chroma = focus < 1e-9 ? 0 : c * (0.4 + 0.6 * focus);
  let rgb = toSrgb(l, chroma * Math.cos(hue), chroma * Math.sin(hue));
  for (let i = 0; i < 24 && !inGamut(rgb); i++) {
    chroma *= 0.9;
    rgb = toSrgb(l, chroma * Math.cos(hue), chroma * Math.sin(hue));
  }
  const shares = Object.fromEntries(NOAH_SHELVES.map(s => [s.id, counts[s.id] / total])) as Record<NoahShelfId, number>;
  return { version: NOAH_CARD_COLOR_VERSION, hex: hex(rgb), shares, published: total };
}

export type NoahCardAgent = { id: string; name: string; shelf: NoahShelfId; owner: string; published: boolean };
export type NoahCardSection = { key: 'making' | 'good' | 'wants' | 'goal'; label: string; from: 'self'; values: string[] };
export type NoahProfileCardView = {
  displayName: string; avatar?: string;
  /** 作った物から出た事（自動）。本人は書き換えられない */ color: NoahCardColor | null;
  /** 本人が書いた事。書いていない項目は出ない */ sections: NoahCardSection[];
  /** 本人が選び、公開している Agent だけ */ featured: { id: string; name: string; shelf: NoahShelfId }[];
  /** 本人だけに見える、公開前の見え方の確かめ */ preview: boolean;
};

const LABELS: Record<NoahCardSection['key'], string> = { making: 'いま作りたい物', good: '得意', wants: '欲しい Agent', goal: '目標' };

/**
 * 見る人ごとのカード。公開していないカードは、本人にだけ見え方の確かめとして出る（ほかの人には null）。
 * 色と代表は、本人が公開した Agent だけから作る。名前と絵は、呼ぶ側が今の表示名と画像を渡す（登録情報は受け取らない）。
 */
export function noahProfileCardView(input: {
  owner: string; viewer: string | null; displayName: string; avatar?: string;
  card: NoahProfileCard; agents: readonly NoahCardAgent[];
}): NoahProfileCardView | null {
  const mine = input.viewer === input.owner;
  if (!input.card.public && !mine) return null;
  const published = input.agents.filter(a => a.owner === input.owner && a.published);
  const sections = (['making', 'good', 'wants', 'goal'] as const).flatMap(key => {
    const value = input.card[key];
    const values = Array.isArray(value) ? value : value ? [value] : [];
    return values.length ? [{ key, label: LABELS[key], from: 'self' as const, values }] : [];
  });
  const featured = input.card.featured.flatMap(id => {
    const agent = published.find(a => a.id === id);
    return agent ? [{ id: agent.id, name: agent.name, shelf: agent.shelf }] : [];
  });
  return { displayName: input.displayName, avatar: input.avatar, color: noahCardColor(published), sections, featured, preview: mine && !input.card.public };
}
