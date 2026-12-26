/**
 * 「探して無い時」に渡す候補（W-eve-search-to-build-3。R-eve-search-to-build-03・09）。
 *
 * 候補は、Jev の例題に通った型の一覧。一覧は、検索の言葉を付けずにまとめて読み（app/api/noah/make-candidates）、
 * 言葉と合わせるのは、この端末の中だけ（ここの式）。だから、押す前に、言葉は外へ出ない。
 * ここは通信も保存も時計も持たない。サーバーの口（lib/noah-make-candidates-api.ts）と、画面（components/noah-search-empty.tsx）の両方が使う。
 * 数字は、全部が候補。
 */
import type { NoahMakeCandidate, NoahMakeOnMissInput } from './noah-make-on-miss.ts';

/** 1 回に返す型の数の上限（候補）。 */
export const NOAH_MAKE_TYPES_MAX = 200;
/** 同じ答えを使い回す長さ（候補。5 分）。 */
export const NOAH_MAKE_TYPES_REUSE_MS = 5 * 60_000;
/** 「すぐ使える」を出してよい型の数（候補）。そろう前は、一覧を 1 件も返さない（R-eve-search-to-build-09）。 */
export const NOAH_MAKE_READY_MIN_TYPES = 20;
/**
 * 「合う」と言ってよい線（候補）。語が NOAH_MAKE_MATCH_MIN_KEYS 個以上当たるか、NOAH_MAKE_MATCH_LONG_KEY_CHARS 文字以上の語が 1 つ当たる時だけ、候補にする。
 * 「一覧」「PDF」「メール」「リスト」のような、よくある語が 1 つ当たっただけの物を、「すぐ使える」と出さないため（R-eve-search-to-build-05）。
 * 数字は、本物の型の語と、実際の 0 件の言葉で測ってから決める（docs/services/noah-make-on-miss.md の「EVE_MAKE_READY を開ける前の残り」）。
 */
export const NOAH_MAKE_MATCH_MIN_KEYS = 2;
export const NOAH_MAKE_MATCH_LONG_KEY_CHARS = 5;
export const NOAH_MAKE_TYPES_PATH = '/api/noah/make-candidates';
export const NOAH_MAKE_ADOPT_PATH = '/api/noah/make-adopt';
export const noahMakeAdoptId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);

/** 端末へ返す型の 1 件。本人の言葉・名前・個人の中身は入らない（型は設計）。 */
export type NoahMakeType = {
  /** 型の番号（不透明）。検索の言葉ではない。 */
  id: string;
  /** 画面に出す名前。 */
  name: string;
  /** 端末の中で言葉と合わせる語（負の粗い欄・役割の名前）。 */
  keys: string[];
  /** 「使う」「つないで作る」を押した時に開く、同じ Noah の中の道筋。 */
  href: string;
  /** つなぐ物（番号と、画面に出す名前）。無い型は、つながずに使える。 */
  connections: { id: string; name: string }[];
  /** 本人用の Agent として保存できる、接続が不要な型。 */
  adopt?: true;
};
/**
 * 棚から受け取る 1 行。棚は、Jev の例題に通ったか（jev）と、部品が今も使えるか（partsUsable）を、自分の記録から入れる。
 * 通っていない行・部品が欠けた行は、ここで落とす。
 */
export type NoahMakeTypeRow = Partial<NoahMakeType> & { jev?: unknown; partsUsable?: unknown };
/** 口の返事。connected は、本人がつないである物の番号（分からない時は null）。execution は、今すぐ動かせる場所（無い時は null）。 */
export type NoahMakeTypeList = { types: NoahMakeType[]; connected: string[] | null; execution: 'cloud' | null };

