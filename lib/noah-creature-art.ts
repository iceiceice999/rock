/**
 * Noah — 合成獣を、絵のセット（イラストや写真）で出すための式。
 *
 * 本人の指示（2026-12-06）: 「そういうダサい感じじゃなくてこの牛みたいにしたい」
 * 「12枚の写真を添付するたびに新たに全部それに従って更新されるようなファイルにしてほしい」。
 *
 * 決まり:
 * - 絵のセットは、十二支の 12 の科に、1 枚ずつ（科の最初の種 ＝ 十二支の動物そのもの）。種ごとの絵を足してもよい。
 * - 親のいない個体は、自分の種の絵をそのまま出す（その種の絵が無ければ、科の絵）。
 * - 合体した個体の絵は、式では作れない。1 枚の絵は、耳・しっぽ・胴に分かれていないからである。画像モデルに描かせる。
 *   この式は、そのための「絵の注文書」を、姿の記録（12 の部位）から、いつも同じに作る。
 *   注文は「土台の絵を元に、変わった部位だけを替える」形にする。合体のたびに、少しずつ変わる絵になる。
 * - 絵に出す部位は、セットごとに決める（全身が動物の絵か、頭だけが動物で体は服を着た人の絵か）。絵に出さない部位は、絵では変えない（注文に書かない。姿の鍵にも入れない）。
 * - 描いた絵は、姿の鍵（絵に出す部位ごとの種と、色あい）の名前で保存する。同じ姿は、同じ絵を使う。
 *   絵は、描き直すと別の絵になる。だから、描いた絵そのものを保存する（式から作り直せる写しではない）。
 * - 通信も保存もしない関数だけ。乱数なし。画像モデルを呼ぶのは、この式の外。
 */
import {
  NOAH_FAMILIES, NOAH_FAMILY_VIEW, NOAH_SLOTS, NOAH_SLOT_LABELS, NOAH_SPECIES_LIST, noahCreatureSpecies,
  type NoahFamily, type NoahSlot, type NoahSpecies,
} from './noah-creature-dex.ts';
import { noahInnate, noahPhenotype, type NoahPhenotype, type NoahTone } from './noah-creature.ts';
import { noahGeneration, noahSha256, type NoahGenome, type NoahGenomeLookup } from './noah-genome.ts';

export const NOAH_ART_VERSION = 'noah-creature-art/1';
export const NOAH_ART_SET_SCHEMA = 'noah-creature-set/1';

