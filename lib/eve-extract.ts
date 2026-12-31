// 文章から、頼まれた項目を抜き出す。項目は、使う人がその場で決める（例: 品物・個数・値段）。通信・保存・時計・乱数は使わない純粋な関数だけ。
// モデルは、文章にある言葉をそのまま写すだけ。写した言葉が文章に無ければ、コードが捨てる。根拠の行は、コードが見つける。
export type ExtractAsk = { find: string; fields: string[] };
export type ExtractRow = { values: string[]; line: string };
export const EXTRACT_SYSTEM = 'Fill in the fields from the text. Copy words exactly from the text. Write one list per item, in the order of the fields. Write "" when the text does not say. If a value was corrected, use the corrected one. Leave out what was cancelled. If there is nothing, answer [].';
export const EXTRACT_MAX = 12;

export const extractText = (raw: string) => raw.replace(/\r\n?/gu, '\n').replace(/[^\P{Cc}\n]/gu, ' ').replace(/[ \t]+/gu, ' ').trim();
const word = (raw: string) => extractText(raw).replace(/\s+/gu, ' ').replace(/<\|/gu, '< |');
/** モデルへ渡す文。学習の時と1文字も変えない。 */
export function extractPrompt(ask: ExtractAsk, raw: string): string {
  if (!ask.fields.length || ask.fields.length > 6 || ask.fields.some(field => !word(field))) throw Error('抜き出す項目を、1〜6個で入れてください。');
  return `<|im_start|>system\n${EXTRACT_SYSTEM}<|im_end|>\n<|im_start|>user\nFind: ${word(ask.find)}\nFields: ${ask.fields.map(word).join(' | ')}\nText:\n${extractText(raw).replace(/<\|/gu, '< |')}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`;
}
/** 項目の数と同じ数の言葉しか書けない（GBNF）。 */
export const extractGrammar = (ask: ExtractAsk) => [
  `root ::= "[" (row ("," row){0,${EXTRACT_MAX - 1}})? "]"`,
  `row ::= "[" ${ask.fields.map(() => 'text').join(' "," ')} "]"`,
  'text ::= "\\"" char{0,120} "\\""',
  'char ::= [^"\\\\\\x00-\\x1F]',
].join('\n');
export const extractAnswer = (rows: string[][]) => JSON.stringify(rows);

// 数字や小数点・桁区切りの途中を切り取った値は根拠にしない。
const digit = /[\p{N}〇一二三四五六七八九十百千万萬億亿两兩]/u;
const separator = /[.,．，]/u;
function containsValue(line: string, part: string): boolean {
  if (!part) return false;
  for (let i = line.indexOf(part); i !== -1; i = line.indexOf(part, i + 1)) {
    const end = i + part.length;
    const left = line[i - 1] ?? '', right = line[end] ?? '';
    if (digit.test(part[0]) && (digit.test(left) ||
        (separator.test(left) && digit.test(line[i - 2] ?? '')))) continue;
    if (/[0-9０-９]時$/u.test(part) && (digit.test(right) || right === '半' || right === '間')) continue;
    if (digit.test(part[part.length - 1]) && (digit.test(right) ||
        (separator.test(right) && digit.test(line[end + 1] ?? '')))) continue;
    return true;
  }
  return false;
}

// 「南館は10時。北館は11時。」は、一行でも二つの根拠。モデルの答えに
// 北館が含まれなくても取り違えを検出できるよう、先に原文だけで区切る。
type Evidence = { line: string; text: string };
const clock = /^([^。、，；;\s]{1,40}?)(?:は|\s)\s*([0-9０-９]{1,2}時(?:半|[0-9０-９]{1,2}分)?)(?:から|開始)?[。、，；;]?$/u;
const price = /^[^。、，；;\s]{1,40}?(?:は|\s+)\s*[0-9０-９][0-9０-９,]*円[。、，；;]?$/u;
const correction = /^訂正(?:です)?[。、，:：]\s*(?:開始(?:時刻|時間)?|時刻|時間)は\s*([0-9０-９]{1,2}時(?:半|[0-9０-９]{1,2}分)?)。?$/u;
const NUMBER = '[0-9０-９〇一二三四五六七八九十百千万萬億亿两兩]{1,24}(?:[.,．，][0-9０-９]{1,12}){0,4}';
const EVIDENCE_KINDS = {
  time: new RegExp(`${NUMBER}(?:時(?!間)|点|分)`, 'u'),
  money: new RegExp(`${NUMBER}(?:円|块|元)`, 'u'),
  date: new RegExp(`${NUMBER}(?:年|月|日|号)`, 'u'),
  quantity: new RegExp(`${NUMBER}(?:個|个|件|枚|本|瓶|袋|人|匹|頭|册|冊|台|回|歳|岁|公斤|千克|克|kg|g)`, 'iu'),
} as const;
type EvidenceKind = keyof typeof EVIDENCE_KINDS;
const EVIDENCE_VALUE = new RegExp(`${NUMBER}(?:時(?!間)|点|分|円|块|元|年|月|日|号|個|个|件|枚|本|瓶|袋|人|匹|頭|册|冊|台|回|歳|岁|公斤|千克|克|kg|g)`, 'giu');
function evidenceKind(text: string): EvidenceKind | null {
  const kinds = (Object.entries(EVIDENCE_KINDS) as [EvidenceKind, RegExp][])
    .filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind);
  return kinds.length === 1 ? kinds[0] : null;
}
const labelledEvidence = (text: string) => /\p{L}/u.test(text.replace(EVIDENCE_VALUE, ''));
// 「西红柿八块 鸡蛋十五块」や「りんご2個 みかん3個」のように、句読点が
// 無くても同じ種類の値が続く時だけ分ける。日付と時刻のような一つの記録の
// 複数欄は、種類が違うので元の根拠を保つ。
function splitAdjacentRecords(text: string): string[] {
  const pieces = text.split(/(?<=[時半分円块元个個件枚本瓶袋人号日月年周岁歳点克斤gG])\s+(?=[\p{L}\p{N}〇一二三四五六七八九十百千万萬億亿两兩])/u)
    .map(piece => piece.trim()).filter(Boolean);
  const kinds = pieces.map(evidenceKind);
  if (pieces.length < 2 || kinds.some(kind => kind === null)) return [text];
  const anchors = pieces.map((piece, index) => ({ index, kind: kinds[index]!, labelled: labelledEvidence(piece) }))
    .filter(anchor => anchor.labelled);
  if (anchors.length < 2 || !anchors.every(anchor => anchor.kind === anchors[0].kind)) return [text];
  const records = anchors.map((anchor, index) => pieces.slice(anchor.index, anchors[index + 1]?.index ?? pieces.length).join(' '));
  return anchors[0].index ? [pieces.slice(0, anchors[0].index).join(' '), ...records] : records;
}

