/**
 * 奥の入口の「場所の一覧」と「届き方」（task 260。表と文の正本は docs/noah/spec-260-deep-bridge.md の 1・3 章）。
 *
 * 場所 ＝ 検索に出ない正規の資料がある所（国会会議録検索システムなど）。1 つの場所は、1 つの持ち主と 1 つの探し方を持つ。
 * 届き方は、その場所の利用条件で決まる（2026-12-11 に公式の頁と実際の応答で確かめた。出典は spec の 8 章）。
 *  - direct: 本人の端末からたずねて、結果を Noah の画面に並べる。
 *  - extension: ブラウザーの頁からは呼べないので、拡張があれば拡張が代わりにたずねる。
 *  - door: 言葉を入れた形で、その場所の検索の頁を開く（申請や登録が済むまで、たずねない）。
 *  - guide: 言葉を入れた形では開けないので、入口だけを案内する。
 *
 * 決まり:
 *  - 通信も保存も時計もしない。画面にそのまま出す文（holds・why・next）は、spec の文のまま書く。
 *  - ここは接続口（lib/noah-deep-connectors.ts）を読まない（読み込みが輪にならないように。接続口の側がここを読む）。
 *  - 言葉は URL に載せない。ただし door の場所は、本人が押した時だけ、その場所の検索の頁を言葉入りで開く（相手の頁なので、Noah の URL ではない）。
 */

import { noahDeepTermOk, type NoahDeepTerms } from './noah-deep-terms.ts';

export type NoahDeepReach = 'direct' | 'extension' | 'door' | 'guide';
export type NoahDeepKind = 'law' | 'minutes' | 'paper' | 'statistics' | 'dataset' | 'library' | 'filing' | 'court' | 'patent' | 'gazette' | 'archive';

export type NoahDeepPlace = {
  id: string;
  name: string;
  /** 持ち主。 */
  holder: string;
  kind: NoahDeepKind;
  /** 何がある所か（画面にそのまま出す）。 */
  holds: string;
  /** 探す言葉の言語。 */
  lang: 'ja' | 'en';
  reach: NoahDeepReach;
  /** その届き方の理由（画面にそのまま出す 1〜2 文）。 */
  why: string;
  /** その場で出すために要る事。無ければ null。 */
  next: string | null;
  /** 検索の頁の URL のひな形。{q} が 1 回だけ入る。無ければ null。 */
  door: string | null;
  /** result ＝言葉が効いた結果の頁を確かめた。shape ＝URL の形だけ確かめた。 */
  doorChecked: 'result' | 'shape' | null;
  /** 入口の URL。 */
  home: string;
  /** 利用条件や仕様の頁の URL。 */
  rules: string;
  /** 画面に出す出典の表示。決まりが無ければ null。 */
  credit: string | null;
  /** 同じ端末から続けてたずねる時に空ける時間（ミリ秒）。 */
  spacingMs: number;
  /** 確かめた日（YYYY-MM-DD）。 */
  checkedAt: string;
  /** 作った人。 */
  maker: string;
};

/** 届き方を決めた答え。 */
export type NoahDeepAction = 'ask' | 'ask-extension' | 'door' | 'guide' | 'needs-terms';

/** noahDeepPlan の 1 行。 */
export type NoahDeepPlanRow = { place: NoahDeepPlace; action: NoahDeepAction; doorUrl: string | null };

const CHECKED = '2026-12-11';
const MAKER = 'Noah（運営）';

type Row = Omit<NoahDeepPlace, 'credit' | 'checkedAt' | 'maker'>;
const row = (value: Row): NoahDeepPlace => Object.freeze({ ...value, credit: null, checkedAt: CHECKED, maker: MAKER });

/**
 * 場所の一覧（spec 1 章の表の順）。credit は今は全部 null（その場で出す 4 つの場所に、決まった表示の文の決まりは見つからなかった。
 * 場所の名前と持ち主を、資料ごとの札に必ず出す）。
 */
