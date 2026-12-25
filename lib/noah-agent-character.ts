/**
 * Noah の Agent のキャラクター（本人の指示 2026-12-04）。
 *
 * 本人の言葉: 「エージェント一つ一つをキャラクターに見立てて」「キャラクター自体は…ユーザーが設定するっていうよりかは、こっちが…ランダムに属性与えてやってほしい」
 * 「色で分ける…お金に関するエージェントは黄色っぽい感じ」「全部が全部人間じゃなくてよくて…ロボットとかでも…ブルがスーツ着とうみたいな…
 * 擬人化できてれば無機物とか、その動物でもいい。なんかニュアンスとして伝わるもの」。
 *
 * ここは、Agent の id・名前・説明から、キャラクターの属性を決める式と、動画を作るモデルへ渡す英語の文を作る式だけ（通信も保存もしない）。
 * 「ランダム」は、Agent の id から決まる数で選ぶ（乱数は使わない）。同じ Agent は、どの画面でも、作り直しても、同じキャラクターになる。
 * 属性は 6 つ: 色・かたち・持ち物・目印・体つき・しぐさ。色は分野で決まる（お金・税は黄色）。服は分野ごとに 1 つで、色は分野の色。
 * 文には、Agent の名前も説明も入れない。入れるのは、下の表の言葉だけ。提供者が書いた文や、他社のキャラクターの名前が、絵を作る文に混ざらないようにするため。
 * 絵と名前は Noah 独自の物にする。他社のキャラクター・ロゴ・作品の名前は、表に入れない。
 *
 * 相棒（lib/noah-companion.ts のトラ・ムギ・ソラ）とは別の物。相棒と同じ動物（虎・うさぎ・ふくろう）は、Agent のキャラクターに使わない。
 */
import { noahPinHash, noahPinTopic, type NoahPinTopic } from './noah-pins.ts';

export const NOAH_AGENT_CHARACTER_SCHEMA = 'noah-agent-character/1';

/** かたちの種類。人・ロボット・動物・物（擬人化した無機物）。 */
export const NOAH_CHARACTER_KINDS = ['human', 'robot', 'animal', 'object'] as const;
export type NoahCharacterKind = (typeof NOAH_CHARACTER_KINDS)[number];

export type NoahCharacterColor = { id: string; ja: string; en: string; hex: string };
export type NoahCharacterMotif = { id: string; kind: NoahCharacterKind; ja: string; en: string };
export type NoahCharacterTrait = { id: string; ja: string; en: string };

/**
 * 分野の色。お金・税は黄色（本人の指示）。ほかの色は Claude が決めた（変える時は本人に聞く）。
 * 明るい原色を使い、紫・赤紫・茶色・芥子色は使わない（design/references/README.md の「ポップな色」。本人の指示 2026-11-25「ちょっと全体的に紫っぽいから…もっとポップに」）。
 * 色だけで分野を伝えないように、画面で色を言う時は、分野の名前も一緒に出す。
 */
export const NOAH_CHARACTER_COLORS: Readonly<Record<NoahPinTopic, NoahCharacterColor>> = {
  money: { id: 'yellow', ja: '黄色', en: 'bright yellow', hex: '#F6C400' },
  work: { id: 'orange', ja: 'オレンジ', en: 'bright orange', hex: '#F28C28' },
  dev: { id: 'blue', ja: '青', en: 'bright blue', hex: '#1E63D6' },
  research: { id: 'turquoise', ja: '青緑', en: 'turquoise', hex: '#17B3A8' },
  learn: { id: 'lime', ja: '黄緑', en: 'lime green', hex: '#8DC63F' },
  life: { id: 'red', ja: '赤', en: 'bright red', hex: '#E5372D' },
  data: { id: 'green', ja: '緑', en: 'bright green', hex: '#2FA84F' },
  media: { id: 'pink', ja: 'ピンク', en: 'pink', hex: '#F27BA5' },
  words: { id: 'white', ja: '白', en: 'white', hex: '#FFFFFF' },
  assist: { id: 'sky-blue', ja: '空色', en: 'sky blue', hex: '#2BB3F0' },
  other: { id: 'gray', ja: 'グレー', en: 'light gray', hex: '#9AA3AE' },
};

