/**
 * 作業票 415。本文、調査結果と見出し画像から商品ファイルを作る。
 *
 * Worker で動く Web API だけを使い、外部通信・ファイル書込み・Node 専用
 * API・LLM 呼出しはしない。PDF/CSV/Markdown と、入力で渡された画像を
 * 「本人が確認するための下書き」として返す。販売先への登録・公開はしない。
 */

import type { EveImage } from './eve-part-image.ts';

const TEXT_ENCODER = new TextEncoder();
const PDF_PAGE_WIDTH = 595;
const PDF_PAGE_HEIGHT = 842;
const PDF_BODY_MAX_LINES = 18;
const MAX_IMAGE_BYTES = 256_000;
const MAX_KEYWORDS = 20;

export type EveDigitalFile = {
  path: string;
  mime: string;
  bytes: number;
  sha256: string;
  base64: string;
};

export type EveDigitalProduct = {
  status: 'prepared';
  title: string;
  text: string;
  files: EveDigitalFile[];
  instructions: string[];
  ownerRequired: true;
};

export type EveDigitalInput = Readonly<Record<string, unknown>>;

const TOP_LEVEL_KEYS = new Set(['テーマ', '本文', '調査結果', '表紙・見本画像']);
const HEX_64 = /^[a-f0-9]{64}$/iu;

// これらは本文・題名・キーワード・画像 alt のどこにあっても拒否する。
// 入力値をエラーへ埋め込まないので、秘密をログへ再掲しない。
const FORBIDDEN_INPUT = [
  /[<>@]|&#|%[a-f0-9]{2}|(?:\d[ ().-]*){7,}/iu,
  /https?:\/\//iu,
  /ftp:\/\//iu,
  /\bwww\./iu,
  /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/iu,
  /(?:api[_ -]?key|access[_ -]?key|secret|token|password|passwd|bearer|private[_ -]?key|credential)/iu,
  /(?:apiキー|アクセスキー|シークレット|トークン|パスワード|暗証|秘密鍵|認証情報|鍵)/iu,
  /(?:口座(?:番号)?|銀行(?:口座)?|card\s*number|カード番号|pin(?:番号)?|本人確認書類)/iu,
  /(?:連絡先|電話番号|メールアドレス|郵便番号|住所|氏名|本名)/iu,
  /(?:見込み|見積(?:り)?|予想|予測|推定|期待収益|収益見込み|売上見込み|稼げる|儲かる|確実に|保証)/iu,
  /(?:\d[\d,，]*\s*(?:円|万円|ドル|％|%))/u,
  /-----BEGIN [A-Z ]+-----/u,
  /\b(?:sk|ghp|xox[baprs])_[a-z0-9_-]{8,}\b/iu,
];

function fail(message: string): never {
  throw new Error(message);
}

function text(value: unknown, name: string, max: number): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || /\p{Cc}/u.test(value.replace(/[\r\n]/gu, ''))) {
    fail(`${name} の形を確認できません。`);
  }
  return value;
}

function graphemes(value: string): number {
  return Array.from(value).length;
}

function scanSafe(value: string, name: string): void {
  if (FORBIDDEN_INPUT.some((pattern) => pattern.test(value.normalize('NFKC')))) fail(`${name} に許可されない情報があります。`);
}

function rejectCsvFormula(value: string, name: string): void {
  // 先頭だけでなく改行後のセル候補も検査する。CSV へ式を持ち込まない。
  if (value.split(/\r?\n/u).some((line) => /^\uFEFF?[\t ]*[=+\-@]/u.test(line))) {
    fail(`${name} は CSV の式として解釈されるため受け付けません。`);
  }
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function decodeBase64(value: string): Uint8Array {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(value)) fail('画像の base64 を確認できません。');
  let raw: string;
  try { raw = atob(value); } catch { fail('画像の base64 を確認できません。'); }
  const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  if (encodeBase64(bytes) !== value) fail('画像の base64 を確認できません。');
  return bytes;
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) fail('SHA-256 の計算口がありません。');
  const digest = await subtle.digest('SHA-256', new Uint8Array(bytes));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset] ?? 0) << 24) | ((bytes[offset + 1] ?? 0) << 16) | ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0)) >>> 0;
}

