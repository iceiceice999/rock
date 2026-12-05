/**
 * Agent の姿の図鑑（科・部位・元の動物）。本人の指示 2026-12-05 18:20・19:05。設計は docs/noah/agent-genome.md。数と名前の表だけで、通信も保存もしない。
 *
 * 本人の言葉:
 * 「ジャンル12種類にして十二支にして」
 * 「十二支の動物の中でもいろんな種類にしてポケモンっぽくしてジャンルの中でも100種類ぐらいにして」
 *
 * 決まり（Claude の案。変える時は本人に聞く）:
 * - 科は 12（十二支）。分野 1 つに、科 1 つ。
 * - 元の動物は、現実の動物の名前で持つ。絵は式で描くので、種は「数の 1 行」で足せる（絵を 1 枚ずつ描かない）。
 * - 種を足す時は、その科の列の最後に足し、since に足した日を書く。前からいる個体の姿は変わらない。
 * - 体は 12 の部位に分ける。部位ごとに「その種らしさ」（1〜9）を持つ。らしさは、形から式で決める（目立つ部位ほど大きい）。
 *
 * 他社のキャラクターの絵・名前は使わない。動物の名前は、図鑑に載っている一般の名前。
 */

// ---------------------------------------------------------------------------
// 科（十二支）と分野
// ---------------------------------------------------------------------------

export const NOAH_FAMILIES = ['ne', 'ushi', 'tora', 'u', 'tatsu', 'mi', 'uma', 'hitsuji', 'saru', 'tori', 'inu', 'i'] as const;
export type NoahFamily = (typeof NOAH_FAMILIES)[number];
/** 科の呼び名と、分野（案。本人が決める）。health は、新しく足す分野「健康・食・運動」。 */
export const NOAH_FAMILY_VIEW: Readonly<Record<NoahFamily, { kanji: string; label: string; topic: string; topicLabel: string; color: string }>> = {
  ne: { kanji: '子', label: 'ねずみの仲間', topic: 'data', topicLabel: 'データ', color: '#2FA84F' },
  ushi: { kanji: '丑', label: 'うしの仲間', topic: 'money', topicLabel: 'お金・税', color: '#F6C400' },
  tora: { kanji: '寅', label: 'ねこの仲間', topic: 'media', topicLabel: '画像・動画・音', color: '#F27BA5' },
  u: { kanji: '卯', label: 'うさぎの仲間', topic: 'learn', topicLabel: '学び', color: '#8DC63F' },
  tatsu: { kanji: '辰', label: '竜と水の生き物', topic: 'other', topicLabel: 'いろいろ', color: '#9AA3AE' },
  mi: { kanji: '巳', label: 'へびとトカゲの仲間', topic: 'dev', topicLabel: '開発', color: '#1E63D6' },
  uma: { kanji: '午', label: 'うまと、足の長い仲間', topic: 'work', topicLabel: '仕事', color: '#F28C28' },
  hitsuji: { kanji: '未', label: 'ひつじとやぎの仲間', topic: 'life', topicLabel: '暮らし', color: '#E5372D' },
  saru: { kanji: '申', label: 'さるの仲間', topic: 'assist', topicLabel: 'アシスタント・操作', color: '#2BB3F0' },
  tori: { kanji: '酉', label: 'とりの仲間', topic: 'words', topicLabel: '言葉・文章', color: '#B9A98A' },
  inu: { kanji: '戌', label: 'いぬの仲間', topic: 'research', topicLabel: '調べもの', color: '#17B3A8' },
  i: { kanji: '亥', label: 'いのししと、ずんぐりした仲間', topic: 'health', topicLabel: '健康・食・運動', color: '#B07A4A' },
};
const TOPIC_FAMILY = new Map<string, NoahFamily>(NOAH_FAMILIES.map((family) => [NOAH_FAMILY_VIEW[family].topic, family]));
/** 分野から科を決める。知らない分野は、いろいろ（辰）。 */
export const noahTopicFamily = (topic: string): NoahFamily => TOPIC_FAMILY.get(topic) ?? 'tatsu';

// ---------------------------------------------------------------------------
// 部位（12）
// ---------------------------------------------------------------------------

export const NOAH_SLOTS = ['head', 'ears', 'horns', 'eyes', 'body', 'coat', 'legs', 'tail', 'back', 'pattern', 'color1', 'color2'] as const;
export type NoahSlot = (typeof NOAH_SLOTS)[number];
export const NOAH_SLOT_LABELS: Readonly<Record<NoahSlot, string>> = {
  head: '顔', ears: '耳', horns: 'つの・とさか', eyes: '目', body: '胴', coat: '毛・うろこ', legs: '足', tail: 'しっぽ', back: '背中', pattern: '模様', color1: '体の色', color2: 'おなかと口元の色',
};

// ---------------------------------------------------------------------------
// 色（見た目の近さで混ぜる）
// ---------------------------------------------------------------------------

