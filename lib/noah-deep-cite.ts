/**
 * 奥の入口の「引用の文」（task 260。文の形の正本は docs/noah/spec-260-deep-bridge.md の 6 章）。
 *
 * 資料 1 件に、出どころの札（場所・持ち主・変わらない番号・日付・取得日）を付けた文を作る。
 * 本人が「引用として写す」を押した時に、端末の写しの置き場へ入れる文である。
 * 通信も保存もしない。時刻は呼ぶ側が渡す。
 */

import type { NoahDeepRecord } from './noah-deep-connectors.ts';
import { NOAH_DEEP_KIND_ORDER, NOAH_DEEP_PLACES, noahDeepPlace, type NoahDeepKind, type NoahDeepPlace } from './noah-deep-places.ts';

/**
 * 取得日（YYYY-MM-DD）。timeZone を渡さなければ、端末の時刻帯で数える。
 * 時刻が数でない時・時刻帯が読めない時は RangeError（呼ぶ側の誤りなので、黙って違う日を出さない）。
 */
export function noahDeepDay(now: number | Date, timeZone?: string): string {
  const date = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(date.getTime())) throw new RangeError('時刻が読めません。');
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}`;
}

const sourceName = (place: NoahDeepPlace) =>
  place.name === place.holder ? place.name : `${place.name}（${place.holder}）`;

/** 1 行の札。`出どころ: 場所の名前（別名の持ち主）｜番号｜日付、無ければ「日付なし」｜取得 取得日` */
export function noahDeepTag(record: NoahDeepRecord, place: NoahDeepPlace, day: string): string {
  return `出どころ: ${sourceName(place)}｜${record.ref}｜${record.date ?? '日付なし'}｜取得 ${day}`;
}

/**
 * 写す文。空の行は作らない。
 *  「抜粋」                          ← 抜粋がある時だけ
 *  題／誰が／どこで／日付             ← 無い欄は、区切りごと省く
 *  出どころ: 場所の名前（持ち主） URL
 *  番号: 番号｜取得日: 取得日
 */
export function noahDeepCitation(record: NoahDeepRecord, place: NoahDeepPlace, day: string): string {
  const lines: string[] = [];
  if (record.excerpt) lines.push(`「${record.excerpt}」`);
  const head = [record.title, record.by, record.where, record.date].filter((item): item is string => typeof item === 'string' && item.length > 0).join('／');
  if (head) lines.push(head);
  lines.push(`出どころ: ${sourceName(place)} ${record.url}`);
  lines.push(`番号: ${record.ref}｜取得日: ${day}`);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// 自分の文を書く（R-noah-deep-05）。資料が 0 件でも、本人の文をそのまま返す
// ---------------------------------------------------------------------------

/** 資料 1 件の見出し（同じ資料を 2 回選ばないため）。 */
export const noahDeepRecordKey = (record: Pick<NoahDeepRecord, 'place' | 'url'>) => `${record.place} ${record.url}`;

const oneLine = (value: string) => value.replace(/\s+/gu, ' ').trim();

/** 文に付ける出どころ 1 件。奥の入口の資料（NoahDeepRecord）は、そのまま渡せる。 */
export type NoahDeepDraftSource = Pick<NoahDeepRecord, 'place' | 'title' | 'url'>;

/**
 * 本人の文に、選んだ資料の出どころを付けた文。
 *  本人の文（1 字も変えない）
 *  （空の行）
 *  出どころ: 題／場所の名前（持ち主） URL（取得 取得日）   ← 資料ごとに 1 行
 * day が空なら「（取得 …）」を書かない（開いていない頁に、取得日を付けないため）。
 * 場所の一覧に無い資料は、place をそのまま場所の名前にする。
 * 本人の文が空なら、出どころの行だけ。同じ資料は 1 回。文字だけを返す（題に HTML があっても、そのままの文字）。
 */
export function noahDeepDraft(own: string, records: readonly NoahDeepDraftSource[], day: string): string {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const record of records) {
    const key = noahDeepRecordKey(record);
    if (seen.has(key)) continue;
    seen.add(key);
    const place = noahDeepPlace(record.place);
    const head = [oneLine(record.title), place ? sourceName(place) : oneLine(record.place)].filter(Boolean).join('／');
    lines.push(`出どころ: ${head} ${record.url}${day ? `（取得 ${day}）` : ''}`);
  }
  const sources = lines.join('\n');
  return own && sources ? `${own}\n\n${sources}` : own || sources;
}

/** 1 種類だけの時に、次に当たる先として出す順。 */
const SUGGEST_ORDER: readonly NoahDeepKind[] = ['paper', 'statistics', 'law', 'minutes', ...NOAH_DEEP_KIND_ORDER.filter((kind) => !['paper', 'statistics', 'law', 'minutes'].includes(kind))];

export type NoahDeepSpread = {
  /** 選んだ資料の、種類ごとの数（種類の並びの順）。 */
  kinds: { kind: NoahDeepKind; count: number }[];
  /** 1 種類だけの時、その種類。0 件と 2 種類以上は null。 */
  only: NoahDeepKind | null;
  /** 1 種類だけの時、ほかの種類の場所（まだたずねていない種類から 2 つ）。それ以外は空。 */
  others: NoahDeepPlace[];
};

/**
 * 選んだ資料の種類の広がり。判定はしない（数えて、ほかの種類の場所を示すだけ）。
 * asked は、もうたずねた種類。渡すと、その種類は示さない。
 * 選んだ資料が全部日本語の場所の物なら、同じ種類の中では日本語の場所を先に選ぶ（日本語の言葉のまま探せるため）。
 */
export function noahDeepSpread(records: readonly NoahDeepRecord[], asked: readonly NoahDeepKind[] = []): NoahDeepSpread {
  const unique = new Map(records.map((record) => [noahDeepRecordKey(record), record.kind]));
  const counts = new Map<NoahDeepKind, number>();
  for (const kind of unique.values()) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  const kinds = NOAH_DEEP_KIND_ORDER.filter((kind) => counts.has(kind)).map((kind) => ({ kind, count: counts.get(kind) as number }));
  const only = kinds.length === 1 ? kinds[0].kind : null;
  const allJa = records.every((record) => noahDeepPlace(record.place)?.lang === 'ja');
  const others = only === null ? [] : SUGGEST_ORDER
    .filter((kind) => kind !== only && !asked.includes(kind))
    .map((kind) => (allJa ? NOAH_DEEP_PLACES.find((place) => place.kind === kind && place.lang === 'ja') : undefined) ?? NOAH_DEEP_PLACES.find((place) => place.kind === kind))
    .filter((place): place is NoahDeepPlace => place !== undefined)
    .slice(0, 2);
  return { kinds, only, others };
}
