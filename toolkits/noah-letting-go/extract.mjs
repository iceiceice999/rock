/**
 * Reads a short excerpt of a file's text, on this machine only.
 *
 * - Plain text, Markdown, CSV, HTML: the first bytes.
 * - Saved e-mail (.eml): the subject, the words and every attached file.
 * - Word / PowerPoint / Excel / OpenDocument: the XML inside the zip.
 * - PDF: macOS PDFKit (first pages), or `pdftotext` where it exists.
 * - Images: macOS Vision text recognition (Japanese and English).
 *
 * Nothing is sent anywhere. Files that live only in the cloud are never
 * opened (the caller checks `cloudOnly` first).
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { promisify } from 'node:util';
import { extensionOf, protectWordsIn } from './record.mjs';

const run = promisify(execFile);
export const EXCERPT_CHARS = 3000;
const TEXT_BYTES = 96 * 1024;
const ZIP_MAX_BYTES = 64 * 1024 ** 2;

/** `method` of a mail with an attached file that could not be read: the whole mail counts as not read (R-noah-letting-go-02). */
export const MAIL_UNREAD = 'mail-attachment-unread';

const TEXT_TYPES = ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'html', 'htm', 'xml', 'rtf', 'eml', 'ics', 'vcf', 'tex', 'log', 'srt'];
const ZIP_TYPES = { docx: 'word', dotx: 'word', pptx: 'slides', ppsx: 'slides', xlsx: 'sheet', odt: 'open', odp: 'open', ods: 'open', pages: 'iwork', numbers: 'iwork', key: 'iwork' };
const IMAGE_TYPES = ['jpg', 'jpeg', 'png', 'heic', 'heif', 'tif', 'tiff', 'gif', 'webp', 'bmp'];

export function contentKind(name) {
  const ext = extensionOf(name);
  if (TEXT_TYPES.includes(ext)) return 'text';
  if (ext in ZIP_TYPES) return 'office';
  if (ext === 'pdf') return 'pdf';
  if (IMAGE_TYPES.includes(ext)) return 'image';
  return 'other';
}

/**
 * Returns { kind, text, readable, method, protectWords }. Never throws.
 * `text` is the first part, for the model; `protectWords` are looked for in
 * everything that was read (R-noah-letting-go-07).
 * `tmpDir` holds a PDF or a picture attached to a mail while it is read.
 */
export async function readExcerpt(path, name, options = {}) {
  const read = await readAll(path, name, options);
  return { ...read, text: read.text.slice(0, EXCERPT_CHARS), protectWords: protectWordsIn(read.text) };
}

/** The same with every word that was read, not cut. */
async function readAll(path, name, { platform = process.platform, exec = run, tmpDir } = {}) {
  const kind = contentKind(name);
  try {
    if (extensionOf(name) === 'eml') {
      const mail = await mailText(await readWhole(path), { platform, exec, tmpDir });
      const read = done(kind, mail.text, 'mail');
      return mail.unread ? { ...read, readable: false, method: MAIL_UNREAD } : read;
    }
    if (kind === 'text') return done(kind, cleanText(await readHead(path, TEXT_BYTES), extensionOf(name)), 'head');
    if (kind === 'office') return done(kind, await officeText(await readWhole(path), extensionOf(name)), 'zip-xml');
    if (kind === 'pdf') return done(kind, await pdfText(path, { platform, exec }), platform === 'darwin' ? 'pdfkit' : 'pdftotext');
    if (kind === 'image') {
      if (platform !== 'darwin') return { kind, text: '', readable: false, method: 'no-ocr-here' };
      return done(kind, await imageText(path, { exec }), 'vision-ocr', true);
    }
  } catch {
    return { kind, text: '', readable: false, method: 'failed' };
  }
  return { kind, text: '', readable: false, method: 'not-supported' };
}

// An image with no words in it is still "read": the recognizer looked and found none.
function done(kind, text, method, emptyIsRead = false) {
  const value = (text ?? '').replace(/\s+/g, ' ').trim();
  return { kind, text: value, readable: value.length > 0 || emptyIsRead, method };
}