function crc32(bytes: Uint8Array, start: number, end: number): number {
  let crc = 0xffffffff;
  for (let index = start; index < end; index++) {
    crc ^= bytes[index] ?? 0;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngType(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(bytes[offset] ?? 0, bytes[offset + 1] ?? 0, bytes[offset + 2] ?? 0, bytes[offset + 3] ?? 0);
}

function validatePng(bytes: Uint8Array): void {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!signature.every((byte, index) => bytes[index] === byte)) fail('表紙・見本画像は PNG として確認できません。');
  let offset = signature.length;
  let sawHeader = false;
  let sawData = false;
  let sawEnd = false;
  while (offset < bytes.length) {
    if (offset + 12 > bytes.length) fail('表紙・見本画像の PNG チャンクが途中で終わっています。');
    const length = readUint32(bytes, offset);
    const dataStart = offset + 8;
    const crcStart = dataStart + length;
    if (crcStart > bytes.length - 4) fail('表紙・見本画像の PNG チャンク長が不正です。');
    const type = pngType(bytes, offset + 4);
    // 撮影情報や埋め込みの任意テキストは商品に持ち込まない。
    if (!['IHDR', 'IDAT', 'IEND', 'sRGB', 'gAMA', 'pHYs', 'PLTE', 'tRNS'].includes(type)) fail('画像の付加情報は使えません。');
    const expectedCrc = readUint32(bytes, crcStart);
    if (crc32(bytes, offset + 4, crcStart) !== expectedCrc) fail('表紙・見本画像の PNG CRC が不正です。');
    if (!sawHeader && type !== 'IHDR') fail('表紙・見本画像の PNG に IHDR がありません。');
    if (type === 'IHDR') {
      if (sawHeader || length !== 13 || readUint32(bytes, dataStart) !== 1200 || readUint32(bytes, dataStart + 4) !== 630) fail('表紙・見本画像の PNG IHDR が不正です。');
      sawHeader = true;
    } else if (type === 'IDAT') {
      if (!sawHeader || !length) fail('表紙・見本画像の PNG IDAT が不正です。');
      sawData = true;
    } else if (type === 'IEND') {
      if (!sawData || length !== 0 || crcStart + 4 !== bytes.length) fail('表紙・見本画像の PNG IEND または余分なバイトが不正です。');
      sawEnd = true;
      break;
    }
    offset = crcStart + 4;
  }
  if (!sawHeader || !sawData || !sawEnd) fail('表紙・見本画像の PNG に必要なチャンクがありません。');
}

async function validateImage(value: unknown): Promise<{ image: EveImage; bytes: Uint8Array }> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('表紙・見本画像の形を確認できません。');
  const image = value as Record<string, unknown>;
  if (image.mime !== 'image/png' || image.width !== 1200 || image.height !== 630) fail('表紙・見本画像は 1200×630 の PNG が必要です。');
  const alt = text(image.alt, '画像の alt', 120);
  scanSafe(alt, '画像の alt');
  const encoded = text(image.base64, '画像の base64', Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 16);
  const bytes = decodeBase64(encoded);
  if (bytes.length < 45 || bytes.length > MAX_IMAGE_BYTES || image.bytes !== bytes.length) fail('表紙・見本画像のバイト長を確認できません。');
  validatePng(bytes);
  const digest = await sha256(bytes);
  if (typeof image.sha256 !== 'string' || !HEX_64.test(image.sha256) || image.sha256.toLowerCase() !== digest) fail('表紙・見本画像の sha256 を確認できません。');
  return { image: { mime: 'image/png', bytes: bytes.length, sha256: digest, width: 1200, height: 630, alt, base64: encoded }, bytes };
}

function ascii(value: string): Uint8Array {
  if (/[^\p{ASCII}]/u.test(value)) fail('PDF の構造に ASCII 以外が混ざりました。');
  return TEXT_ENCODER.encode(value);
}