/** 動物の、英語でのふつうの名前（画像モデルへの指示に使う）。図鑑の全部の種に要る（検査が確かめる）。 */
export const NOAH_SPECIES_ENGLISH: Readonly<Record<string, string>> = Object.freeze({
  nezumi: 'mouse', risu: 'squirrel', hamster: 'hamster', beaver: 'beaver', capybara: 'capybara', momonga: 'flying squirrel', yamaarashi: 'porcupine', chinchilla: 'chinchilla', morumotto: 'guinea pig', tobinezumi: 'jerboa',
  ushi: 'bull', suigyu: 'water buffalo', bison: 'bison', yak: 'yak', akaushi: 'brown cow', highland: 'Highland cow', nu: 'wildebeest', kobuushi: 'zebu',
  tora: 'tiger', neko: 'cat', hyou: 'leopard', lion: 'lion', cheetah: 'cheetah', yukihyou: 'snow leopard', kurohyou: 'black panther', ooyamaneko: 'lynx', mikeneko: 'calico cat', serval: 'serval',
  usagi: 'rabbit', nousagi: 'hare', nakiusagi: 'pika', angora: 'Angora rabbit', lop: 'lop-eared rabbit', yukiusagi: 'mountain hare', dutch: 'Dutch rabbit', lionrabbit: 'lionhead rabbit',
  ryu: 'East Asian dragon', tatsunootoshigo: 'seahorse', koi: 'koi carp', wani: 'crocodile', kingyo: 'goldfish', same: 'shark', upa: 'axolotl', iruka: 'dolphin', tobiuo: 'flying fish',
  hebi: 'snake', tokage: 'lizard', chameleon: 'chameleon', kame: 'turtle', yamori: 'gecko', cobra: 'cobra', iguana: 'iguana', erimaki: 'frilled lizard', umigame: 'sea turtle',
  uma: 'horse', shimauma: 'zebra', roba: 'donkey', shika: 'deer', kirin: 'giraffe', pony: 'pony', tonakai: 'reindeer', rakuda: 'camel', okapi: 'okapi',
  hitsuji: 'sheep', yagi: 'goat', alpaca: 'alpaca', mouflon: 'mouflon', kamoshika: 'Japanese serow', ibex: 'ibex', gazelle: 'gazelle',
  saru: 'monkey', gorilla: 'gorilla', chimpanzee: 'chimpanzee', kitsunezaru: 'lemur', orangutan: 'orangutan', mandrill: 'mandrill', tenagazaru: 'gibbon', meganezaru: 'tarsier',
  niwatori: 'rooster', suzume: 'sparrow', inko: 'parakeet', penguin: 'penguin', flamingo: 'flamingo', washi: 'eagle', kujaku: 'peacock', karasu: 'crow', dachou: 'ostrich', kawasemi: 'kingfisher', hakuchou: 'swan',
  inu: 'dog', ookami: 'wolf', kitsune: 'fox', tanuki: 'raccoon dog', shiba: 'Shiba Inu dog', poodle: 'poodle', dalmatian: 'Dalmatian dog', husky: 'husky dog', corgi: 'corgi dog', fennec: 'fennec fox',
  inoshishi: 'wild boar', buta: 'pig', baku: 'tapir', kaba: 'hippopotamus', uribou: 'wild boar piglet', sai: 'rhinoceros', arikui: 'anteater', armadillo: 'armadillo',
});
export const noahSpeciesEnglish = (id: string): string => NOAH_SPECIES_ENGLISH[id] ?? id;

// ---------------------------------------------------------------- 絵のセット（十二支に 1 枚ずつ）

export type NoahArtBase = { family: NoahFamily; species: string; kanji: string; name: string; english: string; order: number };
/** 十二支の順の、科の代表（科の最初の種）。絵のセットは、まずこの 12 体の絵を持つ。 */
export const NOAH_ART_BASE: readonly NoahArtBase[] = Object.freeze(NOAH_FAMILIES.map((family, index) => {
  const first = NOAH_SPECIES_LIST.find((kind) => kind.family === family) as NoahSpecies;
  return Object.freeze({ family, species: first.id, kanji: NOAH_FAMILY_VIEW[family].kanji, name: first.name, english: noahSpeciesEnglish(first.id), order: index + 1 });
}));
const BASE_OF_FAMILY = new Map(NOAH_ART_BASE.map((item) => [item.family, item.species]));

/** ファイルの名前から動物を見分けるための、別の呼び方（十二支の 12 体だけ。字と英語）。 */
const BASE_WORDS: Readonly<Record<NoahFamily, { letters: string[]; tokens: string[] }>> = {
  ne: { letters: ['子', '鼠'], tokens: ['ne', 'rat', 'mouse'] },
  ushi: { letters: ['丑', '牛'], tokens: ['ox', 'bull', 'cow', 'cattle'] },
  tora: { letters: ['寅', '虎'], tokens: ['tiger'] },
  u: { letters: ['卯', '兎', '兔'], tokens: ['u', 'rabbit', 'hare', 'bunny'] },
  tatsu: { letters: ['辰', '竜', '龍'], tokens: ['tatsu', 'dragon'] },
  mi: { letters: ['巳', '蛇'], tokens: ['mi', 'snake'] },
  uma: { letters: ['午', '馬'], tokens: ['horse'] },
  hitsuji: { letters: ['未', '羊'], tokens: ['sheep', 'ram', 'goat'] },
  saru: { letters: ['申', '猿'], tokens: ['monkey', 'ape'] },
  tori: { letters: ['酉', '鶏', '鳥'], tokens: ['tori', 'rooster', 'chicken', 'bird'] },
  inu: { letters: ['戌', '犬'], tokens: ['dog'] },
  i: { letters: ['亥', '猪'], tokens: ['i', 'boar', 'pig'] },
};

