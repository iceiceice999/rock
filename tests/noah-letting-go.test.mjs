import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { NOW, byName, fakeModel, fakeOllama, fixture } from './noah-letting-go-fixtures.mjs';
import * as record from '../toolkits/noah-letting-go/record.mjs';
import { lookOver, loadReport } from '../toolkits/noah-letting-go/judge.mjs';
import { readExcerpt, readZipDirectory } from '../toolkits/noah-letting-go/extract.mjs';
import { factsFromPlist, findDuplicates, walkRoots } from '../toolkits/noah-letting-go/scan.mjs';
import { buildMessages, modelClient, parseReply } from '../toolkits/noah-letting-go/model.mjs';
import { decide } from '../toolkits/noah-letting-go/decide.mjs';
import { listMoves, moveToCandidates, restoreBatch } from '../toolkits/noah-letting-go/move.mjs';
import { APP_NAME, LOCAL_SERVER_ID, TOOL_NAMES, allowedFolder, createLettingGoApp, expandHome, usualPlaces } from '../toolkits/noah-letting-go/app.mjs';
import { createConnector } from '../toolkits/sky-mcp-connector/server.mjs';

const { CATEGORIES, classify, normaliseAnswers } = record;



void test('the split table: obligation beats the model, the model only answers, disagreement is 迷う', () => {
  const a = (values) => normaliseAnswers(values);
  assert.deepEqual(classify({ protectWords: ['確定申告'], answers: a({ q1: 'no', q2: 'not-taken', q3: 'no', q8: 'discard' }) }), { category: CATEGORIES.protect, basis: 'protect-words' });
  assert.equal(classify({ answers: a({ q5: 'yes' }) }).category, CATEGORIES.protect);
  // A copy is never let go only because it is a copy (R-noah-letting-go-01).
  assert.equal(classify({ duplicateOf: '/a', answers: a({ q1: 'yes' }) }).category, CATEGORIES.keep);
  assert.deepEqual(classify({ answers: a({ q1: 'no', q2: 'not-taken', q3: 'no' }) }), { category: CATEGORIES.letGo, basis: 'not-taken' });
  assert.deepEqual(classify({ answers: a({ q1: 'no', q3: 'no', q6: 'yes' }) }), { category: CATEGORIES.letGo, basis: 'expired' });
  assert.equal(classify({ answers: a({ q1: 'yes', q8: 'keep' }) }).category, CATEGORIES.keep);
  assert.equal(classify({ answers: a({ q3: 'yes' }) }).category, CATEGORIES.keep);
  assert.equal(classify({ answers: a({ q1: 'yes', q8: 'discard' }) }).category, CATEGORIES.unsure);
  assert.equal(classify({ answers: a({ q1: 'no', q2: 'not-taken', q3: 'no', q8: 'keep' }) }).category, CATEGORIES.unsure);
  // Never let go of something whose content was not read.
  assert.equal(classify({ readable: false, answers: a({ q1: 'no', q2: 'not-taken', q3: 'no' }) }).category, CATEGORIES.unjudged);
  // "unknown" is never read as "no".
  assert.equal(classify({ answers: a({ q1: 'unknown', q2: 'not-taken', q3: 'no' }) }).category, CATEGORIES.unsure);
  assert.equal(classify({ answers: null }).category, CATEGORIES.unjudged);
  // An installer has no words to read, so it is 読めなかった and never a candidate (R-noah-letting-go-02).
  assert.deepEqual(classify({ reobtainableType: true, answers: a({}) }), { category: CATEGORIES.unjudged, basis: 'installer' });
  assert.equal(classify({ reobtainableType: true, answers: a({ q3: 'yes' }) }).category, CATEGORIES.keep);
  assert.equal(classify({ answers: null, reobtainableType: true }).category, CATEGORIES.unjudged);
  assert.deepEqual(normaliseAnswers({ q1: 'maybe', q2: 'lived', extra: 1 }).q1, 'unknown');
});

