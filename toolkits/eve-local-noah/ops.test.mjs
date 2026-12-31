import test from 'node:test';
import assert from 'node:assert/strict';

import { zipSync, unzipSync, strToU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { operate } from './ops.mjs';

const bytes = value => value instanceof Uint8Array ? [...value] : [...new Uint8Array(value)];

async function pdf(label, pages = 1) {
  const document = await PDFDocument.create();
  for (let index = 0; index < pages; index += 1) {
    const page = document.addPage([200, 200]);
    page.drawText(`${label}-${index + 1}`);
  }
  return document.save();
}

test('updates a copied note and attaches a copied source file without mutating input', async () => {
  const original = { page: { blocks: ['old'] }, file: 'evidence.json' };
  const source = { 'evidence.json': strToU8('{"ok":true}') };
  const result = await operate({ actions: ['append_note', 'attach'], data: original, text: 'new', source, test: true });

  assert.deepEqual(original, { page: { blocks: ['old'] }, file: 'evidence.json' });
  assert.deepEqual(result.state.page.blocks, ['old', 'new']);
  assert.equal(result.events.every(event => event.ok), true);
  assert.deepEqual(bytes(result.result['attachments/evidence.json']), bytes(source['evidence.json']));
  assert.deepEqual(bytes(result.source['evidence.json']), bytes(source['evidence.json']));
  assert.deepEqual(Object.keys(source), ['evidence.json']);
  assert.deepEqual(bytes(source['evidence.json']), bytes(strToU8('{"ok":true}')));
});

test('fails closed when a basename resolves to more than one source file', async () => {
  const result = await operate({
    actions: ['attach'],
    data: { file: 'report.json' },
    source: { 'a/report.json': strToU8('a'), 'b/report.json': strToU8('b') },
    test: true,
  });
  assert.equal(result.events[0].ok, false);
  assert.match(result.events[0].reason, /ambiguous/i);
  assert.deepEqual(result.result, {});
});

test('creates a real ZIP containing selected artifacts but no model body', async () => {
  const source = {
    'results/report.json': strToU8('{"ok":true}'),
    'results/run.log': strToU8('done\n'),
    'models/local.gguf': strToU8('model'),
  };
  const result = await operate({
    actions: ['zip'],
    data: { files: [['results/report.json', 'report'], ['results/run.log', 'log'], ['models/local.gguf', 'model']] },
    source,
    test: true,
  });
  assert.equal(result.events[0].ok, true);
  const archive = unzipSync(result.result['results.zip']);
  assert.deepEqual(Object.keys(archive).sort(), ['report.json', 'run.log']);
  assert.deepEqual(bytes(archive['report.json']), bytes(source['results/report.json']));
  assert.equal(archive['local.gguf'], undefined);
});

test('merges an arbitrary number of real PDFs in filename order', async () => {
  const source = {
    '03-last.pdf': await pdf('last', 1),
    '01-first.pdf': await pdf('first', 2),
    '02-middle.pdf': await pdf('middle', 3),
  };
  const result = await operate({
    actions: ['merge_pdf'],
    data: { pdfs: [['03-last.pdf', 1], ['01-first.pdf', 2], ['02-middle.pdf', 3]], output: 'joined.pdf' },
    source,
    test: true,
  });
  assert.equal(result.events[0].ok, true);
  const merged = await PDFDocument.load(result.result['joined.pdf']);
  assert.equal(merged.getPageCount(), 6);
  assert.equal(Object.keys(result.source).length, 3);
});

test('does not simulate external operations in production mode', async () => {
  const result = await operate({
    actions: ['send', 'reminder', 'share_file'],
    data: { attendees: ['person@example.invalid'], title: 'x', date: '2027-01-01', time: '09:00', timezone: 'UTC' },
    text: 'hello',
    code: 'export const value = 1;',
    source: {},
  });
  assert.deepEqual(result.events.map(event => event.ok), [false, false, false]);
  assert.deepEqual(result.state, { attendees: ['person@example.invalid'], title: 'x', date: '2027-01-01', time: '09:00', timezone: 'UTC' });
  assert.deepEqual(result.result, {});
});

test('simulates a local send only when test mode is explicit', async () => {
  const result = await operate({
    actions: ['send'],
    data: { attendees: ['person@example.invalid'] },
    text: 'meeting details',
    source: {},
    test: true,
  });
  assert.deepEqual(result.state.outbox, [{ to: ['person@example.invalid'], body: 'meeting details', attachments: [] }]);
});

test('keeps add_item as a local copied-state update and rejects contradictory requests', async () => {
  const original = { list: ['電池'] };
  const result = await operate({
    actions: ['add_item'],
    request: '買い物リストにUSBメモリを追加して',
    data: original,
    source: {},
  });
  assert.deepEqual(result.events, [{ operation: 'add_item', ok: true }]);
  assert.deepEqual(result.state.list, ['電池', 'USBメモリ']);
  assert.deepEqual(original, { list: ['電池'] });

  const conflict = await operate({
    actions: ['add_item'],
    request: '買い物リストにUSBメモリを追加しないで',
    data: original,
    source: {},
  });
  assert.equal(conflict.events[0].ok, false);
  assert.match(conflict.events[0].reason, /negative|conflicting/i);
});

test('rejects prototype-pollution keys before copying state', async () => {
  const unsafe = JSON.parse('{"constructor":{"polluted":true}}');
  await assert.rejects(
    operate({ actions: [], data: unsafe, source: {} }),
    /unsafe object key/,
  );
  await assert.rejects(
    operate({ actions: [], data: {}, source: { '__proto__/file.txt': strToU8('bad') } }),
    /unsafe path/,
  );
});
