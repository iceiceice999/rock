/**
 * その場で答える小さな Agent（docs/services/noah-wish.md の 3 章）。通信も保存もしない関数だけ。
 *
 * 本人の指示（2026-12-04）「甘いもの食べたいなと思ったら甘いものが出てくれ」「いちいち調べんでも、欲しいもの出てくる。考えるだけで、話すだけで」。
 * 集めた Agent の棚には、暮らしの願いに答える物がほとんど無い（2026-12-04 に接続できる 220 件を読んだ。暮らしは 8 件で、多くは海外向け）。
 * だから、毎日の小さな願いは、端末の中の決まった計算で答える。モデルを呼ばないので、費用は 0 円で、待ち時間も無い。
 *
 * どの Agent も `(本人の言葉, 今の時刻) → 結果` の形。同じ日に同じ言葉なら、同じ結果を返す（乱数は使わない）。
 * 言葉から答えを作れない時は `ask`（聞き返す 1 問）だけを返す。聞くのは、答えで結果が変わる時だけ。
 */

import { skillMethod } from './eve-skill-fit.ts';
import { noahChecklistSkill } from './noah-skill-fit.ts';
import { noahFindNumber, noahWishChoices, noahWishDay, noahWishFold, noahWishHash } from './noah-wish-text.ts';

export const NOAH_INSTANT_IDS = [
  'pick', 'list', 'split', 'days', 'menu', 'snack', 'letter', 'breath', 'pack', 'cards', 'clean', 'timer',
] as const;
export type NoahInstantId = typeof NOAH_INSTANT_IDS[number];

/** 画面に出す部品。絵や動きは components/noah-wish-result.tsx が付ける。 */
export type NoahInstantBlock =
  | { kind: 'big'; text: string; note?: string }
  | { kind: 'text'; text: string }
  | { kind: 'list'; title?: string; items: string[]; check?: boolean }
  | { kind: 'letter'; title: string; text: string }
  | { kind: 'cards'; cards: { front: string; back: string }[] }
  | { kind: 'breath'; cycles: number; inhale: number; hold: number; exhale: number }
  | { kind: 'timer'; seconds: number };

export type NoahInstantResult = {
  tool: NoahInstantId;
  /** 結果の題（短く）。 */
  title: string;
  /** 声で伝える文。2 文以内（docs/services/agent-engineering-rules.md の 11 章「成果を、声で 2 文以内で言える形にする」）。 */
  speak: string;
  blocks: NoahInstantBlock[];
  /** 写して持ち出す文。 */
  copy?: string;
  /** 聞き返す 1 問。これがある時、blocks は空でもよい。 */
  ask?: string;
};

type Tool = (text: string, now: Date) => NoahInstantResult;

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const;
const dateLabel = (date: Date) => `${date.getMonth() + 1}月${date.getDate()}日（${WEEKDAYS[date.getDay()]}）`;
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const yen = (value: number) => `${Math.round(value).toLocaleString('ja-JP')}円`;
const copyOf = (blocks: NoahInstantBlock[]) => blocks.flatMap((block) => {
  if (block.kind === 'big') return [block.note ? `${block.text}（${block.note}）` : block.text];
  if (block.kind === 'text') return [block.text];
  if (block.kind === 'list') return [...(block.title ? [`■ ${block.title}`] : []), ...block.items.map((item) => `・${item}`)];
  if (block.kind === 'letter') return [`【${block.title}】`, block.text];
  if (block.kind === 'cards') return block.cards.map((card) => `${card.front} = ${card.back}`);
  return [];
}).join('\n');
const done = (tool: NoahInstantId, title: string, speak: string, blocks: NoahInstantBlock[]): NoahInstantResult =>
  ({ tool, title, speak, blocks, copy: copyOf(blocks) });
const ask = (tool: NoahInstantId, title: string, question: string): NoahInstantResult =>
  ({ tool, title, speak: question, blocks: [], ask: question });
/** 並びの中から、文と日で決まる 1 つを選ぶ。 */
const pickBy = <T>(items: readonly T[], key: string): T => items[noahWishHash(key) % items.length];

/* ---------- きめる: 迷っている候補から 1 つ ---------- */

const pick: Tool = (text, now) => {
  const choices = noahWishChoices(text);
  if (choices.length < 2) return ask('pick', 'きめる', '迷っている物を、2 つ以上教えてください。例：「カレーかラーメン」');
  const day = noahWishDay(now);
  const chosen = pickBy(choices, `${day}:${[...choices].sort().join('|')}`);
  return done('pick', 'きめる', `今日は「${chosen}」にしましょう。`, [
    { kind: 'big', text: chosen, note: `${dateLabel(now)}の答え` },
    { kind: 'text', text: `候補は ${choices.join('・')} でした。同じ日に同じ候補で聞くと、同じ答えになります。` },
  ]);
};

/* ---------- やること: 話した事を、やる事の一覧に ---------- */

const LIST_LEAD = /^(?:(?:今日|きょう|明日|あした|今週|週末|今から|これから)(?:の|は|に)?)?(?:やる事|やること|やらなきゃいけない事|やらなきゃいけないこと|タスク|todo|用事|予定)(?:は|が|:|：)?[、,\s]*/iu;
const LIST_TAIL = /(?:を)?(?:やる事|やること|todo|タスク|リスト|一覧)(?:に|を)?(?:して|まとめて|整理して|書き出して|作って)?(?:ください|ほしい|欲しい)?[。.]?$/iu;

