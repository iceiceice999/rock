import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import test from 'node:test';
import { eveMakeDigitalProduct } from '../lib/eve-part-digital.ts';

const encoder = new TextEncoder();
const WIDTH = 1200;
const HEIGHT = 630;

function writeUint32(bytes, offset, value) {
  bytes[offset] = (value >>> 24) & 0xff;
  bytes[offset + 1] = (value >>> 16) & 0xff;
  bytes[offset + 2] = (value >>> 8) & 0xff;
  bytes[offset + 3] = value & 0xff;
}

function readUint32(bytes, offset) {
  return (((bytes[offset] ?? 0) << 24) | ((bytes[offset + 1] ?? 0) << 16) | ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0)) >>> 0;
}

function concat(...parts) {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

function crc32(bytes, start = 0, end = bytes.length) {
  let crc = 0xffffffff;
  for (let index = start; index < end; index++) {
    crc ^= bytes[index] ?? 0;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = encoder.encode(type);
  const chunk = new Uint8Array(12 + data.length);
  writeUint32(chunk, 0, data.length);
  chunk.set(typeBytes, 4);
  chunk.set(data, 8);
  writeUint32(chunk, data.length + 8, crc32(chunk, 4, data.length + 8));
  return chunk;
}

function imageBytes() {
  // A valid 1200x630 RGBA PNG: one filter byte plus four channels per pixel.
  const rowBytes = WIDTH * 4 + 1;
  const raw = new Uint8Array(rowBytes * HEIGHT);
  for (let row = 0; row < HEIGHT; row++) {
    raw[row * rowBytes] = 0;
    raw.fill(0xff, row * rowBytes + 1, (row + 1) * rowBytes);
  }
  const ihdr = new Uint8Array(13);
  writeUint32(ihdr, 0, WIDTH);
  writeUint32(ihdr, 4, HEIGHT);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA, non-interlaced
  return concat(
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', new Uint8Array(deflateSync(raw, { level: 9 }))),
    pngChunk('IEND', new Uint8Array()),
  );
}

function base64(bytes) {
  let raw = '';
  for (let i = 0; i < bytes.length; i += 0x8000) raw += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(raw);
}

async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

let imagePromise;
async function makeImage() {
  if (!imagePromise) {
    imagePromise = (async () => {
      const bytes = imageBytes();
      return { mime: 'image/png', bytes: bytes.length, sha256: await sha256(bytes), width: WIDTH, height: HEIGHT, alt: 'AIの使い方', base64: base64(bytes) };
    })();
  }
  return imagePromise;
}

async function makeInput(overrides = {}) {
  const sentence = '使う目的を先に決め、公式の案内で条件を確かめ、自分の使い方に合う形を選びます。';
  return {
    テーマ: 'AIの使い方',
    本文: `PR\n${sentence.repeat(4)}内容を読み返してから、必要な部分だけを使います。`,
    調査結果: { topic: 'AIの使い方', keywords: ['目的', '公式の案内', '使い方'] },
    '表紙・見本画像': await makeImage(),
    ...overrides,
  };
}

function bytesFromBase64(value) {
  const raw = atob(value);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

function ascii(bytes) {
  return String.fromCharCode(...bytes);
}

function utf16FromHex(hex) {
  let text = '';
  for (let index = 0; index < hex.length; index += 4) {
    const code = Number.parseInt(hex.slice(index, index + 4), 16);
    if (index === 0 && code === 0xfeff) continue;
    text += String.fromCharCode(code);
  }
  return text;
}

function pdfTextLines(source) {
  return [...source.matchAll(/<([0-9A-F]+)> Tj/gu)].map((match) => utf16FromHex(match[1]));
}

function chunkTypes(bytes) {
  const types = [];
  let offset = 8;
  while (offset < bytes.length) {
    const length = readUint32(bytes, offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const dataEnd = offset + 8 + length;
    assert.equal(crc32(bytes, offset + 4, dataEnd), readUint32(bytes, dataEnd));
    types.push(type);
    offset = dataEnd + 4;
  }
  assert.equal(offset, bytes.length);
  return types;
}

function assertXref(pdf) {
  const source = ascii(pdf);
  const start = source.lastIndexOf('startxref\n');
  assert.notEqual(start, -1);
  const xrefOffset = Number(source.slice(start + 'startxref\n'.length).split('\n', 1)[0]);
  assert.equal(source.slice(xrefOffset, xrefOffset + 4), 'xref');
  const lines = source.slice(xrefOffset).split('\n');
  assert.equal(lines[1], '0 9');
  for (let id = 1; id < 9; id++) {
    const line = lines[2 + id];
    const offset = Number(line.slice(0, 10));
    assert.equal(source.slice(offset, offset + `${id} 0 obj`.length), `${id} 0 obj`);
  }
}

async function withImageBytes(input, bytes) {
  return {
    ...input,
    '表紙・見本画像': {
      ...input['表紙・見本画像'],
      bytes: bytes.length,
      sha256: await sha256(bytes),
      base64: base64(bytes),
    },
  };
}

void test('creates a valid Japanese PDF plus CSV, Markdown and PNG', async () => {
  const result = await eveMakeDigitalProduct(await makeInput());
  assert.equal(result.status, 'prepared');
  assert.equal(result.title, 'AIの使い方');
  assert.equal(result.ownerRequired, true);
  assert.equal(result.files.length, 4);
  assert.match(result.text, /本人が内容を確認/u);
  assert.deepEqual(result.files.map((file) => file.path), ['product.pdf', 'product.csv', 'product.md', 'cover.png']);

  for (const file of result.files) {
    const bytes = bytesFromBase64(file.base64);
    assert.equal(file.bytes, bytes.length, file.path);
    assert.equal(file.sha256, await sha256(bytes), file.path);
  }

  const pdf = bytesFromBase64(result.files[0].base64);
  const pdfText = ascii(pdf);
  assert.match(pdfText, /^%PDF-1\.4\n/u);
  assert.match(pdfText, /\/Subtype \/Type0/u);
  assert.match(pdfText, /\/BaseFont \/HeiseiKakuGo-W5/u);
  assert.match(pdfText, /\/Encoding \/UniJIS-UTF16-H/u);
  assert.match(pdfText, /\/ToUnicode/u);
  assert.match(pdfText, /\/Title <FEFF/u); // metadata keeps the BOM
  assert.doesNotMatch(pdfText, /<FEFF[0-9A-F]+> Tj/u); // visible lines do not
  assert.match(pdfText, /xref\n/u);
  assert.match(pdfText, /%%EOF\n$/u);
  assert.ok((pdfText.match(/ Tj/g) ?? []).length <= 36, 'PDF text must fit one page');
  assertXref(pdf);

  const csv = new TextDecoder().decode(bytesFromBase64(result.files[1].base64));
  const markdown = new TextDecoder().decode(bytesFromBase64(result.files[2].base64));
  assert.match(csv, /"テーマ","AIの使い方"/u);
  assert.match(csv, /"表紙画像","cover\.png"/u);
  assert.match(markdown, /^# AIの使い方/mu);
  assert.match(markdown, /cover\.png/u);
  assert.doesNotMatch(csv, /^PR\n/mu);
  assert.doesNotMatch(markdown, /^PR\n/mu);

  const png = bytesFromBase64(result.files[3].base64);
  assert.deepEqual(chunkTypes(png), ['IHDR', 'IDAT', 'IEND']);
  assert.equal(result.files[3].mime, 'image/png');
  assert.equal(result.files[3].bytes, (await makeImage()).bytes);
});

void test('wraps a long title and keyword line with Japanese line rules', async () => {
  const title = '作業の手順'.repeat(12);
  const input = await makeInput({
    テーマ: title,
    調査結果: { topic: title, keywords: ['確認'.repeat(40), '次の手順'] },
  });
  const result = await eveMakeDigitalProduct(input);
  const pdfText = ascii(bytesFromBase64(result.files[0].base64));
  const lines = pdfTextLines(pdfText);
  const forbiddenStart = new Set(Array.from('、。，．！？!?)]}〉》」』】〕）］｝…'));
  const forbiddenEnd = new Set(Array.from('（([｛〔〈《「『【'));
  assert.ok(lines.filter((line) => line.includes('確認')).length >= 2);
  assert.ok(lines.every((line) => !forbiddenStart.has(Array.from(line)[0])));
  assert.ok(lines.every((line) => !forbiddenEnd.has(Array.from(line).at(-1))));
  assert.doesNotMatch(pdfText, /<FEFF[0-9A-F]+> Tj/u);
});

void test('accepts EveResearch keyword records but emits only their word strings', async () => {
  const input = await makeInput({
    調査結果: {
      topic: 'AIの使い方',
      keywords: [
        { word: '目的', hits: 7, together: 2, source: 'https://ignored.invalid/source' },
        { word: '公式の案内', hits: 8, together: 3, source: 'https://ignored.invalid/source' },
        { word: '使い方', hits: 9, together: 4, source: 'https://ignored.invalid/source' },
      ],
      evidence: [{ word: '外部項目', hits: 100, source: 'https://ignored.invalid/evidence' }],
      basis: 'ignored extra field',
      model: 'ignored extra field',
      checkedAt: 'ignored extra field',
      dropped: ['ignored extra field'],
    },
  });
  const result = await eveMakeDigitalProduct(input);
  const csv = new TextDecoder().decode(bytesFromBase64(result.files[1].base64));
  const markdown = new TextDecoder().decode(bytesFromBase64(result.files[2].base64));
  assert.match(csv, /目的、公式の案内、使い方/u);
  assert.match(markdown, /目的、公式の案内、使い方/u);
  assert.doesNotMatch(csv, /hits|together|ignored|https?:\/\//u);
  assert.doesNotMatch(markdown, /hits|together|ignored|https?:\/\//u);
});

void test('keeps long script text wrapped without overflowing the one-page PDF', async () => {
  const input = await makeInput();
  const safe = '作業の目的と条件を確認し、公式の案内を読み、自分の手順に合わせて内容を整えます。';
  input.本文 = `PR\n${safe.repeat(9).slice(0, 597)}`;
  const result = await eveMakeDigitalProduct(input);
  const pdf = ascii(bytesFromBase64(result.files[0].base64));
  assert.ok((pdf.match(/ Tj/g) ?? []).length <= 36);
  assert.match(new TextDecoder().decode(bytesFromBase64(result.files[2].base64)), /作業の目的/u);
});

void test('rejects URL, secret, estimate, account, contact and CSV formula input', async () => {
  const cases = [
    ['URL', 'https://example.invalid/item'],
    ['secret', 'api_key=hidden-value'],
    ['estimate', '収益見込みは1000円'],
    ['account', '銀行口座番号を入力'],
    ['contact', '連絡先はexample@example.invalid'],
    ['CSV formula', '=IMPORTDATA("x")'],
  ];
  for (const [label, value] of cases) {
    const input = await makeInput();
    input.テーマ = value;
    input.調査結果 = { topic: value, keywords: ['安全な語'] };
    await assert.rejects(() => eveMakeDigitalProduct(input), undefined, label);
  }
});

void test('rejects missing PR prefix, mismatched topic, and unknown top-level fields', async () => {
  const input = await makeInput();
  await assert.rejects(() => eveMakeDigitalProduct({ ...input, 本文: input.本文.replace(/^PR\n/u, '') }));
  await assert.rejects(() => eveMakeDigitalProduct({ ...input, 調査結果: { topic: '別の題', keywords: ['安全な語'] } }));
  await assert.rejects(() => eveMakeDigitalProduct({ ...input, unexpected: 'not accepted' }));
});

void test('rejects malformed PNG chunks, CRC, IEND trailing bytes, tampered hash and dimensions', async () => {
  const input = await makeInput();
  const valid = bytesFromBase64(input['表紙・見本画像'].base64);
  const corrupt = valid.slice();
  corrupt[41] ^= 0x01; // first byte of IDAT data; CRC is now wrong
  const corruptInput = await withImageBytes(input, corrupt);
  const trailingInput = await withImageBytes(input, concat(valid, Uint8Array.of(0)));
  const truncatedInput = await withImageBytes(input, valid.slice(0, -12));
  await assert.rejects(() => eveMakeDigitalProduct(corruptInput), /PNG CRC/u);
  await assert.rejects(() => eveMakeDigitalProduct(trailingInput), /PNG IEND/u);
  await assert.rejects(() => eveMakeDigitalProduct(truncatedInput), /PNG/u);
  const broken = new Uint8Array(40);
  broken.set(valid.subarray(0, 40));
  const brokenInput = await withImageBytes(input, broken);
  await assert.rejects(() => eveMakeDigitalProduct(brokenInput), /PNG|バイト長/u);
  const oversizedInput = await withImageBytes(input, new Uint8Array(256_001));
  await assert.rejects(() => eveMakeDigitalProduct(oversizedInput), /バイト長/u);
  await assert.rejects(() => eveMakeDigitalProduct({ ...input, '表紙・見本画像': { ...input['表紙・見本画像'], sha256: '0'.repeat(64) } }));
  await assert.rejects(() => eveMakeDigitalProduct({ ...input, '表紙・見本画像': { ...input['表紙・見本画像'], width: 600 } }));
});

void test('任意の添付メタデータや符号化した連絡先を商品へ持ち込まない', async () => {
  const input = await makeInput();
  const bytes = imageBytes();
  const metadata = pngChunk('tEXt', encoder.encode('note\0synthetic'));
  const png = concat(bytes.slice(0, 33), metadata, bytes.slice(33));
  const item = await withImageBytes(input, png);
  await assert.rejects(() => eveMakeDigitalProduct(item), /付加情報/u);
  for (const fragment of ['name%2540example.test', 'ｈｔｔｐｓ：／／example.test', '<script>', '090 1234 5678']) {
    await assert.rejects(() => eveMakeDigitalProduct({ ...input, 本文: input.本文 + fragment }));
  }
});
