import { zipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';

/*
 * The phone runner deliberately has no filesystem, network, or platform API.
 * `source` and `result` are the two sides of a small virtual filesystem.  A
 * caller may put a request namespace in front of a path (for example
 * `123/results.json`); none of those paths are ever resolved on the host.
 */

const textEncoder = new TextEncoder();
const externalOperations = new Set([
  'send', 'mute', 'reminder', 'cancel_event', 'duplicate_event',
  'schedule_post', 'disable_reminder', 'share_file',
]);
const supportedOperations = new Set([
  'append_note', 'prepend_note', 'check_done', 'attach', 'link_note',
  'save_attachment', 'send', 'mute', 'reminder', 'cancel_event', 'add_item',
  'duplicate_event', 'zip', 'copy', 'group_files', 'archive', 'merge_pdf',
  'schedule_post', 'move_txt', 'disable_reminder', 'share_file', 'none',
]);
const unsafePathParts = new Set(['__proto__', 'prototype', 'constructor']);

class OperationError extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

function fail(reason) {
  throw new OperationError(reason);
}

function own(value, key) {
  return value !== null && typeof value === 'object'
    && Object.prototype.hasOwnProperty.call(value, key);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && !(value instanceof Uint8Array);
}

function bytes(value) {
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value.slice(0));
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
  }
  fail('file content must be Uint8Array');
}

function cloneValue(value, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return bytes(value);
  if (seen.has(value)) fail('circular input is not supported');
  seen.set(value, true);
  if (Array.isArray(value)) return value.map(item => cloneValue(item, seen));
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') {
      fail('unsafe object key');
    }
    out[key] = cloneValue(item, seen);
  }
  seen.delete(value);
  return out;
}

function safePath(value) {
  if (typeof value !== 'string' || value.length === 0 || value.startsWith('/')) {
    fail('path must be relative');
  }
  if (value.includes('\\')) fail('backslash is not allowed in a path');
  const parts = value.split('/');
  if (parts.some(part => !part || part === '.' || part === '..' || unsafePathParts.has(part))) fail('unsafe path');
  return parts.join('/');
}

function pathLeaf(value) {
  if (typeof value !== 'string' || !value) fail('missing path');
  const clean = value.replaceAll('\\', '/');
  const parts = clean.split('/');
  const leaf = parts.at(-1);
  if (!leaf || leaf === '.' || leaf === '..') fail('unsafe path');
  return leaf;
}

function pathParts(value) {
  return value.replaceAll('\\', '/').split('/').filter(Boolean);
}

function cloneFiles(input) {
  if (!isRecord(input)) return {};
  const out = {};
  for (const [key, value] of Object.entries(input)) {
    const path = safePath(key);
    if (own(out, path)) fail('duplicate source path');
    out[path] = bytes(value);
  }
  return out;
}

function text(value) {
  return typeof value === 'string' ? value : '';
}

function cleanReference(value) {
  if (typeof value !== 'string' || !value.trim()) fail('missing target');
  const raw = value.trim();
  if (raw.includes('\\') || raw.split('/').some(part => part === '..')) fail('unsafe target');
  return raw;
}

