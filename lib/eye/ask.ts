/**
 * 「言葉で頼む」の欄に書いた文を、Eye の操作に直す（docs/services/noah-eye.md の 2 章）。parseEyeRequest は、この端末の中だけで読む。通信しない。
 * 英語はいつも読む。日本語は、見る人の言葉が日本語の時だけ読む。読めない文は request（依頼として残し、何も変えない）。
 *
 * 運営者と鍵の人だけは、読めない文を /api/noah/eye の ask に送れる（W-noah-eye-4）。この file の下半分は、その送る物・返事の決まり。
 * ブラウザとサーバーの両方が使う。返事は、画面を変える 6 つの型だけを eyePublishInput で確かめて受ける。
 */
import { EYE_REQUEST_LIMIT, eyeCleanText, type EyeOpType } from './ops.ts';
import { EYE_KEY_TYPES, eyeHasControl, eyePageValid, eyePublishInput } from './publish.ts';

export type EyeIntent =
  | { type: 'rename'; to: string }
  | { type: 'hide' }
  | { type: 'front' }
  | { type: 'end' }
  | { type: 'columns'; n: number }
  | { type: 'appearance'; value: 'light' | 'dark' }
  | { type: 'request' };

const NUMBERS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 };
const number = (value: string) => NUMBERS[value] ?? Number(value.replace(/[０-９]/g, digit => String.fromCharCode(digit.charCodeAt(0) - 0xfee0)));
const unquote = (value: string) => value.trim().replace(/^[「『"“]\s*|\s*[」』"”]$/g, '').trim();

export function parseEyeRequest(text: string, lang: 'en' | 'ja'): EyeIntent {
  const source = text.trim();
  const lower = source.toLowerCase();
  const ja = lang === 'ja';
  const english = source.match(/(?:rename(?: it| this)?(?: to)?|call (?:it|this)|name (?:it|this)|change (?:it|the (?:name|text|title)) to)\s+["“]?(.+?)["”]?\s*$/i);
  const japanese = ja ? source.match(/名前を\s*(.+?)\s*に\s*(?:して|変えて|変更して|する|変える)/) ?? source.match(/^\s*(.+?)\s*(?:と|に)\s*名前を?\s*(?:変えて|変更して|変える|して)/) : null;
  const to = english ? english[1].trim() : japanese ? unquote(japanese[1]) : '';
  if (to) return { type: 'rename', to };
  if (/\b(hide|remove|delete|get rid of)\b/.test(lower) || (ja && /隠|消して|消す|非表示/.test(source))) return { type: 'hide' };
  if (/\b(first|front|top|start|beginning)\b/.test(lower) || (ja && /先頭|最初|一番前/.test(source))) return { type: 'front' };
  if (/\b(last|end|bottom)\b/.test(lower) || (ja && /最後|末尾|一番後/.test(source))) return { type: 'end' };
  const columns = lower.match(/\b([2-6]|two|three|four|five|six)\s*col/) ?? (ja ? source.match(/([2-6２-６]|二|三|四|五|六)\s*列/) : null);
  if (columns) return { type: 'columns', n: number(columns[1]) };
  if (/\blight\b|\bwhite\b|\bbright/.test(lower) || (ja && /明るく|明るい|白く|ライト/.test(source))) return { type: 'appearance', value: 'light' };
  if (/\bdark\b|\bblack\b|\bnight/.test(lower) || (ja && /暗く|暗い|黒く|ダーク/.test(source))) return { type: 'appearance', value: 'dark' };
  return { type: 'request' };
}

/** 1 人（運営者 1 人・鍵 1 本）が 1 日に si へ渡せる頼みの数（候補）。 */
export const EYE_ASK_PER_DAY = 50;
/** 送る「今の文字」（名前・説明）の長さの上限（候補）。 */
export const EYE_ASK_TEXT_LIMIT = 400;

