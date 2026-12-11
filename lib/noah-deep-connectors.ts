/**
 * 奥の入口の「接続口」（task 260。式の正本は docs/noah/spec-260-deep-bridge.md の 4 章）。
 *
 * 接続口 ＝ 1 つの場所への、決まったたずね方と読み方。URL を作る式と、返った文を読む式だけを持つ。LLM は使わない。
 * 通信はしない。通信は、たずね役（lib/noah-deep-run.ts）が、渡した get で行う（送る相手・間隔・打ち切り・大きさを、そこで守る）。
 *
 * 決まり:
 *  - 相手から来た文は、タグを消して、文字としてだけ持つ（noahDeepPlain）。画面は HTML として入れない。
 *  - 資料のリンクは、その場所の linkHosts にある host の https: の URL だけ（noahDeepLinkOk）。
 *  - 1 件だけ形が違う時は、その 1 件を飛ばす。全体の形が違う時だけ NoahDeepShapeError。
 *  - エラーの文に、言葉や URL を入れない。
 */

import { noahDeepPlace, type NoahDeepKind } from './noah-deep-places.ts';

/** 1 つの場所から出す数。 */
export const NOAH_DEEP_PER_PLACE = 5;

/** 資料 1 件。 */
export type NoahDeepRecord = {
  /** 場所の id。 */
  place: string;
  kind: NoahDeepKind;
  /** 題（160 字まで）。 */
  title: string;
  /** 発言した人・書いた人（80 字まで）。 */
  by: string | null;
  /** 会議・掲載誌・法令の番号（120 字まで）。 */
  where: string | null;
  /** YYYY-MM-DD・YYYY-MM・YYYY のどれか。 */
  date: string | null;
  /** 短い抜粋（140 字まで）。 */
  excerpt: string | null;
  /** 元の頁（https: で、その場所の linkHosts の host だけ）。 */
  url: string;
  /** 変わらない番号（120 字まで）。 */
  ref: string;
};

/** たずね役が渡す、1 回の通信。返るのは、状態の番号と中身の文。送る相手・間隔・打ち切りは、たずね役が守る。 */
export type NoahDeepGet = (url: string, accept: string) => Promise<{ status: number; text: string }>;

export type NoahDeepConnector = {
  /** 場所の id。 */
  place: string;
  /** たずねてよい host。 */
  hosts: readonly string[];
  /** 資料のリンクにしてよい host。 */
  linkHosts: readonly string[];
  /** その場所の言語の言葉（noahDeepQuery の答え）で、たずねて読む。 */
  run(words: readonly string[], get: NoahDeepGet): Promise<NoahDeepRecord[]>;
};

/** 相手が 2xx でない状態を返した。 */
export class NoahDeepStatusError extends Error {
  status: number;
  constructor(status: number) {
    super(`相手が状態 ${Number.isFinite(status) ? status : 0} を返しました。`);
    this.name = 'NoahDeepStatusError';
    this.status = status;
  }
}

/** 返った物が、JSON や XML として読めない・要る欄が無い。 */
export class NoahDeepShapeError extends Error {
  constructor(message = '返った物の形が違います。') {
    super(message);
    this.name = 'NoahDeepShapeError';
  }
}

// ---------------------------------------------------------------------------
// 共通の式
// ---------------------------------------------------------------------------