/** 分野ごとの服（人と動物が着る。色は分野の色）。 */
const OUTFITS: Readonly<Record<NoahPinTopic, NoahCharacterTrait>> = {
  money: { id: 'suit', ja: 'スーツ', en: 'business suit and tie' },
  work: { id: 'blazer', ja: 'ジャケット', en: 'blazer' },
  dev: { id: 'hoodie', ja: 'パーカー', en: 'hoodie' },
  research: { id: 'vest', ja: '探検ベスト', en: 'explorer vest' },
  learn: { id: 'cardigan', ja: 'カーディガン', en: 'cardigan' },
  life: { id: 'apron', ja: 'エプロン', en: 'apron' },
  data: { id: 'waistcoat', ja: 'ベスト', en: 'waistcoat' },
  media: { id: 'smock', ja: 'スモック', en: 'painter smock' },
  words: { id: 'sweater', ja: 'セーター', en: 'turtleneck sweater' },
  assist: { id: 'tailcoat', ja: '燕尾服', en: 'butler tailcoat' },
  other: { id: 'jacket', ja: '上着', en: 'jacket' },
};

const motif = (id: string, kind: NoahCharacterKind, ja: string, en: string): NoahCharacterMotif => ({ id, kind, ja, en });

/**
 * 分野ごとのかたち（6 つずつ。人 1・ロボット 1・動物 2・物 2）。分野の仕事が伝わる物を選んだ。
 * 例: お金・税の「スーツの牛」は、本人の例「ウォール街の牛…ブルがスーツ着とうみたいな」。
 * 足す時は、ここへ 1 行足す。他社のキャラクターを思わせる物（下の NOAH_CHARACTER_RESERVED）は足さない。
 */