void test('words: short English words stand alone, Japanese words match inside', () => {
  assert.deepEqual(record.protectWordsIn('club agenda and calendar'), []);
  assert.deepEqual(record.protectWordsIn('Signed NDA.pdf'), ['nda']);
  assert.deepEqual(record.protectWordsIn('令和5年分の確定申告書'), ['確定申告']);
  assert.deepEqual(record.protectWordsIn('Ｗ－２ form'), ['w-2'], 'full-width is the same word');
  assert.ok(record.notTakenWordsIn('軽音サークル新歓ライブ').includes('新歓'));
  assert.deepEqual(record.datesIn('2019年4月5日 2019/2/30 2020-02-29 1999.12.31'), ['1999-12-31', '2019-04-05', '2020-02-29']);
  assert.equal(record.allDatesPast(['2019-04-05'], '2026-12-13'), true);
  assert.equal(record.allDatesPast([], '2026-12-13'), false);
});

void test('reading: a real .docx is read from its zip, and Spotlight facts keep only the host', async (t) => {
  const { docs } = await fixture(t);
  const zipFile = await readZipDirectory(join(docs, 'university', 'circles', 'tennis.docx'));
  assert.ok(zipFile.entries.has('word/document.xml'));
  const excerpt = await readExcerpt(join(docs, 'university', 'circles', 'tennis.docx'), 'tennis.docx', { platform: 'linux' });
  assert.equal(excerpt.readable, true);
  assert.match(excerpt.text, /テニスの集まり 新入生歓迎/);
  const image = await readExcerpt(join(docs, 'research', 'fieldtrip.jpg'), 'fieldtrip.jpg', { platform: 'linux' });
  assert.equal(image.readable, false);
  const facts = factsFromPlist(`<plist><dict>
    <key>kMDItemWhereFroms</key><array><string>https://club.example.ac.jp/flyer.pdf?id=9</string><string>https://club.example.ac.jp/</string></array>
    <key>kMDItemLastUsedDate</key><date>2019-04-06T01:02:03Z</date>
    <key>kMDItemUseCount</key><integer>2</integer>
  </dict></plist>`);
  assert.deepEqual(facts, { downloadedFrom: ['club.example.ac.jp'], lastOpenedAt: '2019-04-06T01:02:03.000Z', useCount: 2 });
});

void test('walking skips app bundles, hidden folders and the candidate folder; copies keep the organised one', async (t) => {
  const { docs } = await fixture(t);
  await mkdir(join(docs, 'Tool.app', 'Contents'), { recursive: true });
  await writeFile(join(docs, 'Tool.app', 'Contents', 'x.txt'), 'inside an app');
  await mkdir(join(docs, '.hidden'), { recursive: true });
  await writeFile(join(docs, '.hidden', 'y.txt'), 'hidden');
  await mkdir(join(docs, record.CANDIDATE_DIR), { recursive: true });
  await writeFile(join(docs, record.CANDIDATE_DIR, 'z.txt'), 'already moved');
  const { files } = await walkRoots([docs]);
  const names = files.map((file) => file.rel).sort((a, b) => (a < b ? -1 : 1));
  assert.deepEqual(names, ['Downloads/Zoom.dmg', 'Downloads/fieldtrip copy.jpg', 'piano.txt', 'research/fieldtrip.jpg', 'research/thesis-notes.md', 'tax/2023.txt', 'university/circles/tennis.docx']);
  const duplicates = await findDuplicates(files);
  assert.deepEqual([...duplicates], [[join(docs, 'Downloads', 'fieldtrip copy.jpg'), join(docs, 'research', 'fieldtrip.jpg')]]);
  // A file that lives only in the cloud is never hashed (that would download it).
  const cloud = files.map((file) => ({ ...file, cloudOnly: file.name === 'fieldtrip copy.jpg' }));
  assert.equal((await findDuplicates(cloud)).size, 0);
});