const stemOf = (file: string) => {
  const name = file.slice(Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\')) + 1);
  const dot = name.lastIndexOf('.');
  return (dot > 0 ? name.slice(0, dot) : name).normalize('NFKC');
};
/** 名前を、数字と字のかたまりに分けて比べる（1, 2, 10 の順。どこで回しても同じ順）。 */
export function noahNaturalCompare(a: string, b: string): number {
  const split = (text: string): string[] => text.normalize('NFKC').toLowerCase().match(/\d+|\D+/gu) ?? [];
  const x = split(a), y = split(b);
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
    const numeric = /^\d/u.test(x[i]) && /^\d/u.test(y[i]);
    const order = numeric ? Number(x[i]) - Number(y[i]) : x[i] < y[i] ? -1 : x[i] > y[i] ? 1 : 0;
    if (order) return order;
  }
  return x.length - y.length || (a < b ? -1 : a > b ? 1 : 0);
}

/**
 * ファイルの名前から、動物（種の id）を見分ける。見分けられなければ null。
 * 見分け方（上から順）: 種の id（英字のかたまりが、ちょうど同じ）→ カタカナの名前 → 十二支の字と英語の呼び方 → 先頭の番号（1〜12。十二支の順）。
 * 1 字の呼び方（卯の u、亥の i）は、名前の英字がその 1 字だけの時に限る（「photo_i.png」をイノシシにしない）。
 */
export function noahArtSpeciesOfFile(file: string): { species: string; by: 'id' | 'name' | 'word' | 'number' } | null {
  const stem = stemOf(file), lower = stem.toLowerCase();
  const tokens: string[] = lower.match(/[a-z]+|\d+/gu) ?? [];
  const byId = NOAH_SPECIES_LIST.filter((kind) => tokens.includes(kind.id)).sort((a, b) => b.id.length - a.id.length)[0];
  if (byId) return { species: byId.id, by: 'id' };
  const byName = NOAH_SPECIES_LIST.filter((kind) => stem.includes(kind.name)).sort((a, b) => b.name.length - a.name.length)[0];
  if (byName) return { species: byName.id, by: 'name' };
  const alpha = tokens.filter((token) => /^[a-z]/u.test(token));
  const said = (token: string) => (token.length > 1 ? tokens.includes(token) : alpha.length === 1 && alpha[0] === token);
  for (const item of NOAH_ART_BASE) {
    const words = BASE_WORDS[item.family];
    if (words.letters.some((letter) => stem.includes(letter)) || words.tokens.some(said)) return { species: item.species, by: 'word' };
  }
  const lead = /^\D{0,3}(\d{1,2})(?!\d)/u.exec(lower);
  const n = lead ? Number(lead[1]) : 0;
  return n >= 1 && n <= 12 ? { species: NOAH_ART_BASE[n - 1].species, by: 'number' } : null;
}

export type NoahArtAssignment = {
  /** 動物（種の id）→ ファイルの名前。 */
  picks: Record<string, string>;
  /** 名前で見分けられず、並び順で割り当てたファイル（人が確かめる）。 */
  guessed: string[];
  /** 使わなかったファイル（同じ動物が 2 枚ある・置く所が無い）。 */
  extra: string[];
  /** 絵が無い、十二支の動物。 */
  missing: string[];
};
/**
 * 絵のファイルを、動物に割り当てる。同じ名前の並びからは、いつも同じ答え。
 * 名前で見分けられる物を先に置く。見分けられない物は、空いている十二支の所へ、名前の順に入れる（guessed に入る）。
 */
export function noahArtAssign(files: readonly string[]): NoahArtAssignment {
  const sorted = [...files].sort(noahNaturalCompare);
  const picks: Record<string, string> = {}, extra: string[] = [], unknown: string[] = [];
  for (const file of sorted) {
    const found = noahArtSpeciesOfFile(file);
    if (!found) unknown.push(file);
    else if (picks[found.species]) extra.push(file);
    else picks[found.species] = file;
  }
  const guessed: string[] = [];
  for (const item of NOAH_ART_BASE) {
    if (picks[item.species] || !unknown.length) continue;
    const file = unknown.shift() as string;
    picks[item.species] = file;
    guessed.push(file);
  }
  extra.push(...unknown);
  return { picks, guessed, extra, missing: NOAH_ART_BASE.filter((item) => !picks[item.species]).map((item) => item.species) };
}

