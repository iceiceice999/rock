/**
 * 「言葉で頼む」の欄に書いた文を、Eye の操作に直す（docs/services/noah-eye.md の 2 章）。parseEyeRequest は、この端末の中だけで読む。通信しない。
 * 英語はいつも読む。日本語は、見る人の言葉が日本語の時だけ読む。読めない文は request（依頼として残し、何も変えない）。
 *
 * 運営者と鍵の人だけは、読めない文を /api/noah/eye の ask に送れる（W-noah-eye-4）。この file の下半分は、その送る物・返事の決まり。
 * ブラウザとサーバーの両方が使う。返事は、画面を変える 6 つの型だけを eyePublishInput で確かめて受ける。
 */
import { EYE_REQUEST_LIMIT, eyeCleanText, type EyeOpType } from './ops.ts';
import { eyeHasControl, eyePageShareable, eyePageValid, eyePublishInput } from './publish.ts';
import { eyeKeyLock, type EyeLock } from './noah-parts.ts';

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

/* 近道にしてよい言葉（英語と日本語）。ここに無い言葉が 1 つでも残る文は、近道にしない（「隠さないで」「最初の文だけ」など）。 */
const PLAIN_COMMON = "\\b(?:please|can|could|would|will|you|just|it|this|that|the|now|thanks|thank)\\b|これ|それ|この|その|ここ|もう|を|は|も|に|へ|で|して|する|したい|ください|下さい|お願い|します|ほしい|欲しい|くれますか|くれる|くれ|ね|よ";
const PLAIN_MOVE = "|\\b(?:move|put|place|bring|send|make|to|at|in|of|list|very)\\b|移動|移して|動かして|置いて|持ってきて|並べて";
const PLAIN_LOOK = "|\\b(?:make|go|switch|change|turn|set|use|to|mode|theme|page|site|screen|whole|everything)\\b|モード|画面|全体|ページ|サイト|表示";
const PLAIN_WORDS: Record<Exclude<EyeIntent['type'], 'request'>, string> = {
  rename: "|\\b(?:rename|change|call|name|title|text|to)\\b|の?名前|と|変えて|変更して|変える",
  hide: "|\\b(?:hide|remove|delete|get rid of)\\b|隠して|隠す|隠したい|消して|消す|消したい|非表示",
  front: "|\\b(?:first|front|top|start|beginning)\\b|先頭|最初|一番前" + PLAIN_MOVE,
  end: "|\\b(?:last|end|bottom)\\b|最後|末尾|一番後ろ|一番後" + PLAIN_MOVE,
  columns: "|\\b(?:[2-6]|two|three|four|five|six)[\\s-]*col(?:umn)?s?\\b|\\b(?:show|make|use|switch|change|set|display|in|into|to|with|cards?|grid|layout)\\b|(?:[2-6２-６]|二|三|四|五|六)\\s*列|カード|一覧|並び|並べて|表示",
  appearance: '',
};
const LIGHT_WORDS = "|\\b(?:light|white|bright)\\b|明るく|明るい|白く|ライト", DARK_WORDS = "|\\b(?:dark|black|night)\\b|暗く|暗い|黒く|ダーク";
/** 名前の値が、名前そのものではなく「こういう名前にして」という頼みの時の言葉。 */
const WANTED = new RegExp([
  "もっと|もう少し|少し|ちょっと|短い|短く|短め|長い|長く|長め|感じ|ような|みたいな|っぽ|らしく|やすい|やすく|別の|ほかの|他の|違う|何か|なにか|適当|して|、|っ$|の$",
  "(?:い|な|た|る|つ)(?:名前|言葉|文|文章|言い方|表現|題名|タイトル|もの|物)$", "^(?:英語|日本語|ひらがな|カタカナ|漢字|ローマ字|大文字|小文字|元|前|空|空白|なし)$",
  "\\b(?:something|anything|whatever|more|less|another|different|similar|like|sounds?|shorter|longer|simpler|clearer|better|nicer|bigger|smaller|easier|catchier|friendlier|funnier|please)\\b",
  "^be\\b", "^(?:an?|one)\\b.*\\b(?:name|title|word|words|phrase|text|sentence|one)$", "^(?:english|japanese|uppercase|lowercase|title case)$", "\\b(?:and|then)\\b.*\\b(?:hide|remove|delete|move|make|change|put)\\b",
].join('|'), 'i');
/** 部品の名前を探す形（英語の名前は、単語の途中には当てない）。 */
const wholeName = (name: string) => new RegExp((/^\w/.test(name) ? '\\b' : '') + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (/\w$/.test(name) ? '\\b' : ''), 'g');
const onlyWords = (text: string, words: string) => !text.replace(new RegExp(PLAIN_COMMON + words, 'gi'), '').replace(/[\s\u3000、。，．,.!！?？~〜ー…-]/g, '');