void test('one look: the unjoined circle pamphlet is 手放す, the tax paper is 守る even when the model says discard', async (t) => {
  const { docs, state } = await fixture(t);
  const model = fakeModel();
  const profile = { doingNow: ['iOS アプリ開発', 'avokado の事業'], livePlans: ['東大文学部の学士入学'], finished: ['慶應の修士（2026年3月修了）'] };
  const report = await lookOver({ roots: [docs], client: model.client, profile, dir: state, now: NOW, platform: 'linux' });
  const pamphlet = byName(report, 'tennis.docx');
  assert.equal(pamphlet.category, CATEGORIES.letGo);
  assert.equal(pamphlet.basis, 'not-taken');
  assert.match(pamphlet.reason, /テニスの集まりの案内/);
  assert.equal(pamphlet.signals.datesAllPast, true);
  assert.equal(byName(report, '2023.txt').category, CATEGORIES.protect);
  assert.equal(byName(report, 'thesis-notes.md').category, CATEGORIES.keep);
  // The installer and the photos could not be read here, so they are 読めなかった, never a candidate (R-02),
  // and being a copy is no reason by itself (R-01).
  assert.equal(byName(report, 'Zoom.dmg').category, CATEGORIES.unjudged);
  assert.equal(byName(report, 'Zoom.dmg').basis, 'installer');
  assert.equal(byName(report, 'fieldtrip.jpg').basis, 'unreadable');
  const copy = byName(report, 'fieldtrip copy.jpg');
  assert.equal(copy.category, CATEGORIES.unjudged);
  assert.equal(copy.basis, 'unreadable');
  assert.equal(copy.signals.duplicateOf, 'Documents/research/fieldtrip.jpg');
  assert.ok(report.items.every((item) => !item.reason.includes(docs)), 'no reason shows a full path');
  const piano = byName(report, 'piano.txt');
  assert.equal(piano.category, CATEGORIES.unsure);
  // 277 C: the question is the model's own sentence; the three answer buttons replace the long tail of 1.0.
  assert.equal(piano.question, 'ピアノは今も続けていますか。');
  // The quote is shown only when it really is in the file; a made-up one is dropped.
  assert.equal(pamphlet.evidence, 'テニスの集まり 新入生歓迎');
  assert.equal(pamphlet.what, 'テニスの集まりの案内');
  assert.equal(byName(report, 'thesis-notes.md').evidence, '');
  // The protected file and the copy were never shown to the model.
  assert.ok(!model.seen.some((text) => text.includes('税理士')));
  // The full path never reaches the model; the place inside the folder does.
  assert.ok(model.seen.every((text) => !text.includes(docs)));
  assert.ok(model.seen.some((text) => text.includes('university/circles/tennis.docx')));
  // The card reaches the model.
  assert.ok(model.seen[0].includes('東大文学部の学士入学'));
  // The saved report is the one a move is checked against.
  assert.equal((await loadReport(report.reportId, { dir: state })).reportId, report.reportId);
  assert.equal((await stat(join(state, 'reports', `${report.reportId}.json`))).mode & 0o777, 0o600);
});

void test('without a model only fixed rules decide, and a cloud-only file is never opened', async (t) => {
  const { docs, state } = await fixture(t);
  const opened = [];
  const report = await lookOver({
    roots: [docs],
    client: null,
    dir: state,
    now: NOW,
    platform: 'linux',
    deps: {
      walkRoots: async (roots) => {
        const walked = await walkRoots(roots);
        return { ...walked, files: walked.files.map((file) => ({ ...file, cloudOnly: file.name === 'piano.txt' })) };
      },
      readExcerpt: async (path, name, options) => {
        opened.push(name);
        return readExcerpt(path, name, options);
      },
    },
  });
  assert.ok(!opened.includes('piano.txt'));
  assert.equal(byName(report, 'piano.txt').read.method, 'not-downloaded');
  assert.equal(byName(report, 'Zoom.dmg').category, CATEGORIES.unjudged);
  assert.equal(byName(report, 'Zoom.dmg').basis, 'installer');
  assert.equal(byName(report, 'tennis.docx').category, CATEGORIES.unjudged);
  assert.equal(byName(report, '2023.txt').category, CATEGORIES.protect);
});

