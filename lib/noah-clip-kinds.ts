/**
 * 保存した投稿の種類分けと、種類に合う形（料理の買う物と作る順・場所の回る順）。
 * 決まった言葉の一覧だけを使う。モデルを呼ばず、外へも送らない。
 * 題と本人の文（無い時だけ、画面の写真から読んだ文）に出た事だけを返し、出ていない中身は作らない。
 */
export const NOAH_CLIP_LATER = 'あとで見る';
export type NoahClipKindName = '運動' | '料理' | '場所' | '学ぶ' | typeof NOAH_CLIP_LATER;
export type NoahClipText = { title: string; note?: string; imageText?: string };

/** 強い言葉は 2、弱い言葉は 1。2 に届いた種類が 1 つだけの時に分ける（数は候補）。 */
const ENOUGH = 2;
const KINDS: readonly { kind: '運動' | '料理' | '場所'; strong: RegExp; weak: RegExp }[] = [
  {
    kind: '運動',
    strong: /筋トレ|ストレッチ(?!パンツ|素材|デニム|ジーンズ|フィルム)|ヨガ|腹筋(?!崩壊)|スクワット|腕立て|プランク(?!トン)|ピラティス|有酸素|ワークアウト|体幹|ダンベル|ラジオ体操|\b(?:workouts?|stretching|yoga|pilates|squats?|push-?ups?|hiit)\b/giu,
    weak: /運動|背筋|トレーニング|(?<![ァ-ヶー])ジム(?![ァ-ヶー])|ランニング(?!コスト)|ジョギング|(?<![ァ-ヶー])ダンス|体操|\b(?:gym|fitness|training)\b/giu,
  },
  {
    kind: '料理',
    strong: /レシピ|料理(?!店|屋|長|教室)|自炊|作り置き|常備菜|おかず|献立|大さじ|小さじ|\b(?:recipes?|cooking|tbsp|tsp)\b/giu,
    weak: /作り方|材料|食材|弁当|ごはん|ご飯|炒め|煮込|煮物|肉じゃが|唐揚げ|パスタ|カレー|スープ|サラダ|ケーキ|鍋|フライパン|(?<![ァ-ヶー])レンジ|オーブン|\b(?:ingredients|baking)\b/giu,
  },
  {
    kind: '場所',
    strong: /観光|旅行|絶景|散策|食べ歩き|(?<!血の|血液の|血行の)巡り|名所|穴場|温泉|美術館|水族館|博物館|日帰り|デートスポット|\b(?:travel|itinerary|sightseeing)\b/giu,
    weak: /カフェ|(?<![ァ-ヶー])ランチ|ホテル|旅館|スポット(?!ライト)|公園|神社|行きたい|行ってみたい|営業時間|北海道|札幌|仙台|東京|渋谷|新宿|浅草|横浜|鎌倉|箱根|名古屋|金沢|京都|大阪|神戸|奈良|広島|福岡|沖縄|\b(?:cafe|restaurant|hotel)\b/giu,
  },
];
const LEARN = /講座|解説|入門|\btutorials?\b/giu;
const AREA = /北海道|札幌|仙台|渋谷|新宿|浅草|東京(?!都)|横浜|鎌倉|箱根|名古屋|金沢|(?<!東)京都|大阪|神戸|奈良|広島|福岡|沖縄/u;

const found = (text: string, words: RegExp) => [...new Set([...text.matchAll(words)].map(([word]) => word.toLowerCase()))];

function kindOf(text: string): { kind: NoahClipKindName; words: string[] } {
  const hits = KINDS.map(({ kind, strong, weak }) => {
    const big = found(text, strong), small = found(text, weak);
    return { kind, words: [...big, ...small], score: big.length * 2 + small.length };
  }).filter(({ score }) => score >= ENOUGH);
  if (hits.length === 1) return { kind: hits[0].kind, words: hits[0].words };
  const top = Math.max(...hits.map(({ score }) => score));
  const best = hits.filter(({ score }) => score === top);
  if (hits.length > 1 && best.length === 1 && hits.every((hit) => hit === best[0] || top - hit.score >= ENOUGH)) return { kind: best[0].kind, words: best[0].words };
  const learn = hits.length === 0 ? found(text, LEARN) : [];
  return learn.length > 0 ? { kind: '学ぶ', words: learn } : { kind: NOAH_CLIP_LATER, words: [] };
}

/** 種類と、分ける時に使った言葉を返す。どの種類にも強く当たらない時・2 つに当たって決められない時は「あとで見る」。 */
export function noahClipKind(text: NoahClipText): { kind: NoahClipKindName; words: string[] } {
  const own = kindOf([text.title, text.note ?? ''].join('\n'));
  return own.kind === NOAH_CLIP_LATER && text.imageText ? kindOf([text.title, text.note ?? '', text.imageText].join('\n')) : own;
}