const list: Tool = (text) => {
  const normalized = text.normalize('NFKC').trim();
  const fit = noahChecklistSkill(normalized);
  if (fit) {
    const title = fit.name + 'の確認リスト';
    return done('list', title, title + 'です。作業の実行や外部への送信はしていません。', [
      { kind: 'text', text: fit.goal },
      { kind: 'list', items: ['用意するもの　' + fit.input, skillMethod(fit), '確認すること　' + fit.check], check: true },
      ...(fit.handoff ? [{ kind: 'text' as const, text: '分担案　' + fit.handoff }] : []),
      { kind: 'text', text: '準備用の一覧です。作業の実行や外部への送信はしていません。' },
    ]);
  }
  const led = LIST_LEAD.test(normalized);
  const body = normalized.replace(LIST_LEAD, '').replace(LIST_TAIL, '');
  const tidy = (items: string[]) => [...new Set(items.map((item) => item.trim()
    .replace(/^(?:あとは|あと|えっと|えーと|まず|次に|最後に|それから|そして|それと)[、,\s]*/u, '')
    .replace(/(?:を)?(?:しないと|しなきゃ|しなくちゃ|しなければ|しなくては)(?:いけない|ならない|だめ)?$/u, '')
    .replace(/(?<=[るうくすつぬむぶぐ])(?:こと|事)$/u, '')
    .replace(/して$/u, 'する').trim())
    .filter((item) => item.length >= 2 && item.length <= 60))].slice(0, 20);
  let items = tidy(body.split(/[。\n、,]|それから|そして|それと|あとは|(?<=[て])から(?=[^、。])/u));
  // 「やる事は 洗濯と買い物」のように、頭で一覧だと言っていて、読点が無い時だけ「と」でも分ける（「友達と会う」を割らないため）。
  if (items.length < 2 && led) items = tidy(body.split(/と(?=[^\u3041-\u3096])|(?<=[^\u3041-\u3096])と/u));
  if (items.length < 2) return ask('list', 'やること', 'やる事を、思いつく順に続けて話してください。例：「洗濯、買い物、メールの返事」');
  return done('list', 'やること', `やる事は ${items.length} つです。最初は「${items[0]}」です。`, [
    { kind: 'list', title: `やること（${items.length}）`, items, check: true },
  ]);
};

/* ---------- わりかん ---------- */

const split: Tool = (text) => {
  const normalized = text.normalize('NFKC');
  const total = noahFindNumber(normalized, '円|えん');
  const people = noahFindNumber(normalized, '人|名|にん');
  if (total === null || total <= 0) return ask('split', 'わりかん', '合計はいくらですか？例：「1万2千円を4人で」');
  if (people === null || people < 2 || !Number.isInteger(people)) return ask('split', 'わりかん', '何人で分けますか？');
  if (people > 1000 || total > 100_000_000) return ask('split', 'わりかん', '金額と人数を、もう一度教えてください。');
  const exact = Math.floor(total / people);
  const rest = total - exact * people;
  const round = Math.ceil(total / people / 100) * 100;
  const extra = round * people - total;
  const blocks: NoahInstantBlock[] = [
    { kind: 'big', text: `1人 ${yen(rest === 0 ? exact : round)}`, note: `${yen(total)} ÷ ${people}人` },
  ];
  if (rest === 0 && exact % 100 === 0) blocks.push({ kind: 'text', text: 'ぴったり割れます。' });
  else {
    blocks.push({ kind: 'list', title: '2 つの分け方', items: [
      `きりよく：1人 ${yen(round)} ずつ集めると、${yen(extra)} あまります。`,
      rest === 0 ? `ぴったり：1人 ${yen(exact)} ずつ。` : `ぴったり：1人 ${yen(exact)} ずつ。足りない ${yen(rest)} は 1 人が多く払います。`,
    ] });
  }
  return done('split', 'わりかん', `1人 ${yen(rest === 0 && exact % 100 === 0 ? exact : round)} です。`, blocks);
};

/* ---------- あと何日 ---------- */

const NAMED_DAYS: [RegExp, number, number, string][] = [
  [/クリスマスイブ|イブ/u, 12, 24, 'クリスマスイブ'], [/クリスマス/u, 12, 25, 'クリスマス'], [/大晦日|おおみそか/u, 12, 31, '大晦日'],
  [/元日|元旦|お正月|正月|新年/u, 1, 1, '元日'], [/バレンタイン/u, 2, 14, 'バレンタインデー'], [/ホワイトデー/u, 3, 14, 'ホワイトデー'],
  [/ひな祭り|ひなまつり/u, 3, 3, 'ひな祭り'], [/こどもの日|子供の日/u, 5, 5, 'こどもの日'], [/七夕|たなばた/u, 7, 7, '七夕'], [/ハロウィン/u, 10, 31, 'ハロウィン'],
];