type Triple = [number, number, number];
const rgb = (hex: string): Triple => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as Triple;
const hexOf = (value: Triple) => `#${value.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')}`;
const toLinear = (x: number) => { const c = x / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const toGamma = (c: number) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
/** OKLab（見た目の近さで色を混ぜるための色の空間）。[明るさ, 赤緑, 黄青]。 */
export function noahColorLab(hex: string): Triple {
  const [r, g, b] = rgb(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
/** OKLab から色（#rrggbb）へ。色は 256 段に丸める。 */
export function noahColorFromLab(value: Triple): string {
  const [L, a, b] = value;
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return hexOf([toGamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), toGamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), toGamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)]);
}
/** 2 色を混ぜる（t = 0 で a、1 で b）。 */
export function noahMixColor(a: string, b: string, t: number): string {
  const x = noahColorLab(a), y = noahColorLab(b);
  return noahColorFromLab([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}
/** 重み付きの平均の色。 */
export function noahMeanColor(items: readonly { color: string; weight: number }[]): string {
  const total = items.reduce((sum, item) => sum + item.weight, 0) || 1;
  const sum: Triple = [0, 0, 0];
  for (const item of items) { const lab = noahColorLab(item.color); for (let i = 0; i < 3; i += 1) sum[i] += (lab[i] * item.weight) / total; }
  return noahColorFromLab(sum);
}
/** 色みを回す（色ちがいの個体に使う）。minChroma は、灰色や白にも色を付けるための下限。maxLight は、明るすぎる色を少し落とす上限。 */
export function noahShiftHue(hex: string, degrees: number, minChroma = 0, maxLight = 1): string {
  const [L, a, b] = noahColorLab(hex);
  const chroma = Math.max(Math.hypot(a, b), minChroma), hue = Math.atan2(b, a) + (degrees * Math.PI) / 180;
  return noahColorFromLab([Math.min(L, maxLight), chroma * Math.cos(hue), chroma * Math.sin(hue)]);
}
const lightOf = (hex: string) => noahColorLab(hex)[0];
const chromaOf = (hex: string) => { const [, a, b] = noahColorLab(hex); return Math.hypot(a, b); };

// ---------------------------------------------------------------------------
// 元の動物（種）
// ---------------------------------------------------------------------------

export type NoahPlan = 'quad' | 'upright' | 'serpent' | 'fish';
export type NoahMuzzle = 'snout' | 'cow' | 'beak' | 'long' | 'pig' | 'flat' | 'none';
/** 口元の飾り（ひげ・前歯・舌）。顔を、その動物らしく見せる。 */
export type NoahFaceDetail = 'none' | 'whiskers' | 'teeth' | 'tongue';
export type NoahEarKind = 'round' | 'point' | 'long' | 'flop' | 'side' | 'tuft' | 'none';
export type NoahHornKind = 'none' | 'horn' | 'antler' | 'spiral' | 'comb' | 'crest' | 'knob' | 'nose';
export type NoahEyeKind = 'dot' | 'round' | 'big' | 'slit';
export type NoahCoat = 'fur' | 'feather' | 'scale' | 'wool';
export type NoahLeg = 'paw' | 'hoof' | 'talon' | 'flipper' | 'none';
export type NoahTailKind = 'tuft' | 'fluffy' | 'pom' | 'thin' | 'fish' | 'fan' | 'curl' | 'hair' | 'paddle' | 'none';
export type NoahBackKind = 'none' | 'wings' | 'fin' | 'shell' | 'mane' | 'hood' | 'neckmane' | 'spikes' | 'hump';
export type NoahPatternKind = 'plain' | 'stripes' | 'spots' | 'patches' | 'mask';
/** 種の形（数の 1 行）。大きさは、だいたい 0〜1.5 の比。色は #rrggbb。 */
export type NoahShape = {
  /** 胴: 体の作り（4 つ足・立つ・とぐろ・魚）、長さ、高さ、首の長さ。 */
  plan: NoahPlan; bodyLen: number; bodyTall: number; neck: number;
  /** 顔: 形、大きさ、口元、口元の飾り。 */
  head: 'round' | 'wide' | 'long'; headSize: number; muzzle: NoahMuzzle; face: NoahFaceDetail;
  ears: NoahEarKind; earSize: number;
  horns: NoahHornKind; hornSize: number;
  eyes: NoahEyeKind; coat: NoahCoat;
  /** 足: 前足、後ろ足、長さ。 */
  fore: NoahLeg; hind: NoahLeg; legLen: number;
  tail: NoahTailKind; tailSize: number;
  back: NoahBackKind; backSize: number;
  pattern: NoahPatternKind;
  /** 色: 体、おなかと口元、差し色（耳の中・くちばし・ひれ）、模様、つの、背中の物、しっぽの先。 */
  c1: string; c2: string; c3: string; pc: string; hc: string; bc: string; tc: string;
};
export type NoahSpecies = NoahShape & {
  id: string; family: NoahFamily;
  /** 名前（現実の動物の名前。カタカナ）。 */
  name: string;
  /** 図鑑に開いた日。この日より前に生まれた個体は、この種にならない（後から種を足しても、前からいる個体の姿は変わらない）。 */
  since: string;
  /** その種らしさ（1〜9）。部位を取り合う時に、数の大きい方が取る。 */
  sig: Readonly<Record<NoahSlot, number>>;
};

const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, Math.round(x)));
/**
 * その種らしさを、形から決める。目立つ部位ほど大きい。その部位に見える物が無い時（つの無し・しっぽ無しなど）は 1。
 * 表で直したい時は、species() の 5 つ目に書く。
 */
function signature(shape: NoahShape): Record<NoahSlot, number> {
  const legs = shape.fore === 'none' && shape.hind === 'none' ? 2
    : { talon: 6, flipper: 7, hoof: 4, paw: 3, none: 3 }[shape.hind === 'none' ? shape.fore : shape.hind] + (shape.legLen >= 0.8 ? 3 : shape.legLen >= 0.6 ? 1 : 0);
  return {
    head: clamp({ pig: 8, beak: 7, long: 7, flat: 7, cow: 6, snout: 5, none: 4 }[shape.muzzle] + (shape.head === 'wide' ? 1 : 0) + (shape.face === 'none' ? 0 : 1), 1, 9),
    ears: shape.ears === 'none' ? 1 : clamp({ long: 8, flop: 7, tuft: 6.5, point: 5.5, round: 5, side: 3 }[shape.ears] * (0.6 + 0.4 * shape.earSize), 2, 9),
    horns: shape.horns === 'none' ? 1 : clamp({ antler: 9, spiral: 9, horn: 8, nose: 8, comb: 8, crest: 7, knob: 7 }[shape.horns] * (0.7 + 0.3 * shape.hornSize), 2, 9),
    eyes: { big: 8, slit: 6, round: 3, dot: 3 }[shape.eyes],
    body: clamp({ serpent: 8, fish: 8, upright: 5, quad: 4 }[shape.plan] + (shape.neck >= 0.8 ? 4 : shape.neck >= 0.4 ? 2 : 0), 1, 9),
    coat: { wool: 9, feather: 6, scale: 6, fur: 2 }[shape.coat],
    legs: clamp(legs, 1, 9),
    tail: shape.tail === 'none' ? 1 : clamp({ fluffy: 8, paddle: 8, fish: 8, fan: 7, curl: 7, hair: 6, tuft: 4, pom: 4, thin: 4 }[shape.tail] * (0.6 + 0.4 * shape.tailSize), 2, 9),
    back: shape.back === 'none' ? 1 : { wings: 9, shell: 9, mane: 9, hood: 9, spikes: 7, fin: 7, hump: 7, neckmane: 5 }[shape.back],
    pattern: { stripes: 8, mask: 8, spots: 7, patches: 7, plain: 1 }[shape.pattern],
    color1: clamp(3 + chromaOf(shape.c1) * 28, 3, 8),
    color2: Math.abs(lightOf(shape.c1) - lightOf(shape.c2)) > 0.35 ? 7 : 3,
  };
}