/** その種の絵を持つ種（無ければ、科の代表）。セットに無い時は null。 */
export function noahArtBaseSpecies(species: string, has: (species: string) => boolean): string | null {
  if (has(species)) return species;
  const fallback = BASE_OF_FAMILY.get(noahCreatureSpecies(species).family);
  return fallback && has(fallback) ? fallback : null;
}

// ---------------------------------------------------------------- 絵に出す部位

/**
 * 絵に出す部位。full は、全身が動物の絵（12 の部位全部）。
 * head は、頭だけが動物の絵（体は、服を着た人。頭のまわりと、毛・模様・色だけを絵に出す。胴の形・足・しっぽ・背中は出さない）。
 */
export type NoahArtFrame = 'full' | 'head';
export const NOAH_ART_FRAMES: Readonly<Record<NoahArtFrame, { label: string; shows: readonly NoahSlot[] }>> = Object.freeze({
  full: { label: '全身が動物', shows: NOAH_SLOTS },
  head: { label: '頭だけが動物', shows: Object.freeze<NoahSlot[]>(['head', 'ears', 'horns', 'eyes', 'coat', 'pattern', 'color1', 'color2']) },
});
/**
 * セットの決めた「絵に出す部位」。shows（部位の並び）があれば、それ。無ければ frame（full か head）。どちらも無ければ全身。
 * 頭は、いつも入る（頭の無い絵は無い）。並びは、部位の決まった順。
 */
export function noahArtShows(set?: { frame?: unknown; shows?: unknown } | null): readonly NoahSlot[] {
  if (Array.isArray(set?.shows)) {
    const asked = set.shows as unknown[];
    const custom = NOAH_SLOTS.filter((slot) => slot === 'head' || asked.includes(slot));
    if (custom.length > 1) return custom;
  }
  return (typeof set?.frame === 'string' && Object.hasOwn(NOAH_ART_FRAMES, set.frame) ? NOAH_ART_FRAMES[set.frame as NoahArtFrame].shows : NOAH_SLOTS);
}

// ---------------------------------------------------------------- 姿の鍵と、出す絵

/** 体の色をくれた先祖の色あい。体の色を絵に出さない時は、ふつう。 */
const toneOf = (phenotype: NoahPhenotype, shows: readonly NoahSlot[]): NoahTone =>
  (shows.includes('color1') ? phenotype.lines.find((item) => item.line === phenotype.slots.color1.line)?.innate.tone ?? 'plain' : 'plain');
/**
 * 絵の上で、その部位に見える物。その種に、その部位の物が無い時（つの無し・しっぽ無し・背中に何も無い・模様無しなど）は「-」。
 * 「つの無し」は、どの動物から受け継いでも同じ絵なので、同じ物として数える（絵を描き直さない）。
 */
export function noahArtSeen(slot: NoahSlot, species: string): string {
  const kind = noahCreatureSpecies(species);
  const none: Partial<Record<NoahSlot, boolean>> = {
    ears: kind.ears === 'none', horns: kind.horns === 'none', tail: kind.tail === 'none', back: kind.back === 'none',
    legs: kind.fore === 'none' && kind.hind === 'none', pattern: kind.pattern === 'plain',
  };
  return none[slot] ? '-' : species;
}
/** 絵に出す部位に見える物。絵に出さない部位は「-」。 */
const seenIn = (phenotype: NoahPhenotype, slot: NoahSlot, shows: readonly NoahSlot[]): string => (shows.includes(slot) ? noahArtSeen(slot, phenotype.slots[slot].species) : '-');
/** 絵の上で 1 種だけに見える姿なら、その種（顔の種）。違えば null（合体した姿）。shows は、絵に出す部位。 */
export function noahArtPure(phenotype: NoahPhenotype, shows: readonly NoahSlot[] = NOAH_SLOTS): string | null {
  const first = phenotype.slots.head.species;
  return shows.every((slot) => noahArtSeen(slot, phenotype.slots[slot].species) === noahArtSeen(slot, first)) ? first : null;
}
/**
 * 姿の鍵。絵に出す部位ごとに見える物（種）と、体の色をくれた先祖の色あいから決まる。個体の名前は入れない（同じ姿は、同じ絵を使う）。
 * 描いた絵は、この名前で保存する（例: look-1a2b3c4d5e6f.webp）。
 */