/** 文から、目当ての日を読む。過ぎた日付は、次に来る同じ日付にする。 */
function readTargetDay(text: string, now: Date): { date: Date; name: string } | null {
  const today = startOfDay(now);
  const next = (month: number, day: number, year?: number) => {
    const date = new Date(year ?? today.getFullYear(), month - 1, day);
    if (date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return year === undefined && date < today ? new Date(today.getFullYear() + 1, month - 1, day) : date;
  };
  const full = /(\d{4})[年/.-](\d{1,2})[月/.-](\d{1,2})日?/u.exec(text);
  if (full) { const date = next(Number(full[2]), Number(full[3]), Number(full[1])); if (date) return { date, name: dateLabel(date) }; }
  const monthDay = /(\d{1,2})月(\d{1,2})日/u.exec(text) ?? /(?<![\d.])(\d{1,2})\/(\d{1,2})(?![\d/])/u.exec(text);
  if (monthDay) { const date = next(Number(monthDay[1]), Number(monthDay[2])); if (date) return { date, name: dateLabel(date) }; }
  const relative = /(今月|来月|再来月)の?(\d{1,2})日/u.exec(text);
  if (relative) {
    const shift = { 今月: 0, 来月: 1, 再来月: 2 }[relative[1] as '今月' | '来月' | '再来月'];
    const date = new Date(today.getFullYear(), today.getMonth() + shift, Number(relative[2]));
    if (date.getDate() === Number(relative[2])) return { date, name: dateLabel(date) };
  }
  for (const [pattern, month, day, name] of NAMED_DAYS) if (pattern.test(text)) { const date = next(month, day); if (date) return { date, name }; }
  const week = /(今週|来週|再来週)?の?([日月火水木金土])曜/u.exec(text);
  if (week) {
    const target = WEEKDAYS.indexOf(week[2] as typeof WEEKDAYS[number]);
    const base = week[1] === '来週' ? 7 : week[1] === '再来週' ? 14 : 0;
    const monday = addDays(today, -((today.getDay() + 6) % 7));
    let date = addDays(monday, ((target + 6) % 7) + base);
    if (!week[1] && date < today) date = addDays(date, 7);
    return { date, name: dateLabel(date) };
  }
  if (/あさって|明後日/u.test(text)) return { date: addDays(today, 2), name: 'あさって' };
  if (/あした|明日/u.test(text)) return { date: addDays(today, 1), name: 'あした' };
  return null;
}

const days: Tool = (raw, now) => {
  const text = raw.normalize('NFKC');
  const today = startOfDay(now);
  const target = readTargetDay(text, now);
  if (!target) {
    return done('days', 'きょう', `今日は${dateLabel(now)}です。`, [
      { kind: 'big', text: dateLabel(now), note: `${now.getFullYear()}年` },
      { kind: 'text', text: '日付を言うと、あと何日かを数えます。例：「クリスマスまであと何日」「3月14日は何曜日」' },
    ]);
  }
  const left = Math.round((target.date.getTime() - today.getTime()) / 86_400_000);
  const when = `${target.date.getFullYear()}年${dateLabel(target.date)}`;
  if (/何曜|なんよう/u.test(text) && !/あと|まで|何日|なんにち/u.test(text)) {
    return done('days', '何曜日', `${dateLabel(target.date)}です。`, [{ kind: 'big', text: `${WEEKDAYS[target.date.getDay()]}曜日`, note: when }]);
  }
  const big = left === 0 ? '今日です' : left > 0 ? `あと ${left} 日` : `${-left} 日前`;
  const weeks = left >= 14 ? `約 ${Math.floor(left / 7)} 週間です。` : '';
  return done('days', target.name, left === 0 ? `${target.name}は今日です。` : `${target.name}まで、あと${left}日です。`, [
    { kind: 'big', text: big, note: when },
    ...(weeks ? [{ kind: 'text' as const, text: weeks }] : []),
  ]);
};

/* ---------- こんだて ---------- */

type Dish = { name: string; kind: 'meat' | 'fish' | 'egg' | 'noodle'; minutes: number; buy: string[]; spicy?: true; months?: number[] };
const MAINS: Dish[] = [
  { name: '鶏の照り焼き', kind: 'meat', minutes: 20, buy: ['鶏もも肉', 'しょうゆ', 'みりん'] },
  { name: '豚のしょうが焼き', kind: 'meat', minutes: 15, buy: ['豚ロース薄切り', 'しょうが', 'キャベツ'] },
  { name: '鮭の塩焼き', kind: 'fish', minutes: 15, buy: ['生鮭', '大根'] },
  { name: 'オムライス', kind: 'egg', minutes: 25, buy: ['卵', '鶏むね肉', 'たまねぎ', 'ケチャップ'] },
  { name: '肉じゃが', kind: 'meat', minutes: 35, buy: ['牛こま切れ肉', 'じゃがいも', 'にんじん', 'たまねぎ'] },
  { name: 'さばの味噌煮', kind: 'fish', minutes: 25, buy: ['さば', 'しょうが', 'みそ'] },
  { name: '焼きそば', kind: 'noodle', minutes: 15, buy: ['焼きそば麺', '豚こま切れ肉', 'キャベツ', 'もやし'] },
  { name: 'ハンバーグ', kind: 'meat', minutes: 30, buy: ['合いびき肉', 'たまねぎ', 'パン粉', '卵'] },
  { name: '豆腐ハンバーグ', kind: 'egg', minutes: 25, buy: ['豆腐', '鶏ひき肉', '長ねぎ'] },
  { name: 'ぶりの照り焼き', kind: 'fish', minutes: 20, buy: ['ぶり', 'しょうゆ', 'みりん'] },
  { name: '親子丼', kind: 'meat', minutes: 15, buy: ['鶏もも肉', '卵', 'たまねぎ'] },
  { name: 'きのこの和風パスタ', kind: 'noodle', minutes: 20, buy: ['スパゲッティ', 'しめじ', 'ベーコン'] },
  { name: '豚こまと野菜の炒め物', kind: 'meat', minutes: 15, buy: ['豚こま切れ肉', 'キャベツ', 'にんじん', 'もやし'] },
  { name: '鮭のムニエル', kind: 'fish', minutes: 20, buy: ['生鮭', 'バター', 'レモン'] },
  { name: 'ニラ玉', kind: 'egg', minutes: 10, buy: ['卵', 'にら'] },
  { name: '鶏のから揚げ', kind: 'meat', minutes: 30, buy: ['鶏もも肉', '片栗粉', 'しょうが'] },
  { name: '肉うどん', kind: 'noodle', minutes: 15, buy: ['うどん', '牛こま切れ肉', '長ねぎ'] },
  { name: 'たらのホイル焼き', kind: 'fish', minutes: 20, buy: ['たら', 'しめじ', 'バター'] },
  { name: '麻婆豆腐', kind: 'egg', minutes: 20, spicy: true, buy: ['豆腐', '豚ひき肉', '長ねぎ', '豆板醤'] },
  { name: '鶏むね肉のチーズ焼き', kind: 'meat', minutes: 20, buy: ['鶏むね肉', 'とろけるチーズ'] },
  { name: 'ミートソースパスタ', kind: 'noodle', minutes: 30, buy: ['スパゲッティ', '合いびき肉', 'トマト缶', 'たまねぎ'] },
  { name: 'あじの開き', kind: 'fish', minutes: 10, buy: ['あじの開き', '大根'] },
  { name: '厚揚げと小松菜の煮びたし', kind: 'egg', minutes: 15, buy: ['厚揚げ', '小松菜'] },
  { name: '豚キムチ', kind: 'meat', minutes: 10, spicy: true, buy: ['豚こま切れ肉', 'キムチ', 'にら'] },
  { name: 'クリームシチュー', kind: 'meat', minutes: 40, buy: ['鶏もも肉', 'じゃがいも', 'にんじん', 'たまねぎ', 'シチューのルウ'] },
  { name: '鶏と大根の煮物', kind: 'meat', minutes: 30, buy: ['鶏もも肉', '大根'] },
  { name: '豚しゃぶサラダ', kind: 'meat', minutes: 15, buy: ['豚しゃぶ用肉', 'レタス', 'トマト'] },
  { name: '野菜たっぷり鍋', kind: 'meat', minutes: 20, months: [11, 12, 1, 2], buy: ['豚バラ薄切り', '白菜', '長ねぎ', '豆腐'] },
  { name: '冷しゃぶそうめん', kind: 'noodle', minutes: 15, months: [6, 7, 8, 9], buy: ['そうめん', '豚しゃぶ用肉', 'きゅうり'] },
];
const SIDES: [string, string[]][] = [
  ['ほうれん草のおひたし', ['ほうれん草']], ['きゅうりの浅漬け', ['きゅうり']], ['トマトのサラダ', ['トマト']], ['かぼちゃの煮物', ['かぼちゃ']],
  ['ひじきの煮物', ['ひじき', 'にんじん']], ['冷ややっこ', ['豆腐']], ['ブロッコリーのごま和え', ['ブロッコリー']], ['きんぴらごぼう', ['ごぼう', 'にんじん']],
  ['ポテトサラダ', ['じゃがいも', 'きゅうり']], ['もやしのナムル', ['もやし']], ['キャベツの塩昆布和え', ['キャベツ', '塩昆布']], ['小松菜と油揚げの煮びたし', ['小松菜', '油揚げ']],
];
const SOUPS: [string, string[]][] = [
  ['豆腐とわかめのみそ汁', ['豆腐', 'わかめ']], ['なめこのみそ汁', ['なめこ']], ['たまねぎとじゃがいものみそ汁', ['たまねぎ', 'じゃがいも']], ['かきたま汁', ['卵']],
  ['豚汁', ['豚こま切れ肉', '大根', 'にんじん']], ['わかめスープ', ['わかめ']], ['コーンスープ', ['コーンスープの素']], ['野菜スープ', ['キャベツ', 'にんじん']],
];
const MEAT_FISH = /肉|鮭|さば|ぶり|たら|あじ|ベーコン/u;
const PANTRY = new Set(['しょうゆ', 'みりん', 'みそ', '片栗粉', 'パン粉', 'ケチャップ', 'バター', '豆板醤', '塩昆布']);
const VEGETABLE = new Set(['キャベツ', 'たまねぎ', 'にんじん', 'じゃがいも', '大根', 'もやし', 'しょうが', '長ねぎ', 'にら', 'しめじ', 'レモン', 'レタス', 'トマト',
  '白菜', 'きゅうり', '小松菜', 'ほうれん草', 'かぼちゃ', 'ブロッコリー', 'ごぼう', 'なめこ']);

/** 何日分でも、同じ決まりで作る。主菜は、同じ種類（肉・魚・卵と豆腐・麺）が続かないように選ぶ。 */
export function noahMenuPlan(text: string, now: Date): { day: Date; main: Dish; side: string; soup: string }[] {
  const normalized = text.normalize('NFKC');
  const count = Math.min(7, Math.max(1, noahFindNumber(normalized, '日分|日間|日') ?? (/一週間|1週間/u.test(normalized) ? 7 : 3)));
  const mild = /辛(?:い|く)?(?:の|もの|物)?(?:は|が)?(?:だめ|ダメ|苦手|なし|抜き|不可|食べ(?:られ|れ)ない)|子ども|子供|こども/u.test(normalized);
  const noFish = /魚(?:は|が)?(?:なし|抜き|苦手|だめ|ダメ|嫌い|きらい)/u.test(normalized);
  const noMeat = /肉(?:は|が)?(?:なし|抜き|苦手|だめ|ダメ|嫌い|きらい)/u.test(normalized);
  const quick = /時短|簡単|かんたん|早く|はやく|すぐ|15分|10分|手抜き|楽に|らくに/u.test(normalized);
  const month = now.getMonth() + 1;
  const usable = MAINS.filter((dish) => !(mild && dish.spicy) && !(noFish && dish.kind === 'fish') && !(noMeat && dish.kind === 'meat')
    && !(quick && dish.minutes > 20) && (!dish.months || dish.months.includes(month)));
  const pool = usable.length >= count ? usable : MAINS.filter((dish) => !(mild && dish.spicy) && (!dish.months || dish.months.includes(month)));
  const seed = noahWishHash(noahWishDay(now));
  const plan: { day: Date; main: Dish; side: string; soup: string }[] = [];
  const used = new Set<string>();
  for (let index = 0, cursor = seed % pool.length; index < count; index++) {
    const before = plan.at(-1)?.main.kind;
    let main = pool[cursor % pool.length];
    for (let step = 0; step < pool.length; step++) {
      const candidate = pool[(cursor + step) % pool.length];
      if (!used.has(candidate.name) && candidate.kind !== before) { main = candidate; cursor = cursor + step + 1; break; }
      if (step === pool.length - 1) { main = pool.find((dish) => !used.has(dish.name)) ?? pool[cursor % pool.length]; cursor += 1; }
    }
    used.add(main.name);
    plan.push({ day: addDays(startOfDay(now), index), main, side: SIDES[(seed + index * 5) % SIDES.length][0], soup: SOUPS[(seed + index * 3) % SOUPS.length][0] });
  }
  return plan;
}

const menu: Tool = (text, now) => {
  const plan = noahMenuPlan(text, now);
  const need = new Map<string, number>();
  for (const { main, side, soup } of plan) {
    const extras = [...(SIDES.find(([name]) => name === side)?.[1] ?? []), ...(SOUPS.find(([name]) => name === soup)?.[1] ?? [])];
    for (const item of [...main.buy, ...extras]) need.set(item, (need.get(item) ?? 0) + 1);
  }
  const label = (item: string) => (need.get(item)! > 1 ? `${item}（${need.get(item)} 回分）` : item);
  const all = [...need.keys()];
  const meat = all.filter((item) => MEAT_FISH.test(item));
  const vegetable = all.filter((item) => VEGETABLE.has(item));
  const pantry = all.filter((item) => PANTRY.has(item));
  const other = all.filter((item) => !meat.includes(item) && !vegetable.includes(item) && !pantry.includes(item));
  const blocks: NoahInstantBlock[] = [
    ...plan.map(({ day, main, side, soup }, index): NoahInstantBlock => ({
      kind: 'list', title: `${index + 1}日目 ${dateLabel(day)}`, items: [`${main.name}（約 ${main.minutes} 分）`, side, soup],
    })),
    { kind: 'list', title: '買い物：肉・魚', items: meat.map(label), check: true },
    { kind: 'list', title: '買い物：野菜', items: vegetable.map(label), check: true },
    { kind: 'list', title: '買い物：そのほか', items: other.map(label), check: true },
    { kind: 'list', title: '家にあるか確かめる物', items: pantry, check: true },
  ];
  const shown = blocks.filter((block) => block.kind !== 'list' || block.items.length > 0);
  return done('menu', `${plan.length}日分のこんだて`, `${plan.length}日分の献立ができました。1日目は${plan[0].main.name}です。`, shown);
};

/* ---------- たべたい: 今の時間と季節に合う 3 つ ---------- */

type Craving = 'sweet' | 'salty' | 'warm' | 'light' | 'hearty';
type Bite = { name: string; where: 'コンビニ' | '家' | 'お店'; craving: Craving; hours?: [number, number]; months?: number[] };
const BITES: Bite[] = [
  { name: 'プリン', where: 'コンビニ', craving: 'sweet' }, { name: 'シュークリーム', where: 'コンビニ', craving: 'sweet' }, { name: 'どら焼き', where: 'コンビニ', craving: 'sweet' },
  { name: 'チョコレートをひとかけ', where: '家', craving: 'sweet' }, { name: 'はちみつヨーグルト', where: '家', craving: 'sweet', hours: [5, 15] },
  { name: 'あんバタートースト', where: '家', craving: 'sweet', hours: [5, 11] }, { name: 'バナナ', where: '家', craving: 'sweet' },
  { name: 'ホットミルクにはちみつ', where: '家', craving: 'sweet', hours: [20, 28] }, { name: 'アイスクリーム', where: 'コンビニ', craving: 'sweet', months: [5, 6, 7, 8, 9] },
  { name: 'かき氷', where: 'お店', craving: 'sweet', months: [6, 7, 8, 9], hours: [10, 19] }, { name: '焼き芋', where: 'お店', craving: 'sweet', months: [10, 11, 12, 1, 2] },
  { name: 'おしるこ', where: '家', craving: 'sweet', months: [11, 12, 1, 2] }, { name: 'ケーキ屋さんのショートケーキ', where: 'お店', craving: 'sweet', hours: [10, 20] },
  { name: 'たい焼き', where: 'お店', craving: 'sweet', hours: [10, 20] }, { name: 'フルーツサンド', where: 'コンビニ', craving: 'sweet', hours: [6, 18] },
  { name: 'おにぎり', where: 'コンビニ', craving: 'salty' }, { name: 'ポテトチップス', where: 'コンビニ', craving: 'salty' }, { name: 'からあげ', where: 'コンビニ', craving: 'salty' },
  { name: 'チーズとクラッカー', where: '家', craving: 'salty' }, { name: 'たまごかけごはん', where: '家', craving: 'salty' }, { name: 'フライドポテト', where: 'お店', craving: 'salty', hours: [10, 23] },
  { name: 'みそ汁', where: '家', craving: 'warm' }, { name: '肉まん', where: 'コンビニ', craving: 'warm', months: [10, 11, 12, 1, 2, 3] }, { name: 'うどん', where: 'お店', craving: 'warm', hours: [10, 22] },
  { name: 'おでん', where: 'コンビニ', craving: 'warm', months: [10, 11, 12, 1, 2, 3] }, { name: 'お茶漬け', where: '家', craving: 'warm' }, { name: 'ココア', where: '家', craving: 'warm' },
  { name: 'サラダチキンとサラダ', where: 'コンビニ', craving: 'light' }, { name: '冷ややっこ', where: '家', craving: 'light' }, { name: 'そば', where: 'お店', craving: 'light', hours: [10, 21] },
  { name: 'ヨーグルトと果物', where: '家', craving: 'light' }, { name: 'おかゆ', where: '家', craving: 'light' }, { name: '野菜スープ', where: '家', craving: 'light' },
  { name: 'カツ丼', where: 'お店', craving: 'hearty', hours: [10, 22] }, { name: 'ラーメン', where: 'お店', craving: 'hearty', hours: [10, 26] }, { name: '牛丼', where: 'お店', craving: 'hearty' },
  { name: '焼肉弁当', where: 'コンビニ', craving: 'hearty' }, { name: 'カレーライス', where: 'お店', craving: 'hearty', hours: [10, 22] }, { name: 'チャーハン', where: '家', craving: 'hearty' },
];
const CRAVING_WORDS: [Craving, RegExp, string][] = [
  ['sweet', /甘|あま|スイーツ|すいーつ|デザート|おやつ|ケーキ|チョコ|アイス/u, '甘い物'],
  ['warm', /温か|あったか|あたたか|暖か|寒い|さむい|冷えた/u, 'あたたかい物'],
  ['light', /さっぱり|あっさり|軽|かるく|ヘルシー|胃が|食欲(?:が)?な/u, 'さっぱりした物'],
  ['hearty', /がっつり|ガッツリ|お腹(?:が)?(?:すいた|空いた|へった|減った)|腹(?:が)?(?:へった|減った)|空腹|はらぺこ|ペコペコ/u, 'しっかり食べる物'],
  ['salty', /しょっぱ|塩っぱ|塩気|スナック|小腹|こばら|つまみ/u, 'しょっぱい物'],
];

/** 言葉から、食べたい物の向きを読む。読めなければ、時間で決める（夜遅くは軽い物）。 */
export function noahCraving(text: string, now: Date): { craving: Craving; label: string } {
  for (const [craving, pattern, label] of CRAVING_WORDS) if (pattern.test(text)) return { craving, label };
  const hour = now.getHours();
  if (hour >= 22 || hour < 5) return { craving: 'light', label: 'さっぱりした物' };
  if (hour >= 14 && hour < 17) return { craving: 'sweet', label: '甘い物' };
  return { craving: 'hearty', label: 'しっかり食べる物' };
}

const snack: Tool = (text, now) => {
  const { craving, label } = noahCraving(text.normalize('NFKC'), now);
  const hour = now.getHours() < 5 ? now.getHours() + 24 : now.getHours();
  const month = now.getMonth() + 1;
  const fits = BITES.filter((bite) => bite.craving === craving && (!bite.months || bite.months.includes(month))
    && (!bite.hours || (hour >= bite.hours[0] && hour < bite.hours[1])));
  const seed = noahWishHash(`${noahWishDay(now)}:${craving}`);
  const order = fits.map((bite, index) => ({ bite, rank: noahWishHash(`${seed}:${bite.name}:${index}`) })).sort((a, b) => a.rank - b.rank).map((entry) => entry.bite);
  const chosen: Bite[] = [];
  for (const where of ['コンビニ', '家', 'お店'] as const) { const first = order.find((bite) => bite.where === where); if (first) chosen.push(first); }
  for (const bite of order) if (chosen.length < 3 && !chosen.includes(bite)) chosen.push(bite);
  const top = chosen.slice(0, 3);
  return done('snack', label, `${label}なら、${top[0].name}はどうですか。`, [
    { kind: 'big', text: top[0].name, note: top[0].where === '家' ? '家にある物で' : `${top[0].where}で` },
    { kind: 'list', title: 'ほかの 2 つ', items: top.slice(1).map((bite) => `${bite.name}（${bite.where}）`) },
  ]);
};

/* ---------- てがみ: よく使う連絡の文 ---------- */

type LetterKind = 'thanks' | 'decline' | 'sorry' | 'schedule' | 'absent' | 'congrats';
const LETTER_KINDS: [LetterKind, RegExp, string][] = [
  ['decline', /断|ことわ|行けな|いけな|参加できな|辞退|遠慮|見送/u, 'お断り'],
  ['absent', /休み(?:ます|たい)|休む|欠席|遅刻|遅れ(?:ます|る|そう)|体調(?:が)?(?:悪|不良)/u, '欠席・遅れる連絡'],
  ['sorry', /謝|あやま|ごめん|すみません|申し訳|お詫び|おわび/u, 'お詫び'],
  ['schedule', /日程|予定|都合|いつ(?:が|に)|候補日|打ち合わせ|ミーティング|会う日/u, '日程の相談'],
  ['congrats', /おめでと|お祝い|おいわい|誕生日|結婚|合格|昇進|出産/u, 'お祝い'],
  ['thanks', /お礼|おれい|ありがと|感謝|助か/u, 'お礼'],
];
const LETTERS: Record<LetterKind, { polite: (to: string, about: string) => string; casual: (to: string, about: string) => string }> = {
  thanks: {
    polite: (to, about) => `${to}\n\n${about}、ありがとうございました。\nおかげさまで、とても助かりました。\n今後ともよろしくお願いいたします。`,
    casual: (to, about) => `${to}\n${about}、ありがとう！\nすごく助かりました。また声をかけさせてね。`,
  },
  decline: {
    polite: (to, about) => `${to}\n\n${about}、お声がけいただきありがとうございます。\nせっかくですが、今回は都合がつかず、見送らせてください。\nまたの機会がありましたら、ぜひお願いいたします。`,
    casual: (to, about) => `${to}\n${about}、誘ってくれてありがとう。\nごめんね、今回は行けなさそう。また次の機会に誘ってね。`,
  },
  sorry: {
    polite: (to, about) => `${to}\n\n${about}、ご迷惑をおかけして申し訳ありません。\n今後は同じ事が起きないよう、気をつけます。\n取り急ぎ、お詫びを申し上げます。`,
    casual: (to, about) => `${to}\n${about}、ごめんなさい。\n次から気をつけます。本当にごめんね。`,
  },
  schedule: {
    polite: (to, about) => `${to}\n\n${about}の日程についてご相談です。\n次のうち、ご都合のよい日時はありますか。\n・\n・\n・\n難しい場合は、ご都合のよい日をいくつか教えてください。`,
    casual: (to, about) => `${to}\n${about}、いつにしようか？\nこの中で都合のいい日はある？\n・\n・\n・`,
  },
  absent: {
    polite: (to, about) => `${to}\n\nお疲れさまです。${about}、本日はお休み（または遅れての参加）をいただけますでしょうか。\nご迷惑をおかけして申し訳ありません。\n急ぎの件があれば、この連絡先までお願いいたします。`,
    casual: (to, about) => `${to}\nごめん、${about}、今日は休みます（または遅れます）。\nまた連絡するね。`,
  },
  congrats: {
    polite: (to, about) => `${to}\n\n${about}、おめでとうございます。\n心よりお祝い申し上げます。\nこれからのご活躍を、楽しみにしています。`,
    casual: (to, about) => `${to}\n${about}、おめでとう！\n自分の事のようにうれしいです。お祝いさせてね。`,
  },
};
const LETTER_ABOUT: Record<LetterKind, string> = {
  thanks: '先日の件', decline: 'お誘いの件', sorry: 'この度の件', schedule: '次回', absent: '体調不良のため', congrats: 'この度は',
};

const letter: Tool = (raw) => {
  const text = raw.normalize('NFKC');
  const kind = LETTER_KINDS.find(([, pattern]) => pattern.test(text));
  if (!kind) return ask('letter', 'てがみ', 'どんな連絡ですか？例：「田中さんに飲み会を断る」「先生にお礼」');
  const person = /([^\s、。にへをとの]{1,12}?)(さん|様|くん|ちゃん)/u.exec(text) ?? /([^\s、。にへをとの]{0,12}?)(先生|部長|課長|社長|店長|先輩|お客様|お客さま)/u.exec(text);
  const to = person ? `${person[1]}${person[2]}` : '（相手の名前）';
  const topic = /(?:に|へ)([^、。]{2,20}?)(?:の|を)(?:お礼|お詫び|お祝い|日程|連絡|断|ことわ|謝)/u.exec(text)?.[1]?.replace(/^(?:の|を)/u, '');
  const about = topic && !/(さん|様|先生)$/u.test(topic) ? `${topic}の件` : LETTER_ABOUT[kind[0]];
  const forms = LETTERS[kind[0]];
  return done('letter', kind[2], `${kind[2]}の文を、ていねいな形と、くだけた形で作りました。`, [
    { kind: 'letter', title: 'ていねい', text: forms.polite(to, about) },
    { kind: 'letter', title: 'くだけた形', text: forms.casual(to, about) },
    { kind: 'text', text: '送る前に、相手の名前と用件を確かめてください。Noah は送信しません。' },
  ]);
};

/* ---------- しんこきゅう ---------- */

const breath: Tool = () => done('breath', '1分のしんこきゅう', '4秒吸って、7秒止めて、8秒吐きます。3回くり返しましょう。', [
  { kind: 'breath', cycles: 3, inhale: 4, hold: 7, exhale: 8 },
  { kind: 'text', text: '苦しい時は、止める時間を短くしてください。つらさが続く時は、医師に相談してください。' },
]);

/* ---------- もちもの ---------- */

const pack: Tool = (raw, now) => {
  const text = raw.normalize('NFKC');
  const nights = /日帰り/u.test(text) ? 0 : Math.min(30, Math.max(0, noahFindNumber(text, '泊') ?? 1));
  const month = now.getMonth() + 1;
  const cold = /冬|寒|スキー|雪/u.test(text) || (!/夏|暑/u.test(text) && [11, 12, 1, 2, 3].includes(month));
  const hot = /夏|暑|海|プール/u.test(text) || (!cold && [6, 7, 8, 9].includes(month));
  const groups: NoahInstantBlock[] = [
    { kind: 'list', title: 'かならず', check: true, items: ['財布', 'スマホ', '充電器', '家の鍵', 'ハンカチ・ティッシュ', '常備薬'] },
  ];
  if (nights > 0) {
    groups.push({ kind: 'list', title: `着る物（${nights} 泊）`, check: true, items: [
      `下着 ${nights} 組`, `くつ下 ${nights} 足`, `着替え ${Math.min(nights, 4)} 組`, '寝る時の服',
      ...(cold ? ['上着', '手ぶくろ・マフラー'] : []), ...(hot ? ['帽子', '日焼け止め'] : []),
    ] });
    groups.push({ kind: 'list', title: '洗面', check: true, items: ['歯ブラシ', '洗顔・化粧水', 'タオル', 'ひげそり・ヘアゴム'] });
  }
  const extras: [RegExp, string, string[]][] = [
    [/出張|仕事|会議/u, '仕事', ['名刺', 'パソコンと充電器', '資料', '身分証']],
    [/温泉|銭湯|サウナ/u, '温泉', ['タオル（大・小）', '替えの下着', '小銭', 'ビニール袋']],
    [/海|プール/u, '海・プール', ['水着', 'ビーチサンダル', 'ぬれた物を入れる袋', '飲み物']],
    [/キャンプ|山|登山|ハイキング/u, '山・キャンプ', ['雨具', 'ライト', '虫よけ', '飲み物と行動食', 'モバイルバッテリー']],
    [/海外|パスポート|国際線/u, '海外', ['パスポート', '変換プラグ', '保険の証書', 'クレジットカード', '現地のお金']],
    [/子連れ|子ども|子供|赤ちゃん|ベビー/u, '子ども', ['着替え（多め）', 'おやつ', 'おむつ・おしりふき', '保険証', 'お気に入りのおもちゃ']],
  ];
  for (const [pattern, title, items] of extras) if (pattern.test(text)) groups.push({ kind: 'list', title, check: true, items });
  const total = groups.reduce((sum, block) => sum + (block.kind === 'list' ? block.items.length : 0), 0);
  return done('pack', nights === 0 ? '日帰りのもちもの' : `${nights} 泊のもちもの`, `持ち物は ${total} 個です。出る前に、上から順に確かめましょう。`, groups);
};

/* ---------- たんごカード ---------- */

const cards: Tool = (raw) => {
  const body = raw.normalize('NFKC').replace(/^.*?(?:単語カード|たんごカード|暗記カード|フラッシュカード)(?:に|を)?(?:して|作って|つくって)?[。:：\s]*/u, '');
  const pairs = body.split(/[\n、,;；]/u).map((line) => {
    const cut = /^(.+?)\s*(?:=|＝|:|：|→|->|は)\s*(.+)$/u.exec(line.trim()) ?? /^(\S+)\s+(.+)$/u.exec(line.trim());
    return cut ? { front: cut[1].trim(), back: cut[2].trim() } : null;
  }).filter((pair): pair is { front: string; back: string } => !!pair && pair.front.length > 0 && pair.back.length > 0 && pair.front.length <= 60 && pair.back.length <= 120);
  if (pairs.length < 2) return ask('cards', 'たんごカード', '覚えたい言葉と意味を、続けて教えてください。例：「apple りんご、river 川、quiet 静かな」');
  return done('cards', `たんごカード（${pairs.length} 枚）`, `${pairs.length} 枚のカードができました。おもてを見て、うらを思い出しましょう。`, [
    { kind: 'cards', cards: pairs.slice(0, 60) },
  ]);
};

/* ---------- そうじ: 今日の 15 分 ---------- */

const CLEAN: [string, string[]][] = [
  ['寝室と空気の入れ替え', ['窓を開ける', '布団・シーツを整える', '床の物を元に戻す']],
  ['玄関', ['靴をしまう', 'たたきを掃く', 'ドアの取っ手をふく']],
  ['トイレ', ['便器をこする', '床と便座をふく', 'ペーパーを足す']],
  ['洗面所', ['鏡をふく', '洗面台をこする', 'タオルを替える']],
  ['キッチン', ['シンクを洗う', 'コンロをふく', '冷蔵庫の古い物を出す']],
  ['リビング', ['テーブルの物を元に戻す', '床に掃除機をかける', 'ゴミをまとめる']],
  ['お風呂', ['浴槽をこする', '排水口の髪を取る', '鏡と蛇口をふく']],
];

const clean: Tool = (_text, now) => {
  const [place, steps] = CLEAN[now.getDay()];
  return done('clean', `今日は${place}`, `今日は${place}を15分だけやりましょう。`, [
    { kind: 'big', text: place, note: `${WEEKDAYS[now.getDay()]}曜日の 15 分` },
    { kind: 'list', title: '5 分ずつ', items: steps, check: true },
    { kind: 'timer', seconds: 15 * 60 },
  ]);
};

/* ---------- タイマー ---------- */

const timer: Tool = (raw) => {
  const text = raw.normalize('NFKC');
  const hours = noahFindNumber(text, '時間') ?? 0;
  const minutes = noahFindNumber(text, '分') ?? (/半/u.test(text) && hours ? 30 : 0);
  const seconds = noahFindNumber(text, '秒') ?? 0;
  let total = Math.round(hours * 3600 + minutes * 60 + seconds);
  if (total <= 0 && /カップ(?:麺|めん|ラーメン)|カップヌードル/u.test(text)) total = 180;
  if (total <= 0) return ask('timer', 'タイマー', '何分はかりますか？例：「3分」「1時間半」');
  if (total > 24 * 3600) return ask('timer', 'タイマー', '24 時間までの長さで教えてください。');
  const label = [Math.floor(total / 3600) ? `${Math.floor(total / 3600)}時間` : '', Math.floor((total % 3600) / 60) ? `${Math.floor((total % 3600) / 60)}分` : '', total % 60 ? `${total % 60}秒` : ''].join('');
  return done('timer', `${label}のタイマー`, `${label}はかります。この画面を開いたままにしてください。`, [
    { kind: 'timer', seconds: total },
    { kind: 'text', text: 'この画面を閉じると、止まります。' },
  ]);
};

const TOOLS: Record<NoahInstantId, Tool> = { pick, list, split, days, menu, snack, letter, breath, pack, cards, clean, timer };

/** その場で答える。知らない名前の時は null（呼ぶ側の誤りを、作り話の答えで隠さない）。 */
export function noahInstant(tool: string, text: string, now: Date): NoahInstantResult | null {
  if (!(NOAH_INSTANT_IDS as readonly string[]).includes(tool)) return null;
  const input = text.slice(0, 2000);
  return TOOLS[tool as NoahInstantId](input, now);
}

/** 親子の記録（家系図）。子は、親の関数を実際に使っている物だけを書く（記録に無い親は出さない）。 */
export const NOAH_INSTANT_PARENTS: Partial<Record<NoahInstantId, NoahInstantId[]>> = {
  // こんだて = 日で決まる選び方（きめる）＋ 買い物の一覧（やること の一覧の形）
  menu: ['pick', 'list'],
  // たべたい = 日で決まる選び方（きめる）
  snack: ['pick'],
  // もちもの = 確かめる一覧（やること の一覧の形）
  pack: ['list'],
  // そうじ = 一覧（やること）＋ タイマー
  clean: ['list', 'timer'],
};

/** 言葉の中に、その Agent が答えを作れる材料があるか（聞き返さずに答えられるか）。 */
export function noahInstantReady(tool: NoahInstantId, text: string, now: Date): boolean {
  const result = noahInstant(tool, text, now);
  return !!result && !result.ask;
}

export { noahWishFold };