export const NOAH_CHARACTER_MOTIFS: Readonly<Record<NoahPinTopic, readonly NoahCharacterMotif[]>> = {
  money: [
    motif('bull', 'animal', '牛', 'bull'),
    motif('accountant', 'human', '会計係', 'cheerful accountant'),
    motif('vault-robot', 'robot', '金庫ロボット', 'small round robot with a safe dial on its chest'),
    motif('squirrel', 'animal', 'リス', 'squirrel'),
    motif('piggy-bank', 'object', '貯金箱', 'piggy bank with arms and legs'),
    motif('calculator', 'object', '電卓', 'pocket calculator with a face, arms and legs'),
  ],
  work: [
    motif('bee', 'animal', 'ミツバチ', 'honey bee'),
    motif('office-worker', 'human', '会社員', 'friendly office worker'),
    motif('assistant-robot', 'robot', '秘書ロボット', 'slim helper robot with a screen face'),
    motif('sheepdog', 'animal', '牧羊犬', 'sheepdog'),
    motif('briefcase', 'object', 'かばん', 'briefcase with a face, arms and legs'),
    motif('megaphone', 'object', 'メガホン', 'megaphone with a face, arms and legs'),
  ],
  dev: [
    motif('builder-robot', 'robot', '工作ロボット', 'small boxy robot with a wrench for one hand'),
    motif('engineer', 'human', 'エンジニア', 'young engineer with headphones around the neck'),
    motif('beaver', 'animal', 'ビーバー', 'beaver'),
    motif('raccoon', 'animal', 'アライグマ', 'raccoon'),
    motif('gear', 'object', '歯車', 'gear wheel with a face, arms and legs'),
    motif('monitor', 'object', 'モニター', 'small computer monitor with a face on its screen, arms and legs'),
  ],
  research: [
    motif('detective', 'human', '探偵', 'curious detective'),
    motif('scope-robot', 'robot', '望遠鏡ロボット', 'small robot with a telescope lens for an eye'),
    motif('meerkat', 'animal', 'ミーアキャット', 'meerkat'),
    motif('otter', 'animal', 'カワウソ', 'otter'),
    motif('magnifier', 'object', '虫めがね', 'magnifying glass with a face, arms and legs'),
    motif('book', 'object', '本', 'thick book with a face, arms and legs'),
  ],
  learn: [
    motif('teacher', 'human', '先生', 'kind teacher'),
    motif('tutor-robot', 'robot', '家庭教師ロボット', 'small round robot with a chalkboard on its chest'),
    motif('parrot', 'animal', 'オウム', 'parrot'),
    motif('turtle', 'animal', 'カメ', 'turtle'),
    motif('pencil', 'object', 'えんぴつ', 'pencil with a face, arms and legs'),
    motif('sprout', 'object', '芽', 'seedling sprout in a small pot with a face, arms and legs'),
  ],
  life: [
    motif('chef', 'human', '料理人', 'cheerful home cook'),
    motif('home-robot', 'robot', 'お手伝いロボット', 'round household helper robot'),
    motif('dog', 'animal', '犬', 'small friendly dog'),
    motif('cat', 'animal', '猫', 'house cat'),
    motif('kettle', 'object', 'やかん', 'tea kettle with a face, arms and legs'),
    motif('house', 'object', '家', 'tiny house with a face, arms and legs'),
  ],
  data: [
    motif('analyst', 'human', '分析係', 'tidy data analyst'),
    motif('chart-robot', 'robot', 'グラフロボット', 'small robot with a bar chart on its screen face'),
    motif('hamster', 'animal', 'ハムスター', 'hamster'),
    motif('magpie', 'animal', 'カササギ', 'magpie bird'),
    motif('cabinet', 'object', '書類棚', 'small filing cabinet with a face, arms and legs'),
    motif('gauge', 'object', 'メーター', 'round gauge meter with a face, arms and legs'),
  ],
  media: [
    motif('artist', 'human', '絵かき', 'cheerful artist with a beret'),
    motif('camera-robot', 'robot', 'カメラロボット', 'small robot with a camera lens for an eye'),
    motif('flamingo', 'animal', 'フラミンゴ', 'flamingo'),
    motif('chameleon', 'animal', 'カメレオン', 'chameleon'),
    motif('camera', 'object', 'カメラ', 'vintage camera with a face, arms and legs'),
    motif('clapperboard', 'object', 'カチンコ', 'film clapperboard with a face, arms and legs'),
  ],
  words: [
    motif('writer', 'human', '物書き', 'thoughtful writer'),
    motif('scribe-robot', 'robot', '書記ロボット', 'small robot with typewriter keys on its chest'),
    motif('goose', 'animal', 'ガチョウ', 'goose'),
    motif('dove', 'animal', 'ハト', 'dove'),
    motif('speech-bubble', 'object', 'ふきだし', 'speech bubble with a face, arms and legs'),
    motif('typewriter', 'object', 'タイプライター', 'typewriter with a face, arms and legs'),
  ],
  assist: [
    motif('butler', 'human', '執事', 'friendly butler'),
    motif('pointer-robot', 'robot', '操作ロボット', 'small robot with a pointing hand cursor on its antenna'),
    motif('retriever', 'animal', 'レトリバー', 'golden retriever'),
    motif('monkey', 'animal', 'サル', 'capuchin monkey'),
    motif('smartphone', 'object', 'スマホ', 'smartphone with a face, arms and legs'),
    motif('remote-control', 'object', 'リモコン', 'remote control with a face, arms and legs'),
  ],
  other: [
    motif('helper', 'human', '案内係', 'friendly helper'),
    motif('boxy-robot', 'robot', 'ロボット', 'classic boxy robot with an antenna'),
    motif('koala', 'animal', 'コアラ', 'koala'),
    motif('seal', 'animal', 'アザラシ', 'seal'),
    motif('toolbox', 'object', '道具箱', 'toolbox with a face, arms and legs'),
    motif('cloud', 'object', '雲', 'small cloud with a face, arms and legs'),
  ],
};

const trait = (id: string, ja: string, en: string): NoahCharacterTrait => ({ id, ja, en });