export function noahLookKey(phenotype: NoahPhenotype, shows: readonly NoahSlot[] = NOAH_SLOTS): string {
  return `look-${noahSha256(JSON.stringify([NOAH_ART_VERSION, NOAH_SLOTS.map((slot) => seenIn(phenotype, slot, shows)), toneOf(phenotype, shows)])).slice(0, 12)}`;
}

export type NoahArtPicture =
  /** セットの絵をそのまま出す（1 種だけの姿）。 */
  | { kind: 'base'; species: string; tone: NoahTone }
  /** 画像モデルが描いた絵を出す。 */
  | { kind: 'made'; key: string }
  /** 絵がまだ無い。設計図（顔の動物の絵と、部位をくれた動物の小さな絵）を出す。 */
  | { kind: 'plan'; key: string; main: string; tone: NoahTone; others: { species: string; seats: number }[] };
/** この姿に、どの絵を出すか。made は、描いた絵があるかを答える関数。shows は、絵に出す部位。 */
export function noahArtPicture(phenotype: NoahPhenotype, made: (key: string) => boolean, shows: readonly NoahSlot[] = NOAH_SLOTS): NoahArtPicture {
  const pure = noahArtPure(phenotype, shows), tone = toneOf(phenotype, shows);
  if (pure) return { kind: 'base', species: pure, tone };
  const key = noahLookKey(phenotype, shows);
  if (made(key)) return { kind: 'made', key };
  const main = phenotype.slots.head.species;
  // 部位をくれた、ほかの動物。絵の上で見える部位（顔の動物と違って見える所）の数が多い順。見える部位が無い動物は、出さない。
  const seats = new Map<string, number>();
  for (const slot of shows) {
    const species = phenotype.slots[slot].species;
    if (species !== main && noahArtSeen(slot, species) !== noahArtSeen(slot, main)) seats.set(species, (seats.get(species) ?? 0) + 1);
  }
  const others = phenotype.species.filter((item) => seats.has(item.id)).map((item) => ({ species: item.id, seats: seats.get(item.id) as number }));
  return { kind: 'plan', key, main, tone, others };
}
/** 色あいを、セットの絵に重ねる時の CSS の filter（絵そのものは変えない。合体の絵は、画像モデルが色あいごと描く）。 */
export function noahArtToneFilter(tone: NoahTone): string {
  return { plain: '', deep: 'saturate(1.15) brightness(.82)', pale: 'saturate(.72) brightness(1.12)', odd: 'hue-rotate(150deg)', gold: 'sepia(.85) saturate(2.1) hue-rotate(-12deg) brightness(1.05)' }[tone];
}

// ---------------------------------------------------------------- 絵の注文書