void test('a model that is not running is asked only three times', async (t) => {
  const { docs, state } = await fixture(t);
  let calls = 0;
  const down = { spec: 'ollama:down', local: true, ask: async () => { calls++; throw new Error('ECONNREFUSED'); } };
  const report = await lookOver({ roots: [docs], client: down, dir: state, now: NOW, platform: 'linux' });
  assert.equal(report.modelStopped, true);
  assert.equal(report.modelCalls, 3);
  assert.equal(calls, 6, 'each of the three files is asked twice');
  assert.ok(report.items.filter((item) => item.basis === 'model-failed').length >= 3);
});

void test('moving: only 手放す files move, nothing is deleted, changed files stay, and everything comes back', async (t) => {
  const { docs, state } = await fixture(t);
  let report = await lookOver({ roots: [docs], client: fakeModel().client, dir: state, now: NOW, platform: 'linux' });
  // A copy and an installer are not let go for that alone (R-noah-letting-go-01); here the person lets them go.
  for (const name of ['fieldtrip copy.jpg', 'Zoom.dmg']) {
    const decided = await decide({ reportId: report.reportId, itemId: byName(report, name).id, decision: 'let-go', dir: state, now: NOW });
    report = await loadReport(decided.reportId, { dir: state });
  }
  const countFiles = async (dir) =>
    (await readdir(dir, { withFileTypes: true, recursive: true })).filter((entry) => entry.isFile() && !['moves.json', 'はじめに読む.txt'].includes(entry.name)).length;
  const before = await countFiles(docs);
  const ids = report.items.map((item) => item.id);
  // The person ticks everything; only the 手放す ones may move.
  const moved = await moveToCandidates({ reportId: report.reportId, itemIds: ids, dir: state, now: NOW });
  assert.equal(moved.status, 'moved');
  assert.deepEqual(moved.moved.map((entry) => entry.basis).sort((a, b) => (a < b ? -1 : 1)), ['not-taken', 'person-let-go', 'person-let-go']);
  assert.ok(moved.skipped.some((entry) => entry.reason === 'category-protect'));
  assert.ok(moved.skipped.some((entry) => entry.reason === 'category-keep'));
  const batchDir = join(docs, record.CANDIDATE_DIR, moved.batch);
  assert.equal(await readFile(join(batchDir, 'university', 'circles', 'tennis.docx')).then((b) => b.length > 0), true);
  await assert.rejects(stat(join(docs, 'university', 'circles', 'tennis.docx')));
  assert.equal(await countFiles(docs), before, 'nothing was deleted');
  const manifest = JSON.parse(await readFile(join(batchDir, 'moves.json'), 'utf8'));
  assert.equal(manifest.schema, record.MANIFEST_SCHEMA);
  assert.equal(manifest.entries.length, 3);
  assert.equal(manifest.askToEmptyAfter, '2027-01-12T05:50:00.000Z');
  assert.ok((await readFile(join(docs, record.CANDIDATE_DIR, 'はじめに読む.txt'), 'utf8')).includes('何も消していません'));

  // A second move with the same report finds the files gone, and moves nothing.
  const again = await moveToCandidates({ reportId: report.reportId, itemIds: ids, dir: state, now: NOW });
  assert.equal(again.status, 'nothing-moved');

  const listed = await listMoves({ roots: [docs], now: new Date('2027-01-20T00:00:00Z') });
  assert.deepEqual(listed.batches.map((b) => [b.batch, b.count, b.askToEmpty]), [[moved.batch, 3, true]]);

  const restored = await restoreBatch({ root: docs, batch: moved.batch, dir: state });
  assert.equal(restored.restored.length, 3);
  assert.ok((await readFile(join(docs, 'university', 'circles', 'tennis.docx'))).length > 0);
  assert.ok((await readFile(join(docs, 'Downloads', 'fieldtrip copy.jpg'))).length > 0);
});