function extractEvidence(raw: string): Evidence[] {
  const lines = extractText(raw).split('\n'), sources: Evidence[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], text = line.trim();
    const chunks = text.split(/(?<=[。、，；;])/u).map(s => s.trim()).filter(Boolean);
    const splitChunks = chunks.map(splitAdjacentRecords);
    const clauses = splitChunks.flat().map(s => s.trim()).filter(Boolean);
    const adjacentSplit = splitChunks.some(chunk => chunk.length > 1);
    const first = clock.exec(clauses[0] ?? '');
    // 前の一文が単独の予約で、その直後に開始時刻だけを訂正した時に限る。
    // 連続した訂正や他の対象への指定から、どの予約かを推測しない。
    if (first && !/^(開始(?:時刻|時間)?|時刻|時間)$/u.test(first[1])) {
      const nextLine = clauses.length === 1;
      const rest = nextLine ? lines[i + 1]?.trim() : text.slice(first[0].length).trim();
      const previous = lines[i - 1]?.trim();
      const changed = rest && !(nextLine && previous && clock.test(previous)) && correction.exec(rest);
      if (changed) {
        if (nextLine) i++;
        const proof = nextLine ? line + '\n' + lines[i] : line;
        const ambiguous = lines[i + 1]?.trim().startsWith('訂正');
        // 表示は実際の原文。照合は対象と訂正後の値だけに限定する。
        sources.push({ line: proof, text: first[1] + '\n' + (ambiguous ? '' : changed[1]) });
        continue;
      }
    }
    const kinds = clauses.filter(labelledEvidence).map(evidenceKind).filter((kind): kind is EvidenceKind => kind !== null);
    const sameKind = kinds.length > 1 && kinds.every(kind => kind === kinds[0]);
    if (clauses.filter(s => clock.test(s) || price.test(s)).length > 1 || sameKind || adjacentSplit) {
      for (const clause of clauses) sources.push({ line: clause, text: clause });
    } else sources.push({ line, text: line });
  }
  return sources;
}

/** 同じ根拠で裏付けられない値を空にし、missing に数える。全部が空の行と、同じ行は捨てる。 */
export function readExtract(ask: ExtractAsk, raw: string, answer: string): { rows: ExtractRow[]; missing: number } {
  let value: unknown;
  try { value = JSON.parse(answer); } catch { throw Error('抜き出しを読めませんでした。'); }
  if (!Array.isArray(value) || value.length > EXTRACT_MAX) throw Error('抜き出しを読めませんでした。');
  const sources = extractEvidence(raw), rows: ExtractRow[] = [], seen = new Set<string>();
  let missing = 0;
  for (const row of value) {
    if (!Array.isArray(row) || row.length !== ask.fields.length || !row.every(part => typeof part === 'string')) throw Error('抜き出しを読めませんでした。');
    const parts = (row as string[]).map(part => part.trim());
    // 先に指定された項目（品名など）を含む行の中で、一致する項目が最も多い行を選ぶ。
    // 行の並び順にかかわらず、別の品物の価格を根拠として表示しない。
    let best = { hit: 0, first: parts.length, line: '', text: '' };
    for (const { line, text } of sources) {
      const matches = parts.map(part => containsValue(text, part));
      const hit = matches.filter(Boolean).length, first = matches.indexOf(true);
      if (hit && (first < best.first || (first === best.first && hit > best.hit))) best = { hit, first, line, text };
    }
    const values = parts.map(part => {
      if (!part || containsValue(best.text, part)) return part;
      missing++;
      return '';
    });
    const key = JSON.stringify(values);
    if (!best.hit || seen.has(key)) continue;
    seen.add(key);
    rows.push({ values, line: best.line.trim() });
  }
  return { rows, missing };
}