/**
 * 短く言い切った頼みか（決まった読み方を、そのまま当ててよいか）。偽の文は、モデルか「頼みとして残す」へ回し、違う変更を当てない。
 * - 名前: 値を、かぎ括弧・引用符で囲んであるか、値に「もっと・短い・something」のような頼みの言葉が無い時だけ。値のほかに、別の頼みがある文も偽。
 * - 隠す・動かす・列・明るさ: その操作を言う言葉だけでできている時だけ。ほかの対象（名前・説明・文・emoji など）が出たら偽。
 * own は、押した部品の名前と種類の呼び名（「このカードを隠して」を近道にするため）。
 */
export function eyeAskIsPlain(text: string, parsed: EyeIntent, own: readonly string[] = []): boolean {
  if (parsed.type === 'request') return false;
  const names = own.map(name => name.trim().toLowerCase()).filter(name => name.length > 1);
  const only = (value: string, words: string) => onlyWords(value, words) || onlyWords(names.reduce((rest, name) => rest.replace(wholeName(name), ' '), value.toLowerCase()), words);
  if (parsed.type === 'appearance') return onlyWords(text, PLAIN_LOOK + (parsed.value === 'light' ? LIGHT_WORDS : DARK_WORDS));
  if (parsed.type === 'columns') return onlyWords(text, PLAIN_WORDS.columns);
  if (parsed.type !== 'rename') return only(text, PLAIN_WORDS[parsed.type]);
  const { to } = parsed, at = text.lastIndexOf(to);
  if (at < 0 || /[「」『』"“”]/.test(to)) return false;
  const before = text.slice(0, at).trim(), after = text.slice(at + to.length).trim();
  if (!only(before.replace(/[「『"“]$/, '') + ' ' + after.replace(/^[」』"”]/, ''), PLAIN_WORDS.rename)) return false;
  if (/[「『"“]$/.test(before) && /^[」』"”]/.test(after)) return true;
  if (WANTED.test(to)) return false;
  // "rename the title to X"・"call this card X" は、読んだ値に名前でない言葉が入る。
  if (/\b(?:rename|this)$/i.test(before) && (/^(?:the|this|that)\b|\bto\b/i.test(to) || names.some(name => to.toLowerCase().startsWith(name + ' ')))) return false;
  // "change it to dark mode" は、名前ではなく、明るさの頼み。
  return !(/\bchange it to$/i.test(before) && eyeAskIsPlain(to, parseEyeRequest(to, 'en')));
}

/** 1 人（運営者 1 人・鍵 1 本）が 1 日に si へ渡せる頼みの数（候補）。 */
export const EYE_ASK_PER_DAY = 50;
/** 全員を合わせて、1 日に si へ渡せる頼みの数（候補）。 */
export const EYE_ASK_ALL_PER_DAY = 500;
/** 送る「今の文字」（名前・説明）の長さの上限（候補）。 */
export const EYE_ASK_TEXT_LIMIT = 400;

/** 画面を変える 6 つの型。request と、後から足す型は入れない。 */
const ASK_TYPES = ['rename', 'describe', 'hide', 'move', 'layout', 'appearance'] as const satisfies readonly EyeOpType[];
export type EyeAskChange = { type: (typeof ASK_TYPES)[number]; value?: string };
/**
 * サーバーへ送る物の全部。モデルに渡すのは、部品の種類・今の文字（名前と説明）・頁・頼みの文だけ。
 * id は頼みの番号（同じ番号の送り直しは、1 回と数える）。key は部品の鍵で、出せない部品への頼みをサーバーで断るためだけに使う。元のファイルと人の名前は送らない。
 */
export type EyeAskInput = { id: string; key: string; kind: string; title: string; desc: string; page: string; text: string };

/** 頼みの番号を作る（1 つの頼みに 1 つ。送り直す時は、同じ物を使う）。 */
export const eyeAskId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');

/**
 * 出せない部品への頼みか（R-noah-eye-18）。モデルへ送る前は type を付けずに聞き、返事が来た後は、その型で聞く。
 * 並び・明るさと、頁の全体は、押した部品を変えないので見ない。
 */
export function eyeAskKeyLock(key: string, type: EyeOpType = 'rename'): EyeLock | null {
  return key === 'page' || type === 'layout' || type === 'appearance' ? null : eyeKeyLock(key, type);
}

/** ブラウザが送る中身を作る。 */
export function eyeAskBody(input: EyeAskInput): { action: 'ask' } & EyeAskInput {
  return {
    action: 'ask', id: input.id, key: input.key, kind: input.kind, page: input.page,
    title: eyeCleanText(input.title, EYE_ASK_TEXT_LIMIT), desc: eyeCleanText(input.desc, EYE_ASK_TEXT_LIMIT), text: eyeCleanText(input.text, EYE_REQUEST_LIMIT),
  };
}

/** サーバーが受けた中身を確かめる。合わない時は、理由の短い言葉を返す。 */
export function eyeAskInput(body: Record<string, unknown>): EyeAskInput | string {
  for (const name of Object.keys(body)) if (!['action', 'id', 'key', 'kind', 'title', 'desc', 'page', 'text'].includes(name)) return 'field';
  const text = (value: unknown, limit: number): value is string => typeof value === 'string' && value.length <= limit && !eyeHasControl(value);
  if (typeof body.id !== 'string' || !/^[0-9a-f]{32}$/.test(body.id)) return 'id';
  if (!text(body.key, 400) || !body.key) return 'key';
  if (typeof body.kind !== 'string' || !/^[a-z]{1,40}$/.test(body.kind)) return 'kind';
  if (!eyePageValid(body.page) || body.page === '*' || !eyePageShareable(body.page)) return 'page';
  if (!text(body.title, EYE_ASK_TEXT_LIMIT)) return 'title';
  if (!text(body.desc, EYE_ASK_TEXT_LIMIT)) return 'desc';
  if (!text(body.text, EYE_REQUEST_LIMIT) || !body.text.trim()) return 'text';
  return { id: body.id, key: body.key, kind: body.kind, page: body.page, title: body.title, desc: body.desc, text: body.text.trim() };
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
  const op = eyePublishInput({ clientId: 'ask', type, key: whole ? 'page' : 'part', page: whole ? '*' : '/noah', kind: 'part', name: '', src: '', ...(raw === undefined ? {} : { value: raw }) }, ASK_TYPES);
  return typeof op === 'string' ? null : { type, ...(op.value === undefined ? {} : { value: op.value }) };
}

export type EyeAskAnswer = { is: 'change'; change: EyeAskChange } | { is: 'none' } | { is: 'locked' } | { is: 'limit' } | { is: 'full' } | { is: 'down' };
/** サーバーの答えを、ブラウザで読む（ここでも、6 つの型だけを受ける）。 */
export function eyeAskAnswer(result: { ok: boolean; status: number; data: Record<string, unknown> }): EyeAskAnswer {
  if (result.status === 429) return { is: result.data.error === 'ask-full' ? 'full' : 'limit' };
  if (result.status === 403 && result.data.error === 'locked') return { is: 'locked' };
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
