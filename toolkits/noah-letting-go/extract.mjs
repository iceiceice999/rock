/**
 * Reads a short excerpt of a file's text, on this machine only.
 *
 * - Plain text, Markdown, CSV, HTML: the first bytes.
 * - Saved e-mail (.eml): the subject, the words and every attached file.
 * - Word / PowerPoint / Excel / OpenDocument: the XML inside the zip.
 * - PDF: macOS PDFKit (first pages), or `pdftotext` where it exists.
 * - Images, and a PDF without words in it (a scanned paper): the text
 *   recognition that is part of macOS (Vision, Japanese and English). It runs
 *   on this Mac (R-noah-letting-go-09). Elsewhere they are not read.
 *
 * Nothing is sent anywhere. Files that live only in the cloud are never
 * opened (the caller checks `cloudOnly` first).
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { promisify } from 'node:util';
import { extensionOf, protectWordsIn } from './record.mjs';

const run = promisify(execFile);
export const EXCERPT_CHARS = 3000;
const TEXT_BYTES = 96 * 1024;
const ZIP_MAX_BYTES = 64 * 1024 ** 2;
/** Reading the words of a picture or a scanned PDF (W-noah-letting-go-9). All three numbers are candidates (候補). */
export const OCR_LIMITS = Object.freeze({
  minLetters: 20, // fewer letters than this: 読めなかった
  maxPages: 20, // of one PDF without words
  timeoutMs: 30_000, // for one file, a mail with all its attached files included
});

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
 * everything that was read (R-noah-letting-go-07), also when `readable` is false.
 * `tmpDir` holds a PDF or a picture attached to a mail while it is read.
 * `exec` runs the programs of this machine; after `timeoutMs` they are killed.
 */
export async function readExcerpt(path, name, { timeoutMs = OCR_LIMITS.timeoutMs, ...options } = {}) {
  const read = await readAll(path, name, { ...options, stopAt: Date.now() + timeoutMs });
  return { ...read, text: read.text.slice(0, EXCERPT_CHARS), protectWords: protectWordsIn(read.text) };
}

/** The same with every word that was read, not cut. */
async function readAll(path, name, { platform = process.platform, exec = run, tmpDir, stopAt }) {
  const kind = contentKind(name);
  try {
    if (extensionOf(name) === 'eml') {
      const mail = await mailText(await readWhole(path), { platform, exec, tmpDir, stopAt });
      const read = done(kind, mail.text, 'mail');
      return mail.unread ? { ...read, readable: false, method: MAIL_UNREAD } : read;
    }
    if (kind === 'text') return done(kind, cleanText(await readHead(path, TEXT_BYTES), extensionOf(name)), 'head');
    if (kind === 'office') return done(kind, await officeText(await readWhole(path), extensionOf(name)), 'zip-xml');
    if (kind === 'pdf') {
      const words = await pdfText(path, { platform, exec, stopAt });
      if (enoughLetters(words)) return done(kind, words, platform === 'darwin' ? 'pdfkit' : 'pdftotext');
      // A scanned paper. A page number or a stamp on it may be real letters; they are kept for the protect words.
      if (platform !== 'darwin') return { ...done(kind, words, 'no-ocr-here'), readable: false };
      const seen = await recognize(PDF_OCR_SCRIPT, [path, String(OCR_LIMITS.maxPages)], { exec, stopAt });
      return { ...done(kind, `${words}\n${seen}`, 'vision-ocr'), readable: enoughLetters(seen) };
    }
    if (kind === 'image') {
      if (platform !== 'darwin') return { kind, text: '', readable: false, method: 'no-ocr-here' };
      const seen = await recognize(IMAGE_OCR_SCRIPT, [path], { exec, stopAt });
      return { ...done(kind, seen, 'vision-ocr'), readable: enoughLetters(seen) };
    }
  } catch (error) {
    return { kind, text: '', readable: false, method: error?.killed ? 'too-slow' : 'failed' };
  }
  return { kind, text: '', readable: false, method: 'not-supported' };
}

function done(kind, text, method) {
  const value = (text ?? '').replace(/\s+/g, ' ').trim();
  return { kind, text: value, readable: value.length > 0, method };
}

/** Spaces are not counted: the recognizer puts them between Japanese letters. */
function enoughLetters(text) {
  return [...(text ?? '').replace(/\s+/g, '')].length >= OCR_LIMITS.minLetters;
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
    const { text, readable } = await partText(part, options, depth).catch(() => NOT_READ);
    if (!readable || !text.trim()) unread = true;
    attached.push(`添付「${part.name || part.type}」: ${text.trim() || '（読めなかった）'}`);
  }
  const lines = [['件名', 'subject'], ['差出人', 'from'], ['日付', 'date']].filter(([, key]) => headers.has(key)).map(([label, key]) => `${label}: ${headerText(headers.get(key))}`);
  // A long letter must not push the attached files out of the excerpt.
  return { text: [...lines, letter.slice(0, 1000), ...attached, letter.slice(1000)].join('\n'), unread };
}

const NOT_READ = Object.freeze({ text: '', readable: false });