async function readHead(path, bytes) {
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0);
    return decodeText(buffer.subarray(0, bytesRead));
  } finally {
    await handle.close();
  }
}

async function readWhole(path) {
  const handle = await open(path, 'r');
  try {
    if ((await handle.stat()).size > ZIP_MAX_BYTES) throw new Error('FILE_TOO_LARGE');
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}

/** Bytes to text: the named character set, else UTF-8, else the older Japanese ones. A cut last letter is dropped. */
export function decodeText(bytes, charset = '') {
  const guesses = bytes.includes('\x1b$') ? ['iso-2022-jp'] : bytes[0] === 0xff && bytes[1] === 0xfe ? ['utf-16le'] : ['utf-8', 'shift_jis'];
  for (const name of [charset, ...guesses].filter(Boolean)) {
    try {
      return new TextDecoder(name, { fatal: true }).decode(bytes, { stream: true });
    } catch {
      // Not this character set (or an unknown name): the next one.
    }
  }
  return bytes.toString('utf8');
}

/** RFC 2047: =?charset?B|Q?...?= in a mail header. */
function headerText(value) {
  const words = value.replace(/(\?=)\s+(=\?)/g, '$1$2').replace(/=\?([^?*]+)(?:\*[^?]*)?\?([bq])\?([^?]*)\?=/gi, (_, charset, how, text) => {
    const bytes = how.toLowerCase() === 'b' ? Buffer.from(text, 'base64') : quotedPrintable(text.replace(/_/g, ' '));
    return Buffer.from(decodeText(bytes, charset), 'utf8').toString('latin1');
  });
  return decodeText(Buffer.from(words, 'latin1')).trim();
}

function quotedPrintable(text) {
  return Buffer.from(text.replace(/=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16))), 'latin1');
}