const FUR = { horns: 'none', hornSize: 0, hc: '#efe2c4', back: 'none', backSize: 0, coat: 'fur', eyes: 'round', neck: 0, pattern: 'plain', face: 'none' } as const;
const FAMILY_SHAPE: Readonly<Record<NoahFamily, NoahShape>> = {
  ne: { ...FUR, plan: 'quad', bodyLen: 0.2, bodyTall: 0.5, head: 'round', headSize: 0.85, muzzle: 'snout', face: 'whiskers', ears: 'round', earSize: 1, fore: 'paw', hind: 'paw', legLen: 0.05, tail: 'thin', tailSize: 1, c1: '#b9b2ab', c2: '#f6efe6', c3: '#f4a9b8', pc: '#5b4a42', bc: '#5b4a42', tc: '#5b4a42' },
  ushi: { ...FUR, plan: 'quad', bodyLen: 0.75, bodyTall: 0.75, neck: 0.05, head: 'wide', headSize: 0.9, muzzle: 'cow', ears: 'side', earSize: 0.9, horns: 'horn', hornSize: 1, fore: 'hoof', hind: 'hoof', legLen: 0.4, tail: 'tuft', tailSize: 1, pattern: 'patches', c1: '#fbf7f0', c2: '#f7c6c0', c3: '#f1b8b4', pc: '#3a3336', bc: '#3a3336', tc: '#3a3336' },
  tora: { ...FUR, plan: 'quad', bodyLen: 0.6, bodyTall: 0.5, head: 'round', headSize: 0.92, muzzle: 'snout', face: 'whiskers', ears: 'round', earSize: 0.8, eyes: 'slit', fore: 'paw', hind: 'paw', legLen: 0.3, tail: 'thin', tailSize: 1.1, pattern: 'stripes', c1: '#f39a2b', c2: '#fff3e0', c3: '#f7b7a3', pc: '#3a2a22', bc: '#8a4f1d', tc: '#3a2a22' },
  u: { ...FUR, plan: 'upright', bodyLen: 0.4, bodyTall: 0.4, head: 'round', headSize: 0.92, muzzle: 'snout', face: 'teeth', ears: 'long', earSize: 1, fore: 'paw', hind: 'paw', legLen: 0.2, tail: 'pom', tailSize: 1, c1: '#fdfbf7', c2: '#fdeef0', c3: '#f7b6c2', pc: '#b9a48e', bc: '#c98f4a', tc: '#b9a48e' },
  tatsu: { ...FUR, plan: 'serpent', bodyLen: 0.8, bodyTall: 0.6, neck: 0.3, head: 'long', headSize: 0.88, muzzle: 'long', ears: 'none', earSize: 0, horns: 'antler', hornSize: 0.8, hc: '#b8862e', eyes: 'slit', coat: 'scale', fore: 'paw', hind: 'paw', legLen: 0.1, tail: 'fish', tailSize: 0.8, back: 'spikes', backSize: 1, c1: '#3fae7c', c2: '#f6e7a8', c3: '#f2b84b', pc: '#1f6b54', bc: '#f2b84b', tc: '#f2b84b' },
  mi: { ...FUR, plan: 'quad', bodyLen: 0.7, bodyTall: 0.3, head: 'round', headSize: 0.82, muzzle: 'none', ears: 'none', earSize: 0, eyes: 'slit', coat: 'scale', fore: 'paw', hind: 'paw', legLen: 0.05, tail: 'thin', tailSize: 1.3, c1: '#7cc46a', c2: '#f3f0b8', c3: '#e5522d', pc: '#2f6b3a', bc: '#5a7d3a', tc: '#2f6b3a' },
  uma: { ...FUR, plan: 'quad', bodyLen: 0.85, bodyTall: 0.6, neck: 0.55, head: 'long', headSize: 0.82, muzzle: 'long', ears: 'point', earSize: 0.6, fore: 'hoof', hind: 'hoof', legLen: 0.85, tail: 'hair', tailSize: 1, back: 'neckmane', backSize: 1, c1: '#a8683a', c2: '#e9c9a3', c3: '#e0a890', pc: '#3d2a1f', bc: '#3d2a1f', tc: '#3d2a1f' },
  hitsuji: { ...FUR, plan: 'quad', bodyLen: 0.6, bodyTall: 0.8, neck: 0.1, head: 'round', headSize: 0.82, muzzle: 'snout', ears: 'side', earSize: 0.8, horns: 'spiral', hornSize: 0.9, hc: '#d9c7a3', eyes: 'dot', coat: 'wool', fore: 'hoof', hind: 'hoof', legLen: 0.35, tail: 'pom', tailSize: 0.8, c1: '#fbf7ef', c2: '#f0e6d8', c3: '#f2b9b0', pc: '#4a3f3c', bc: '#4a3f3c', tc: '#4a3f3c' },
  saru: { ...FUR, plan: 'upright', bodyLen: 0.5, bodyTall: 0.5, head: 'round', headSize: 0.96, muzzle: 'flat', ears: 'round', earSize: 0.9, fore: 'paw', hind: 'paw', legLen: 0.3, tail: 'thin', tailSize: 1.2, c1: '#a8703f', c2: '#f6d9b8', c3: '#f2b9a0', pc: '#5a3a22', bc: '#5a3a22', tc: '#5a3a22' },
  tori: { ...FUR, plan: 'upright', bodyLen: 0.45, bodyTall: 0.45, head: 'round', headSize: 0.88, muzzle: 'beak', ears: 'none', earSize: 0, coat: 'feather', fore: 'none', hind: 'talon', legLen: 0.35, tail: 'fan', tailSize: 0.7, back: 'wings', backSize: 1, c1: '#b98a5a', c2: '#f6ead6', c3: '#f2a23a', pc: '#6b4a2e', bc: '#6b4a2e', tc: '#6b4a2e' },
  inu: { ...FUR, plan: 'quad', bodyLen: 0.55, bodyTall: 0.5, neck: 0.05, head: 'round', headSize: 0.92, muzzle: 'snout', face: 'tongue', ears: 'flop', earSize: 1, fore: 'paw', hind: 'paw', legLen: 0.35, tail: 'fluffy', tailSize: 0.8, c1: '#e2b377', c2: '#fff6e6', c3: '#f2b0a0', pc: '#6b4a2e', bc: '#6b4a2e', tc: '#6b4a2e' },
  i: { ...FUR, plan: 'quad', bodyLen: 0.7, bodyTall: 0.8, head: 'wide', headSize: 0.96, muzzle: 'pig', ears: 'point', earSize: 0.7, eyes: 'dot', fore: 'hoof', hind: 'hoof', legLen: 0.15, tail: 'tuft', tailSize: 0.7, c1: '#7a5540', c2: '#b89478', c3: '#e9a9a0', pc: '#3d2b22', bc: '#3d2b22', tc: '#3d2b22' },
};