const control = (value: string) => Array.from(value).some(char => { const code = char.codePointAt(0) ?? 0; return code < 0x20 || code === 0x7f; });
const label = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max && value === value.trim() && !control(value);
/** 番号は、画面の印に使うだけ。URL・問い・空白を受け付けない（lib/noah-make-on-miss.ts の safeReference と同じ決まり）。 */
const reference = (value: unknown): value is string => label(value, 100) && !/[?#\s]/u.test(value as string) && !(value as string).includes('://');
/** 同じ Noah の中の道筋だけ。外の URL・「//」は受け付けない。問い（?…）は、番号に使う英数字だけ（% を通さないので、言葉は載らない）。 */
const path = (value: unknown): value is string => typeof value === 'string' && value.length <= 200 && !/\/\.{1,2}(?:[/#?]|$)/u.test(value) && /^\/noah(?:\/[A-Za-z0-9._~-]+)*(?:\?[A-Za-z0-9._~=&-]*)?(?:#[A-Za-z0-9_-]*)?$/u.test(value);
export const noahMakeWords = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();

/** 型の 1 件を確かめる。形が違う時は null。 */
export function noahMakeTypeRead(value: unknown): NoahMakeType | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as NoahMakeTypeRow;
  const connections = row.connections;
  if (!reference(row.id) || !label(row.name, 60) || !path(row.href) || !Array.isArray(row.keys) || !Array.isArray(connections) || connections.length > 8) return null;
  const keys = [...new Set(row.keys.filter((key): key is string => label(key, 30)).map(noahMakeWords).filter(key => Array.from(key).length >= 2))].slice(0, 12);
  if (!keys.length || connections.some(item => !item || !reference(item.id) || !label(item.name, 40))) return null;
  if (row.adopt !== undefined && (row.adopt !== true || !noahMakeAdoptId(row.id) || connections.length)) return null;
  return { id: row.id, name: row.name, keys, href: row.href, connections: connections.map(item => ({ id: item.id, name: item.name })), ...(row.adopt ? { adopt: true } : {}) };
}
/**
 * 棚の行から、端末へ返す一覧を作る。Jev の例題に通り、部品が今も使える型だけ。同じ番号は 1 つ。
 * 型が NOAH_MAKE_READY_MIN_TYPES に満たない間は、1 件も返さない（型がそろう前に、「すぐ使える」を出さない）。
 */
export function noahMakeTypesServe(rows: readonly unknown[], min = NOAH_MAKE_READY_MIN_TYPES, max = NOAH_MAKE_TYPES_MAX): NoahMakeType[] {
  const seen = new Set<string>(), types: NoahMakeType[] = [];
  for (const row of rows) {
    const checked = row as NoahMakeTypeRow | null;
    if (checked?.jev !== 'type-example-passed' || checked.partsUsable !== true) continue;
    const type = noahMakeTypeRead(checked);
    if (type && !seen.has(type.id)) { seen.add(type.id); types.push(type); }
  }
  return types.length < min ? [] : types.slice(0, max);
}
/** 一覧の使い回し 1 つ。asked は、読んだ時の画面の本人の印（画面が渡さない時は空）。list が null の時は、読めなかった印。 */
export type NoahMakeTypesKept = { at: number; asked: string; list: NoahMakeTypeList | null };
/** 使い回してよいか。同じ本人の印で読んだ物を、5 分（候補）の間だけ。 */
export const noahMakeTypesReuse = (kept: Pick<NoahMakeTypesKept, 'at' | 'asked'> | null, asked: string, now: number) =>
  !!kept && kept.asked === asked && now >= kept.at && now - kept.at < NOAH_MAKE_TYPES_REUSE_MS;

/** 口の返事を、端末の側で確かめる。形が違う時は null（候補が無い時と同じに扱う）。 */
export function noahMakeTypeListRead(value: unknown): NoahMakeTypeList | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const data = value as { types?: unknown; connected?: unknown; execution?: unknown };
  if (!Array.isArray(data.types) || data.types.length > NOAH_MAKE_TYPES_MAX) return null;
  const types = data.types.map(noahMakeTypeRead);
  if (types.some(type => !type)) return null;
  const connected = data.connected === null || data.connected === undefined ? null : Array.isArray(data.connected) && data.connected.every(reference) ? [...data.connected as string[]] : undefined;
  if (connected === undefined) return null;
  return { types: types as NoahMakeType[], connected, execution: data.execution === 'cloud' ? 'cloud' : null };
}

/**
 * 端末の中で、言葉と型を合わせる。合う型を、合い方の強い順（同じ時は、一覧の順）に並べ、noahMakeSearchAnswer に渡す形にする。
 * 一覧が無い時・今すぐ動かせる場所が無い時・合う型が無い時は、候補は空（今の「待つ」が出る）。
 */
export function noahMakeEvidence(words: string, list: NoahMakeTypeList | null | undefined): Pick<NoahMakeOnMissInput, 'candidates' | 'connected'> & { types: Map<string, NoahMakeType> } {
  const text = noahMakeWords(words), types = new Map<string, NoahMakeType>();
  if (!list || !text || list.execution !== 'cloud') return { candidates: [], connected: null, types };
  const scored: { type: NoahMakeType; score: number; order: number }[] = [];
  list.types.forEach((type, order) => {
    const hits = type.keys.filter(key => text.includes(key)), score = hits.reduce((sum, key) => sum + Array.from(key).length, 0);
    if (hits.length >= NOAH_MAKE_MATCH_MIN_KEYS || hits.some(key => Array.from(key).length >= NOAH_MAKE_MATCH_LONG_KEY_CHARS)) scored.push({ type, score, order });
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  const candidates: NoahMakeCandidate[] = scored.map(({ type }) => {
    types.set(type.id, type);
    // 一覧は、Jev の例題に通り、部品が使える型だけ（サーバーが落としてある）。読んだのは今の本人。動かす場所は、無料のクラウド。
    return { id: type.id, neededConnections: type.connections.map(item => item.id), evidence: {
      parts: { usable: true }, jev: { kind: 'type-example', passed: true }, owner: { scope: 'current-owner' },
      execution: { available: true, place: 'cloud' }, budget: { within: true, basis: 'free' } } };
  });
  return { candidates, connected: list.connected ? new Set(list.connected) : null, types };
}