function concat(...parts: readonly Uint8Array[]): Uint8Array {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

function utf16Hex(value: string, bom = false): string {
  let output = bom ? 'FEFF' : '';
  for (let index = 0; index < value.length; index++) output += value.charCodeAt(index).toString(16).padStart(4, '0').toUpperCase();
  return `<${output}>`;
}

function uniqueCodeUnits(values: readonly string[]): number[] {
  const codes = new Set<number>();
  for (const value of values) for (let index = 0; index < value.length; index++) codes.add(value.charCodeAt(index));
  return [...codes].sort((a, b) => a - b);
}

function toUnicodeCMap(values: readonly string[]): Uint8Array {
  const entries = uniqueCodeUnits(values);
  const lines = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
  ];
  for (let index = 0; index < entries.length; index += 100) {
    const chunk = entries.slice(index, index + 100);
    lines.push(`${chunk.length} beginbfchar`);
    for (const code of chunk) {
      const hex = code.toString(16).padStart(4, '0').toUpperCase();
      lines.push(`<${hex}> <${hex}>`);
    }
    lines.push('endbfchar');
  }
  lines.push('endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end');
  const body = ascii(`${lines.join('\n')}\n`);
  return concat(ascii(`<< /Length ${body.length} >>\nstream\n`), body, ascii('endstream'));
}

const NO_LINE_START = new Set(Array.from('、。，．！？!?)]}〉》」』】〕）］｝…'));
const NO_LINE_END = new Set(Array.from('（([｛〔〈《「『【'));

function wrap(value: string, width: number): string[] {
  const result: string[] = [];
  for (const source of value.replace(/\r\n?/gu, '\n').split('\n')) {
    const chars = Array.from(source);
    if (!chars.length) { result.push(''); continue; }
    let offset = 0;
    while (offset < chars.length) {
      let end = Math.min(offset + width, chars.length);
      if (end < chars.length && NO_LINE_START.has(chars[end])) end++;
      if (end < chars.length && NO_LINE_END.has(chars[end - 1]) && end > offset + 1) end--;
      result.push(chars.slice(offset, end).join(''));
      offset = end;
    }
  }
  return result;
}

function pdfFill(x: number, y: number, width: number, height: number, color: string): string {
  return `q ${color} rg ${x} ${y} ${width} ${height} re f Q`;
}

function pdfStroke(x: number, y: number, width: number, height: number, color: string): string {
  return `q ${color} RG 0.8 w ${x} ${y} ${width} ${height} re S Q`;
}

function pdfRule(x1: number, y1: number, x2: number, y2: number, color: string): string {
  return `q ${color} RG 0.6 w ${x1} ${y1} m ${x2} ${y2} l S Q`;
}

function pdfText(value: string, x: number, y: number, size: number, color: string): string {
  return `q ${color} rg BT /F1 ${size} Tf ${x} ${y} Td ${utf16Hex(value)} Tj ET Q`;
}