export const NOAH_DEEP_PLACES: readonly NoahDeepPlace[] = Object.freeze([
  row({
    id: 'egov-law', name: 'e-Gov 法令検索', holder: 'デジタル庁', kind: 'law', lang: 'ja', reach: 'direct', door: null, doorChecked: null, spacingMs: 1000,
    home: 'https://laws.e-gov.go.jp/', rules: 'https://laws.e-gov.go.jp/api/2/swagger-ui/',
    holds: '今の法律・政令・省令の条文', why: '法令 API（Version 2）は、登録なしで使えます。', next: null,
  }),
  row({
    id: 'kokkai', name: '国会会議録検索システム', holder: '国立国会図書館', kind: 'minutes', lang: 'ja', reach: 'direct', door: null, doorChecked: null, spacingMs: 3000,
    home: 'https://kokkai.ndl.go.jp/', rules: 'https://kokkai.ndl.go.jp/api.html',
    holds: '国会の本会議と委員会の、全部の発言',
    why: '検索用 API は、手続きなしで使えます。続けてたずねる時は、数秒空ける決まりです。発言の著作権は発言した人にあるので、短い抜粋と、元の頁へのリンクだけを出します。',
    next: null,
  }),
  row({
    id: 'pubmed', name: 'PubMed', holder: '米国国立医学図書館', kind: 'paper', lang: 'en', reach: 'direct',
    door: 'https://pubmed.ncbi.nlm.nih.gov/?term={q}', doorChecked: 'result', spacingMs: 1000,
    home: 'https://pubmed.ncbi.nlm.nih.gov/', rules: 'https://www.ncbi.nlm.nih.gov/books/NBK25497/',
    holds: '医学と生命科学の論文の目録', why: '公開の口は、鍵なしで使えます。探す言葉は英語です。', next: null,
  }),
  row({
    id: 'crossref', name: 'Crossref', holder: 'Crossref', kind: 'paper', lang: 'en', reach: 'direct', door: null, doorChecked: null, spacingMs: 1100,
    home: 'https://search.crossref.org/', rules: 'https://www.crossref.org/documentation/retrieve-metadata/rest-api/',
    holds: '全部の分野の論文と本の目録', why: '公開の口は、鍵なしで使えます。1 秒に 1 回までです。探す言葉は英語です。', next: null,
  }),
  row({
    id: 'arxiv', name: 'arXiv', holder: 'コーネル大学', kind: 'paper', lang: 'en', reach: 'extension',
    door: 'https://arxiv.org/search/?query={q}&searchtype=all', doorChecked: 'result', spacingMs: 3000,
    home: 'https://arxiv.org/', rules: 'https://info.arxiv.org/help/api/tou.html',
    holds: '物理・数学・計算機科学などの、査読の前の論文',
    why: '公開の口は鍵なしで使えますが、ブラウザーの頁からは直接呼べません。拡張機能があれば、この場で出せます。3 秒に 1 回までの決まりです。',
    next: null,
  }),
  row({
    id: 'cinii', name: 'CiNii Research', holder: '国立情報学研究所', kind: 'paper', lang: 'ja', reach: 'door',
    door: 'https://cir.nii.ac.jp/all?q={q}', doorChecked: 'shape', spacingMs: 0,
    home: 'https://cir.nii.ac.jp/', rules: 'https://support.nii.ac.jp/ja/cinii/api/developer',
    holds: '日本の論文・本・研究データの目録',
    why: 'API は、開発者の登録と ID が要ります。会社で使う時は、先にメールで連絡する決まりです。',
    next: '本人が、開発者の登録をする（会社で使う事を、先にメールで伝える）',
  }),
  row({
    id: 'jstage', name: 'J-STAGE', holder: '科学技術振興機構', kind: 'paper', lang: 'ja', reach: 'door',
    door: 'https://www.jstage.jst.go.jp/result/global/-char/ja?globalSearchKey={q}', doorChecked: 'result', spacingMs: 0,
    home: 'https://www.jstage.jst.go.jp/', rules: 'https://www.jstage.jst.go.jp/static/pages/WebAPI/-char/ja',
    holds: '日本の学会誌の論文', why: 'API は、会社が使う時は、有料でも無料でも、申請と承認が要ります。', next: '本人が、営利利用の申請をする',
  }),
  row({
    id: 'estat', name: '政府統計の総合窓口（e-Stat）', holder: '総務省統計局', kind: 'statistics', lang: 'ja', reach: 'door',
    door: 'https://www.e-stat.go.jp/stat-search?page=1&query={q}', doorChecked: 'result', spacingMs: 0,
    home: 'https://www.e-stat.go.jp/', rules: 'https://www.e-stat.go.jp/api/terms-of-use',
    holds: '国の統計の表',
    why: 'API は、利用の登録とアプリケーション ID が要ります。ID は他の人に渡せない決まりなので、端末には置けません。',
    next: '本人が、利用の登録をする。その後、サーバーを通る形の設計が要る',
  }),
  row({
    id: 'egov-data', name: 'e-Gov データポータル', holder: 'デジタル庁', kind: 'dataset', lang: 'ja', reach: 'door',
    door: 'https://data.e-gov.go.jp/data/dataset?q={q}', doorChecked: 'result', spacingMs: 0,
    home: 'https://data.e-gov.go.jp/', rules: 'https://data.e-gov.go.jp/',
    holds: '国の機関が公開しているデータの目録', why: 'ブラウザーの頁からは直接呼べないので、検索の頁を開きます。', next: null,
  }),
  row({
    id: 'ndl-search', name: '国立国会図書館サーチ', holder: '国立国会図書館', kind: 'library', lang: 'ja', reach: 'door',
    door: 'https://ndlsearch.ndl.go.jp/search?cs=bib&keyword={q}', doorChecked: 'result', spacingMs: 0,
    home: 'https://ndlsearch.ndl.go.jp/', rules: 'https://ndlsearch.ndl.go.jp/help/api',
    holds: '国立国会図書館と、全国の図書館・文書館の目録',
    why: 'API は、会社が使う時は利用の申請が要ります。続けて使う時は、連絡も要ります。',
    next: '本人が、API 利用申請フォームから申請する',
  }),
  row({
    id: 'ndl-digital', name: '国立国会図書館デジタルコレクション', holder: '国立国会図書館', kind: 'library', lang: 'ja', reach: 'door',
    door: 'https://dl.ndl.go.jp/search/searchResult?keyword={q}', doorChecked: 'shape', spacingMs: 0,
    home: 'https://dl.ndl.go.jp/', rules: 'https://www.ndl.go.jp/use/digital_transmission/individuals_index',
    holds: '国立国会図書館がデジタルにした本・雑誌',
    why: '2026-12-04 に約 52 万点が送信の対象に加わり、対象は約 278 万点になりました。本文を読めるのは、本登録をした、日本に住む本人です。Noah は本文を集めません。',
    next: null,
  }),
  row({
    id: 'edinet', name: 'EDINET', holder: '金融庁', kind: 'filing', lang: 'ja', reach: 'guide', door: null, doorChecked: null, spacingMs: 0,
    home: 'https://disclosure2.edinet-fsa.go.jp/', rules: 'https://disclosure2.edinet-fsa.go.jp/',
    holds: '上場会社などの有価証券報告書', why: '言葉を入れた形では開けない場所です。入口を開いて、会社の名前で探してください。', next: null,
  }),
  row({
    id: 'courts', name: '裁判例検索', holder: '最高裁判所', kind: 'court', lang: 'ja', reach: 'guide', door: null, doorChecked: null, spacingMs: 0,
    home: 'https://www.courts.go.jp/hanrei/search1/index.html', rules: 'https://www.courts.go.jp/hanrei/search1/index.html',
    holds: '裁判所が公開している判決', why: '言葉を入れた形では開けない場所です。入口を開いて、言葉を入れてください。', next: null,
  }),
  row({
    id: 'jplatpat', name: '特許情報プラットフォーム（J-PlatPat）', holder: '工業所有権情報・研修館', kind: 'patent', lang: 'ja', reach: 'guide', door: null, doorChecked: null, spacingMs: 0,
    home: 'https://www.j-platpat.inpit.go.jp/', rules: 'https://www.j-platpat.inpit.go.jp/',
    holds: '特許・実用新案・意匠・商標の公報', why: '言葉を入れた形では開けない場所です。入口を開いて、言葉を入れてください。', next: null,
  }),
  row({
    id: 'kanpo', name: '官報', holder: '国立印刷局', kind: 'gazette', lang: 'ja', reach: 'guide', door: null, doorChecked: null, spacingMs: 0,
    home: 'https://www.kanpo.go.jp/', rules: 'https://www.kanpo.go.jp/',
    holds: '国が出す公の知らせ（法律の公布など）', why: '言葉を入れた形では開けない場所です。入口を開いて、日付や言葉で探してください。', next: null,
  }),
  row({
    id: 'warp', name: 'WARP（インターネット資料収集保存事業）', holder: '国立国会図書館', kind: 'archive', lang: 'ja', reach: 'guide', door: null, doorChecked: null, spacingMs: 0,
    home: 'https://warp.ndl.go.jp/', rules: 'https://warp.ndl.go.jp/',
    holds: '国や自治体のサイトの、過去の姿',
    why: '消えた頁や、書き換わる前の頁を探せる所です。入口を開いて、機関の名前や URL で探してください。',
    next: null,
  }),
]);