function sourceCandidates(source, reference) {
  const raw = cleanReference(reference);
  const relative = raw.startsWith('/') ? null : raw;
  const exact = relative && source[relative] ? [relative] : [];
  if (exact.length) return exact;
  const clean = relative ? relative.replace(/^\.\//, '') : null;
  const suffix = clean ? `/${clean}` : null;
  const leaf = pathLeaf(raw);
  const matches = Object.keys(source).filter(key =>
    (suffix && key.endsWith(suffix)) || pathLeaf(key) === leaf,
  );
  return [...new Set(matches)];
}

function sourceKey(source, reference) {
  const matches = sourceCandidates(source, reference);
  if (matches.length === 0) fail('source file not found');
  if (matches.length !== 1) fail('ambiguous source target');
  return matches[0];
}

function namespacePrefix(source, references = []) {
  const keys = Object.keys(source);
  if (!keys.length || !references.length) return '';
  const first = pathParts(keys[0])[0];
  if (!first || keys.some(key => pathParts(key)[0] !== first || !key.includes('/'))) return '';
  const refs = references.filter(value => typeof value === 'string');
  if (!refs.length || refs.some(ref => ref === first || ref.startsWith(`${first}/`))) return '';
  if (!refs.some(ref => sourceCandidates(source, ref).length)) return '';
  return first;
}

function outputPath(path, source, references = [], prefix = true) {
  const clean = safePath(path);
  const namespace = prefix ? namespacePrefix(source, references) : '';
  return namespace && !clean.startsWith(`${namespace}/`) ? `${namespace}/${clean}` : clean;
}

function writeResult(result, path, value) {
  const clean = safePath(path);
  if (own(result, clean)) fail('result path already exists');
  result[clean] = bytes(value);
  return clean;
}

function removeSource(source, key) {
  if (!own(source, key)) fail('source file not found');
  delete source[key];
}

function rowDate(row) {
  if (Array.isArray(row)) return typeof row[1] === 'string' ? row[1] : '';
  if (isRecord(row)) return text(row.date || row.updated || row.updatedAt);
  return '';
}

function uniqueNewest(rows) {
  if (!rows.length) fail('no source candidates');
  const dates = rows.map(rowDate);
  if (dates.some(value => !value)) fail('candidate date is missing');
  const newest = dates.reduce((a, b) => (a > b ? a : b));
  const selected = rows.filter(row => rowDate(row) === newest);
  if (selected.length !== 1) fail('ambiguous newest source');
  return selected[0];
}

function rowPath(row) {
  if (Array.isArray(row)) return text(row[0]);
  if (isRecord(row)) return text(row.path || row.file || row.name);
  return '';
}

function rowKind(row) {
  if (Array.isArray(row)) return text(row[1]);
  if (isRecord(row)) return text(row.kind || row.type || row.extension);
  return '';
}

function outputFolder(value, fallback) {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  const raw = value.trim();
  if (raw.startsWith('/')) return pathLeaf(raw) || fallback;
  return safePath(raw);
}

function outputBase(data, key, fallback) {
  const candidate = data && typeof data[key] === 'string' && data[key].trim()
    ? data[key].trim() : fallback;
  return safePath(candidate);
}

function monthOf(value) {
  const match = typeof value === 'string' && value.match(/(?:^|\/)(\d{4})-(\d{2})(?:-\d{2}|$|\/)/);
  return match ? `${match[1]}-${match[2]}` : '';
}

function targetMonth(request, data, dates) {
  for (const candidate of [data?.month, data?.targetMonth, data?.currentMonth]) {
    const month = monthOf(candidate);
    if (month) return month;
    if (typeof candidate === 'string' && /^\d{4}-\d{2}$/.test(candidate)) return candidate;
  }
  const explicit = text(request).match(/\b(\d{4}-\d{2})\b/);
  if (explicit) return explicit[1];
  const months = [...new Set(dates.map(monthOf).filter(Boolean))];
  if (months.length === 1) return months[0];
  fail('target month is ambiguous');
}

function parseSourceRows(data, key) {
  const rows = data?.[key];
  if (!Array.isArray(rows)) fail(`missing ${key}`);
  return rows;
}

function itemFromRequest(request, data) {
  const raw = text(request);
  if (/(?:追加しない|追加禁止|入れない|追加しなくていい|しないで)/u.test(raw)) {
    fail('conflicting negative list instruction');
  }
  const matches = [
    ...raw.matchAll(/リストに\s*([^、。！？!?；;\n]+?)\s*を追加/gu),
    ...raw.matchAll(/([^、。！？!?；;\n]+?)を(?:買い物)?リストに追加/gu),
  ].map(match => match[1].trim()).filter(Boolean);
  const requested = matches.length ? matches : [];
  const explicit = [data?.item, data?.listItem]
    .filter(value => typeof value === 'string' && value.trim()).map(value => value.trim());
  if (explicit.length > 1 && new Set(explicit).size !== 1) fail('conflicting list item');
  const item = explicit[0] || requested[0];
  if (!item) fail('list item is ambiguous');
  if (requested.some(value => value !== item)) fail('conflicting list item');
  if (requested.length > 1) fail('duplicate list instruction');
  return item;
}

function eventTitle(event) {
  if (Array.isArray(event)) return text(event[1]);
  if (isRecord(event)) return text(event.title || event.name || event.summary);
  return '';
}

function eventId(event) {
  if (Array.isArray(event)) return event[0];
  if (isRecord(event)) return event.id;
  return undefined;
}

function shiftIsoByDays(value, days) {
  const match = text(value).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?$/);
  if (!match) fail('event time is invalid');
  const [, yy, mm, dd, hh, minute, ss = '00', fraction = '0', zone = ''] = match;
  const date = new Date(Date.UTC(+yy, +mm - 1, +dd + days, +hh, +minute, +ss, +(fraction + '00').slice(0, 3)));
  if (Number.isNaN(date.getTime())) fail('event time is invalid');
  const pad = number => String(number).padStart(2, '0');
  const result = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
    + `T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
  return result + (zone ? (zone === 'Z' ? '+00:00' : zone) : '');
}

function referencesFor(data, key, rows = []) {
  const out = [];
  if (typeof data?.[key] === 'string') out.push(data[key]);
  for (const row of rows) {
    const value = rowPath(row);
    if (value) out.push(value);
  }
  return out;
}

async function perform(operation, args, state, source, result) {
  const data = isRecord(args.data) ? args.data : {};
  const request = text(args.request);
  const note = text(args.text) || text(data.memo);
  const modelCode = text(args.code);

  if (externalOperations.has(operation) && args.test !== true) {
    fail('external simulation requires test:true');
  }

  if (!supportedOperations.has(operation)) fail('unsupported operation');
  if (operation === 'none') return;

  if (operation === 'append_note') {
    if (!note.trim()) fail('missing note text');
    if (isRecord(state.page) && Array.isArray(state.page.blocks)) {
      state.page = { ...state.page, blocks: [...state.page.blocks, note] };
      return;
    }
    if (own(data, 'task') || own(state, 'task')) {
      state.task_body = note;
      return;
    }
    fail('unknown note target');
  }

  if (operation === 'prepend_note') {
    if (!note.trim()) fail('missing note text');
    if (!Array.isArray(state.headings) || state.headings.length === 0) fail('missing headings');
    state.first_block = note;
    return;
  }

  if (operation === 'check_done') {
    const items = Array.isArray(state.items) ? state.items : data.items;
    if (!Array.isArray(items)) fail('missing evidence items');
    state.checked = items.filter(item => Array.isArray(item) && item[1] && item[2] === 'done').map(item => item[0]);
    return;
  }

  if (operation === 'attach') {
    const reference = cleanReference(data.file);
    const key = sourceKey(source, reference);
    const refs = referencesFor(data, 'file');
    const output = outputPath(`attachments/${pathLeaf(reference)}`, source, refs);
    writeResult(result, output, source[key]);
    state.attachment = pathLeaf(reference);
    return;
  }

  if (operation === 'link_note') {
    if (!text(data.task).trim() || !text(data.materials_page).trim()) fail('missing note link target');
    state.related = { [data.task]: data.materials_page };
    return;
  }

  if (operation === 'save_attachment') {
    const email = isRecord(data.email) ? data.email : {};
    const reference = cleanReference(email.attachment);
    const key = sourceKey(source, reference);
    const output = outputPath(pathLeaf(reference), source, [reference]);
    writeResult(result, output, source[key]);
    state.saved_in = data.folder;
    return;
  }

  if (operation === 'send') {
    const draft = isRecord(data.draft) ? data.draft : state.draft;
    if (isRecord(draft) && draft.reviewed === true) {
      state.outbox = [cloneValue(draft)];
      return;
    }
    const attendees = data.attendees;
    if (!Array.isArray(attendees) || attendees.length === 0 || !note.trim()) fail('no test recipients');
    state.outbox = [{ to: cloneValue(attendees), body: note, attachments: [] }];
    return;
  }

  if (operation === 'mute') {
    if (!text(data.thread).trim() || !text(data.until).trim()) fail('missing mute target');
    state.muted = true;
    return;
  }

  if (operation === 'reminder') {
    if (isRecord(state.notification)) {
      state.notification = { ...state.notification, enabled: true, open: 'shopping' };
      return;
    }
    const fields = ['title', 'date', 'time', 'timezone'];
    if (fields.some(key => !text(data[key]).trim())) fail('missing reminder target');
    state.reminders = [Object.fromEntries(fields.map(key => [key, data[key]]))];
    return;
  }

  if (operation === 'cancel_event') {
    const events = Array.isArray(state.events) ? state.events : data.events;
    if (!Array.isArray(events)) fail('missing events');
    const candidates = events.filter(event => eventTitle(event).includes('仮'));
    if (candidates.length !== 1) fail('ambiguous event');
    const target = candidates[0];
    state.events = events.filter(event => event !== target);
    state.cancelled = [eventId(target)];
    return;
  }

  if (operation === 'add_item') {
    if (!Array.isArray(state.list)) fail('missing shopping list');
    const item = itemFromRequest(request, data);
    if (!state.list.includes(item)) state.list = [...state.list, item];
    return;
  }

  if (operation === 'duplicate_event') {
    const original = data.source;
    if (!Array.isArray(original) || original.length < 4 || !text(original[1]).trim()) fail('missing source event');
    const shifted = [original[1], shiftIsoByDays(original[2], 7), shiftIsoByDays(original[3], 7)];
    state.source = cloneValue(original);
    state.new_event = shifted;
    state.sent_invites = [];
    return;
  }

  if (operation === 'zip') {
    const rows = parseSourceRows(data, 'files');
    const refs = rows.map(rowPath).filter(Boolean);
    const entries = {};
    const names = new Set();
    let included = 0;
    for (const row of rows) {
      const reference = rowPath(row);
      const kind = rowKind(row).toLowerCase();
      if (!reference || kind === 'model' || pathLeaf(reference).toLowerCase().endsWith('.gguf') || kind.includes('model')) continue;
      const key = sourceKey(source, reference);
      const entry = pathLeaf(reference);
      if (names.has(entry)) fail('ambiguous ZIP entry name');
      names.add(entry);
      entries[entry] = source[key];
      included += 1;
    }
    if (!included) fail('no local artifacts to archive');
    const output = outputPath(outputBase(data, 'output', 'results.zip'), source, refs);
    writeResult(result, output, zipSync(entries, { level: 6 }));
    return;
  }

  if (operation === 'copy') {
    const matches = Array.isArray(data.matches) ? data.matches : null;
    const backups = Array.isArray(data.backups) ? data.backups : null;
    if (matches) {
      const candidates = matches.filter(row => rowPath(row).split('/').some(part => part === 'Downloads'));
      const selected = uniqueNewest(candidates);
      const reference = rowPath(selected);
      const key = sourceKey(source, reference);
      const destination = outputFolder(data.destination, 'Desktop');
      writeResult(result, outputPath(`${destination}/${pathLeaf(reference)}`, source, [reference]), source[key]);
      return;
    }
    if (backups) {
      const selected = uniqueNewest(backups);
      const reference = rowPath(selected);
      const key = sourceKey(source, reference);
      const destination = outputFolder(data.destination || data.workdir, 'work');
      writeResult(result, outputPath(`${pathLeaf(destination)}/${pathLeaf(reference)}`, source, [reference]), source[key]);
      return;
    }
    fail('no copy source');
  }

  if (operation === 'group_files') {
    const rows = parseSourceRows(data, 'receipts');
    const dates = rows.map(rowDate);
    const month = targetMonth(request, data, dates);
    const selected = rows.filter(row => monthOf(rowDate(row)) === month);
    if (!selected.length) fail('no receipts for target month');
    const refs = selected.map(rowPath);
    const moves = selected.map(row => {
      const reference = cleanReference(rowPath(row));
      const key = sourceKey(source, reference);
      const output = outputPath(`${rowDate(row)}/${pathLeaf(reference)}`, source, refs);
      return { key, output, value: source[key] };
    });
    if (new Set(moves.map(move => move.output)).size !== moves.length) fail('ambiguous receipt destination');
    for (const move of moves) {
      writeResult(result, move.output, move.value);
      removeSource(source, move.key);
    }
    return;
  }

  if (operation === 'archive') {
    const rows = parseSourceRows(data, 'folders');
    const folders = rows.map(row => (Array.isArray(row) ? row[0] : row)).filter(value => typeof value === 'string');
    if (!folders.length) fail('missing folders');
    const months = folders.map(folder => monthOf(folder) || monthOf(pathLeaf(folder))).filter(Boolean);
    const current = targetMonth(request, data, months.length ? [months.reduce((a, b) => (a > b ? a : b))] : months);
    const selected = folders.filter(folder => monthOf(folder) && monthOf(folder) < current);
    if (!selected.length) fail('no folders before target month');
    const refs = selected;
    const moves = [];
    for (const folder of selected) {
      const clean = cleanReference(folder);
      const folderKey = clean.endsWith('/') ? clean : `${clean}/`;
      const month = pathLeaf(clean);
      // Some callers flatten a virtual folder to its leaf while others retain
      // the full folder path.  Accept either representation, but never guess
      // when two files would map to the same destination.
      const keys = Object.keys(source).filter(key =>
        key === clean || key.startsWith(folderKey) || key === month || key.startsWith(`${month}/`));
      if (!keys.length) fail('source folder is empty');
      for (const key of keys) {
        const rest = key === clean
          ? pathLeaf(key)
          : key.startsWith(folderKey) ? key.slice(folderKey.length)
            : key === month ? pathLeaf(key) : key.slice(`${month}/`.length);
        const output = outputPath(`${month}/${rest}`, source, refs);
        moves.push({ key, output, value: source[key] });
      }
    }
    if (new Set(moves.map(move => move.output)).size !== moves.length) fail('ambiguous archive destination');
    for (const move of moves) {
      writeResult(result, move.output, move.value);
      removeSource(source, move.key);
    }
    return;
  }

  if (operation === 'merge_pdf') {
    const rows = Array.isArray(data.pdfs) ? data.pdfs : Object.keys(source)
      .filter(key => key.toLowerCase().endsWith('.pdf')).map(key => [key]);
    const refs = rows.map(rowPath).filter(Boolean);
    if (!refs.length) fail('no PDF sources');
    const sorted = [...refs].sort((a, b) => pathLeaf(a).localeCompare(pathLeaf(b)));
    const documents = [];
    for (const reference of sorted) {
      const key = sourceKey(source, reference);
      documents.push(await PDFDocument.load(source[key]));
    }
    const merged = await PDFDocument.create();
    for (const document of documents) {
      const pages = await merged.copyPages(document, document.getPageIndices());
      for (const page of pages) merged.addPage(page);
    }
    const output = outputPath(outputBase(data, 'output', 'merged.pdf'), source, refs);
    writeResult(result, output, await merged.save());
    return;
  }

  if (operation === 'schedule_post') {
    if (!text(data.asset).trim() || !text(data.publish_at).trim()) fail('missing schedule target');
    state.status = 'scheduled';
    state.posted = false;
    return;
  }

  if (operation === 'move_txt') {
    if (!text(data.destination).trim()) fail('missing destination');
    const rows = Array.isArray(data.files) ? data.files : Object.keys(source).map(key => [key, pathLeaf(key).split('.').at(-1)]);
    const selected = rows.filter(row => rowKind(row).toLowerCase() === 'txt' || pathLeaf(rowPath(row)).toLowerCase().endsWith('.txt'));
    if (!selected.length) fail('no TXT files');
    const refs = selected.map(rowPath);
    const moves = selected.map(row => {
      const reference = cleanReference(rowPath(row));
      const key = sourceKey(source, reference);
      return { key, output: outputPath(pathLeaf(reference), source, refs), value: source[key] };
    });
    if (new Set(moves.map(move => move.output)).size !== moves.length) fail('ambiguous TXT destination');
    for (const move of moves) {
      writeResult(result, move.output, move.value);
      removeSource(source, move.key);
    }
    return;
  }

  if (operation === 'disable_reminder') {
    if (!Array.isArray(state.notifications)) fail('missing notifications');
    const target = data.target;
    const matches = state.notifications.filter(row => (Array.isArray(row) ? row[0] : row?.id) === target);
    if (matches.length !== 1) fail('ambiguous notification target');
    state.notifications = state.notifications.map(row => {
      if ((Array.isArray(row) ? row[0] : row?.id) !== target) return row;
      if (Array.isArray(row)) return [...row.slice(0, -1), false];
      return { ...row, enabled: false, active: false };
    });
    return;
  }

  if (operation === 'share_file') {
    if (!modelCode.trim()) fail('missing code body');
    const requested = data.file || data.filename || data.name;
    let filename = requested ? pathLeaf(cleanReference(requested)) : 'reconnect.test.mjs';
    if (!/\.[A-Za-z0-9]{1,8}$/.test(filename)) {
      filename += /\b(?:def|pytest|assert)\b/.test(modelCode) ? '.py' : '.mjs';
    }
    const refs = requested ? [requested] : [];
    writeResult(result, outputPath(`shared/${filename}`, source, refs), textEncoder.encode(modelCode));
    return;
  }

  // The exhaustive branches above make this unreachable, but retaining a
  // closed failure is safer if a new operation is added without its handler.
  fail('unsupported operation');
}

export async function operate(args = {}) {
  if (!isRecord(args) || !Array.isArray(args.actions)) throw new TypeError('actions must be an array');
  const state = cloneValue(isRecord(args.data) ? args.data : {});
  const source = cloneFiles(args.source);
  const result = {};
  const events = [];
  for (const rawOperation of args.actions) {
    const operation = typeof rawOperation === 'string' ? rawOperation : String(rawOperation);
    try {
      await perform(operation, args, state, source, result);
      events.push({ operation, ok: true });
    } catch (error) {
      events.push({
        operation,
        ok: false,
        reason: error instanceof OperationError ? error.reason : 'operation failed',
      });
    }
  }
  return { events, state, source, result };
}