/** The words of one attached file: { text, readable }. A picture with almost no words was not read. */
async function partText(part, options, depth) {
  const ext = contentKind(part.name) === 'other' ? PART_TYPES[part.type] ?? '' : extensionOf(part.name);
  if (ext === 'eml') {
    const inner = await mailText(part.data, options, depth + 1);
    return { text: inner.text, readable: !inner.unread };
  }
  const kind = contentKind(`part.${ext}`);
  if (kind === 'text') return { text: cleanText(decodeText(part.data, part.charset), ext), readable: true };
  if (kind === 'office') return { text: await officeText(part.data, ext), readable: true };
  if ((kind !== 'pdf' && kind !== 'image') || !options.tmpDir) return NOT_READ;
  const work = join(options.tmpDir, randomUUID());
  try {
    await mkdir(work, { recursive: true, mode: 0o700 });
    const path = join(work, `part.${ext}`);
    await writeFile(path, part.data, { mode: 0o600 });
    return await readAll(path, `part.${ext}`, options);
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
    .replace(/<(script|style)[\s\S]*?<\/\1(?:\s[^>]*)?>/gi, ' ')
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
const RECOGNIZE = `
ObjC.import('Vision');
function wordsOf(handler) {
  const request = $.VNRecognizeTextRequest.alloc.init;
  request.setRecognitionLevel(0);
  request.setUsesLanguageCorrection(true);
  request.setRecognitionLanguages($(['ja-JP', 'en-US']));
  if (!handler.performRequestsError($([request]), $())) throw new Error('NOT_RECOGNIZED');
  const results = request.results;
  const lines = [];
  for (let i = 0; i < results.count && i < 200; i++) {
    const top = results.objectAtIndex(i).topCandidates(1);
    if (top.count > 0) lines.push(ObjC.unwrap(top.objectAtIndex(0).string));
  }
  return lines.join('\\n');
}`;

const IMAGE_OCR_SCRIPT = `${RECOGNIZE}
function run(argv) {
  return wordsOf($.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(argv[0]), $({})));
}`;

// Each page is drawn in memory (2,000 points on the longer side) and never written to the disk.
const PDF_OCR_SCRIPT = `${RECOGNIZE}
ObjC.import('Quartz');
ObjC.import('AppKit');
function run(argv) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));
  if (!doc || doc.isNil() || doc.isLocked) return '';
  const pages = Math.min(doc.pageCount, Number(argv[1]));
  const out = [];
  for (let i = 0; i < pages; i++) {
    const image = doc.pageAtIndex(i).thumbnailOfSizeForBox($.NSMakeSize(2000, 2000), 1);
    out.push(wordsOf($.VNImageRequestHandler.alloc.initWithDataOptions(image.TIFFRepresentation, $({}))));
  }
  return out.join('\\n');
}`;

/** Runs one program of this machine. At the end of the file's time it is killed (not asked to stop), so none is left. */
async function runUntil(exec, stopAt, file, args, atMostMs = Infinity) {
  const left = Math.min(atMostMs, stopAt - Date.now());
  if (left <= 0) throw Object.assign(new Error('TOO_SLOW'), { killed: true });
  const { stdout } = await exec(file, args, { timeout: left, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 });
  return stdout;
}

function pdfText(path, { platform, exec, stopAt }) {
  if (platform === 'darwin') return runUntil(exec, stopAt, '/usr/bin/osascript', ['-l', 'JavaScript', '-e', PDFKIT_SCRIPT, path], 20_000);
  return runUntil(exec, stopAt, 'pdftotext', ['-l', '3', '-q', '-enc', 'UTF-8', path, '-'], 20_000);
}

function recognize(script, args, { exec, stopAt }) {
  return runUntil(exec, stopAt, '/usr/bin/osascript', ['-l', 'JavaScript', '-e', script, ...args]);
}

// Pictures a model can take as they are, without a converter.
const DIRECT_PICTURES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

/**
 * A small picture of a file's first page (or the image itself), made on this
 * machine. Returns { jpegBase64, bytes, mime } or null. Never throws.
 *
 * - macOS: Quick Look makes the picture (`qlmanage -t`; PDF, images, HEIC,
 *   Word, PowerPoint, Excel, Pages, Numbers, Keynote), and `sips` turns it
 *   into a JPEG. Not checked on a real Mac yet (task 370).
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

const WORK_NAME = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** Far longer than any work on one file, so a work folder in use is never taken (候補). */
const OLD_WORK_MS = 60 * 60_000;

/**
 * Removes the work folders that a run left behind when it was killed: they may
 * hold a copy of an attached file. Only folders with this agent's own kind of
 * name, right inside its own tmp folder, are touched. Never throws.
 */
export async function clearOldWork(tmpDir, { now = Date.now() } = {}) {
  try {
    if (!(await lstat(tmpDir)).isDirectory()) return;
    for (const entry of await readdir(tmpDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !WORK_NAME.test(entry.name)) continue;
      const work = join(tmpDir, entry.name);
      if (now - (await lstat(work)).mtimeMs > OLD_WORK_MS) await removeOwnWork(work, tmpDir, { rm });
    }
  } catch {
    // No tmp folder yet, or another run cleaned it first.
  }
}

// The one place this agent removes anything: its own work folder inside its own tmp folder.
async function removeOwnWork(work, tmpDir, fs) {
  const rel = relative(tmpDir, work);
  if (!rel || rel.startsWith('..') || rel.includes(sep)) return;
  await fs.rm(work, { recursive: true, force: true }).catch(() => {});
}
