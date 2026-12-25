/**
 * Reads a short excerpt of a file's text, on this machine only.
 *
 * - Plain text, Markdown, CSV, HTML, e-mail files: the first bytes.
 * - Word / PowerPoint / Excel / OpenDocument: the XML inside the zip.
 * - PDF: macOS PDFKit (first pages), or `pdftotext` where it exists.
 * - Images: macOS Vision text recognition (Japanese and English).
 *
 * Nothing is sent anywhere. Files that live only in the cloud are never
 * opened (the caller checks `cloudOnly` first).
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rm, stat } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { promisify } from 'node:util';
import { extensionOf } from './record.mjs';

const run = promisify(execFile);
export const EXCERPT_CHARS = 3000;
const TEXT_BYTES = 96 * 1024;
const ZIP_MAX_BYTES = 64 * 1024 ** 2;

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

/** Returns { kind, text, readable, method }. Never throws. */
export async function readExcerpt(path, name, { platform = process.platform, exec = run } = {}) {
  const kind = contentKind(name);
  try {
    if (kind === 'text') return done(kind, cleanText(await readHead(path, TEXT_BYTES), extensionOf(name)), 'head');
    if (kind === 'office') return done(kind, await officeText(path, extensionOf(name)), 'zip-xml');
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
  const value = (text ?? '').replace(/\s+/g, ' ').trim().slice(0, EXCERPT_CHARS);
  return { kind, text: value, readable: value.length > 0 || emptyIsRead, method };
}

async function readHead(path, bytes) {
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0);
    return buffer.subarray(0, bytesRead).toString('utf8');
  } finally {
    await handle.close();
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

async function officeText(path, ext) {
  const zip = await readZipDirectory(path);
  const parts = [];
  let length = 0;
  for (const name of wantedMembers(ext, [...zip.entries.keys()])) {
    const text = stripXml(await zip.read(name));
    parts.push(text);
    length += text.length;
    if (length > EXCERPT_CHARS * 2) break;
  }
  return parts.join('\n');
}

/**
 * A small zip reader (central directory + stored/deflate members). Enough for
 * Office files; refuses zip64, encryption and oversized members.
 */
export async function readZipDirectory(path) {
  const handle = await open(path, 'r');
  const { size } = await handle.stat();
  if (size > ZIP_MAX_BYTES) {
    await handle.close();
    throw new Error('ZIP_TOO_LARGE');
  }
  const data = Buffer.alloc(size);
  await handle.read(data, 0, size, 0);
  await handle.close();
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