/** 図鑑を最初に開いた日。 */
export const NOAH_DEX_FIRST = '2026-12-01';
const list: NoahSpecies[] = [];
function species(family: NoahFamily, id: string, name: string, change: Partial<NoahShape> = {}, sig: Partial<Record<NoahSlot, number>> = {}, since = NOAH_DEX_FIRST) {
  const shape: NoahShape = { ...FAMILY_SHAPE[family], ...change };
  list.push({ ...shape, id, family, name, since, sig: { ...signature(shape), ...sig } });
}

// 子（ねずみの仲間）
species('ne', 'nezumi', 'ネズミ', { earSize: 1.15 });
species('ne', 'risu', 'リス', { face: 'teeth', plan: 'upright', c1: '#b9743c', c2: '#f7e7cf', ears: 'point', earSize: 0.7, tail: 'fluffy', tailSize: 1.25 });
species('ne', 'hamster', 'ハムスター', { plan: 'upright', c1: '#f0b46a', c2: '#fff6e8', earSize: 0.7, tail: 'pom', tailSize: 0.6, pattern: 'patches', pc: '#fff6e8', headSize: 1, bodyLen: 0.5 });
species('ne', 'beaver', 'ビーバー', { face: 'teeth', c1: '#7a5234', c2: '#c9a27a', earSize: 0.55, tail: 'paddle', tc: '#4a3526', bodyLen: 0.5 });
species('ne', 'capybara', 'カピバラ', { face: 'none', c1: '#b08a5a', c2: '#d8b98a', earSize: 0.5, tail: 'none', head: 'wide', bodyLen: 0.7, bodyTall: 0.7, legLen: 0.2, eyes: 'dot' });
species('ne', 'momonga', 'モモンガ', { c1: '#9a8f86', c2: '#f7f2ea', eyes: 'big', earSize: 0.7, back: 'wings', backSize: 0.9, tail: 'fluffy', tailSize: 0.9 });
species('ne', 'yamaarashi', 'ヤマアラシ', { c1: '#5a4a44', c2: '#b9a89a', earSize: 0.5, back: 'spikes', backSize: 1.5, bc: '#efe6d8', tail: 'none', bodyLen: 0.5, bodyTall: 0.7 });
species('ne', 'chinchilla', 'チンチラ', { plan: 'upright', c1: '#9aa3b2', c2: '#f4f6f9', earSize: 1.45, tail: 'fluffy', tailSize: 0.9, headSize: 0.96 });
species('ne', 'morumotto', 'モルモット', { c1: '#fbf6ee', c2: '#ffffff', pattern: 'patches', pc: '#c9772f', ears: 'side', earSize: 0.8, tail: 'none', bodyLen: 0.45, bodyTall: 0.65, headSize: 0.95 });
species('ne', 'tobinezumi', 'トビネズミ', { plan: 'upright', c1: '#e3c08a', c2: '#fbf3e2', ears: 'long', earSize: 0.7, legLen: 0.9, tail: 'tuft', tailSize: 1.4, tc: '#4a3a2e' });
// 丑（うしの仲間）
species('ushi', 'ushi', 'ウシ');
species('ushi', 'suigyu', 'スイギュウ', { c1: '#6b6f78', c2: '#9aa0aa', pattern: 'plain', hornSize: 1.4, hc: '#4a4c54' });
species('ushi', 'bison', 'バイソン', { c1: '#7b4f2e', c2: '#a8774d', pattern: 'plain', back: 'hump', backSize: 1, hornSize: 0.7, headSize: 0.96 });
species('ushi', 'yak', 'ヤク', { c1: '#3b3134', c2: '#6a5a58', coat: 'wool', pattern: 'plain', hornSize: 1.1, tail: 'hair', tc: '#2a2226' });
species('ushi', 'akaushi', 'アカウシ', { c1: '#b8683a', c2: '#e7c3a0', pattern: 'plain', hornSize: 0.7, tc: '#6a3a1e' });
species('ushi', 'highland', 'ハイランドウシ', { c1: '#c8742e', c2: '#e9b27a', coat: 'wool', pattern: 'plain', hornSize: 1.35, tail: 'hair', tc: '#8a4a1a' });
species('ushi', 'nu', 'ヌー', { c1: '#6f7684', c2: '#a9aeb8', pattern: 'stripes', pc: '#3f4450', back: 'neckmane', backSize: 1, bc: '#2f323a', head: 'long', muzzle: 'long', hornSize: 0.9, hc: '#3a3a40', tail: 'hair', tc: '#2f323a', legLen: 0.6 });
species('ushi', 'kobuushi', 'コブウシ', { c1: '#e9e6e0', c2: '#f7f5f1', pattern: 'plain', back: 'hump', backSize: 0.9, ears: 'flop', earSize: 0.9, hornSize: 0.6, tc: '#6a6660' });
// 寅（ねこの仲間）
species('tora', 'tora', 'トラ');
species('tora', 'neko', 'ネコ', { c1: '#9aa0a8', c2: '#f4f1ec', ears: 'point', earSize: 1, pc: '#5d636b', bodyLen: 0.4, legLen: 0.2 });
species('tora', 'hyou', 'ヒョウ', { c1: '#f2c14e', pattern: 'spots', pc: '#4a3320', earSize: 0.7 });
species('tora', 'lion', 'ライオン', { c1: '#e2a94f', c2: '#f7e2b5', pattern: 'plain', back: 'mane', backSize: 1.1, bc: '#8a4f1d', tail: 'tuft', tc: '#8a4f1d', earSize: 0.7, eyes: 'round' });
species('tora', 'cheetah', 'チーター', { c1: '#f0cf7a', c2: '#fff6de', pattern: 'spots', pc: '#3a2a22', headSize: 0.8, legLen: 0.65, bodyTall: 0.35, earSize: 0.6, eyes: 'round' });
species('tora', 'yukihyou', 'ユキヒョウ', { c1: '#d9dce0', c2: '#f8f8f6', pattern: 'spots', pc: '#5a5f68', tail: 'fluffy', tailSize: 1.15, earSize: 0.65 });
species('tora', 'kurohyou', 'クロヒョウ', { c1: '#35323c', c2: '#55515e', c3: '#8a7f95', pattern: 'plain', earSize: 0.75 });
species('tora', 'ooyamaneko', 'オオヤマネコ', { c1: '#c9a878', c2: '#f6ecd9', ears: 'tuft', earSize: 1.2, tail: 'pom', tailSize: 0.7, pattern: 'spots', pc: '#7a5a3a', legLen: 0.4 });
species('tora', 'mikeneko', 'ミケネコ', { c1: '#fbf8f2', c2: '#ffffff', ears: 'point', earSize: 1, pattern: 'patches', pc: '#e08a2e', bodyLen: 0.4, legLen: 0.2, eyes: 'round' });
species('tora', 'serval', 'サーバル', { c1: '#e9b860', c2: '#fbf1d8', ears: 'point', earSize: 1.5, pattern: 'spots', pc: '#3a2a22', legLen: 0.6, headSize: 0.82, tailSize: 0.8 });
// 卯（うさぎの仲間）
species('u', 'usagi', 'ウサギ');
species('u', 'nousagi', 'ノウサギ', { plan: 'quad', c1: '#b68a5e', c2: '#f3e2c8', earSize: 1.2, legLen: 0.35, bodyLen: 0.45 });
species('u', 'nakiusagi', 'ナキウサギ', { plan: 'quad', c1: '#c9a26b', c2: '#f1dfbf', ears: 'round', earSize: 0.8, tail: 'none', bodyLen: 0.3, legLen: 0.05 });
species('u', 'angora', 'アンゴラ', { coat: 'wool', c1: '#fbf6ee', c2: '#ffffff', earSize: 0.85, eyes: 'dot' });
species('u', 'lop', 'ロップイヤー', { c1: '#d9b48a', c2: '#fbf3e6', ears: 'flop', earSize: 1.3, pattern: 'patches', pc: '#fbf3e6' });
species('u', 'yukiusagi', 'ユキウサギ', { plan: 'quad', c1: '#f4f6f8', c2: '#ffffff', c3: '#4a4650', earSize: 0.9, legLen: 0.3, bodyLen: 0.4 });
species('u', 'dutch', 'ダッチ', { c1: '#fbfaf7', c2: '#ffffff', pattern: 'mask', pc: '#3a3336', earSize: 0.9 });
species('u', 'lionrabbit', 'ライオンラビット', { c1: '#e0b47a', c2: '#fbf0dc', back: 'mane', backSize: 0.85, bc: '#c98f4a', earSize: 0.75 });
// 辰（竜と水の生き物）
species('tatsu', 'ryu', 'リュウ');
species('tatsu', 'tatsunootoshigo', 'タツノオトシゴ', { plan: 'upright', c1: '#f2b84b', c2: '#fbe6a2', c3: '#e98b3a', horns: 'crest', hornSize: 0.8, hc: '#e98b3a', fore: 'none', hind: 'none', tail: 'curl', tailSize: 1.5, back: 'fin', backSize: 0.8, bc: '#e98b3a', eyes: 'round', bodyLen: 0.2, bodyTall: 0.5 });
species('tatsu', 'koi', 'コイ', { plan: 'fish', c1: '#f6f1ea', c2: '#ffffff', c3: '#e5522d', pattern: 'patches', pc: '#e5522d', horns: 'none', muzzle: 'none', head: 'round', fore: 'flipper', hind: 'none', tailSize: 1.2, tc: '#e5522d', back: 'fin', backSize: 0.9, bc: '#e5522d', eyes: 'round' });
species('tatsu', 'wani', 'ワニ', { plan: 'quad', c1: '#5f9c4a', c2: '#dfe8a8', c3: '#3f7a34', horns: 'none', legLen: 0.05, bodyLen: 1, bodyTall: 0.3, tail: 'thin', tailSize: 1.3, backSize: 0.8, bc: '#3f7a34' });
species('tatsu', 'kingyo', 'キンギョ', { plan: 'fish', c1: '#f2682e', c2: '#fbd9a8', c3: '#f7a04a', horns: 'none', muzzle: 'none', head: 'round', eyes: 'big', fore: 'flipper', hind: 'none', tail: 'fan', tailSize: 1.5, tc: '#f7a04a', back: 'fin', backSize: 1, bc: '#f7a04a', bodyLen: 0.3 });
species('tatsu', 'same', 'サメ', { plan: 'fish', c1: '#6f8296', c2: '#f4f6f8', c3: '#56677a', horns: 'none', muzzle: 'none', head: 'round', eyes: 'dot', coat: 'fur', fore: 'flipper', hind: 'none', tailSize: 1.2, tc: '#56677a', back: 'fin', backSize: 1.4, bc: '#56677a', bodyLen: 0.8 });
species('tatsu', 'upa', 'ウーパールーパー', { plan: 'quad', c1: '#f7b6c9', c2: '#fde3ea', c3: '#e8607f', horns: 'crest', hornSize: 1, hc: '#e8607f', muzzle: 'none', head: 'wide', eyes: 'dot', coat: 'fur', legLen: 0.05, tail: 'paddle', tc: '#f39ab5', back: 'none', bodyLen: 0.6, bodyTall: 0.35 });
species('tatsu', 'iruka', 'イルカ', { plan: 'fish', c1: '#7fa3c4', c2: '#f1f6fa', c3: '#5f86a8', horns: 'none', muzzle: 'none', head: 'long', eyes: 'round', coat: 'fur', fore: 'flipper', hind: 'none', tailSize: 1, tc: '#5f86a8', back: 'fin', backSize: 1, bc: '#5f86a8' });
species('tatsu', 'tobiuo', 'トビウオ', { plan: 'fish', c1: '#3f7fd0', c2: '#e9f1fb', c3: '#a8c8f0', horns: 'none', muzzle: 'none', head: 'round', eyes: 'round', fore: 'none', hind: 'none', tailSize: 1.1, tc: '#a8c8f0', back: 'wings', backSize: 1.1, bodyLen: 0.5, bodyTall: 0.3 });
// 巳（へびとトカゲの仲間）
species('mi', 'hebi', 'ヘビ', { plan: 'serpent', fore: 'none', hind: 'none', pattern: 'stripes', pc: '#3d7a3a', tail: 'none', bodyLen: 0.8, bodyTall: 0.6 });
species('mi', 'tokage', 'トカゲ', { c1: '#3fb0a5', c2: '#d9f2e0' });
species('mi', 'chameleon', 'カメレオン', { c1: '#9bd34a', c2: '#e9f7b5', eyes: 'big', horns: 'crest', hornSize: 0.9, hc: '#6fae2e', tail: 'curl', tailSize: 1.3, pattern: 'stripes', pc: '#f08a2e', bodyTall: 0.5 });
species('mi', 'kame', 'カメ', { c1: '#8fbf6a', c2: '#f1eab0', back: 'shell', backSize: 1, bc: '#5a7d3a', bodyLen: 0.5, bodyTall: 0.5, legLen: 0, tailSize: 0.5, eyes: 'dot' });
species('mi', 'yamori', 'ヤモリ', { c1: '#d8c79a', c2: '#f6efd6', eyes: 'big', pattern: 'spots', pc: '#a88f5a' });
species('mi', 'cobra', 'コブラ', { plan: 'serpent', fore: 'none', hind: 'none', c1: '#b89a5a', c2: '#f1e6c2', back: 'hood', backSize: 1, bc: '#9a7c42', tail: 'none', bodyLen: 0.8, bodyTall: 0.6 });
species('mi', 'iguana', 'イグアナ', { c1: '#8aa86a', c2: '#dfe8c0', c3: '#e0a04a', back: 'spikes', backSize: 1.1, bc: '#e0a04a', legLen: 0.15, tailSize: 1.5, pattern: 'stripes', pc: '#5f7a48', bodyTall: 0.4 });
species('mi', 'erimaki', 'エリマキトカゲ', { plan: 'upright', c1: '#c9a86a', c2: '#f3e6c0', back: 'mane', backSize: 1.2, bc: '#e0703a', legLen: 0.5, tailSize: 1.2 });
species('mi', 'umigame', 'ウミガメ', { c1: '#5fae9a', c2: '#e6f2d8', c3: '#3f8f80', back: 'shell', backSize: 1, bc: '#3f7f8a', fore: 'flipper', hind: 'flipper', bodyLen: 0.6, bodyTall: 0.45, legLen: 0, tail: 'none', eyes: 'round' });
// 午（うまと、足の長い仲間）
species('uma', 'uma', 'ウマ');
species('uma', 'shimauma', 'シマウマ', { c1: '#fbfaf7', c2: '#ffffff', pattern: 'stripes', pc: '#2b2b30', bc: '#2b2b30', tc: '#2b2b30' });
species('uma', 'roba', 'ロバ', { c1: '#9a9490', c2: '#e8e2da', ears: 'long', earSize: 0.8, legLen: 0.6, neck: 0.4, bc: '#4a4442', tc: '#4a4442' });
species('uma', 'shika', 'シカ', { c1: '#c98a4b', c2: '#f6e3c6', ears: 'side', earSize: 0.9, horns: 'antler', hornSize: 1.1, hc: '#8a5a2b', back: 'none', tail: 'pom', pattern: 'spots', pc: '#fff3df', legLen: 0.8 });
species('uma', 'kirin', 'キリン', { c1: '#f3cf6b', c2: '#fbeab8', neck: 1.2, pattern: 'patches', pc: '#b5712e', ears: 'side', earSize: 0.8, horns: 'knob', hornSize: 0.9, hc: '#b5712e', back: 'none', tail: 'tuft', tc: '#5a3a1e', legLen: 1 });
species('uma', 'pony', 'ポニー', { c1: '#e3c08a', c2: '#f7e9cf', legLen: 0.45, headSize: 0.95, neck: 0.35, bc: '#fbf6ea', tc: '#fbf6ea', bodyLen: 0.7 });
species('uma', 'tonakai', 'トナカイ', { c1: '#8f7a68', c2: '#efe6da', ears: 'side', earSize: 0.8, horns: 'antler', hornSize: 1.35, hc: '#a8845a', backSize: 0.9, bc: '#f1ebe2', tail: 'pom', legLen: 0.7, neck: 0.4 });
species('uma', 'rakuda', 'ラクダ', { c1: '#d9b27a', c2: '#f1dfbf', neck: 0.85, back: 'hump', backSize: 1.2, ears: 'round', earSize: 0.5, tail: 'tuft', tc: '#8a6a3e', legLen: 0.9 });
species('uma', 'okapi', 'オカピ', { c1: '#6a3f30', c2: '#f4efe8', pattern: 'stripes', pc: '#f4efe8', ears: 'side', earSize: 1, horns: 'knob', hornSize: 0.6, hc: '#4a2c22', back: 'none', neck: 0.5, tail: 'tuft', tc: '#2f1f1a' });
// 未（ひつじとやぎの仲間）
species('hitsuji', 'hitsuji', 'ヒツジ');
species('hitsuji', 'yagi', 'ヤギ', { coat: 'fur', horns: 'horn', hornSize: 0.9, hc: '#bfae8e', c1: '#f4efe6', tailSize: 0.6, legLen: 0.5, eyes: 'round' });
species('hitsuji', 'alpaca', 'アルパカ', { neck: 0.9, horns: 'none', ears: 'point', earSize: 0.6, c1: '#f1dfc1', c2: '#fbf3e3', legLen: 0.6, headSize: 0.78 });
species('hitsuji', 'mouflon', 'ムフロン', { coat: 'fur', c1: '#9a6a3c', c2: '#f2e4cc', hornSize: 1.3, eyes: 'round' });
species('hitsuji', 'kamoshika', 'カモシカ', { coat: 'fur', c1: '#7f7a78', c2: '#d9d4cf', horns: 'horn', hornSize: 0.5, hc: '#3a3336', back: 'neckmane', backSize: 0.9, bc: '#e9e4de', eyes: 'round', legLen: 0.45 });
species('hitsuji', 'ibex', 'アイベックス', { coat: 'fur', c1: '#b8956a', c2: '#efe0c6', horns: 'horn', hornSize: 1.6, hc: '#6a5238', eyes: 'round', legLen: 0.5 });
species('hitsuji', 'gazelle', 'ガゼル', { coat: 'fur', c1: '#d9a868', c2: '#fbf6ec', horns: 'horn', hornSize: 1.1, hc: '#3a3336', eyes: 'round', legLen: 0.8, bodyTall: 0.4, headSize: 0.78, tail: 'tuft', tailSize: 0.6, tc: '#3a3336', neck: 0.3 });
// 申（さるの仲間）
species('saru', 'saru', 'サル', { c1: '#b8a07a', c2: '#f4b6a6', tail: 'pom', tailSize: 0.5 });
species('saru', 'gorilla', 'ゴリラ', { c1: '#3d3f46', c2: '#6b6e77', tail: 'none', bodyLen: 0.9, bodyTall: 0.8, headSize: 1, earSize: 0.5 });
species('saru', 'chimpanzee', 'チンパンジー', { c1: '#4a3a33', c2: '#e9c3a3', earSize: 1.3, tail: 'none' });
species('saru', 'kitsunezaru', 'キツネザル', { c1: '#a9a9b0', c2: '#f7f4ee', eyes: 'big', pattern: 'mask', pc: '#2f2f36', tail: 'fluffy', tailSize: 1.2 });
species('saru', 'orangutan', 'オランウータン', { c1: '#c8642a', c2: '#b08a72', head: 'wide', tail: 'none', bodyLen: 0.8, bodyTall: 0.7, earSize: 0.4 });
species('saru', 'mandrill', 'マンドリル', { c1: '#7a6a4a', c2: '#5a8fd8', c3: '#e5372d', muzzle: 'long', tail: 'pom', tailSize: 0.5, back: 'mane', backSize: 0.7, bc: '#e9d9a8', earSize: 0.5 });
species('saru', 'tenagazaru', 'テナガザル', { c1: '#35323c', c2: '#f4efe6', tail: 'none', bodyLen: 0.3, legLen: 0.5, earSize: 0.5 });
species('saru', 'meganezaru', 'メガネザル', { c1: '#b89a72', c2: '#f3e6cf', eyes: 'big', earSize: 1.25, tail: 'tuft', tailSize: 1.4, tc: '#5a4530', bodyLen: 0.2, bodyTall: 0.3, headSize: 1.02 });
// 酉（とりの仲間）
species('tori', 'niwatori', 'ニワトリ', { c1: '#fdfbf6', c2: '#ffffff', horns: 'comb', hornSize: 1, hc: '#e5372d', tailSize: 1.1, tc: '#3a3a40' });
species('tori', 'suzume', 'スズメ', { c1: '#b9814c', c2: '#f4ead9', tailSize: 0.6, headSize: 0.96 });
species('tori', 'inko', 'インコ', { c1: '#9bd23f', c2: '#f9e04c', c3: '#f29a3a', tailSize: 1.2, tc: '#3f8f4a', pattern: 'stripes', pc: '#4b6b1f' });
species('tori', 'penguin', 'ペンギン', { c1: '#2f3440', c2: '#fbfbfb', fore: 'flipper', back: 'none', hind: 'flipper', legLen: 0, tail: 'none', bodyTall: 0.75, bodyLen: 0.6 });
species('tori', 'flamingo', 'フラミンゴ', { c1: '#f59ab0', c2: '#fbd0d9', c3: '#f2c0a0', neck: 1.1, legLen: 1.3, bodyLen: 0.3, bodyTall: 0.25, tailSize: 0.4, tc: '#e8607f' });
species('tori', 'washi', 'ワシ', { c1: '#6a4a32', c2: '#f4efe6', c3: '#f2c230', eyes: 'slit', backSize: 1.35, tailSize: 0.9, tc: '#f4efe6', bodyLen: 0.6, bodyTall: 0.6 });
species('tori', 'kujaku', 'クジャク', { c1: '#2f6fd0', c2: '#5fb8a8', c3: '#f2c230', horns: 'crest', hornSize: 0.8, hc: '#2f6fd0', tailSize: 1.9, tc: '#2fa86a', backSize: 0.7 });
species('tori', 'karasu', 'カラス', { c1: '#2b2b33', c2: '#3f3f4a', c3: '#4a4a55', tailSize: 0.9, tc: '#1f1f26' });
species('tori', 'dachou', 'ダチョウ', { c1: '#3a3336', c2: '#f4efe6', c3: '#e9b9a8', neck: 1, legLen: 1.2, backSize: 0.7, tailSize: 0.9, tc: '#f4efe6', headSize: 0.72, bodyLen: 0.7, bodyTall: 0.5 });
species('tori', 'kawasemi', 'カワセミ', { c1: '#2f9fd0', c2: '#f29a4a', c3: '#3a3336', tailSize: 0.4, tc: '#2f7fb8', headSize: 0.98 });
species('tori', 'hakuchou', 'ハクチョウ', { c1: '#fbfbf9', c2: '#ffffff', neck: 0.9, hind: 'flipper', legLen: 0.1, backSize: 1.1, tailSize: 0.5, tc: '#e9e9e4' });
// 戌（いぬの仲間）
species('inu', 'inu', 'イヌ', { pattern: 'patches', pc: '#a8703f' });
species('inu', 'ookami', 'オオカミ', { face: 'none', c1: '#8f949c', c2: '#eef0f2', ears: 'point', tailSize: 1, eyes: 'slit' });
species('inu', 'kitsune', 'キツネ', { face: 'whiskers', c1: '#f08a2e', c2: '#fff6ea', ears: 'point', earSize: 1.2, tailSize: 1.3 });
species('inu', 'tanuki', 'タヌキ', { face: 'none', c1: '#8a6a4a', c2: '#e9d6b8', ears: 'round', earSize: 0.7, pattern: 'mask', pc: '#3a2c24', tailSize: 1, bodyTall: 0.7 });
species('inu', 'shiba', 'シバイヌ', { c1: '#e89a4a', c2: '#fff6ea', ears: 'point', earSize: 0.9, tail: 'curl', tailSize: 1.2 });
species('inu', 'poodle', 'プードル', { c1: '#f4e6d2', c2: '#fbf6ee', coat: 'wool', tail: 'pom', tailSize: 0.9, earSize: 1.1 });
species('inu', 'dalmatian', 'ダルメシアン', { c1: '#fbfaf8', c2: '#ffffff', pattern: 'spots', pc: '#2b2b30', tail: 'thin', tailSize: 0.9, legLen: 0.5 });
species('inu', 'husky', 'ハスキー', { face: 'none', c1: '#7f8894', c2: '#fbfbfb', ears: 'point', earSize: 0.9, pattern: 'mask', pc: '#fbfbfb', tail: 'curl', tailSize: 1.1 });
species('inu', 'corgi', 'コーギー', { c1: '#e8a04e', c2: '#fff6ea', ears: 'point', earSize: 1.35, legLen: 0.02, bodyLen: 0.85, tail: 'pom', tailSize: 0.5 });
species('inu', 'fennec', 'フェネック', { face: 'whiskers', c1: '#f1d9a8', c2: '#fffaf0', ears: 'point', earSize: 1.8, tailSize: 1.1, bodyLen: 0.3, bodyTall: 0.35, legLen: 0.2 });
// 亥（いのししと、ずんぐりした仲間）
species('i', 'inoshishi', 'イノシシ', { back: 'neckmane', backSize: 0.8 });
species('i', 'buta', 'ブタ', { c1: '#f7b9bd', c2: '#fbd6d8', c3: '#ef8f9a', ears: 'flop', earSize: 0.8, tail: 'curl', tailSize: 1 });
species('i', 'baku', 'バク', { c1: '#2f3038', c2: '#f4f4f2', pattern: 'patches', pc: '#f4f4f2', muzzle: 'long', head: 'long' });
species('i', 'kaba', 'カバ', { c1: '#9a8fa3', c2: '#d8c9d6', ears: 'round', earSize: 0.45, bodyLen: 0.9, bodyTall: 1, legLen: 0, tail: 'none', headSize: 1.05 });
species('i', 'uribou', 'ウリボウ', { c1: '#b9814c', pattern: 'stripes', pc: '#f4e2c2', bodyLen: 0.4, headSize: 1 });
species('i', 'sai', 'サイ', { c1: '#8f959c', c2: '#b9bec4', horns: 'nose', hornSize: 1, hc: '#e9e2d2', ears: 'side', earSize: 0.7, muzzle: 'snout', bodyLen: 0.95, bodyTall: 0.95, legLen: 0.2, headSize: 1.02, tc: '#5a5f66' });
species('i', 'arikui', 'アリクイ', { c1: '#8a8580', c2: '#d9d4cc', muzzle: 'long', head: 'long', headSize: 0.8, ears: 'round', earSize: 0.4, tail: 'fluffy', tailSize: 1.4, pattern: 'patches', pc: '#2f2b2a', fore: 'paw', hind: 'paw', legLen: 0.3 });
species('i', 'armadillo', 'アルマジロ', { c1: '#c9a88a', c2: '#ecd9c4', back: 'shell', backSize: 1, bc: '#a8805e', earSize: 0.9, head: 'long', muzzle: 'long', headSize: 0.8, tail: 'thin', tailSize: 0.9, fore: 'paw', hind: 'paw', legLen: 0.05, bodyLen: 0.5 });

/** 図鑑（全部の種）。科ごとに、足した順。 */
export const NOAH_SPECIES_LIST: readonly NoahSpecies[] = Object.freeze(list.map((item) => Object.freeze({ ...item, sig: Object.freeze(item.sig) })));
const SPECIES = new Map(NOAH_SPECIES_LIST.map((item) => [item.id, item]));
export function noahCreatureSpecies(id: string): NoahSpecies {
  const found = SPECIES.get(id);
  if (!found) throw new Error(`図鑑に無い種です: ${id}`);
  return found;
}