/** 種類の並び。画面は、この順に場所を並べる。同じ種類の中は、一覧の順。 */
export const NOAH_DEEP_KIND_ORDER: readonly NoahDeepKind[] = Object.freeze([
  'law', 'minutes', 'paper', 'statistics', 'dataset', 'library', 'filing', 'court', 'patent', 'gazette', 'archive',
]);

/** 種類の呼び名（画面にそのまま出す）。 */
export const NOAH_DEEP_KIND_LABEL: Readonly<Record<NoahDeepKind, string>> = Object.freeze({
  law: '法令',
  minutes: '国会の発言',
  paper: '論文',
  statistics: '統計',
  dataset: '国のデータ',
  library: '図書館',
  filing: '会社の届け出',
  court: '判決',
  patent: '特許',
  gazette: '官報',
  archive: '保存された頁',
});

/** 深さの段（画面にそのまま出す）。noah ＝ Noah の扱い（start ＝出発点・no ＝入らない・reach ＝ここへの入口を作る）。 */
export const NOAH_DEEP_LADDER: readonly { depth: number; name: string; note: string; noah: 'start' | 'no' | 'reach' }[] = Object.freeze([
  Object.freeze({ depth: 0, name: '表', note: '検索や SNS に出てくる所。あなたが持ってきた文は、ここにあります。', noah: 'start' as const }),
  Object.freeze({ depth: 1, name: '閉じた集まり', note: '招待やリンクが要る所。Noah は入りません。', noah: 'no' as const }),
  Object.freeze({ depth: 2, name: '検索に出ない正規の場所', note: '図書館・統計・議事録・法令・論文。Noah が届くのは、ここです。', noah: 'reach' as const }),
  Object.freeze({ depth: 3, name: '専用のソフトが要る所', note: 'Tor でしか開けない所。Noah は巡回しません。', noah: 'no' as const }),
]);