const EAR = { round: 'round', point: 'pointed', long: 'long upright', flop: 'floppy', side: 'sideways', tuft: 'tufted', none: '' } as const;
const HORN = { none: '', horn: 'horns', antler: 'antlers', spiral: 'spiral horns', comb: 'comb', crest: 'head crest', knob: 'small horn knobs', nose: 'nose horn' } as const;
const EYE = { dot: 'small dot-like', round: 'round', big: 'big', slit: 'slit-pupil' } as const;
const COAT = { fur: 'fur', feather: 'feathers', scale: 'scales', wool: 'woolly fleece' } as const;
const LEG = { paw: 'paws', hoof: 'hooves', talon: 'talons', flipper: 'flippers', none: '' } as const;
const TAIL = { tuft: 'tufted', fluffy: 'fluffy', pom: 'short pom-pom', thin: 'thin', fish: 'fish', fan: 'fan-shaped', curl: 'curled', hair: 'long-haired', paddle: 'flat paddle', none: '' } as const;
const BACK = { none: '', wings: 'wings', fin: 'dorsal fin', shell: 'shell', mane: 'mane', hood: 'hood', neckmane: 'neck mane', spikes: 'back spikes', hump: 'hump' } as const;
const PATTERN = { plain: '', stripes: 'stripes', spots: 'spots', patches: 'patches', mask: 'face mask marking' } as const;
const BODY = { quad: 'four-legged', upright: 'upright', serpent: 'long snake-like', fish: 'fish-like' } as const;
const TONE_WORDS: Readonly<Record<NoahTone, string>> = { plain: 'the normal, natural body color (not the special color variant of IMAGE 1)', deep: 'a darker, deeper version of the body color', pale: 'a paler, lighter version of the body color', odd: 'an unusual alternate color variant of the body color', gold: 'a golden body color' };
const TONE_LABELS: Readonly<Record<NoahTone, string>> = { plain: 'ふつうの色', deep: 'こい色', pale: 'うすい色', odd: '色ちがい', gold: 'きん色' };

/** 1 つの部位を替える指示（英語）。kind は、その部位をくれる種。image は、その種の絵の番号。 */
function partLine(slot: NoahSlot, kind: NoahSpecies, image: number): string {
  const animal = `the ${noahSpeciesEnglish(kind.id)} (IMAGE ${image})`;
  const legs = [...new Set([LEG[kind.fore], LEG[kind.hind]].filter(Boolean))].join(' and ');
  const text: Record<NoahSlot, string> = {
    head: `head and face: use the head and face of ${animal}.`,
    ears: EAR[kind.ears] ? `ears: use the ${EAR[kind.ears]} ears of ${animal}.` : `ears: no visible outer ears, like ${animal}.`,
    horns: HORN[kind.horns] ? `horns: add the ${HORN[kind.horns]} of ${animal}.` : `horns: no horns, antlers or crest, like ${animal} (remove them if IMAGE 1 has any).`,
    eyes: `eyes: use the ${EYE[kind.eyes]} eyes of ${animal}.`,
    body: `body: use the ${BODY[kind.plan]} body shape and build of ${animal}.`,
    coat: `coat: give all visible parts of the body the ${COAT[kind.coat]} of ${animal}.`,
    legs: legs ? `legs: use the legs and feet of ${animal} (${legs}).` : `legs: no legs, like ${animal}.`,
    tail: TAIL[kind.tail] ? `tail: use the ${TAIL[kind.tail]} tail of ${animal}.` : `tail: no tail, like ${animal} (remove it if IMAGE 1 has one).`,
    back: BACK[kind.back] ? `back: add the ${BACK[kind.back]} of ${animal}.` : `back: nothing on the back, like ${animal} (remove wings, shell, fin or mane if IMAGE 1 has any).`,
    pattern: PATTERN[kind.pattern] ? `markings: use the ${PATTERN[kind.pattern]} of ${animal}.` : `markings: plain coat with no markings, like ${animal}.`,
    color1: `body color: use the main body color of ${animal}.`,
    color2: `belly and muzzle color: use the belly and muzzle color of ${animal}.`,
  };
  return text[slot];
}

export type NoahArtSource =
  /** セットの絵（その種の絵）。 */
  | { kind: 'base'; species: string }
  /** 先に描いた絵（姿の鍵）。 */
  | { kind: 'made'; key: string };
export type NoahArtOrder = {
  version: typeof NOAH_ART_VERSION;
  /** 姿の鍵。描いた絵は、この名前で保存する。 */
  key: string;
  /** この姿の個体（1 つ目に見つけた個体）と、種の名前、何代目か。 */
  ref: string; name: string; generation: number;
  /** IMAGE 1: 土台にする絵（これを元に、変わった部位だけを替える）。 */
  base: NoahArtSource; baseName: string;
  /** IMAGE 2 から後: 部位をくれる動物の絵（セットの絵）。 */
  references: { image: number; species: string; name: string; english: string; slots: NoahSlot[] }[];
  /** 土台の絵から替える部位（絵に出す部位のうち、見える物が変わる部位だけ）。 */
  change: NoahSlot[];
  /** 土台から変わったが、このセットでは絵に出さないので、絵では替えない部位。 */
  hidden: NoahSlot[];
  /** 体の色をくれた先祖の色あい。 */
  tone: NoahTone;
  /** 先に要る絵（土台の絵が、まだ描いていない合体の絵の時）。 */
  needs: string[];
  /** 人が読む説明（日本語）。 */
  summary: string;
  /** 画像モデルへの指示（英語）。絵の様子（style）は、セットの文を後ろに足す。 */
  prompt: string;
};