/** 画面を変える 6 つの型。request と、後から足す型は入れない。 */
const ASK_TYPES = ['rename', 'describe', 'hide', 'move', 'layout', 'appearance'] as const satisfies readonly EyeOpType[];
export type EyeAskChange = { type: (typeof ASK_TYPES)[number]; value?: string };
/** 送る物の全部: 部品の種類・今の文字（名前と説明）・頁・頼みの文。部品の鍵・元のファイル・人の名前は送らない。 */
export type EyeAskInput = { kind: string; title: string; desc: string; page: string; text: string };

/** ブラウザが送る中身を作る。 */
export function eyeAskBody(input: EyeAskInput): { action: 'ask' } & EyeAskInput {
  return {
    action: 'ask', kind: input.kind, page: input.page,
    title: eyeCleanText(input.title, EYE_ASK_TEXT_LIMIT), desc: eyeCleanText(input.desc, EYE_ASK_TEXT_LIMIT), text: eyeCleanText(input.text, EYE_REQUEST_LIMIT),
  };
}

/** サーバーが受けた中身を確かめる。合わない時は、理由の短い言葉を返す。 */
export function eyeAskInput(body: Record<string, unknown>): EyeAskInput | string {
  for (const name of Object.keys(body)) if (!['action', 'kind', 'title', 'desc', 'page', 'text'].includes(name)) return 'field';
  const text = (value: unknown, limit: number): value is string => typeof value === 'string' && value.length <= limit && !eyeHasControl(value);
  if (typeof body.kind !== 'string' || !/^[a-z]{1,40}$/.test(body.kind)) return 'kind';
  if (!eyePageValid(body.page) || body.page === '*') return 'page';
  if (!text(body.title, EYE_ASK_TEXT_LIMIT)) return 'title';
  if (!text(body.desc, EYE_ASK_TEXT_LIMIT)) return 'desc';
  if (!text(body.text, EYE_REQUEST_LIMIT) || !body.text.trim()) return 'text';
  return { kind: body.kind, page: body.page, title: body.title, desc: body.desc, text: body.text.trim() };
}

/** 返事の 1 件を確かめる。6 つの型の外・余分な項目・合わない値は null（＝画面だけでは変えられない）。 */
export function eyeAskChange(value: unknown): EyeAskChange | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some(name => name !== 'type' && name !== 'value')) return null;
  const type = ASK_TYPES.find(name => name === v.type);
  if (!type) return null;
  const raw = type === 'hide' || v.value === null ? undefined : type === 'layout' && typeof v.value === 'number' ? String(v.value) : v.value;
  const whole = type === 'appearance';
  // 部品の場所は、返事に決めさせない。形を確かめるための仮の値を入れ、本物はブラウザが、押された部品から入れる。
  const op = eyePublishInput({ clientId: 'ask', type, key: whole ? 'page' : 'part', page: whole ? '*' : '/noah', kind: 'part', name: '', src: '', ...(raw === undefined ? {} : { value: raw }) }, EYE_KEY_TYPES);
  return typeof op === 'string' ? null : { type, ...(op.value === undefined ? {} : { value: op.value }) };
}

export type EyeAskAnswer = { is: 'change'; change: EyeAskChange } | { is: 'none' } | { is: 'limit' } | { is: 'down' };
/** サーバーの答えを、ブラウザで読む（ここでも、6 つの型だけを受ける）。 */
export function eyeAskAnswer(result: { ok: boolean; status: number; data: Record<string, unknown> }): EyeAskAnswer {
  if (result.status === 429) return { is: 'limit' };
  if (!result.ok || !('change' in result.data)) return { is: 'down' };
  const change = eyeAskChange(result.data.change);
  return change ? { is: 'change', change } : { is: 'none' };
}

/** 押した部品に、その変更ができるか。 */
export function eyeAskFits(change: EyeAskChange, can: { title: boolean; desc: boolean; hide: boolean; move: boolean; columns: boolean }): boolean {
  switch (change.type) {
    case 'rename': return can.title;
    case 'describe': return can.desc;
    case 'hide': return can.hide;
    case 'move': return can.move;
    case 'layout': return can.columns;
    case 'appearance': return true;
  }
}
