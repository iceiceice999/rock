import assert from 'node:assert/strict';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import * as record from '../toolkits/noah-letting-go/record.mjs';
import { loadReport, lookOver } from '../toolkits/noah-letting-go/judge.mjs';
import { decide, preview, reveal } from '../toolkits/noah-letting-go/decide.mjs';
import { listMoves, moveToCandidates, restoreBatch } from '../toolkits/noah-letting-go/move.mjs';
import { recentDecisions } from '../toolkits/noah-letting-go/state.mjs';
import { NOW, byName, fakeModel, fixture } from './noah-letting-go-fixtures.mjs';

const { CATEGORIES } = record;

async function looked(t) {
  const paths = await fixture(t);
  const model = fakeModel();
  const report = await lookOver({ roots: [paths.docs], client: model.client, dir: paths.state, now: NOW, platform: 'linux' });
  return { ...paths, model, report };
}

void test('deciding: the person is stronger than the model, every decision is a new report, and 守る is never let go', async (t) => {
  const { state, report } = await looked(t);
  const piano = byName(report, 'piano.txt');
  assert.equal(piano.category, CATEGORIES.unsure);
  const later = await decide({ reportId: report.reportId, itemId: piano.id, decision: 'later', dir: state, now: NOW });
  assert.equal(later.status, 'decided');
  assert.equal(later.item.category, CATEGORIES.unsure);
  assert.equal(later.item.later, true);
  const letGo = await decide({ reportId: later.reportId, itemId: piano.id, decision: 'let-go', note: 'ピアノはやめた', dir: state, now: NOW });
  assert.equal(letGo.item.category, CATEGORIES.letGo);
  assert.equal(letGo.item.basis, 'person-let-go');
  assert.equal(letGo.item.reason, 'あなたが「手放す」と決めました。');
  assert.equal(letGo.item.question, '');
  assert.notEqual(letGo.reportId, later.reportId, 'the split is in the fingerprint, so the number changes');
  assert.equal((await loadReport(report.reportId, { dir: state })).reportId, report.reportId, 'the old report stays');
  // 残す can be let go by the person.
  const thesis = byName(report, 'thesis-notes.md');
  const kept = await decide({ reportId: letGo.reportId, itemId: thesis.id, decision: 'let-go', dir: state, now: NOW });
  assert.equal(kept.item.category, CATEGORIES.letGo);
  const keepAgain = await decide({ reportId: kept.reportId, itemId: thesis.id, decision: 'keep', dir: state, now: NOW });
  assert.equal(keepAgain.item.basis, 'person-keep');
  // 守る refuses 手放す.
  const tax = byName(report, '2023.txt');
  const refused = await decide({ reportId: keepAgain.reportId, itemId: tax.id, decision: 'let-go', dir: state, now: NOW });
  assert.equal(refused.status, 'protected');
  assert.match(refused.message, /Finder でご自分で動かしてください/);
  assert.equal((await decide({ reportId: keepAgain.reportId, itemId: 'zzz', decision: 'keep', dir: state })).status, 'not-in-report');
  assert.equal((await decide({ reportId: keepAgain.reportId, itemId: tax.id, decision: 'maybe', dir: state })).status, 'decision-invalid');

  // decisions.jsonl: keep and let-go only, owner-only, newest first when read.
  const lines = (await readFile(join(state, 'decisions.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(lines.map((line) => [line.name, line.decision, line.note]), [['piano.txt', 'let-go', 'ピアノはやめた'], ['thesis-notes.md', 'let-go', ''], ['thesis-notes.md', 'keep', '']]);
  assert.equal(lines[0].at, NOW.toISOString());
  assert.equal(lines[1].what, '修士論文のメモ');
  assert.equal((await stat(join(state, 'decisions.jsonl'))).mode & 0o777, 0o600);
  assert.deepEqual((await recentDecisions({ dir: state })).map((entry) => entry.decision), ['keep', 'let-go', 'let-go']);

  // The person-let-go item moves like any 手放す, with its own words of farewell.
  const moved = await moveToCandidates({ reportId: keepAgain.reportId, itemIds: [piano.id], dir: state, now: NOW });
  assert.equal(moved.status, 'moved');
  assert.deepEqual(moved.farewell, ['あなたが手放すと決めた物 1 件。', '役目を終えた物を、送ります。']);
});

void test('the next look shows the person\'s decisions to the model as examples', async (t) => {
  const { docs, state, model, report } = await looked(t);
  await decide({ reportId: report.reportId, itemId: byName(report, 'piano.txt').id, decision: 'let-go', note: 'ピアノはやめた', dir: state, now: NOW });
  const before = model.seen.length;
  // A new card, so nothing is remembered and every file is asked again.
  await lookOver({ roots: [docs], client: model.client, profile: { doingNow: ['新しい事'] }, dir: state, now: NOW, platform: 'linux' });
  const after = model.seen.slice(before);
  assert.ok(after.length > 0);
  // The fake model gave no "what" for the piano file, so its name stands in.
  assert.ok(after.every((text) => text.includes('本人が前に決めた例:\n「piano.txt」→ 手放す（ピアノはやめた）\n\nファイル:')));
});

void test('farewell: one line per kind that is there, and a last line', () => {
  const items = [
    { basis: 'not-taken' }, { basis: 'not-taken' }, { basis: 'expired' }, { basis: 'installer' }, { basis: 'reobtainable' }, { basis: 'duplicate' }, { basis: 'person-let-go' }, { basis: 'trace' },
  ];
  assert.deepEqual(record.farewellLines(items), [
    '選ばなかった道の資料 2 件。あの時、選ぶための役目を果たしました。',
    '過ぎた日の案内 1 件。その日まで、知らせる役目を果たしました。',
    'また手に入る物 2 件。届ける役目は終わりました。',
    '同じ物の写し 1 件。元の 1 つが残ります。',
    'あなたが手放すと決めた物 1 件。',
    '役目を終えた物を、送ります。',
  ]);
  assert.deepEqual(record.farewellLines([{ basis: 'trace' }]), []);
});

void test('moves.json keeps the words of farewell', async (t) => {
  const { docs, state, report: first } = await looked(t);
  // A copy is not let go for that alone (R-noah-letting-go-01); here the person lets it go.
  const decided = await decide({ reportId: first.reportId, itemId: byName(first, 'fieldtrip copy.jpg').id, decision: 'let-go', dir: state, now: NOW });
  const report = await loadReport(decided.reportId, { dir: state });
  const ids = report.items.filter((item) => item.category === CATEGORIES.letGo).map((item) => item.id);
  const moved = await moveToCandidates({ reportId: report.reportId, itemIds: ids, dir: state, now: NOW });
  const manifest = JSON.parse(await readFile(join(docs, record.CANDIDATE_DIR, moved.batch, 'moves.json'), 'utf8'));
  assert.deepEqual(manifest.farewell, record.farewellLines(manifest.entries));
  assert.ok(manifest.farewell.includes('あなたが手放すと決めた物 1 件。'));
});

void test('preview: a small picture only, never over 60,000 bytes', async (t) => {
  const { docs, state, report } = await looked(t);
  const photo = byName(report, 'fieldtrip.jpg');
  const small = await preview({ reportId: report.reportId, itemId: photo.id, dir: state, platform: 'linux' });
  assert.equal(small.status, 'ok');
  assert.equal(Buffer.from(small.dataBase64, 'base64').length, (await stat(join(docs, 'research', 'fieldtrip.jpg'))).size);
  await writeFile(join(docs, 'research', 'fieldtrip.jpg'), Buffer.alloc(60_001, 1));
  assert.equal((await preview({ reportId: report.reportId, itemId: photo.id, dir: state, platform: 'linux' })).status, 'no-preview');
  // On a Mac, sips makes 360 px; a result over the limit is not returned.
  const big = async (file, args) => {
    if (file === '/usr/bin/sips') await writeFile(args[args.length - 1], Buffer.alloc(70_000, 1));
    return { stdout: '' };
  };
  assert.equal((await preview({ reportId: report.reportId, itemId: byName(report, 'tennis.docx').id, dir: state, platform: 'darwin', exec: big })).status, 'no-preview');
  assert.equal((await preview({ reportId: report.reportId, itemId: byName(report, 'piano.txt').id, dir: state, platform: 'linux' })).status, 'no-preview');
});

void test('reveal: only a path in a report or a moved batch, with open -R on a Mac', async (t) => {
  const { docs, state, report } = await looked(t);
  const calls = [];
  const exec = async (file, args) => {
    calls.push([file, ...args]);
    return { stdout: '' };
  };
  const pamphlet = byName(report, 'tennis.docx');
  assert.equal((await reveal({ reportId: report.reportId, itemId: pamphlet.id, dir: state, platform: 'darwin', exec })).status, 'opened');
  assert.deepEqual(calls[0], ['/usr/bin/open', '-R', pamphlet.path]);
  assert.equal((await reveal({ reportId: report.reportId, itemId: 'abcdefghabcdefgh', dir: state, platform: 'darwin', exec })).status, 'not-in-report');
  assert.equal((await reveal({ folder: docs, batch: '2026-12-13_00-00-00', dir: state, platform: 'darwin', exec })).status, 'not-a-batch');
  assert.equal((await reveal({ folder: docs, batch: '../../etc', dir: state, platform: 'darwin', exec })).status, 'target-missing');
  assert.equal((await reveal({ dir: state, platform: 'darwin', exec })).status, 'target-missing');
  const moved = await moveToCandidates({ reportId: report.reportId, itemIds: [pamphlet.id], dir: state, now: NOW });
  assert.equal((await reveal({ folder: docs, batch: moved.batch, dir: state, platform: 'darwin', exec })).status, 'opened');
  assert.deepEqual(calls[1], ['/usr/bin/open', join(docs, record.CANDIDATE_DIR, moved.batch)]);
  assert.equal((await reveal({ reportId: report.reportId, itemId: pamphlet.id, dir: state, platform: 'darwin', exec })).status, 'missing', 'a moved file is opened from its batch');
  await reveal({ folder: docs, batch: moved.batch, dir: state, platform: 'linux', exec });
  assert.deepEqual(calls[2], ['xdg-open', join(docs, record.CANDIDATE_DIR, moved.batch)]);
  assert.equal(calls.length, 3);
});

void test('a batch moved back in full is no longer listed', async (t) => {
  const { docs, state, report } = await looked(t);
  const moved = await moveToCandidates({ reportId: report.reportId, itemIds: [byName(report, 'tennis.docx').id], dir: state, now: NOW });
  assert.equal((await listMoves({ roots: [docs], now: NOW })).batches.length, 1);
  await restoreBatch({ root: docs, batch: moved.batch, dir: state });
  assert.equal((await listMoves({ roots: [docs], now: NOW })).batches.length, 0);
});