const BY_ID = new Map(NOAH_DEEP_PLACES.map((place) => [place.id, place]));

/** id から場所を引く。無ければ null。 */
export function noahDeepPlace(id: unknown): NoahDeepPlace | null {
  return typeof id === 'string' ? BY_ID.get(id) ?? null : null;
}

/** 言葉の配列を、確かめてそろえる（文字列で、noahDeepTermOk に通る物だけ。NFKC と前後の空白取り）。 */
const cleanList = (value: unknown): string[] =>
  (Array.isArray(value) ? value : []).filter(noahDeepTermOk).map((word) => word.normalize('NFKC').trim());

/** 日本語の場所へ送る言葉の数。 */
const JA_PLACE_WORDS = 3;
/** 英語の場所へ送る言葉の数。 */
const EN_PLACE_WORDS = 4;

export const noahDeepWordLimit = (place: NoahDeepPlace) => place.lang === 'en' ? EN_PLACE_WORDS : JA_PLACE_WORDS;

/**
 * その場所に送る言葉の配列（画面も、たずね役も使う）。
 *  - 日本語の場所: 日本語の言葉に続けて英語の言葉を足し、合わせて 3 つまで（同じ言葉は、大文字小文字を比べずに 1 回）。
 *    日本語の文の中の英字は「AI」「WHO」のように、名前や略語である事が多いため。
 *  - 英語の場所: 英語の言葉だけ（4 つまで）。日本語の言葉は送らない。
 */