function makePdf(title: string, body: string, keywords: readonly string[]): Uint8Array {
  const size = title.length > 60 ? 8 : title.length > 20 ? 15 : 17;
  const titleLines = wrap(title, Math.floor(343 / size));
  const keywordLines = wrap(`キーワード: ${keywords.join('、')}`, 54);
  const bodyLines = wrap(body, 44);
  if (titleLines.length > 3 || keywordLines.length > 5 || bodyLines.length > PDF_BODY_MAX_LINES) fail('本文または見出しが PDF の 1 ページに収まりません。');

  const dark = '0.08 0.18 0.22';
  const teal = '0.10 0.35 0.36';
  const pale = '0.94 0.97 0.96';
  const faint = '0.985 0.992 0.99';
  const line = '0.72 0.82 0.81';
  const white = '1 1 1';
  const commands = [
    pdfFill(0, 0, PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT, '0.995 0.998 0.997'),
    pdfFill(48, 742, 499, 60, pale),
    pdfFill(48, 742, 8, 60, teal),
    pdfFill(430, 765, 100, 21, teal),
    pdfStroke(375, 708, 162, 24, teal),
    pdfFill(54, 405, 487, 221, faint),
    pdfFill(54, 350, 235, 25, teal),
    pdfFill(306, 350, 235, 25, teal),
    pdfFill(54, 100, 235, 250, faint),
    pdfFill(306, 100, 235, 250, faint),
    pdfStroke(54, 100, 235, 250, line),
    pdfStroke(306, 100, 235, 250, line),
  ];
  const textValues: string[] = [];
  const put = (value: string, x: number, y: number, size: number, color: string) => {
    textValues.push(value);
    commands.push(pdfText(value, x, y, size, color));
  };
  titleLines.forEach((value, index) => put(value, 68, 766 + (titleLines.length - 1) * 9 - index * 18, size, dark));
  put('作業シート', 452, 772, 9, white);
  put('記入日　　　年　　月　　日', 383, 716, 8.5, dark);
  put('試した内容と結果を記録しましょう。', 54, 716, 10, dark);
  keywordLines.forEach((value, index) => put(value, 54, 688 - index * 12, 8.5, teal));
  put('作業の進め方', 66, 606, 10.5, teal);
  bodyLines.forEach((value, index) => put(value, 66, 584 - index * (bodyLines.length > 13 ? 10 : 14), 10, dark));
  put('試したこと', 66, 359, 11, white);
  put('次に確かめること', 318, 359, 11, white);
  for (let index = 0; index < 8; index++) {
    const y = 328 - index * 28;
    commands.push(pdfRule(66, y, 277, y, line), pdfRule(318, y, 529, y, line));
  }
  put('振り返りに使う日付も記入してください。', 54, 73, 8.5, dark);
  put('１ ／ １', 494, 73, 8.5, dark);
  const content = ascii(`${commands.join('\n')}\n`);
  const cmap = toUnicodeCMap(textValues);
  const objects: Uint8Array[] = [];
  objects[1] = ascii('<< /Type /Catalog /Pages 2 0 R >>');
  objects[2] = ascii('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  objects[3] = ascii(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE_WIDTH} ${PDF_PAGE_HEIGHT}] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`);
  objects[4] = concat(ascii(`<< /Length ${content.length} >>\nstream\n`), content, ascii('endstream'));
  objects[5] = ascii('<< /Type /Font /Subtype /Type0 /BaseFont /HeiseiKakuGo-W5 /Encoding /UniJIS-UTF16-H /DescendantFonts [6 0 R] /ToUnicode 7 0 R >>');
  objects[6] = ascii('<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HeiseiKakuGo-W5 /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 4 >> /DW 1000 >>');
  objects[7] = cmap;
  objects[8] = ascii(`<< /Title ${utf16Hex(title, true)} /Producer (Eve digital draft) >>`);

  let output = ascii('%PDF-1.4\n% digital-draft\n');
  const offsets = Array.from({ length: objects.length }, () => 0);
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = output.length;
    output = concat(output, ascii(`${id} 0 obj\n`), objects[id], ascii('\nendobj\n'));
  }
  const xrefOffset = output.length;
  const xref = ['xref', `0 ${objects.length}`, '0000000000 65535 f '];
  for (let id = 1; id < objects.length; id++) xref.push(`${String(offsets[id]).padStart(10, '0')} 00000 n `);
  const trailer = `${xref.join('\n')}\ntrailer\n<< /Size ${objects.length} /Root 1 0 R /Info 8 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return concat(output, ascii(trailer));
}

function csvCell(value: string): string {
  return `"${value.replace(/"/gu, '""')}"`;
}

function makeCsv(title: string, topic: string, keywords: readonly string[], body: string): Uint8Array {
  const rows = [
    ['項目', '値'],
    ['テーマ', title],
    ['題材', topic],
    ['キーワード', keywords.join('、')],
    ['本文', body],
    ['表紙画像', 'cover.png'],
    [],
    ['確認する項目', '試したこと', '結果', '次に確かめること'],
    ...keywords.map((keyword) => [keyword, '', '', '']),
  ];
  return TEXT_ENCODER.encode(`${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`);
}