void test('moving refuses a file changed since the report, an unknown report, and a bulk move without the phrase', async (t) => {
  const { docs, state } = await fixture(t);
  const report = await lookOver({ roots: [docs], client: fakeModel().client, dir: state, now: NOW, platform: 'linux' });
  const pamphlet = byName(report, 'tennis.docx');
  await utimes(pamphlet.path, new Date(), new Date('2030-01-01T00:00:00Z'));
  const moved = await moveToCandidates({ reportId: report.reportId, itemIds: [pamphlet.id], dir: state, now: NOW });
  assert.deepEqual(moved.skipped.map((s) => s.reason), ['changed-since-report']);
  await assert.rejects(moveToCandidates({ reportId: 'f'.repeat(24), itemIds: [pamphlet.id], dir: state }));
  const many = Array.from({ length: record.BULK_MOVE_THRESHOLD + 1 }, (_, i) => `id${i}`);
  const bulk = await moveToCandidates({ reportId: report.reportId, itemIds: many, dir: state, now: NOW });
  assert.equal(bulk.status, 'needs-confirmation');
  assert.match(bulk.message, /move 51 files/);
});

void test('restoring never overwrites a file that took the original place', async (t) => {
  const { docs, state } = await fixture(t);
  const report = await lookOver({ roots: [docs], client: fakeModel().client, dir: state, now: NOW, platform: 'linux' });
  const moved = await moveToCandidates({ reportId: report.reportId, itemIds: [byName(report, 'tennis.docx').id], dir: state, now: NOW });
  await writeFile(join(docs, 'university', 'circles', 'tennis.docx'), 'a new file with the same name');
  const restored = await restoreBatch({ root: docs, batch: moved.batch, dir: state });
  assert.deepEqual(restored.skipped.map((s) => s.reason), ['original-place-taken']);
  assert.equal(await readFile(join(docs, 'university', 'circles', 'tennis.docx'), 'utf8'), 'a new file with the same name');
});