/** 分野ごとの持ち物（4 つずつ）。日本語は、人に見せる言い方（「金貨を持っている」）。かたちと同じ物は選ばない（例: かばんのキャラクターに、かばんは持たせない）。 */
export const NOAH_CHARACTER_PROPS: Readonly<Record<NoahPinTopic, readonly NoahCharacterTrait[]>> = {
  money: [trait('coin', '金貨を持っている', 'holding a gold coin'), trait('calculator', '電卓を持っている', 'holding a pocket calculator'),
    trait('ledger', '帳簿を抱えている', 'carrying a ledger book'), trait('receipt', '長いレシートを持っている', 'holding a long paper receipt')],
  work: [trait('clipboard', 'クリップボードを持っている', 'holding a clipboard'), trait('briefcase', 'かばんを提げている', 'carrying a briefcase'),
    trait('megaphone', 'メガホンを持っている', 'holding a megaphone'), trait('calendar', '卓上カレンダーを持っている', 'holding a desk calendar')],
  dev: [trait('wrench', 'スパナを持っている', 'holding a wrench'), trait('laptop', 'ノートパソコンを抱えている', 'carrying a small laptop'),
    trait('screwdriver', 'ドライバーを持っている', 'holding a screwdriver'), trait('blueprint', '丸めた設計図を持っている', 'holding a rolled-up blueprint')],
  research: [trait('magnifier', '虫めがねを持っている', 'holding a magnifying glass'), trait('map', '地図を持っている', 'holding a folded map'),
    trait('book', '厚い本を抱えている', 'carrying a thick book'), trait('telescope', '望遠鏡を持っている', 'holding a small telescope')],
  learn: [trait('pencil', '大きなえんぴつを持っている', 'holding a big pencil'), trait('book', '教科書を抱えている', 'carrying a school book'),
    trait('cards', '単語カードを持っている', 'holding a ring of flash cards'), trait('cap', '角帽をかぶっている', 'wearing a graduation cap')],
  life: [trait('teacup', 'お茶を持っている', 'holding a cup of tea'), trait('basket', '買い物かごを提げている', 'carrying a shopping basket'),
    trait('umbrella', '傘を持っている', 'holding an umbrella'), trait('spoon', '木のスプーンを持っている', 'holding a wooden spoon')],
  data: [trait('chart', 'グラフを持っている', 'holding a bar chart'), trait('folders', '書類の束を抱えている', 'carrying a stack of folders'),
    trait('ruler', '定規を持っている', 'holding a ruler'), trait('abacus', 'そろばんを持っている', 'holding an abacus')],
  media: [trait('paintbrush', '絵筆を持っている', 'holding a paintbrush'), trait('camera', 'カメラを持っている', 'holding a camera'),
    trait('clapperboard', 'カチンコを持っている', 'holding a film clapperboard'), trait('headphones', 'ヘッドホンを着けている', 'wearing headphones')],
  words: [trait('quill', '羽ペンを持っている', 'holding a quill pen'), trait('letter', '手紙を持っている', 'holding an envelope'),
    trait('notebook', 'ノートを持っている', 'holding a notebook'), trait('dictionary', '辞書を抱えている', 'carrying a dictionary')],
  assist: [trait('smartphone', 'スマホを持っている', 'holding a smartphone'), trait('remote', 'リモコンを持っている', 'holding a remote control'),
    trait('checklist', 'やることの紙を持っている', 'holding a to-do checklist'), trait('tablet', 'タブレットを抱えている', 'carrying a tablet')],
  other: [trait('flag', '小旗を振っている', 'waving a small flag'), trait('lantern', 'ランタンを持っている', 'holding a lantern'),
    trait('backpack', 'リュックを背負っている', 'wearing a small backpack'), trait('key', '大きな鍵を持っている', 'holding a big key')],
};

/** 目印（どの分野でも同じ 6 つ）。 */
export const NOAH_CHARACTER_MARKS: readonly NoahCharacterTrait[] = [
  trait('glasses', '丸めがね', 'round glasses'), trait('badge', '星のバッジ', 'a star-shaped badge'),
  trait('cheeks', '赤いほっぺ', 'rosy cheeks'), trait('watch', '腕時計', 'a wristwatch'),
  trait('flower', '花の飾り', 'a small flower pin'), trait('bell', '小さな鈴', 'a tiny bell'),
];

/** 体つき（3 つ）。 */
export const NOAH_CHARACTER_BUILDS: readonly NoahCharacterTrait[] = [
  trait('round', '小さくて丸い', 'small and round'), trait('slim', '背が高くて細い', 'tall and slim'), trait('sturdy', 'がっしり', 'short and sturdy'),
];

/** しぐさ（6 つ）。短い繰り返しの動画で、つなぎ目が目立たない、小さな動きだけ。 */
export const NOAH_CHARACTER_GESTURES: readonly NoahCharacterTrait[] = [
  trait('wave', '手を振る', 'waving hello'), trait('nod', 'うなずく', 'nodding happily'),
  trait('bounce', '小さくはずむ', 'bouncing gently on the spot'), trait('look', 'あたりを見回す', 'looking around curiously'),
  trait('thumbs', '親指を立てる', 'giving a thumbs up'), trait('tap', '足でリズムを取る', 'tapping one foot to a rhythm'),
];