/**
 * 1 体の、絵の注文書。セットの絵をそのまま使える姿（1 種だけ）と、土台と同じ姿の時は null。
 * 土台は、姿を決めた時の土台（前の版 → 元にした親 → 単位を一番多くやる個体）。その絵を元に、種が変わった部位だけを替える。
 * shows は、絵に出す部位（セットごとに決める）。絵に出さない部位は、替えない。
 */
export function noahArtOrder(genome: NoahGenome, lookup: NoahGenomeLookup, shows: readonly NoahSlot[] = NOAH_SLOTS): NoahArtOrder | null {
  const phenotype = noahPhenotype(genome, lookup);
  if (noahArtPure(phenotype, shows)) return null;
  const key = noahLookKey(phenotype, shows), tone = toneOf(phenotype, shows);
  const main = phenotype.main ? lookup(phenotype.main) : undefined;
  const mainLook = main ? noahPhenotype(main, lookup) : null;
  // 土台の姿: 土台の個体の姿。土台が自分の生まれつきの姿の時は、自分の種だけの姿。
  const own = noahInnate(genome).species;
  const before = (slot: NoahSlot) => (mainLook ? mainLook.slots[slot].species : own);
  const pure = mainLook ? noahArtPure(mainLook, shows) : own;
  const base: NoahArtSource = pure ? { kind: 'base', species: pure } : { kind: 'made', key: noahLookKey(mainLook as NoahPhenotype, shows) };
  if (base.kind === 'made' && base.key === key) return null;
  // 替える部位は、絵に出す部位のうち、見える物が変わった部位だけ（「しっぽ無し」から「しっぽ無し」は、替えない）。
  const differs = (slot: NoahSlot) => noahArtSeen(slot, phenotype.slots[slot].species) !== noahArtSeen(slot, before(slot));
  const change = shows.filter(differs);
  const hidden = NOAH_SLOTS.filter((slot) => !shows.includes(slot) && differs(slot));
  const references: NoahArtOrder['references'] = [];
  for (const slot of change) {
    const species = phenotype.slots[slot].species;
    let entry = references.find((item) => item.species === species);
    if (!entry) { entry = { image: references.length + 2, species, name: noahCreatureSpecies(species).name, english: noahSpeciesEnglish(species), slots: [] }; references.push(entry); }
    entry.slots.push(slot);
  }
  const imageOf = (species: string) => (references.find((item) => item.species === species) as NoahArtOrder['references'][number]).image;
  const baseName = mainLook ? mainLook.name : noahCreatureSpecies(own).name;
  // 土台の絵の色あい。セットの絵は、ふつうの色。先に描いた絵は、土台の個体の色あい。
  const toneBefore: NoahTone = base.kind === 'made' && mainLook ? toneOf(mainLook, shows) : 'plain';
  const recolor = tone !== 'plain' || toneBefore !== 'plain';
  const lines = change.map((slot) => `- ${partLine(slot, noahCreatureSpecies(phenotype.slots[slot].species), imageOf(phenotype.slots[slot].species))}`);
  const prompt = [
    'Edit IMAGE 1. Keep the same character, art style, lighting, framing, pose, clothing and background as IMAGE 1.',
    references.length ? `Reference animals: ${references.map((item) => `IMAGE ${item.image} is a ${item.english}`).join('; ')}. Use them only for the parts listed below, redrawn in the style of IMAGE 1.` : '',
    change.length ? 'Change only these parts. Everything not listed must stay exactly as in IMAGE 1:' : 'Do not change any body part.',
    ...lines,
    recolor ? `Coloring: give the creature ${TONE_WORDS[tone]}.` : '',
    'Blend the new parts naturally into the same body. The result is one single creature, not a collage. If a part is hidden by clothing in IMAGE 1, show it only where it would naturally be visible.',
    'No text, no letters, no watermark, no logo, no extra characters. Do not imitate any existing character or brand mascot.',
  ].filter(Boolean).join('\n');
  const summary = [
    `土台の絵: ${baseName}${base.kind === 'made' ? '（合体の絵）' : '（セットの絵）'}。`,
    change.length ? `替える所: ${change.map((slot) => `${NOAH_SLOT_LABELS[slot]} → ${noahCreatureSpecies(phenotype.slots[slot].species).name}`).join('、')}。ほかは変えない。` : '替える部位は無い。',
    recolor ? `体の色は、${TONE_LABELS[tone]}。` : '',
    hidden.length ? `このセットでは絵に出さない所（${hidden.map((slot) => NOAH_SLOT_LABELS[slot]).join('・')}）は、替えない。` : '',
  ].filter(Boolean).join('');
  return {
    version: NOAH_ART_VERSION, key, ref: genome.ref, name: phenotype.name, generation: phenotype.generation,
    base, baseName, references, change, hidden, tone, needs: base.kind === 'made' ? [base.key] : [], summary, prompt,
  };
}

