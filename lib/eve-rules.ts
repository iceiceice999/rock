// 本人が 1 回書く決まりのファイル（EVE.md）を読む。純粋な関数だけで、ファイルも時刻も読まない。
// 1 行でも読めなければ、全体を使わない。誤りの文には行の番号だけを入れ、行の中身は入れない。
import { checkCrew, CREW_WORK, crewEngine, type Crew, type CrewWork } from './eve-crew.ts';
import type { HandoffCause } from './eve-handoff.ts';
import { DEFAULT_SEARCH_HOSTS, SEARCH_PLACES, type SearchHost } from './eve-search-places.ts';
import { isPictureModel, isPicturePort, PICTURE_SIZES, type EveDraw } from './eve-team.ts';

export const EVE_RULES_NAME = 'EVE.md';
export const EVE_RULES_MAX_CHARS = 65536;
export type OutsideRule = { ask: 'each' } | { ask: 'standing'; perDay: number };
export type StopChoice = 'continue' | 'stop';
export type EveRules = {
  crew: Crew | null; // 役割表の節が無ければ null
  outside: { codex: OutsideRule; codexCharsPerDay: number | null }; // null は「上限を決めていない」
  stops: Record<HandoffCause, StopChoice>;
  places: SearchHost[] | null; // 調べ物で読む場所の節が無ければ null（既定の場所）
  picture: EveDraw | null; // 絵の節が無ければ null（絵の仕事は使えない）
};

function sealed({ crew, outside, stops, places, picture }: EveRules): EveRules {
  if (crew) Object.freeze(crew.seats);
  Object.freeze(outside.codex);
  if (places) Object.freeze(places);
  if (picture) Object.freeze(picture);
  return Object.freeze({ crew: crew && Object.freeze(crew), outside: Object.freeze(outside), stops: Object.freeze(stops), places, picture });
}
const plain = (): EveRules => ({
  crew: null,
  outside: { codex: { ask: 'each' }, codexCharsPerDay: null },
  stops: { timeout: 'continue', empty: 'continue', unreachable: 'continue', offline: 'continue', 'signed-out': 'continue',
    unanswered: 'continue', 'over-budget': 'continue', resting: 'continue' },
  places: null,
  picture: null,
});
/** 決まりのファイルが無い時の決まり。 */
export const EVE_RULES_DEFAULT: EveRules = sealed(plain());

const SECTIONS = ['役割表', '外のモデル', '止まった時', '調べ物で読む場所', '絵', '断られた時'] as const;
type Section = (typeof SECTIONS)[number];
const WORK_NAMES = new Map<string, CrewWork>([
  ['設計', 'design'], ['コード', 'code'], ['文章', 'write'], ['調べ物', 'search'], ['雑用', 'chores'],
  ...CREW_WORK.map((work): [string, CrewWork] => [work, work]),
]);
const STOP_NAMES = new Map<string, readonly HandoffCause[]>([
  ['返事が無い時', ['timeout', 'empty', 'unreachable', 'resting']],
  ['ネットにつながっていない時', ['offline']],
  ['ログインを確かめられない時', ['signed-out']],
  ['本人の確認が無い時', ['unanswered']],
  ['送る上限に届いた時', ['over-budget']],
]);
const STOP_VALUES = new Map<string, StopChoice>([['端末のモデルで続ける', 'continue'], ['止める', 'stop']]);

const PLACE_NAMES = new Map<string, SearchHost>(SEARCH_PLACES.map(place => [place.name, place.host]));

function readOutside(value: string): OutsideRule | null {
  const text = value.replace(/\s/gu, '');
  if (text === '毎回確認する') return { ask: 'each' };
  const perDay = Number(/^確認なしで渡す\(1日(\d{1,3})回まで\)$/u.exec(text)?.[1]);
  return perDay >= 1 && perDay <= 200 ? { ask: 'standing', perDay } : null;
}
function readChars(value: string): number | null {
  const chars = Number(/^1日(\d{4,7})字まで$/u.exec(value.replace(/[\s,]/gu, ''))?.[1]);
  return chars >= 1000 && chars <= 5_000_000 ? chars : null;
}

const PICTURE_NAMES = ['絵の口', '絵のモデル', '大きさ'];