export type NoahClipIngredient = { name: string; amount: string };
/** list: 「材料」の後に並んだ物。named: 材料の一覧は無く、題と本人の文に名前が出た物だけ。none: 分からない。 */
export type NoahClipRecipe = { from: 'list' | 'named' | 'none'; ingredients: NoahClipIngredient[]; steps: string[] };

const LIST_HEAD = /(?:材料|買う物|買い物リスト|\bingredients)[】\]]?[ \t　]*(?:[（(][^）)\n]{0,20}[）)])?[ \t　]*(?:[0-9０-９]+[ \t　]*人(?:分|前))?[ \t　]*[】\]]?([:：]|\n|[ \t　])/iu;
const STEP_HEAD = /(?:作り方|つくり方|手順|\b(?:method|directions|instructions))[ \t　]*[】\]]?[ \t　]*(?:[:：]|\n|(?=[①1１][.．)）、\s]?))/iu;
const BLOCK_END = /作り方|つくり方|手順|ポイント|\b(?:method|directions|instructions)\b|[。#＃]|https?:|\n-{3,}/iu;
const PROSE = /[!！?？]|だけ|です|ます|ました|ください|したい|みたい|しよう|だった|おいしい|美味しい|簡単|こちら|プロフ|概要欄|コメント|リンク|保存/u;
const UNIT = '(?:個|本|束|片|枚|袋|丁|玉|切れ|缶|パック|株|房|かけ|合|杯)';
const AMOUNT = new RegExp(`(?:各|約)?(?:大さじ|小さじ|大匙|小匙|カップ|[0-9０-９½¼¾]|[一二三四五六七八九十半]${UNIT}|少々|少量|適量|適宜|ひとつまみ|ひとかけ|お好み)`, 'u');
const AMOUNT_TOKEN = new RegExp(`^(?:${AMOUNT.source}|(?:g|kg|ml|cc|L)$|${UNIT}$|[（(])`, 'u');
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
/** 時間・値段・人数は、材料の分量ではない。 */
const NOT_AMOUNT = /[0-9０-９]\s*(?:分(?!の)|時間|円|kcal|日|人|歳|度|℃|W)/iu;
const NAMED = /鶏もも肉|鶏むね肉|鶏ひき肉|鶏肉|ささみ|手羽元|手羽先|豚バラ肉?|豚こま肉?|豚ひき肉|豚肉|牛肉|合いびき肉|ひき肉|ベーコン|ウインナー|鮭|鯖|ツナ缶|エビ(?!デンス)|厚揚げ|豆腐|納豆|卵|たまご|玉ねぎ|長ねぎ|にんじん|じゃがいも|キャベツ|白菜|レタス|ブロッコリー|ほうれん草|小松菜|もやし|トマト|きゅうり|茄子|ピーマン|大根|ごぼう|れんこん|かぼちゃ|さつまいも|しめじ|えのき|牛乳|チーズ|ヨーグルト/gu;
const WITHOUT = /^[^。\n]{0,12}?(?:なし|無し|不使用|未使用|抜き|使わな|使わず|いらない|いらず|不要|アレルギー|フリー|の代わり)/u;

function itemsIn(line: string): NoahClipIngredient[] {
  const items: NoahClipIngredient[] = [];
  const add = (rawName: string, amount: string) => {
    const name = rawName.replace(/^[\s・●○◎■□◆◇★☆※*-]+|[\s:：…]+$/gu, '');
    if (name && !NOT_AMOUNT.test(rawName + amount) && Array.from(name).length <= 30 && !PROSE.test(name) && !/^[\d\p{P}\p{S}]+$/u.test(name)) items.push({ name, amount: amount.trim().slice(0, 30) });
  };
  for (const part of line.split(/[、;；]|[,，](?!\d{3})|\s\/\s|・/u)) {
    // 「玉ねぎ1個」のように、名前と分量の間が空いていない時は分ける。
    const tokens = part.trim().split(/[\s　]+/u).filter(Boolean).flatMap((token) => {
      const at = AMOUNT_TOKEN.test(token) ? null : AMOUNT.exec(token.slice(1));
      return at ? [token.slice(0, at.index + 1), token.slice(at.index + 1)] : [token];
    });
    if (tokens.length === 0) continue;
    if (!tokens.slice(1).some((token) => AMOUNT_TOKEN.test(token))) {
      for (const text of tokens.every((token) => JAPANESE.test(token)) ? tokens : [tokens.join(' ')]) add(text, '');
      continue;
    }
    let name: string[] = [], amount: string[] = [];
    for (const token of tokens) {
      if (name.length > 0 && AMOUNT_TOKEN.test(token)) { amount.push(token); continue; }
      if (amount.length > 0) { add(name.join(' '), amount.join(' ')); name = []; amount = []; }
      name.push(token);
    }
    add(name.join(' '), amount.join(' '));
  }
  return items;
}

function listIn(text: string): NoahClipIngredient[] {
  const head = LIST_HEAD.exec(text);
  if (!head) return [];
  const rest = text.slice(head.index + head[0].length), end = BLOCK_END.exec(rest);
  const [first, ...lines] = (end ? rest.slice(0, end.index) : rest).split('\n');
  const items = itemsIn(first);
  // 見出しの後が空白だけの時は、文の途中の「材料」かもしれない。分量か、2 つ以上の並びがある時だけ使う。
  if (head[1] !== ':' && head[1] !== '：' && head[1] !== '\n' && items.length < 2 && !items.some(({ amount }) => amount)) return [];
  // 同じ行に並んだ後や、空の行の後は、分量か「・」の印がある行だけを材料と見る（感想や見出しの行を混ぜない）。
  let strict = items.length > 0;
  for (const line of lines) {
    if (!line.trim()) { strict ||= items.length > 0; continue; }
    const next = itemsIn(line);
    if (!strict || /^\s*[・●○◎■□◆◇★☆※*-]/u.test(line) || next.some(({ amount }) => amount)) items.push(...next);
  }
  return items;
}

function namedIn(text: string): NoahClipIngredient[] {
  const names = [...text.matchAll(NAMED)].filter((hit) => !WITHOUT.test(text.slice(hit.index + hit[0].length))).map(([name]) => name);
  return [...new Set(names)].map((name) => ({ name, amount: '' }));
}

function stepsIn(text: string): string[] {
  const head = STEP_HEAD.exec(text);
  if (!head) return [];
  const block = text.slice(head.index + head[0].length).split(/\n\s*\n|\n-{3,}|[#＃]|https?:|材料[ \t　]*[:：\n]/u)[0];
  const parts = block.split(/\n|[①-⑳]|(?:^|[\s。])[0-9０-９]{1,2}[.．)）、](?!\d)\s*/u);
  return parts.map((part) => Array.from(part.trim().replace(/^[0-9０-９]{1,2}[.．)）、](?!\d)\s*/u, '')).slice(0, 200).join('')).filter(Boolean).slice(0, 30);
}

export function noahClipRecipe(clip: NoahClipText): NoahClipRecipe {
  const texts = [clip.note ?? '', clip.title, clip.imageText ?? ''];
  const list = texts.map(listIn).find((items) => items.length > 0);
  const steps = [clip.note ?? '', clip.imageText ?? ''].map(stepsIn).find((rows) => rows.length > 0) ?? [];
  if (list) return { from: 'list', ingredients: list, steps };
  const named = namedIn([clip.title, clip.note ?? ''].join('\n'));
  return { from: named.length > 0 ? 'named' : 'none', ingredients: named, steps };
}

export type NoahClipShoppingRow = { name: string; uses: { amount: string; title: string }[] };
/** 同じ名前の材料を 1 行にまとめる。分量は足さず、どの料理の分かを並べる。 */
export function noahClipShopping(clips: readonly NoahClipText[]): NoahClipShoppingRow[] {
  const rows = new Map<string, NoahClipShoppingRow>();
  for (const clip of clips) for (const { name, amount } of noahClipRecipe(clip).ingredients) {
    const key = name.normalize('NFKC').toLowerCase(), row = rows.get(key) ?? { name, uses: [] };
    if (!row.uses.some((use) => use.title === clip.title && use.amount === amount)) row.uses.push({ amount, title: clip.title });
    rows.set(key, row);
  }
  return [...rows.values()];
}

/** 題と本人の文に出た地名。分からない時は null（場所を推測しない）。 */
export const noahClipArea = (clip: NoahClipText): string | null => AREA.exec([clip.title, clip.note ?? ''].join('\n'))?.[0] ?? null;

/** 同じ地名を続けて回る順にする。地名の順も、地名の中の順も、入れた順のまま。道のりは調べない。 */
export function noahClipRoute<T extends NoahClipText>(clips: readonly T[]): T[] {
  const areas = new Map<string, T[]>();
  clips.forEach((clip, index) => {
    const key = noahClipArea(clip) ?? '\0' + index;
    areas.set(key, [...areas.get(key) ?? [], clip]);
  });
  return [...areas.values()].flat();
}