export function noahDeepQuery(place: NoahDeepPlace, terms: NoahDeepTerms | null | undefined): string[] {
  const ja = cleanList(terms?.ja);
  const latin = cleanList(terms?.latin);
  const words = place?.lang === 'en' ? latin : [...ja, ...latin];
  const max = place ? noahDeepWordLimit(place) : JA_PLACE_WORDS;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const word of words) {
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(word);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * 言葉を入れた、その場所の検索の頁の URL。ひな形が https: で始まり、{q} がちょうど 1 回あり、言葉がある時だけ。
 * 言葉は空白でつなぎ、encodeURIComponent する。
 */
export function noahDeepDoorUrl(place: NoahDeepPlace, terms: NoahDeepTerms | null | undefined): string | null {
  const door = place?.door;
  if (typeof door !== 'string' || !door.startsWith('https:') || door.split('{q}').length !== 2) return null;
  const q = noahDeepQuery(place, terms).join(' ');
  if (!q) return null;
  return door.replace('{q}', () => encodeURIComponent(q));
}

/** 場所ごとに届き方を決め、種類の並び（同じ種類は一覧の順）で返す。 */
export function noahDeepPlan(terms: NoahDeepTerms | null | undefined, options: { extension?: boolean } = {}): NoahDeepPlanRow[] {
  const rank = (kind: NoahDeepKind) => NOAH_DEEP_KIND_ORDER.indexOf(kind);
  return NOAH_DEEP_PLACES
    .map((place, index) => ({ place, index }))
    .sort((a, b) => rank(a.place.kind) - rank(b.place.kind) || a.index - b.index)
    .map(({ place }) => {
      if (place.reach === 'guide') return { place, action: 'guide' as const, doorUrl: null };
      // direct・extension・door とも、「送る言葉があるか」で分ける。
      const hasWords = noahDeepQuery(place, terms).length > 0;
      const doorUrl = noahDeepDoorUrl(place, terms);
      let action: NoahDeepAction = 'needs-terms';
      if (hasWords && place.reach === 'direct') action = 'ask';
      else if (hasWords && place.reach === 'extension') action = options.extension === true ? 'ask-extension' : 'door';
      else if (hasWords && place.reach === 'door') action = 'door';
      return { place, action, doorUrl };
    });
}

const httpsUrl = (value: unknown) => {
  if (typeof value !== 'string' || !value.startsWith('https://')) return false;
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
};
const text = (value: unknown) => typeof value === 'string' && value.trim().length > 0;

/** 場所の形の誤りを、文の一覧で返す。誤りが無ければ空。 */
export function noahDeepPlaceProblems(place: NoahDeepPlace): string[] {
  const problems: string[] = [];
  if (typeof place?.id !== 'string' || !/^[a-z][a-z0-9-]{1,31}$/u.test(place.id)) problems.push('id は、英小文字で始まる英小文字・数字・ハイフンの 2〜32 字です。');
  for (const key of ['name', 'holder', 'holds', 'why', 'maker'] as const) if (!text(place?.[key])) problems.push(`${key} が要ります。`);
  if (!NOAH_DEEP_KIND_ORDER.includes(place?.kind)) problems.push('種類が、種類の並びにありません。');
  if (place?.lang !== 'ja' && place?.lang !== 'en') problems.push('言語は ja か en です。');
  if (!['direct', 'extension', 'door', 'guide'].includes(place?.reach)) problems.push('届き方が違います。');
  if (place?.next !== null && !text(place?.next)) problems.push('next は、無ければ null です。');
  if (place?.credit !== null && !text(place?.credit)) problems.push('credit は、無ければ null です。');
  if (!httpsUrl(place?.home)) problems.push('home は https: の URL です。');
  if (!httpsUrl(place?.rules)) problems.push('rules は https: の URL です。');
  if (place?.door !== null) {
    if (typeof place?.door !== 'string' || !place.door.startsWith('https://') || place.door.split('{q}').length !== 2) problems.push('door は https: で始まり、{q} がちょうど 1 回あります。');
    else if (!httpsUrl(place.door.replace('{q}', 'q'))) problems.push('door が URL として読めません。');
    if (place?.doorChecked !== 'result' && place?.doorChecked !== 'shape') problems.push('door がある場所は、doorChecked が result か shape です。');
  } else if (place?.doorChecked !== null) problems.push('door が無い場所は、doorChecked が null です。');
  if (place?.reach === 'door' && place?.door === null) problems.push('届き方が door の場所は、door が要ります。');
  if (place?.reach === 'guide' && place?.door !== null) problems.push('届き方が guide の場所は、door がありません。');
  if (!Number.isInteger(place?.spacingMs) || place.spacingMs < 0) problems.push('spacingMs は 0 以上の整数です。');
  if (typeof place?.checkedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(place.checkedAt)) problems.push('checkedAt は YYYY-MM-DD です。');
  return problems;
}

// ---------------------------------------------------------------------------
// 本人が足す場所（R-noah-deep-07）
// ---------------------------------------------------------------------------

/** 名前の上限（字）。 */
export const NOAH_DEEP_OWN_NAME_MAX = 40;
/** URL の形の上限（字）。候補。 */
export const NOAH_DEEP_OWN_URL_MAX = 500;

/** 本人が足した場所。届き方は「検索の頁を開く」だけで、Noah は自分ではたずねない（たずね役は、この形を受け取らない）。 */
export type NoahDeepOwnPlace = { name: string; door: string; host: string };
export type NoahDeepOwnPlaceResult = { ok: true; place: NoahDeepOwnPlace } | { ok: false; reason: string };

/** 断る時の文（画面にそのまま出す 1 文）。 */
export const NOAH_DEEP_OWN_REASON = Object.freeze({
  name: '名前を、1〜40 字で入れてください。',
  slot: 'URL の中に、言葉が入る所として {q} を 1 回だけ入れてください。',
  shape: 'URL として読めません。検索の頁の URL を、そのまま写して入れてください。',
  long: 'URL が長すぎます。500 字までの URL を入れてください。',
  https: 'https:// で始まる URL だけを足せます。',
  login: '名前やパスワードが入った URL は、足せません。',
  inside: '端末の中や、家の中のネットワークを指す URL は、足せません。',
  onion: '.onion の場所は、足せません。',
} as const);

/** 端末の中・家の中のネットワークを指す host か。host は URL が読んだ形（IPv4 は 10 進の 4 つ組にそろう）。 */
function insideHost(host: string): boolean {
  if (host.startsWith('[')) {
    // IPv6 は、外で使う番地（2000::/3）だけを通す。IPv4 を包む 6to4（2002::/16）と Teredo（2001:0::/32）は通さない。
    const [first, second] = host.slice(1, -1).split(':');
    return !/^[23][0-9a-f]{3}$/u.test(first) || first === '2002' || (first === '2001' && (second === '' || second === '0'));
  }
  if (/^\d+\.\d+\.\d+\.\d+$/u.test(host)) {
    const [a, b] = host.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19));
  }
  // 点の無い名前（localhost・router など）と、家の中だけで使う終わり方・外では使わないと決まっている終わり方。
  return !host.includes('.') || /\.(?:localhost|localdomain|localnet|local|lan|test|invalid|internal|intranet|home|corp|private|home\.arpa)$/u.test(host);
}