export function readEveRules(text: string): EveRules {
  if (typeof text !== 'string' || text.includes('\0') || text.length > EVE_RULES_MAX_CHARS)
    throw Error('決まりのファイルを読めません。大きさと文字を確かめてください。');
  const rules = plain();
  const seats = Object.fromEntries(CREW_WORK.map(work => [work, 'qwen'])) as Crew['seats'];
  const sections = new Set<Section>();
  const names = new Set<string>();
  const places = new Set<SearchHost>(DEFAULT_SEARCH_HOSTS);
  const picture: { port?: number; model?: string; size: string } = { size: '1024x1024' };
  let section: Section | undefined;

  for (const [index, raw] of text.split(/\r?\n/u).entries()) {
    const line = raw.trim().normalize('NFKC').trim();
    const fail = (message: string) => Error((index + 1) + ' 行目' + message);
    if (!line || line.startsWith('>') || line.startsWith('# ')) continue;
    if (line.startsWith('## ')) {
      const title = line.slice(3).trim();
      section = SECTIONS.find(name => name === title);
      if (!section) throw fail(': 節の名前は ' + SECTIONS.join(' / ') + ' から選んでください。');
      if (sections.has(section)) throw fail(': 同じ節を 2 回書けません。');
      sections.add(section);
      names.clear();
      continue;
    }
    if (!line.startsWith('- ')) throw fail('を読めません。メモは行の頭に「>」を付けてください。');
    if (!section) throw fail(': 決まりの行は、節（## で始まる行）の下に書いてください。');
    // 席の名前（ollama/モデル名:版）にも「:」があるため、最初の 1 つだけで分ける。
    const at = line.indexOf(':');
    const name = at < 0 ? '' : line.slice(2, at).trim();
    const value = line.slice(at + 1).trim();
    if (!name || !value) throw fail(': 「- 名前: 値」の形で書いてください。');
    // 設計 と design のように、書き方が違っても同じ物は同じ名前と数える。
    const key = section === '役割表' ? WORK_NAMES.get(name) ?? name : section === '外のモデル' ? name.toLowerCase().replace(/\s/gu, '') : name;
    if (names.has(key)) throw fail(': 同じ名前を 2 回書けません。');
    names.add(key);

    if (section === '役割表') {
      const work = WORK_NAMES.get(name);
      if (!work) throw fail(': 仕事の種類は 設計 / コード / 文章 / 調べ物 / 雑用 から選んでください。');
      if (value.toLowerCase() === 'claude') throw fail(': Claude は役割表に入れられません（2026-12-24 の決め）。');
      const engine = crewEngine(value);
      if (!engine)
        throw fail(': モデルは qwen / qwen2.5:1.5b / qwen3:4b / huihui / codex / ollama/モデル名:版 から選んでください。');
      // 設計は、本人が計画を採用する前に動く。ファイルに書くと、確かめる機会が無いまま目標が外へ出る。
      if (work === 'design' && engine.external)
        throw fail(': 設計は端末の中のモデルで行います。codex は設計に書けません。');
      seats[work] = value;
    } else if (section === '外のモデル') {
      if (key.startsWith('claude')) throw fail(': Claude へ渡す決まりは書けません。');
      if (key === 'codexに送る量') {
        const chars = readChars(value);
        if (!chars) throw fail(': 「1日200000字まで」の形で書いてください。数は 1000 から 5000000 です。');
        rules.outside.codexCharsPerDay = chars;
      } else {
        if (key !== 'codex') throw fail(': 外のモデルの行は「codex」と「codex に送る量」だけです。');
        const rule = readOutside(value);
        if (!rule) throw fail(': 「毎回確認する」か「確認なしで渡す（1日20回まで）」の形で書いてください。回数は 1 から 200 です。');
        rules.outside.codex = rule;
      }
    } else if (section === '止まった時') {
      const causes = STOP_NAMES.get(name);
      if (!causes) throw fail(': 名前は ' + [...STOP_NAMES.keys()].join(' / ') + ' から選んでください。');
      const choice = STOP_VALUES.get(value);
      if (!choice) throw fail(': 値は「端末のモデルで続ける」か「止める」です。');
      for (const cause of causes) rules.stops[cause] = choice;
    } else if (section === '調べ物で読む場所') {
      const host = PLACE_NAMES.get(name);
      if (!host) throw fail(': 読む場所は ' + [...PLACE_NAMES.keys()].join(' / ') + ' から選んでください。');
      if (value === '読む') places.add(host);
      else if (value === '読まない') places.delete(host);
      else throw fail(': 値は「読む」か「読まない」です。');
    } else if (section === '絵') {
      if (!PICTURE_NAMES.includes(name)) throw fail(': 絵の節に書けるのは、' + PICTURE_NAMES.join(' / ') + ' です。');
      if (name === '絵の口') {
        // つなぐ先は、いつもこの端末の中。ここに書けるのは番号だけ。
        const port = /^[1-9]\d{3,4}$/u.test(value) ? Number(value) : 0;
        if (!isPicturePort(port)) throw fail(': 絵の口は、1024 から 65535 の番号で書いてください（11434 は使えません）。');
        picture.port = port;
      } else if (name === '絵のモデル') {
        if (!isPictureModel(value)) throw fail(': 絵のモデルの名前は、英数字と . _ - で 60 文字までです。');
        picture.model = value;
      } else {
        const size = PICTURE_SIZES.find(each => each === value.toLowerCase().replace('×', 'x'));
        if (!size) throw fail(': 大きさは ' + PICTURE_SIZES.join(' / ') + ' から選んでください。');
        picture.size = size;
      }
    } else if (name !== '断られた時' || value !== '止めて本人に出す')
      throw fail(': 断られた工程は、別のモデルへ回せません。書けるのは「- 断られた時: 止めて本人に出す」だけです。');
  }
  if (sections.has('役割表')) rules.crew = checkCrew({ name: EVE_RULES_NAME, seats });
  if (sections.has('調べ物で読む場所')) {
    if (!places.size) throw Error('「## 調べ物で読む場所」で、読む場所が 1 つもありません。');
    rules.places = [...PLACE_NAMES.values()].filter(host => places.has(host));
  }
  if (sections.has('絵')) {
    const { port, model, size } = picture;
    if (port === undefined || model === undefined) throw Error('「## 絵」には、絵の口と絵のモデルの 2 行が要ります。');
    rules.picture = { port, model, size };
  }
  return sealed(rules);
}