/**
 * Agent のキャラクターに使わない動物と物。
 * tiger・rabbit・owl: Noah の相棒（トラ・ムギ・ソラ）と同じ動物。相棒と見分けが付かなくなるので使わない。
 * ほかは、色や服と合わさると、広く知られた他社のキャラクター・マスコット・ロゴを思わせやすい物。似た絵が出るのを、表の段階で避ける。
 */
export const NOAH_CHARACTER_RESERVED = [
  'tiger', 'rabbit', 'owl',
  'mouse', 'hedgehog', 'penguin', 'octopus', 'fox', 'whale', 'elephant', 'gopher', 'crab', 'snake', 'frog', 'bear', 'duck', 'dinosaur', 'llama', 'plumber',
] as const;

export type NoahAgentCharacter = {
  schema: typeof NOAH_AGENT_CHARACTER_SCHEMA;
  /** 分野（色を決める）。 */
  topic: NoahPinTopic;
  color: NoahCharacterColor;
  motif: NoahCharacterMotif;
  outfit: NoahCharacterTrait;
  prop: NoahCharacterTrait;
  mark: NoahCharacterTrait;
  build: NoahCharacterTrait;
  gesture: NoahCharacterTrait;
  /** 属性の並びを 1 つの字にした物（同じ属性なら同じ字）。記録の照合に使う。 */
  signature: string;
};

export type NoahAgentCharacterInput = { id: string; name: string; summary?: string; topic?: NoahPinTopic };

const identity = (value: string) => value.normalize('NFKC').trim().toLowerCase();

/**
 * 属性ごとに、Agent の id から決まった数を出す。属性の名前を混ぜて、属性どうしが同じ数にならないようにする。
 * noahPinHash（FNV-1a）は、下の桁が入力の下の桁だけで決まる。そのまま割ると、属性どうしが同じ向きに偏るので、最後に全部の桁を混ぜる（MurmurHash3 の仕上げの式）。
 */
function slot(key: string, locus: string, size: number): number {
  let hash = noahPinHash(`${NOAH_AGENT_CHARACTER_SCHEMA}|${locus}|${key}`);
  hash ^= hash >>> 16; hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13; hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) % size;
}

function build(topic: NoahPinTopic, picked: { motif: NoahCharacterMotif; prop: NoahCharacterTrait; mark: NoahCharacterTrait; build: NoahCharacterTrait; gesture: NoahCharacterTrait }): NoahAgentCharacter {
  const color = NOAH_CHARACTER_COLORS[topic];
  const signature = [topic, color.id, picked.motif.id, picked.prop.id, picked.mark.id, picked.build.id, picked.gesture.id].join('.');
  return { schema: NOAH_AGENT_CHARACTER_SCHEMA, topic, color, outfit: OUTFITS[topic], ...picked, signature };
}

/** かたちと同じ物を持たせない。重なる時は、表の次の持ち物にする。 */
function propFor(topic: NoahPinTopic, motifId: string, start: number): NoahCharacterTrait {
  const props = NOAH_CHARACTER_PROPS[topic];
  for (let step = 0; step < props.length; step++) {
    const candidate = props[(start + step) % props.length];
    if (candidate.id !== motifId && !motifId.startsWith(candidate.id) && !candidate.id.startsWith(motifId)) return candidate;
  }
  return props[start % props.length];
}

/**
 * Agent のキャラクターを決める。分野は、渡された topic か、名前と説明から noahPinTopic が決めた物（カードの分野と同じ決まり）。
 * id が空の時は、名前で決める（登録の前の下書き）。
 */
export function noahAgentCharacter(input: NoahAgentCharacterInput): NoahAgentCharacter {
  const topic = input.topic ?? noahPinTopic(input.name, input.summary ?? '');
  const key = identity(input.id) || identity(input.name);
  const motifs = NOAH_CHARACTER_MOTIFS[topic];
  const picked = motifs[slot(key, 'motif', motifs.length)];
  return build(topic, {
    motif: picked,
    prop: propFor(topic, picked.id, slot(key, 'prop', NOAH_CHARACTER_PROPS[topic].length)),
    mark: NOAH_CHARACTER_MARKS[slot(key, 'mark', NOAH_CHARACTER_MARKS.length)],
    build: NOAH_CHARACTER_BUILDS[slot(key, 'build', NOAH_CHARACTER_BUILDS.length)],
    gesture: NOAH_CHARACTER_GESTURES[slot(key, 'gesture', NOAH_CHARACTER_GESTURES.length)],
  });
}

