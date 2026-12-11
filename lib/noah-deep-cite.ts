/**
 * 奥の入口の「引用の文」（task 260。文の形の正本は docs/noah/spec-260-deep-bridge.md の 6 章）。
 *
 * 資料 1 件に、出どころの札（場所・持ち主・変わらない番号・日付・取得日）を付けた文を作る。
 * 本人が「引用として写す」を押した時に、端末の写しの置き場へ入れる文である。
 * 通信も保存もしない。時刻は呼ぶ側が渡す。
 */

import type { NoahDeepRecord } from './noah-deep-connectors.ts';
import type { NoahDeepPlace } from './noah-deep-places.ts';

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