/** 本人が入れた場所を確かめる。受けるのは、名前と、{q} が 1 回だけ入った https の URL の形。断る時は理由を 1 文で返す。 */
export function noahDeepOwnPlace(input: unknown): NoahDeepOwnPlaceResult {
  const no = (reason: string): NoahDeepOwnPlaceResult => ({ ok: false, reason });
  const value = (input && typeof input === 'object' ? input : {}) as { name?: unknown; url?: unknown };
  const name = typeof value.name === 'string' ? value.name.trim() : '';
  if (!name || Array.from(name).length > NOAH_DEEP_OWN_NAME_MAX || /\p{Cc}/u.test(name)) return no(NOAH_DEEP_OWN_REASON.name);
  const door = typeof value.url === 'string' ? value.url.trim().replace(/^https:/iu, 'https:') : '';
  if (!door || /[\s\p{Cc}\\]/u.test(door)) return no(NOAH_DEEP_OWN_REASON.shape);
  if (door.length > NOAH_DEEP_OWN_URL_MAX) return no(NOAH_DEEP_OWN_REASON.long);
  if (!/^[a-z][a-z0-9+.-]*:/iu.test(door)) return no(NOAH_DEEP_OWN_REASON.shape);
  if (!door.startsWith('https://')) return no(NOAH_DEEP_OWN_REASON.https);
  if (door.split('{q}').length !== 2) return no(NOAH_DEEP_OWN_REASON.slot);
  let parsed: URL;
  let other: URL;
  try { parsed = new URL(door.replace('{q}', 'q')); other = new URL(door.replace('{q}', 'z')); } catch { return no(NOAH_DEEP_OWN_REASON.shape); }
  if (parsed.username || parsed.password) return no(NOAH_DEEP_OWN_REASON.login);
  // 言葉が、行き先の host や番号の口を変える形は断る。
  if (parsed.origin !== other.origin) return no(NOAH_DEEP_OWN_REASON.slot);
  const host = parsed.hostname.toLowerCase().replace(/\.+$/u, '');
  // .onion の中継（a.onion.ws・tor2web など）も、同じ理由で断る。
  if (host === 'onion' || host.endsWith('.onion') || host.includes('.onion.') || host.includes('tor2web.')) return no(NOAH_DEEP_OWN_REASON.onion);
  if (insideHost(host)) return no(NOAH_DEEP_OWN_REASON.inside);
  return { ok: true, place: { name, door, host } };
}

/** 本人が足した場所の、言葉を入れた検索の頁。言葉が無ければ null。日本語と英字の言葉を、合わせて 3 つまで使う。 */
export function noahDeepOwnDoorUrl(place: NoahDeepOwnPlace, terms: NoahDeepTerms | null | undefined): string | null {
  return noahDeepDoorUrl({ door: place.door, lang: 'ja' } as NoahDeepPlace, terms);
}
