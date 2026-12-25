import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkMinutes, minutesCommand } from '../scripts/voice-minutes.mjs';

const timeline = { areas: [{ id: 'eve' }], points: [{ id: 'listed' }] };
const title = '試験の話題';
const ticket = 'codex/tasks/354-voice-minutes.md';
const options = { timeline, ticketExists: path => path === ticket };
const valid = [{ id: '2026-12-24-0930', date: '2026-12-24', time: '09:30', sha256: 'a'.repeat(64),
  topics: [{ n: 1, title, area: 'eve', to: 'timeline', ref: 'listed', why: '' }] }];
const topic = fields => [{ ...valid[0], topics: [{ ...valid[0].topics[0], ...fields }] }];

void test('a recording must have a subject and a real unique reference', () => {
  assert.equal(checkMinutes(valid, options), valid);
  assert.throws(() => checkMinutes([{ ...valid[0], topics: [] }], options), /分類/u);
  assert.throws(() => checkMinutes(topic({ ref: 'missing' }), options), /年表/u);
  assert.throws(() => checkMinutes(topic({ to: 'ticket', ref: 'codex/tasks/999-no-such-task.md' }), options), /作業票/u);
  assert.throws(() => checkMinutes(topic({ to: 'ticket', ref: 'codex/tasks/../other.md' }), options), /作業票/u);
  assert.doesNotThrow(() => checkMinutes(topic({ to: 'ticket', ref: ticket }), options));
});

void test('held and omitted topics need a short explanation', () => {
  for (const to of ['hold', 'drop']) {
    assert.throws(() => checkMinutes(topic({ to, ref: '', why: '' }), options), /理由/u);
    assert.doesNotThrow(() => checkMinutes(topic({ to, ref: '', why: '根拠の確認待ち' }), options));
  }
});

void test('unsafe titles are rejected and the private row has only its fixed label', () => {
  for (const title of ['sample@example.test', 'https://test.invalid', '合成番号１２３４５６']) {
    assert.throws(() => checkMinutes(topic({ title }), options), /題/u);
  }
  assert.throws(() => checkMinutes(topic({ to: 'private' }), options), /私的な話/u);
  assert.doesNotThrow(() => checkMinutes(topic({ to: 'private', title: '私的な話', area: '', ref: '', why: '' }), options));
});

void test('only early archive records may omit their fingerprint and recording time', () => {
  assert.throws(() => checkMinutes([{ ...valid[0], sha256: null, why: '文字は手元に無い' }], options), /指紋/u);
  assert.doesNotThrow(() => checkMinutes([{ ...valid[0], id: '2026-12-23-unknown', date: '2026-12-23',
    time: null, sha256: null, why: '文字は手元に無い' }], options));
});

void test('adding a local file only records the fingerprint and deduplicates the same text', async t => {
  const root = mkdtempSync(join(tmpdir(), 'voice-minutes-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'data'));
  const file = join(root, 'data/voice-minutes.json');
  writeFileSync(file, '[]');
  writeFileSync(join(root, 'data/spec-timeline.json'), JSON.stringify(timeline));
  const raw = join(root, 'voice.txt'), fakeText = '合成の録音本文が出力に出ていないことを確かめる。';
  writeFileSync(raw, fakeText);
  const add = ['add', '--file=' + raw, '--date=2026-12-24', '--time=09:30'];
  const result = await minutesCommand(add, root);
  assert.ok(!result.includes(fakeText));
  assert.match(await minutesCommand(add, root), /追加済み/u);
  await assert.rejects(minutesCommand(['check'], root), /分類/u);
  assert.ok(!readFileSync(file, 'utf8').includes(fakeText));
  assert.equal(JSON.parse(readFileSync(file, 'utf8'))[0].sha256, createHash('sha256').update(fakeText).digest('hex'));
  await assert.rejects(minutesCommand(['topic', '--id=2026-12-24-0930', '--title=hidden@example.test',
    '--area=eve', '--to=timeline', '--ref=listed'], root), error => !error.message.includes('hidden@example.test'));
  await minutesCommand(['topic', '--id=2026-12-24-0930', '--to=private'], root);
  assert.match(await minutesCommand(['check'], root), /1 本/u);
});