/** 読み取った決まりを、本人が確かめる文にする。 */
export function describeEveRules({ crew, outside, stops, places, picture }: EveRules): string[] {
  const { codex, codexCharsPerDay } = outside;
  const hosts = places ?? DEFAULT_SEARCH_HOSTS;
  return [
    '役割表: ' + (crew
      ? '設計 ' + crew.seats.design + '・コード ' + crew.seats.code + '・文章 ' + crew.seats.write +
        '・調べ物 ' + crew.seats.search + '・雑用 ' + crew.seats.chores
      : '書いていません（端末の中の自動の選び方を使います）'),
    'Codex へ渡す時: ' + (codex.ask === 'standing'
      ? '確認なしで渡します（1 日 ' + codex.perDay + ' 回まで）' : '毎回、Mac の窓で確認します'),
    'Codex へ送る量: ' + (codexCharsPerDay === null
      ? '上限を決めていません' : '1 日 ' + codexCharsPerDay + ' 字まで（届いた後は、確認なしでは送りません）'),
    ...[...STOP_NAMES].map(([name, [cause]]) =>
      name + ': ' + (stops[cause] === 'stop' ? '止めます' : '端末のモデルで続けます')),
    '調べ物で読む場所: ' + SEARCH_PLACES.filter(place => hosts.includes(place.host)).map(place => place.name).join('・'),
    '絵: ' + (picture ? picture.model + '（この端末の ' + picture.port + ' 番の口。' + picture.size + '）'
      : '書いていません（絵の仕事は使えません）'),
    '断られた時: 止めて本人に出します（変えられません）',
  ];
}

const LINE = '[\\-\\u2010-\\u2015\\u2212\\u30FC]';
const PERSONAL_MARKS = [
  /[@〒]/u,
  /\p{Nd}{6,}/u,
  new RegExp('\\p{Nd}{2,4}' + LINE + '\\p{Nd}{2,4}' + LINE + '\\p{Nd}{3,4}', 'u'), // 電話番号の形
  new RegExp('(?<!\\p{Nd})\\p{Nd}{3}' + LINE + '\\p{Nd}{4}(?!\\p{Nd})', 'u'), // 郵便番号の形
  /[A-Za-z0-9_-]{32,}/u, // API の鍵・トークンらしい、長い並び
];
/** メール・電話番号・郵便番号・長い番号・鍵らしい文字があるか。あらい網で、確認なしで渡すかどうかにだけ使う。 */
export function hasPersonalMarks(text: string): boolean {
  if (typeof text !== 'string') return true; // 分からない時は、確認する側へ倒す。
  const plainText = text.normalize('NFKC');
  return PERSONAL_MARKS.some(mark => mark.test(plainText));
}