void test('the model: only on this machine, never a cloud model, and the prompt carries the questions', async () => {
  // 277 A: there is no cloud path at all, even with a key in the environment.
  await assert.rejects(modelClient('anthropic:claude-x', { env: { ANTHROPIC_API_KEY: 'k' } }), /UNKNOWN_MODEL_PROVIDER/);
  await assert.rejects(modelClient('ollama:qwen', { env: { SKY_OLLAMA_BASE_URL: 'http://example.com:11434' } }), /OLLAMA_MUST_BE_LOCAL/);
  assert.equal(await modelClient('none'), null);
  assert.equal((await modelClient('ollama:qwen2.5:7b-instruct', { env: {}, fetchImpl: fakeOllama({ installed: ['qwen2.5:7b-instruct'] }).fetchImpl })).local, true);
  assert.equal(parseReply('nope'), null);
  assert.deepEqual(parseReply('答え: {"q1":"no","q2":"not-taken","q3":"no","q4":"yes","q5":"no","q6":"yes","q8":"discard","reason":"r","question":""}').answers.q2, 'not-taken');
  const [system, user] = buildMessages({ rel: 'a/b.pdf', size: 1, modifiedAt: NOW.toISOString(), excerpt: { text: 'x', method: 'head' } }, { doingNow: ['事業'] }, '2026-12-13');
  for (const key of ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q8']) assert.ok(system.content.includes(`${key}:`), key);
  assert.ok(!system.content.includes('q7:'), 'q7 is asked only to the person');
  assert.match(user.content, /今している事: 事業/);
});

void test('folders: only inside home or an external drive, never home itself or the whole disk', () => {
  const options = { home: '/Users/noelle', platform: 'darwin' };
  assert.equal(allowedFolder('/Users/noelle/Documents', options), true);
  assert.equal(allowedFolder('/Users/noelle/Library/CloudStorage/GoogleDrive-x/My Drive', options), true);
  assert.equal(allowedFolder('/Volumes/Backup/2019', options), true);
  assert.equal(allowedFolder('/Volumes/Backup', options), true);
  assert.equal(allowedFolder('/Users/noelle', options), false);
  assert.equal(allowedFolder('/', options), false);
  assert.equal(allowedFolder('/Users/someone-else/Documents', options), false);
  assert.equal(allowedFolder('/Users/noelle/../someone/Documents', options), false);
  assert.equal(allowedFolder('Documents', options), false);
});

void test('the usual places: what exists, Google Drive by its "My Drive", and ~ for the home folder', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'noah-letting-go-home-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  await mkdir(join(home, 'Documents'));
  await mkdir(join(home, 'Downloads'));
  await mkdir(join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs'), { recursive: true });
  await mkdir(join(home, 'Library', 'CloudStorage', 'GoogleDrive-noelle@example.com', 'My Drive'), { recursive: true });
  const places = await usualPlaces({ home, platform: 'linux' });
  assert.deepEqual(places.map((p) => [p.label, p.kind, p.folder]), [
    ['書類', 'home', '~/Documents'],
    ['ダウンロード', 'home', '~/Downloads'],
    ['iCloud Drive', 'cloud', '~/Library/Mobile Documents/com~apple~CloudDocs'],
    ['Google ドライブ（noelle@example.com）', 'cloud', '~/Library/CloudStorage/GoogleDrive-noelle@example.com/My Drive'],
  ]);
  assert.equal(expandHome('~/Documents', '/Users/n'), '/Users/n/Documents');
  assert.equal(expandHome('/Volumes/X', '/Users/n'), '/Volumes/X');
});

void test('Noah reaches the agent through the PC connector, and every call needs a one-time approval', async (t) => {
  const { home, docs, state } = await fixture(t);
  const directory = join(home, '.connector');
  await mkdir(directory, { recursive: true });
  const registryPath = join(directory, 'registry.json');
  await writeFile(registryPath, JSON.stringify({ schema: 'rockstaros-mcp-registry/1', servers: [] }));
  const discovery = join(directory, 'discovery');
  const runtime = await createLettingGoApp({
    // The room photos are closed by default (R-noah-letting-go-06); they are opened here so every tool is checked.
    options: { things: true, dir: state, client: fakeModel().client, now: NOW, folderOptions: { home, platform: 'linux' } },
    localToolDirectory: discovery,
    logger: { warn() {} },
  }).start();
  t.after(() => runtime.close());
  assert.equal(runtime.localId, LOCAL_SERVER_ID);
  const origin = 'https://avoado.si';
  const connector = await createConnector({ registryPath, port: 0, localToolDirectory: discovery, allowedOrigins: new Set([origin]) });
  t.after(() => new Promise((done) => connector.server.close(done)));
  const base = `http://127.0.0.1:${connector.port}`;
  const { token } = await (await fetch(`${base}/connect`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' })).json();
  const request = (route, body) =>
    fetch(`${base}${route}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Origin: origin, Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const { servers } = await (await request('/servers')).json();
  assert.deepEqual(servers.map((server) => [server.id, server.name]), [[LOCAL_SERVER_ID, APP_NAME]]);
  const { passport } = await (await request(`/servers/${LOCAL_SERVER_ID}/connect`, {})).json();
  assert.deepEqual(passport.tools.map((tool) => tool.name).sort(), Object.values(TOOL_NAMES).sort());
  assert.ok(passport.tools.every((tool) => tool.pricing.model === 'free' && tool.approval === 'required'));
  const call = async (name, args) => {
    const prepared = await (await request(`/servers/${LOCAL_SERVER_ID}/prepare`, { name, arguments: args })).json();
    assert.ok(prepared.approvalToken, JSON.stringify(prepared));
    const response = await request(`/servers/${LOCAL_SERVER_ID}/execute`, { name, arguments: args, approvalToken: prepared.approvalToken, confirmed: true });
    const body = await response.json();
    assert.ok(body.result, JSON.stringify(body));
    return body.result.structuredContent;
  };
  const unapproved = await request(`/servers/${LOCAL_SERVER_ID}/execute`, { name: TOOL_NAMES.move, arguments: { reportId: 'a'.repeat(24), itemIds: ['x'] }, confirmed: true });
  assert.equal(unapproved.status, 403);

  const saved = await call(TOOL_NAMES.profile, { card: { doingNow: ['avokado'], finished: ['大学のサークル選び'] } });
  assert.equal(saved.status, 'saved');
  assert.deepEqual(saved.profile.finished, ['大学のサークル選び']);
  const refused = await call(TOOL_NAMES.scan, { folders: ['/etc'] });
  assert.equal(refused.status, 'folder-not-allowed');
  const places = await call(TOOL_NAMES.places, {});
  assert.deepEqual(places.places.map((p) => p.folder), ['~/Documents']);
  const started = await call(TOOL_NAMES.scan, { folders: ['~/Documents'] });
  assert.equal(started.status, 'started');
  // 277 D-3: the items come piece by piece; `next` is the next `since`.
  const items = new Map();
  let since = 0;
  let judged = await call(TOOL_NAMES.scanStatus, { jobId: started.jobId, since });
  for (let i = 0; i < 100; i++) {
    for (const item of judged.items) items.set(item.id, item);
    since = judged.next;
    if (judged.status !== 'running' && !judged.more) break;
    await new Promise((done) => setTimeout(done, 20));
    judged = await call(TOOL_NAMES.scanStatus, { jobId: started.jobId, since });
  }
  assert.equal(judged.status, 'judged');
  assert.match(judged.reportId, /^[a-p]{24}$/);
  assert.equal(items.size, judged.total);
  assert.equal(judged.counts['let-go'], [...items.values()].filter((item) => item.category === CATEGORIES.letGo).length);
  assert.ok([...items.values()].every((item) => !('path' in item)), 'the page never gets absolute paths');
  const pamphlet = [...items.values()].find((item) => item.name === 'tennis.docx');
  const page = await call(TOOL_NAMES.report, { reportId: judged.reportId, offset: 0 });
  assert.equal(page.report.items[0].category, CATEGORIES.letGo, '手放す comes first in a saved report');
  assert.equal(page.report.total, items.size);
  const moved = await call(TOOL_NAMES.move, { reportId: judged.reportId, itemIds: [pamphlet.id] });
  assert.equal(moved.status, 'moved');
  const listed = await call(TOOL_NAMES.moves, { folders: [docs] });
  assert.equal(listed.batches.length, 1);
  const restored = await call(TOOL_NAMES.restore, { folder: docs, batch: listed.batches[0].batch });
  assert.equal(restored.status, 'restored');
});

void test('nothing leaves this PC: every model request goes to a loopback host, and only model.mjs, start.mjs and drive.mjs call fetch', async (t) => {
  const { docs, state } = await fixture(t);
  const hosts = [];
  const fetchImpl = async (url) => {
    hosts.push(new URL(String(url)).hostname);
    return new Response(JSON.stringify({ message: { content: '{"q1":"unknown","q2":"unknown","q3":"unknown","q4":"unknown","q5":"no","q6":"no","q8":"unknown"}' } }), { status: 200 });
  };
  const client = await modelClient('ollama:gemma4:e4b', { env: {}, fetchImpl });
  await lookOver({ roots: [docs], client, dir: state, now: NOW, platform: 'linux' });
  assert.ok(hosts.length > 0);
  assert.ok(hosts.every((host) => ['127.0.0.1', 'localhost', '[::1]'].includes(host)), hosts.join(','));
  const toolkit = new URL('../toolkits/noah-letting-go/', import.meta.url);
  const sources = (await readdir(toolkit, { recursive: true })).filter((name) => name.endsWith('.mjs'));
  const callers = [];
  for (const name of sources) {
    const text = await readFile(new URL(name, toolkit), 'utf8');
    if (/\bfetch(Impl)?\s*\(/.test(text)) callers.push(name.split('/').pop());
  }
  assert.deepEqual(callers.filter((name) => !['model.mjs', 'start.mjs', 'drive.mjs'].includes(name)), [], callers.join(','));
  // drive.mjs asks Google who owns a file, and knows no other address (審議 7 章 試験 (b)).
  const drive = await readFile(new URL('drive.mjs', toolkit), 'utf8');
  assert.deepEqual([...new Set(drive.match(/https?:\/\/[^/'"`\s]+/g))], ['https://www.googleapis.com']);
});