/**
 * まとめて注文書を作る。made にある絵と、同じ姿の 2 つ目は、作らない。土台の絵が先に来る順に並べる。
 * 土台の個体が渡した並びに無くても、記録からたどって、先に要る注文を足す。
 */
export function noahArtOrders(
  genomes: readonly NoahGenome[], lookup: NoahGenomeLookup, made: (key: string) => boolean = () => false, shows: readonly NoahSlot[] = NOAH_SLOTS,
): NoahArtOrder[] {
  const orders = new Map<string, NoahArtOrder>();
  // 代は、土台へたどるたびに必ず小さくなるので、止まる。念のため深さも見る。
  const add = (genome: NoahGenome, depth: number): void => {
    if (depth > 200) return;
    const phenotype = noahPhenotype(genome, lookup);
    if (noahArtPure(phenotype, shows)) return;
    const main = phenotype.main ? lookup(phenotype.main) : undefined;
    const order = noahArtOrder(genome, lookup, shows);
    // 注文が無い合体の姿は、土台と同じ絵を使う。その絵は、土台の注文で作る。
    if (!order) { if (main) add(main, depth + 1); return; }
    if (made(order.key) || orders.has(order.key)) return;
    // 土台の絵が要る時は、土台の注文を先に入れる。
    if (order.needs.length && main) add(main, depth + 1);
    orders.set(order.key, order);
  };
  const sorted = [...genomes].sort((a, b) => noahGeneration(a, lookup) - noahGeneration(b, lookup) || (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0));
  for (const genome of sorted) add(genome, 0);
  return [...orders.values()];
}

export type NoahArtOrderImage = {
  image: number;
  /** 渡す絵。セットに、その種の絵が無い時は、科の代表の絵。 */
  source: NoahArtSource;
  /** 注文が指している種（セットの絵の時）。source の種と違う時は、科の代表の絵で代えている。 */
  wanted: string | null;
  /** 渡せる絵が無い（その種の絵も、科の代表の絵も、セットに無い）。 */
  missing: boolean;
};
/** 注文書どおりに絵を作る時に渡す絵の並び（IMAGE 1, IMAGE 2, …）。セットに無い種は、科の代表の絵に替える。 */
export function noahArtOrderImages(order: NoahArtOrder, has: (species: string) => boolean): NoahArtOrderImage[] {
  const pick = (image: number, species: string): NoahArtOrderImage => {
    const found = noahArtBaseSpecies(species, has);
    return { image, source: { kind: 'base', species: found ?? species }, wanted: species, missing: !found };
  };
  const first: NoahArtOrderImage = order.base.kind === 'base' ? pick(1, order.base.species) : { image: 1, source: order.base, wanted: null, missing: false };
  return [first, ...order.references.map((item) => pick(item.image, item.species))];
}