const ENTITIES: Readonly<Record<string, string>> = Object.freeze({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" });

/** 字（コードポイント）で max までに切る。 */
const cut = (value: string, max: number) => (value.length <= max ? value : Array.from(value).slice(0, max).join(''));

/**
 * 相手の文を、文字だけにする。文字列でなければ空。< から > までを、消える物が無くなるまで消す。6 つの文字参照を 1 回だけ字に戻す
 * （戻した後の < > は字として残る。画面は文字としてだけ出すので、タグにはならない）。
 * 制御文字と改行を空白にし、続く空白を 1 つにし、前後を取り、字で max までに切る。
 */
export function noahDeepPlain(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  // < から > までを、消える物が無くなるまで消す（1 回だけだと「<<x>script>」が「<script>」の形で残るため）。
  let text = value;
  for (let previous = ''; previous !== text; ) {
    previous = text;
    text = text.replace(/<[^>]*>/gu, '');
  }
  const plain = text
    .replace(/&(amp|lt|gt|quot|#39|apos);/gu, (_, name: string) => ENTITIES[name])
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return cut(plain, Math.max(0, Math.floor(max)));
}

/**
 * 抜粋。文字だけにした文の中で、言葉のどれかが最初に出る所の 50 字前から max 字を取る。
 * 前を切った時は頭に「…」、後ろを切った時は末尾に「…」を付ける（「…」も max の内）。言葉が 1 つも無ければ、頭から取る。
 */
export function noahDeepExcerpt(text: unknown, terms: readonly string[] = [], max = 140): string {
  const chars = Array.from(noahDeepPlain(text, Number.MAX_SAFE_INTEGER));
  const limit = Math.max(2, Math.floor(max));
  if (chars.length <= limit) return chars.join('');
  // 位置は字（コードポイント）で数える。大文字と小文字は比べない（字の数が変わる時だけ、そのまま比べる）。
  const plain = chars.join('');
  const lower = plain.toLowerCase();
  const hay = lower.length === plain.length ? lower : plain;
  let first = -1;
  for (const term of Array.isArray(terms) ? terms : []) {
    if (typeof term !== 'string' || !term.trim()) continue;
    const needle = hay === lower ? term.trim().toLowerCase() : term.trim();
    const index = hay.indexOf(needle);
    if (index >= 0 && (first < 0 || index < first)) first = index;
  }
  const at = first < 0 ? 0 : Array.from(plain.slice(0, first)).length;
  const start = Math.max(0, at - 50);
  const front = start > 0;
  let room = limit - (front ? 1 : 0);
  const back = start + room < chars.length;
  if (back) room -= 1;
  return `${front ? '…' : ''}${chars.slice(start, start + room).join('')}${back ? '…' : ''}`;
}

/** 資料のリンクにしてよい URL か。読めて、https:、host が hosts にあり、名前とパスワードと、決まっていない番号の口が無い。 */
export function noahDeepLinkOk(url: unknown, hosts: readonly string[]): boolean {
  if (typeof url !== 'string' || !Array.isArray(hosts)) return false;
  let parsed: URL;
  try { parsed = new URL(url); } catch { return false; }
  return parsed.protocol === 'https:' && hosts.includes(parsed.hostname) && !parsed.username && !parsed.password && parsed.port === '';
}

const DATE = /^\d{4}(?:-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?)?$/u;
const KINDS: readonly string[] = ['law', 'minutes', 'paper', 'statistics', 'dataset', 'library', 'filing', 'court', 'patent', 'gazette', 'archive'];

/** 資料の形の誤りを、文の一覧で返す。リンクの host は、その場所の接続口の linkHosts で確かめる。誤りが無ければ空。 */
export function noahDeepRecordProblems(record: unknown): string[] {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return ['資料の形が違います。'];
  const value = record as Record<string, unknown>;
  const problems: string[] = [];
  const connector = typeof value.place === 'string' && Object.hasOwn(NOAH_DEEP_CONNECTORS, value.place) ? NOAH_DEEP_CONNECTORS[value.place] : null;
  if (!connector) problems.push('場所の id が、接続口のある場所ではありません。');
  const place = noahDeepPlace(value.place);
  if (typeof value.kind !== 'string' || !KINDS.includes(value.kind) || (place && place.kind !== value.kind)) problems.push('種類が、場所の種類と違います。');
  const field = (key: string, max: number, nullable: boolean) => {
    const item = value[key];
    if (item === null && nullable) return;
    if (typeof item !== 'string' || !item.trim() || Array.from(item).length > max) problems.push(`${key} は ${max} 字までの文${nullable ? '（無ければ null）' : ''}です。`);
  };
  field('title', 160, false);
  field('by', 80, true);
  field('where', 120, true);
  field('excerpt', 140, true);
  field('ref', 120, false);
  if (value.date !== null && (typeof value.date !== 'string' || !DATE.test(value.date))) problems.push('date は YYYY-MM-DD・YYYY-MM・YYYY か null です。');
  if (!noahDeepLinkOk(value.url, connector?.linkHosts ?? [])) problems.push('url は、その場所の linkHosts にある https: の URL です。');
  return problems;
}

// ---------------------------------------------------------------------------
// 場所ごとの式
// ---------------------------------------------------------------------------

const JSON_ACCEPT = 'application/json';
const ATOM_ACCEPT = 'application/atom+xml';

/** JSON の文を読む。読めなければ NoahDeepShapeError。 */
function parseJson(body: unknown): unknown {
  if (typeof body !== 'string') throw new NoahDeepShapeError();
  try { return JSON.parse(body); } catch { throw new NoahDeepShapeError('JSON として読めません。'); }
}
const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const str = (value: unknown) => (typeof value === 'string' ? value : '');
/** 欄の文を、文字だけにして max まで。空なら null。 */
const optional = (value: unknown, max: number) => noahDeepPlain(value, max) || null;
/** 名前の後ろに「 ほか」を付けても max を超えないようにする。 */
const withOthers = (name: string, others: boolean, max: number) => {
  const suffix = others ? ' ほか' : '';
  const plain = noahDeepPlain(name, max - suffix.length);
  return plain ? `${plain}${suffix}` : null;
};
const isoDay = (value: unknown) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value) && DATE.test(value) ? value : null);
/** 言葉を空白でつなぐ（その場所の言語の言葉だけが来る）。 */
const joinWords = (words: readonly string[]) => (Array.isArray(words) ? words : []).filter((word) => typeof word === 'string' && word.trim()).map((word) => word.trim()).join(' ');

/** 資料を、形の確かめに通った物だけ、5 件までにする。 */
const finish = (records: NoahDeepRecord[]) => records.filter((record) => noahDeepRecordProblems(record).length === 0).slice(0, NOAH_DEEP_PER_PLACE);
/** 状態が 2xx でなければ NoahDeepStatusError。 */
const requireOk = (status: number) => { if (!(status >= 200 && status < 300)) throw new NoahDeepStatusError(status); };

// 4.1 国会会議録 ---------------------------------------------------------------

/** 国会会議録の、発言をたずねる URL。言葉を空白でつなぐと、全部を含む発言だけが返る。 */
export function noahDeepKokkaiUrl(words: readonly string[]): string {
  return `https://kokkai.ndl.go.jp/api/speech?any=${encodeURIComponent(joinWords(words))}&maximumRecords=5&recordPacking=json`;
}

/** 国会会議録の答えを読む。「会議録情報」（会議の頭の記録で、発言ではない）は飛ばす。並びは相手が返した順。 */
export function noahDeepKokkaiParse(body: string, words: readonly string[] = []): NoahDeepRecord[] {
  const value = parseJson(body);
  if (!isObject(value) || typeof value.numberOfRecords !== 'number') throw new NoahDeepShapeError();
  if (value.speechRecord === undefined || value.speechRecord === null) return [];
  if (!Array.isArray(value.speechRecord)) throw new NoahDeepShapeError();
  const records: NoahDeepRecord[] = [];
  for (const item of value.speechRecord) {
    if (!isObject(item) || item.speaker === '会議録情報') continue;
    const speaker = str(item.speaker);
    const note = str(item.speakerPosition) || str(item.speakerGroup);
    // 発言の頭の「○…　」（発言者の印。最初の全角の空白まで）を、抜粋に入れない。
    const speech = str(item.speech).replace(/^\s*○[^　]*　/u, '');
    records.push({
      place: 'kokkai',
      kind: 'minutes',
      title: noahDeepPlain([str(item.nameOfHouse), str(item.nameOfMeeting), str(item.issue)].filter(Boolean).join(' '), 160),
      by: speaker ? optional(note ? `${speaker}（${note}）` : speaker, 80) : null,
      where: typeof item.session === 'number' && Number.isInteger(item.session) ? `第${item.session}回国会` : null,
      date: isoDay(item.date),
      excerpt: noahDeepExcerpt(speech, words) || null,
      url: str(item.speechURL),
      ref: noahDeepPlain(item.speechID, 120),
    });
  }
  return finish(records);
}

// 4.2 e-Gov 法令 ---------------------------------------------------------------

/** 法令の、条文をたずねる URL。言葉を空白でつなぐと、全部を含む条文だけが返る。 */
export function noahDeepEgovLawUrl(words: readonly string[]): string {
  return `https://laws.e-gov.go.jp/api/2/keyword?keyword=${encodeURIComponent(joinWords(words))}&limit=5`;
}

/** 法令の 0 件の答え（HTTP 404 と code 404001）か。 */
function egovEmpty(status: number, body: string): boolean {
  if (status !== 404) return false;
  try {
    const value: unknown = JSON.parse(body);
    return isObject(value) && value.code === '404001';
  } catch {
    return false;
  }
}

/** 法令の答え（2xx の物）を読む。抜粋は、当たった言葉を囲む <span> を消した文。 */
export function noahDeepEgovLawParse(body: string): NoahDeepRecord[] {
  const value = parseJson(body);
  if (!isObject(value) || !Array.isArray(value.items)) throw new NoahDeepShapeError();
  const records: NoahDeepRecord[] = [];
  for (const item of value.items) {
    if (!isObject(item) || !isObject(item.law_info) || !isObject(item.revision_info)) continue;
    const lawId = str(item.law_info.law_id);
    if (!/^[A-Z0-9]{10,20}$/u.test(lawId)) continue;
    const sentence = Array.isArray(item.sentences) && isObject(item.sentences[0]) ? item.sentences[0].text : null;
    records.push({
      place: 'egov-law',
      kind: 'law',
      title: noahDeepPlain(item.revision_info.law_title, 160),
      by: null,
      where: optional(item.law_info.law_num, 120),
      date: isoDay(item.revision_info.amendment_enforcement_date) ?? isoDay(item.law_info.promulgation_date),
      excerpt: optional(sentence, 140),
      url: `https://laws.e-gov.go.jp/law/${lawId}`,
      ref: noahDeepPlain(item.revision_info.law_revision_id, 120),
    });
  }
  return finish(records);
}

// 4.3 PubMed ---------------------------------------------------------------

/** PubMed の 1 回目（番号を探す）の URL。 */
export function noahDeepPubmedSearchUrl(words: readonly string[]): string {
  return `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=5&sort=relevance&term=${encodeURIComponent(joinWords(words))}`;
}

/** PubMed の 1 回目の答えから、番号（数字 1〜10 桁）を 5 つまで取る。 */
export function noahDeepPubmedIds(body: string): string[] {
  const value = parseJson(body);
  if (!isObject(value) || !isObject(value.esearchresult)) throw new NoahDeepShapeError();
  const list = value.esearchresult.idlist;
  if (list === undefined) return [];
  if (!Array.isArray(list)) throw new NoahDeepShapeError();
  const ids: string[] = [];
  for (const id of list) if (typeof id === 'string' && /^\d{1,10}$/u.test(id) && !ids.includes(id)) ids.push(id);
  return ids.slice(0, NOAH_DEEP_PER_PLACE);
}

/** PubMed の 2 回目（番号の中身を読む）の URL。番号は確かめた物だけを使う。 */
export function noahDeepPubmedSummaryUrl(ids: readonly string[]): string {
  const safe = (Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && /^\d{1,10}$/u.test(id)).slice(0, NOAH_DEEP_PER_PLACE);
  return `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${safe.join(',')}`;
}

const MONTHS: Readonly<Record<string, string>> = Object.freeze({
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
});

/**
 * PubMed の日付を読む。「2024 May 18」→ 2024-05-18、「2024 May」→ 2024-05、「2024」→ 2024。
 * 「2024 Spring」「2024 Jan-Feb」のように月が読めない時は年だけ。年が読めない時は null。
 */
export function noahDeepPubmedDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const [year, month, day] = value.trim().split(/\s+/u);
  if (!year || !/^\d{4}$/u.test(year)) return null;
  const mm = month ? MONTHS[month] : undefined;
  if (!mm) return year;
  if (day && /^\d{1,2}$/u.test(day) && Number(day) >= 1 && Number(day) <= 31) return `${year}-${mm}-${day.padStart(2, '0')}`;
  return `${year}-${mm}`;
}

/** PubMed の 2 回目の答えを、1 回目の番号の順に読む。 */
export function noahDeepPubmedParse(body: string, ids: readonly string[]): NoahDeepRecord[] {
  const value = parseJson(body);
  if (!isObject(value) || !isObject(value.result)) throw new NoahDeepShapeError();
  const result = value.result;
  const records: NoahDeepRecord[] = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    if (typeof id !== 'string' || !/^\d{1,10}$/u.test(id) || !Object.hasOwn(result, id)) continue;
    const item = result[id];
    if (!isObject(item)) continue;
    const authors = Array.isArray(item.authors) ? item.authors.filter(isObject) : [];
    records.push({
      place: 'pubmed',
      kind: 'paper',
      title: noahDeepPlain(item.title, 160),
      by: authors.length ? withOthers(str(authors[0].name), authors.length >= 2, 80) : null,
      where: optional(item.fulljournalname, 120) ?? optional(item.source, 120),
      date: noahDeepPubmedDate(item.pubdate),
      excerpt: null,
      url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
      ref: `PMID:${id}`,
    });
  }
  return finish(records);
}