/** 8 体に 1 体は、親のかたちを受け継がず、自分のかたちのままにする（新しいかたちが生まれる。数は Claude が決めた）。 */
export const NOAH_CHARACTER_OWN_MOTIF_EVERY = 8;

/**
 * 組み合わせて作った Agent（子）のキャラクター。親のキャラクターから、目に見える属性を受け継ぐ（本人の指示 2026-12-03「親二人から…二代目がいろいろ種類が生まれる」）。
 * 決まり（Claude が決めた。変える時は本人に聞く）:
 * - 色と服は、子の自分の分野で決まる（子の仕事の色）。
 * - かたちと目印は、1 番目の親から。持ち物と体つきは、2 番目の親から（親が 1 体の時は、子の自分の物）。しぐさは、子の自分の物。
 * - 8 体に 1 体は、かたちを受け継がない（子の id で決まる）。
 * 親が無い時は、noahAgentCharacter と同じ結果になる。親の並びは、組み合わせの工程の順。同じ親と同じ子なら、いつも同じ結果。
 */
export function inheritNoahAgentCharacter(child: NoahAgentCharacterInput, parents: readonly NoahAgentCharacter[]): NoahAgentCharacter {
  const own = noahAgentCharacter(child);
  const [first, second] = parents;
  if (!first) return own;
  const key = identity(child.id) || identity(child.name);
  const keepOwn = slot(key, 'inherit', NOAH_CHARACTER_OWN_MOTIF_EVERY) === 0;
  const inherited = keepOwn ? own.motif : first.motif;
  const carried = second?.prop ?? own.prop;
  const clash = carried.id === inherited.id || inherited.id.startsWith(carried.id) || carried.id.startsWith(inherited.id);
  return build(own.topic, {
    motif: inherited,
    prop: clash ? propFor(own.topic, inherited.id, slot(key, 'prop', NOAH_CHARACTER_PROPS[own.topic].length)) : carried,
    mark: first.mark,
    build: second?.build ?? own.build,
    gesture: own.gesture,
  });
}

/** 絵の作りの版。下の「絵の作り」の文を変えたら、数を 1 つ上げる（前の版で作った動画と見分けるため）。 */
export const NOAH_CHARACTER_STYLE_VERSION = 1;

/**
 * 絵の作り（全部の Agent で同じ文。並べた時に、同じ世界のキャラクターに見えるようにする）。
 * 1 体が画面の真ん中に全身で立ち、背景は分野の色の薄い無地。カードの小さな絵でも、色とかたちが一目で分かるようにするため。
 * この文は、本物のモデルではまだ確かめていない（2026-12-04）。Mac で最初の数本を見てから直す。
 */
const STYLE = '3D animated film style, friendly mascot, simple rounded shapes, big expressive eyes, smooth matte materials, '
  + 'full body, standing in the center of the frame, soft studio lighting, soft shadow on the floor, static camera, gentle looping idle motion';

/** 背景（分野の色の薄い無地）。白とグレーのキャラクターは、背景に溶けないように、灰色と白の無地にする。 */
const BACKDROP: Readonly<Record<string, string>> = {
  yellow: 'plain pastel yellow', orange: 'plain pastel orange', blue: 'plain pastel blue', turquoise: 'plain pastel turquoise', lime: 'plain pastel lime green',
  red: 'plain pastel red', green: 'plain pastel green', pink: 'plain pastel pink', 'sky-blue': 'plain pastel sky blue', white: 'plain light gray', gray: 'plain white',
};
const article = (phrase: string) => (/^[aeiou]/iu.test(phrase) ? 'an' : 'a');

/**
 * 動画を作るモデルへ渡す英語の文。入れるのは、表の言葉と、絵の作りの文だけ（Agent の名前・説明・提供者の文は入れない）。
 * 人と動物は、分野の色の服を着る。ロボットと物は、体を分野の色に塗る。
 */
export function noahAgentCharacterPrompt(character: NoahAgentCharacter): string {
  const { color, motif: shape, outfit, prop, mark, build: body, gesture } = character;
  const dressed = shape.kind === 'human' || shape.kind === 'animal';
  const subject = `A cute character: ${article(shape.en)} ${shape.en}, ${body.en}, ${dressed ? `wearing ${article(color.en)} ${color.en} ${outfit.en}` : `painted ${color.en}`}, with ${mark.en}, ${prop.en}`;
  return `${subject}. The character is ${gesture.en}. ${STYLE}, ${BACKDROP[color.id]} studio background.`;
}