/** One value of a header like `attachment; filename="a.pdf"`, with the RFC 2231 forms (name*=, name*0*=). */
function headerValue(header, key) {
  const pieces = [...header.matchAll(new RegExp(`;\\s*${key}(\\*\\d+)?(\\*)?\\s*=\\s*(?:"((?:[^"\\\\]|\\\\.)*)"|([^;\\s]*))`, 'gi'))];
  if (!pieces.length) return '';
  const joined = pieces.map((piece) => piece[3]?.replace(/\\(.)/g, '$1') ?? piece[4]).join('');
  if (!pieces.some((piece) => piece[2])) return headerText(joined);
  const [, charset = '', encoded = joined] = /^([^']*)'[^']*'([\s\S]*)$/.exec(joined) ?? [];
  return decodeText(quotedPrintable(encoded.replace(/%/g, '=')), charset);
}

/** The parts of a mail: { headers, parts: [{ type, charset, name, inline, data }] }. `raw` is latin1 text, one char per byte. */
function mailParts(raw, depth = 0) {
  if (depth > 8) throw new Error('MAIL_TOO_DEEP');
  const blank = /^\r?\n/.test(raw) ? { index: 0, 0: '' } : (/\r?\n\r?\n/.exec(raw) ?? { index: raw.length, 0: '' });
  const headers = new Map();
  for (const line of raw.slice(0, blank.index).replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const match = /^([!-9;-~]+):\s*(.*)$/.exec(line);
    if (match && !headers.has(match[1].toLowerCase())) headers.set(match[1].toLowerCase(), match[2]);
  }
  const body = raw.slice(blank.index + blank[0].length);
  const kind = headers.get('content-type') ?? 'text/plain';
  const type = kind.split(';')[0].trim().toLowerCase();
  if (type.startsWith('multipart/')) {
    const boundary = headerValue(kind, 'boundary');
    if (!boundary) throw new Error('MAIL_BROKEN');
    const pieces = `\n${body}`.split(new RegExp(`\\r?\\n--${boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=--|[ \\t]*\\r?\\n)`));
    const parts = pieces.slice(1).filter((piece) => !piece.startsWith('--')).flatMap((piece) => mailParts(piece.replace(/^[ \t]*\r?\n/, ''), depth + 1).parts);
    return { headers, parts };
  }
  const disposition = headers.get('content-disposition') ?? '';
  const how = (headers.get('content-transfer-encoding') ?? '').trim().toLowerCase();
  const attached = /^attachment/i.test(disposition);
  return {
    headers,
    parts: [{
      type,
      charset: headerValue(kind, 'charset'),
      name: headerValue(disposition, 'filename') || headerValue(kind, 'name'),
      attached,
      // A picture that belongs to the letter's design (a logo), not a file someone attached.
      design: !attached && headers.has('content-id') && type.startsWith('image/'),
      data: how === 'base64' ? Buffer.from(body, 'base64') : how === 'quoted-printable' ? quotedPrintable(body) : Buffer.from(body, 'latin1'),
    }],
  };
}

const PART_TYPES = { 'application/pdf': 'pdf', 'message/rfc822': 'eml', 'text/plain': 'txt', 'text/html': 'html', 'text/calendar': 'ics', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic' };

/** The words of a saved mail and of its attached files. `unread` is true when one attached file could not be read. */
async function mailText(bytes, options, depth = 0) {
  if (depth > 3) throw new Error('MAIL_TOO_DEEP');
  const { headers, parts } = mailParts(bytes.toString('latin1'));
  const letters = [];
  const files = [];
  for (const part of parts) {
    if (part.design || /signature$/.test(part.type)) continue;
    if (!part.attached && !part.name && ['text/plain', 'text/html'].includes(part.type)) letters.push(part);
    else files.push(part);
  }
  // The same letter is often there twice, plain and as HTML.
  const plain = letters.filter((part) => part.type === 'text/plain' && part.data.length);
  const letter = (plain.length ? plain : letters).map((part) => cleanText(decodeText(part.data, part.charset), part.type === 'text/html' ? 'html' : 'txt')).join('\n').trim();
  let unread = false;
  const attached = [];
  for (const part of files) {
    const text = await partText(part, options, depth).catch(() => '');
    if (!text.trim()) unread = true;
    attached.push(`添付「${part.name || part.type}」: ${text.trim() || '（読めなかった）'}`);
  }
  const lines = [['件名', 'subject'], ['差出人', 'from'], ['日付', 'date']].filter(([, key]) => headers.has(key)).map(([label, key]) => `${label}: ${headerText(headers.get(key))}`);
  // A long letter must not push the attached files out of the excerpt.
  return { text: [...lines, letter.slice(0, 1000), ...attached, letter.slice(1000)].join('\n'), unread };
}

/** The words of one attached file, or '' when it could not be read. A picture without words was not read either. */
async function partText(part, options, depth) {
  const ext = contentKind(part.name) === 'other' ? PART_TYPES[part.type] ?? '' : extensionOf(part.name);
  if (ext === 'eml') {
    const inner = await mailText(part.data, options, depth + 1);
    return inner.unread ? '' : inner.text;
  }
  const kind = contentKind(`part.${ext}`);
  if (kind === 'text') return cleanText(decodeText(part.data, part.charset), ext);
  if (kind === 'office') return officeText(part.data, ext);
  if ((kind !== 'pdf' && kind !== 'image') || !options.tmpDir) return '';
  const work = join(options.tmpDir, randomUUID());
  try {
    await mkdir(work, { recursive: true, mode: 0o700 });
    const path = join(work, `part.${ext}`);
    await writeFile(path, part.data, { mode: 0o600 });
    const read = await readAll(path, `part.${ext}`, options);
    return read.readable ? read.text : '';
  } finally {
    await removeOwnWork(work, options.tmpDir, { rm });
  }
}

function cleanText(text, ext) {
  if (['html', 'htm', 'xml'].includes(ext)) return stripXml(text);
  if (ext === 'rtf') return text.replace(/\\[a-z]+-?\d* ?|[{}]/gi, ' ');
  return text;
}

export function stripXml(xml) {
  return String(xml)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(w:p|a:p|text:p|p|div|br|li|tr|row)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, '&');
}

/** Which members of the zip hold the words, in reading order. */
function wantedMembers(ext, names) {
  const kind = ZIP_TYPES[ext];
  const slideNumber = (name) => Number(/(\d+)\.xml$/.exec(name)?.[1] ?? 0);
  if (kind === 'word') return names.filter((name) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(name));
  if (kind === 'slides') return names.filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort((a, b) => slideNumber(a) - slideNumber(b));
  if (kind === 'sheet') return names.filter((name) => name === 'xl/sharedStrings.xml');
  if (kind === 'open') return names.filter((name) => name === 'content.xml');
  // Pages/Numbers/Keynote keep words in a binary format; the preview PDF is not text.
  return [];
}

async function officeText(data, ext) {
  const zip = readZip(data);
  const parts = [];
  for (const name of wantedMembers(ext, [...zip.entries.keys()])) parts.push(stripXml(await zip.read(name)));
  return parts.join('\n');
}

/**
 * A small zip reader (central directory + stored/deflate members). Enough for
 * Office files; refuses zip64, encryption and oversized members.
 */
export async function readZipDirectory(path) {
  return readZip(await readWhole(path));
}

function readZip(data) {
  const size = data.length;
  let end = -1;
  for (let i = size - 22; i >= Math.max(0, size - 22 - 65535); i--) {
    if (data.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('NOT_A_ZIP');
  const count = data.readUInt16LE(end + 10);
  let offset = data.readUInt32LE(end + 16);
  const entries = new Map();
  for (let i = 0; i < count; i++) {
    if (data.readUInt32LE(offset) !== 0x02014b50) throw new Error('BAD_ZIP');
    const flags = data.readUInt16LE(offset + 8);
    const method = data.readUInt16LE(offset + 10);
    const compressed = data.readUInt32LE(offset + 20);
    const uncompressed = data.readUInt32LE(offset + 24);
    const nameLength = data.readUInt16LE(offset + 28);
    const extraLength = data.readUInt16LE(offset + 30);
    const commentLength = data.readUInt16LE(offset + 32);
    const local = data.readUInt32LE(offset + 42);
    const name = data.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
    entries.set(name, { flags, method, compressed, uncompressed, local });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return {
    entries,
    async read(name) {
      const entry = entries.get(name);
      if (!entry || entry.flags & 1 || entry.uncompressed > 16 * 1024 ** 2 || entry.compressed === 0xffffffff) return '';
      if (data.readUInt32LE(entry.local) !== 0x04034b50) return '';
      const start = entry.local + 30 + data.readUInt16LE(entry.local + 26) + data.readUInt16LE(entry.local + 28);
      const raw = data.subarray(start, start + entry.compressed);
      if (entry.method === 0) return raw.toString('utf8');
      if (entry.method === 8) return inflateRawSync(raw, { maxOutputLength: 16 * 1024 ** 2 }).toString('utf8');
      return '';
    },
  };
}

// macOS: PDFKit through JavaScript for Automation. First 3 pages only.
const PDFKIT_SCRIPT = `
ObjC.import('Quartz');
function run(argv) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));
  if (!doc || doc.isNil()) return '';
  if (doc.isLocked) return '';
  let out = '';
  const pages = Math.min(doc.pageCount, 3);
  for (let i = 0; i < pages; i++) {
    const page = doc.pageAtIndex(i);
    const text = page.isNil() ? '' : ObjC.unwrap(page.string);
    out += (text || '') + '\\n';
    if (out.length > 8000) break;
  }
  return out;
}`;

// macOS: Vision text recognition (Japanese and English). Runs on this Mac only.
const OCR_SCRIPT = `
ObjC.import('Vision');
function run(argv) {
  const request = $.VNRecognizeTextRequest.alloc.init;
  request.setRecognitionLevel(0);
  request.setUsesLanguageCorrection(true);
  request.setRecognitionLanguages($(['ja-JP', 'en-US']));
  const handler = $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(argv[0]), $({}));
  const ok = handler.performRequestsError($([request]), $());
  if (!ok) return '';
  const results = request.results;
  const lines = [];
  for (let i = 0; i < results.count && i < 200; i++) {
    const top = results.objectAtIndex(i).topCandidates(1);
    if (top.count > 0) lines.push(ObjC.unwrap(top.objectAtIndex(0).string));
  }
  return lines.join('\\n');
}`;

async function pdfText(path, { platform, exec }) {
  if (platform === 'darwin') {
    const { stdout } = await exec('/usr/bin/osascript', ['-l', 'JavaScript', '-e', PDFKIT_SCRIPT, path], { timeout: 20_000, maxBuffer: 1024 * 1024 });
    return stdout;
  }
  const { stdout } = await exec('pdftotext', ['-l', '3', '-q', '-enc', 'UTF-8', path, '-'], { timeout: 20_000, maxBuffer: 1024 * 1024 });
  return stdout;
}

async function imageText(path, { exec }) {
  const { stdout } = await exec('/usr/bin/osascript', ['-l', 'JavaScript', '-e', OCR_SCRIPT, path], { timeout: 30_000, maxBuffer: 1024 * 1024 });
  return stdout;
}

// Pictures a model can take as they are, without a converter.
const DIRECT_PICTURES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

/**
 * A small picture of a file's first page (or the image itself), made on this
 * machine. Returns { jpegBase64, bytes, mime } or null. Never throws.
 *
 * - macOS: Quick Look makes the picture (`qlmanage -t`; PDF, images, HEIC,
 *   Word, PowerPoint, Excel, Pages, Numbers, Keynote), and `sips` turns it
 *   into a JPEG. Not checked on a real Mac yet (task 278).
 * - Elsewhere: jpg/jpeg/png/webp/gif up to 4 MB as they are; a PDF's first
 *   page with `pdftoppm` where it exists; anything else gives null.
 *
 * Work files go into a new folder under `tmpDir` (~/.noah-letting-go/tmp)
 * and that folder is removed afterwards. Nothing else is ever removed.
 * The caller never asks for a file that lives only in the cloud.
 */
export async function pageImage(path, name, { platform = process.platform, exec = run, tmpDir, size = 1024, quality = 70, maxDirectBytes = 4 * 1024 ** 2, fs = { mkdir, readFile, rm, stat } } = {}) {
  const ext = extensionOf(name);
  const work = tmpDir ? join(tmpDir, randomUUID()) : null;
  const picture = (buffer, mime) => (buffer.length ? { jpegBase64: buffer.toString('base64'), bytes: buffer.length, mime } : null);
  const options = { timeout: 20_000, maxBuffer: 1024 * 1024 };
  try {
    if (platform === 'darwin') {
      if (!work) return null;
      await fs.mkdir(work, { recursive: true, mode: 0o700 });
      await exec('/usr/bin/qlmanage', ['-t', '-s', String(size), '-o', work, path], options);
      const png = join(work, `${basename(path)}.png`);
      const jpg = join(work, 'page.jpg');
      await exec('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', String(quality), '-Z', String(size), png, '--out', jpg], options);
      return picture(await fs.readFile(jpg), 'image/jpeg');
    }
    if (ext in DIRECT_PICTURES) {
      if ((await fs.stat(path)).size > maxDirectBytes) return null;
      return picture(await fs.readFile(path), DIRECT_PICTURES[ext]);
    }
    if (ext === 'pdf' && work) {
      await fs.mkdir(work, { recursive: true, mode: 0o700 });
      const scale = size >= 1024 ? ['-r', '60'] : ['-scale-to', String(size)];
      await exec('pdftoppm', ['-jpeg', '-jpegopt', `quality=${quality}`, ...scale, '-f', '1', '-l', '1', '-singlefile', path, join(work, 'page')], options);
      return picture(await fs.readFile(join(work, 'page.jpg')), 'image/jpeg');
    }
    return null;
  } catch {
    return null;
  } finally {
    if (work) await removeOwnWork(work, tmpDir, fs);
  }
}

// The one place this agent removes anything: its own work folder inside its own tmp folder.
async function removeOwnWork(work, tmpDir, fs) {
  const rel = relative(tmpDir, work);
  if (!rel || rel.startsWith('..') || rel.includes(sep)) return;
  await fs.rm(work, { recursive: true, force: true }).catch(() => {});
}