// 4.4 Crossref ---------------------------------------------------------------

/** Crossref の、目録をたずねる URL。 */
export function noahDeepCrossrefUrl(words: readonly string[]): string {
  return `https://api.crossref.org/works?rows=5&select=DOI,title,author,issued,container-title,type,URL,publisher&query.bibliographic=${encodeURIComponent(joinWords(words))}`;
}

const DOI = /^10\.\d{4,9}\/[^\s"'<>]+$/u;

/** Crossref の date-parts を、数である所まで読む（[2008,1,1] → 2008-01-01、[2008] → 2008、[null] → null）。 */
function crossrefDate(issued: unknown): string | null {
  const parts = isObject(issued) && Array.isArray(issued['date-parts']) && Array.isArray(issued['date-parts'][0]) ? issued['date-parts'][0] : [];
  const numbers: number[] = [];
  for (const part of parts) {
    if (typeof part !== 'number' || !Number.isInteger(part)) break;
    numbers.push(part);
  }
  if (!numbers.length || numbers[0] < 1000 || numbers[0] > 9999) return null;
  const text = [String(numbers[0]), ...numbers.slice(1, 3).map((n) => String(n).padStart(2, '0'))].join('-');
  // 月や日が範囲の外なら、読める所（年・年月）までにする。
  for (let date = text; date; date = date.split('-').slice(0, -1).join('-')) if (DATE.test(date)) return date;
  return null;
}

/** Crossref の答えを読む。DOI の形が違う物は飛ばす。 */
export function noahDeepCrossrefParse(body: string): NoahDeepRecord[] {
  const value = parseJson(body);
  if (!isObject(value) || !isObject(value.message) || !Array.isArray(value.message.items)) throw new NoahDeepShapeError();
  const records: NoahDeepRecord[] = [];
  for (const item of value.message.items) {
    if (!isObject(item) || typeof item.DOI !== 'string' || !DOI.test(item.DOI)) continue;
    const authors = Array.isArray(item.author) ? item.author.filter(isObject) : [];
    const first = authors[0] ? [str(authors[0].family), str(authors[0].given)].filter(Boolean).join(' ') : '';
    const container = Array.isArray(item['container-title']) ? item['container-title'][0] : null;
    records.push({
      place: 'crossref',
      kind: 'paper',
      title: noahDeepPlain(Array.isArray(item.title) ? item.title[0] : null, 160),
      by: first ? withOthers(first, authors.length >= 2, 80) : null,
      where: optional(container, 120) ?? optional(item.publisher, 120),
      date: crossrefDate(item.issued),
      excerpt: null,
      url: `https://doi.org/${item.DOI.split('/').map(encodeURIComponent).join('/')}`,
      ref: noahDeepPlain(`doi:${item.DOI}`, 120),
    });
  }
  return finish(records);
}

// 4.5 arXiv ---------------------------------------------------------------

/** arXiv の、目録をたずねる URL。言葉ごとに all:言葉（空白を含む言葉は all:"…"）を作り、AND でつなぐ。言葉から " と : を消す。 */
export function noahDeepArxivUrl(words: readonly string[]): string {
  const parts = (Array.isArray(words) ? words : [])
    .filter((word) => typeof word === 'string')
    .map((word) => word.replace(/[":]/gu, '').replace(/\s+/gu, ' ').trim())
    .filter(Boolean)
    .map((word) => (word.includes(' ') ? `all:"${word}"` : `all:${word}`));
  return `https://export.arxiv.org/api/query?start=0&max_results=5&search_query=${encodeURIComponent(parts.join(' AND '))}`;
}

const ARXIV_ID = /^https?:\/\/arxiv\.org\/abs\/((?:\d{4}\.\d{4,5}|[a-z][a-z-]*(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?)$/u;
/** 要素の中身（最初の 1 つ）を取る。 */
const element = (xml: string, name: string) => new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'u').exec(xml)?.[1] ?? null;

/**
 * arXiv の答え（Atom の XML）を読む。拡張の裏側では XML の読み取り機が使えないので、正規表現で <entry> ごとに切って読む。
 * <id> の形が違う物は飛ばす。
 */
export function noahDeepArxivParse(body: string): NoahDeepRecord[] {
  if (typeof body !== 'string' || !/<feed[\s>]/u.test(body)) throw new NoahDeepShapeError();
  const records: NoahDeepRecord[] = [];
  for (const match of body.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gu)) {
    const entry = match[1];
    const id = ARXIV_ID.exec((element(entry, 'id') ?? '').trim())?.[1];
    if (!id) continue;
    const names = [...entry.matchAll(/<author(?:\s[^>]*)?>[\s\S]*?<\/author>/gu)].map((author) => element(author[0], 'name') ?? '');
    const published = (element(entry, 'published') ?? '').trim().slice(0, 10);
    records.push({
      place: 'arxiv',
      kind: 'paper',
      title: noahDeepPlain(element(entry, 'title'), 160),
      by: names.length ? withOthers(names[0], names.length >= 2, 80) : null,
      where: null,
      date: isoDay(published),
      excerpt: optional(element(entry, 'summary'), 140),
      url: `https://arxiv.org/abs/${id}`,
      ref: `arXiv:${id}`,
    });
  }
  return finish(records);
}

// 4.6 保存された写し（Wayback Machine） ----------------------------------------------

/** 保存された写しをたずねてよい host。 */
export const NOAH_DEEP_WAYBACK_HOSTS: readonly string[] = Object.freeze(['archive.org']);

/** 保存された写しがあるかをたずねる URL。本人が押した時だけ使う（押すと、その URL が Internet Archive に送られる）。 */
export function noahDeepWaybackUrl(pageUrl: string): string {
  return `https://archive.org/wayback/available?url=${encodeURIComponent(String(pageUrl))}`;
}

/** 保存された写しの答えを読む。写しが確かにある時だけ { url（https にした物）, date }。それ以外は null（投げない）。 */
export function noahDeepWaybackParse(body: unknown): { url: string; date: string } | null {
  let value: unknown;
  try { value = typeof body === 'string' ? JSON.parse(body) : body; } catch { return null; }
  const closest = isObject(value) && isObject(value.archived_snapshots) ? value.archived_snapshots.closest : null;
  if (!isObject(closest) || closest.available !== true || closest.status !== '200' || typeof closest.url !== 'string') return null;
  const match = /^https?:\/\/web\.archive\.org\/web\/(\d{14})\/\S+$/u.exec(closest.url);
  if (!match) return null;
  const url = closest.url.replace(/^http:/u, 'https:');
  if (!noahDeepLinkOk(url, ['web.archive.org'])) return null;
  const date = `${match[1].slice(0, 4)}-${match[1].slice(4, 6)}-${match[1].slice(6, 8)}`;
  return DATE.test(date) ? { url, date } : null;
}

// ---------------------------------------------------------------------------
// 場所の id → 接続口
// ---------------------------------------------------------------------------

/** 接続口の一覧。ここにある場所だけを、たずねられる。 */
export const NOAH_DEEP_CONNECTORS: Readonly<Record<string, NoahDeepConnector>> = Object.freeze({
  kokkai: Object.freeze({
    place: 'kokkai',
    hosts: Object.freeze(['kokkai.ndl.go.jp']),
    linkHosts: Object.freeze(['kokkai.ndl.go.jp']),
    async run(words: readonly string[], get: NoahDeepGet) {
      const response = await get(noahDeepKokkaiUrl(words), JSON_ACCEPT);
      requireOk(response.status);
      return noahDeepKokkaiParse(response.text, words);
    },
  }),
  'egov-law': Object.freeze({
    place: 'egov-law',
    hosts: Object.freeze(['laws.e-gov.go.jp']),
    linkHosts: Object.freeze(['laws.e-gov.go.jp']),
    async run(words: readonly string[], get: NoahDeepGet) {
      const response = await get(noahDeepEgovLawUrl(words), JSON_ACCEPT);
      // 0 件は、404 と code 404001 で返る。ほかの 404 は、状態の誤り。
      if (egovEmpty(response.status, response.text)) return [];
      requireOk(response.status);
      return noahDeepEgovLawParse(response.text);
    },
  }),
  pubmed: Object.freeze({
    place: 'pubmed',
    hosts: Object.freeze(['eutils.ncbi.nlm.nih.gov']),
    linkHosts: Object.freeze(['pubmed.ncbi.nlm.nih.gov']),
    async run(words: readonly string[], get: NoahDeepGet) {
      const search = await get(noahDeepPubmedSearchUrl(words), JSON_ACCEPT);
      requireOk(search.status);
      const ids = noahDeepPubmedIds(search.text);
      if (!ids.length) return [];
      const summary = await get(noahDeepPubmedSummaryUrl(ids), JSON_ACCEPT);
      requireOk(summary.status);
      return noahDeepPubmedParse(summary.text, ids);
    },
  }),
  crossref: Object.freeze({
    place: 'crossref',
    hosts: Object.freeze(['api.crossref.org']),
    linkHosts: Object.freeze(['doi.org']),
    async run(words: readonly string[], get: NoahDeepGet) {
      const response = await get(noahDeepCrossrefUrl(words), JSON_ACCEPT);
      requireOk(response.status);
      return noahDeepCrossrefParse(response.text);
    },
  }),
  arxiv: Object.freeze({
    place: 'arxiv',
    hosts: Object.freeze(['export.arxiv.org']),
    linkHosts: Object.freeze(['arxiv.org']),
    async run(words: readonly string[], get: NoahDeepGet) {
      const response = await get(noahDeepArxivUrl(words), ATOM_ACCEPT);
      requireOk(response.status);
      return noahDeepArxivParse(response.text);
    },
  }),
});
