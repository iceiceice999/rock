/**
 * 「AI に任せる」の欄に書いた文を、Eye の操作に直す（docs/services/noah-eye.md の 2 章）。この端末の中だけで読む。通信しない。
 * 英語はいつも読む。日本語は、見る人の言葉が日本語の時だけ読む。読めない文は request（依頼として残し、何も変えない）。
 */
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