function markdownText(value: string): string {
  return value
    .replace(/\\/gu, '\\\\')
    .replace(/`/gu, '\\`')
    .replace(/^[#>]/gmu, '\\$&')
    .replace(/\[/gu, '\\[')
    .replace(/\]/gu, '\\]');
}

function makeMarkdown(title: string, topic: string, keywords: readonly string[], body: string): Uint8Array {
  const safeBody = markdownText(body).split('\n').map((line) => `> ${line}`).join('\n');
  const content = [
    `# ${markdownText(title)}`,
    '',
    '## 作業の進め方',
    '',
    safeBody,
    '',
    '## 調査メモ',
    '',
    `- 題材: ${markdownText(topic)}`,
    `- キーワード: ${keywords.map(markdownText).join('、')}`,
    '',
    '## 記録',
    '',
    '- 記入日　____年____月____日',
    '- 今回の目標　________________',
    '',
    ...keywords.map((keyword) => '- [ ] ' + markdownText(keyword)),
    '',
    '### 試したこと',
    '',
    '________________________________________________',
    '',
    '### 次に確かめること',
    '',
    '________________________________________________',
    '',
    '## 表紙・見本画像',
    '',
    '同梱の `cover.png` を使います。',
    '',
  ].join('\n');
  return TEXT_ENCODER.encode(content);
}

function keywordText(value: unknown, name: string): string {
  const word = typeof value === 'string'
    ? value
    : value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>).word
      : null;
  return text(word, name, 80);
}

async function artifact(path: string, mime: string, bytes: Uint8Array): Promise<EveDigitalFile> {
  return { path, mime, bytes: bytes.length, sha256: await sha256(bytes), base64: encodeBase64(bytes) };
}

function readInput(input: EveDigitalInput): { title: string; body: string; topic: string; keywords: string[]; imageValue: unknown } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('入力の形を確認できません。');
  for (const key of Object.keys(input)) if (!TOP_LEVEL_KEYS.has(key)) fail('入力項目を確認できません。');
  const title = text(input['テーマ'], 'テーマ', 120);
  const originalBody = text(input['本文'], '本文', 2_000);
  const research = input['調査結果'];
  if (!research || typeof research !== 'object' || Array.isArray(research)) fail('調査結果の形を確認できません。');
  const researchRecord = research as Record<string, unknown>;
  const topic = text(researchRecord.topic, '調査結果.topic', 120);
  const keywordValue = researchRecord.keywords;
  if (!Array.isArray(keywordValue) || keywordValue.length < 1 || keywordValue.length > MAX_KEYWORDS) fail('調査結果.keywords の形を確認できません。');
  const keywords = keywordValue.map((value, index) => keywordText(value, `キーワード${index + 1}`));
  if (title !== topic) fail('テーマと調査結果.topic が一致しません。');
  if (!/^PR\r?\n/u.test(originalBody)) fail('本文は既存 script 部品の PR 付き出力が必要です。');
  if (graphemes(originalBody) < 120 || graphemes(originalBody) > 600) fail('本文の長さが既存 script 部品の範囲外です。');
  const body = originalBody.replace(/^PR\r?\n/u, '');
  if (!body.trim()) fail('広告表示を除いた本文が空です。');
  for (const [name, value] of [['テーマ', title], ['本文', originalBody], ['題材', topic], ...keywords.map((keyword, index) => [`キーワード${index + 1}`, keyword] as const)]) {
    scanSafe(value, name);
    rejectCsvFormula(value, name);
  }
  return { title, body, topic, keywords, imageValue: input['表紙・見本画像'] };
}

export async function eveMakeDigitalProduct(input: EveDigitalInput): Promise<EveDigitalProduct> {
  const { title, body, topic, keywords, imageValue } = readInput(input);
  const { bytes: imageBytes } = await validateImage(imageValue);
  const pdf = makePdf(title, body, keywords);
  const csv = makeCsv(title, topic, keywords, body);
  const markdown = makeMarkdown(title, topic, keywords, body);
  const files = [
    await artifact('product.pdf', 'application/pdf', pdf),
    await artifact('product.csv', 'text/csv; charset=utf-8', csv),
    await artifact('product.md', 'text/markdown; charset=utf-8', markdown),
    await artifact('cover.png', 'image/png', imageBytes),
  ];
  return {
    status: 'prepared',
    title,
    text: '広告表示を除いた本文から、PDF・CSV・Markdownと同梱画像の下書きを作りました。本人が内容を確認してから利用してください。',
    files,
    instructions: [
      '4つのファイルを本人が開き、本文・題材・画像の対応を確認します。',
      'cover.png は PDF と同じ場所に置き、表紙・見本画像として確認します。',
      '販売先への登録・公開は、本人が内容と提供元の規約を確認して行います。',
    ],
    ownerRequired: true,
  };
}