/** 人に見せる日本語の 1 行（例: 「黄色のスーツを着た牛。金貨を持っている。しぐさは、手を振る」）。画面の読み上げと、審査の一覧に使う。 */
export function noahAgentCharacterLabel(character: NoahAgentCharacter): string {
  const { color, motif: shape, outfit, prop, gesture } = character;
  const dressed = shape.kind === 'human' || shape.kind === 'animal';
  return `${color.ja}の${dressed ? `${outfit.ja}を着た` : ''}${shape.ja}。${prop.ja}。しぐさは、${gesture.ja}`;
}

// ---- 姿（頭の形・目・持ち物） ----
// 小さな線の絵で見分けるための 3 つ。上の属性から決める。姿を線の絵で描く画面は、どれもここから読み、自分の表を持たない（R-noah-character-09）。

export const NOAH_AGENT_LOOK_HEADS = ['round', 'slim', 'sturdy'] as const;
export const NOAH_AGENT_LOOK_EYES = ['open', 'smile', 'wide', 'side', 'wink', 'calm'] as const;
export const NOAH_AGENT_LOOK_ITEMS = ['coin', 'device', 'book', 'paper', 'board', 'bag', 'cone', 'wrench', 'stick', 'lens', 'cap', 'cup', 'umbrella', 'flag', 'key'] as const;
export type NoahAgentLookHead = (typeof NOAH_AGENT_LOOK_HEADS)[number];
export type NoahAgentLookEyes = (typeof NOAH_AGENT_LOOK_EYES)[number];
export type NoahAgentLookItem = (typeof NOAH_AGENT_LOOK_ITEMS)[number];
export type NoahAgentLook = { base: NoahCharacterKind; hex: string; head: NoahAgentLookHead; eyes: NoahAgentLookEyes; item?: NoahAgentLookItem };

/** 目は、しぐさの属性から選ぶ。 */
const LOOK_EYES: Readonly<Record<string, NoahAgentLookEyes>> = { wave: 'open', nod: 'smile', bounce: 'wide', look: 'side', thumbs: 'wink', tap: 'calm' };
/** 持ち物の属性を、線の絵 15 個に寄せる。同じ分野の 4 つは、必ず違う絵になる。 */
const LOOK_ITEMS: Readonly<Record<string, NoahAgentLookItem>> = {
  coin: 'coin', calculator: 'device', ledger: 'book', receipt: 'paper', clipboard: 'board', briefcase: 'bag', megaphone: 'cone', calendar: 'paper',
  wrench: 'wrench', laptop: 'device', screwdriver: 'stick', blueprint: 'paper', magnifier: 'lens', map: 'paper', book: 'book', telescope: 'stick',
  pencil: 'stick', cards: 'paper', cap: 'cap', teacup: 'cup', basket: 'bag', umbrella: 'umbrella', spoon: 'stick',
  chart: 'board', folders: 'book', ruler: 'stick', abacus: 'device', paintbrush: 'stick', camera: 'device', clapperboard: 'board', headphones: 'cap',
  quill: 'stick', letter: 'paper', notebook: 'board', dictionary: 'book', smartphone: 'device', remote: 'stick', checklist: 'paper', tablet: 'board',
  flag: 'flag', lantern: 'cup', backpack: 'bag', key: 'key',
};

/** 決まったキャラクター（親から受け継いだ物も）から、姿を決める。頭の形は、体つきの属性から選ぶ。 */
export function noahAgentCharacterLook(character: NoahAgentCharacter): NoahAgentLook {
  const item = LOOK_ITEMS[character.prop.id];
  return {
    base: character.motif.kind, hex: character.color.hex,
    head: NOAH_AGENT_LOOK_HEADS.find((head) => head === character.build.id) ?? 'round',
    eyes: LOOK_EYES[character.gesture.id] ?? 'open',
    ...(item ? { item } : {}),
  };
}

/** Agent の id と名前から、姿を決める。同じ Agent なら、いつも同じ。 */
export const noahAgentLook = (input: NoahAgentCharacterInput): NoahAgentLook => noahAgentCharacterLook(noahAgentCharacter(input));
