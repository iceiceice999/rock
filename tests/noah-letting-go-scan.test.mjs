import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as record from '../toolkits/noah-letting-go/record.mjs';
import { cacheKey, countsText, fitItems, loadReport, lookOver } from '../toolkits/noah-letting-go/judge.mjs';
import { pageImage } from '../toolkits/noah-letting-go/extract.mjs';
import { walkRoots } from '../toolkits/noah-letting-go/scan.mjs';
import { createJobs } from '../toolkits/noah-letting-go/jobs.mjs';
import { BATCH_PATTERN, moveToCandidates } from '../toolkits/noah-letting-go/move.mjs';
import { decide } from '../toolkits/noah-letting-go/decide.mjs';
import { addFileTools } from '../toolkits/noah-letting-go/tools/files.mjs';
import { NOW, byName, fakeModel, fakeOllama, fixture } from './noah-letting-go-fixtures.mjs';

const { CATEGORIES } = record;

/** Collects the tool definitions, so a handler can be called without the connector. */
function toolBox() {
  const tools = new Map();
  const sky = {
    tool(definition) {
      tools.set(definition.name, definition);
      return sky;
    },
  };
  return { sky, call: (name, args) => tools.get(name).handler(args) };
}

const waitFor = async (check, tries = 400) => {
  for (let i = 0; i < tries; i++) {
    const value = await check();
    if (value) return value;
    await new Promise((done) => setTimeout(done, 5));
  }
  throw new Error('timed out');
};

void test('bundles: a project or vault is one thing and never opened, but the chosen folder itself is walked', async (t) => {
  const { docs } = await fixture(t);
  await mkdir(join(docs, 'apps', 'myapp', '.git'), { recursive: true });
  await writeFile(join(docs, 'apps', 'myapp', 'README.md'), 'inside a git project');
  await mkdir(join(docs, 'notes', '.obsidian'), { recursive: true });
  await writeFile(join(docs, 'notes', 'day.md'), 'inside a vault');
  await mkdir(join(docs, 'ios', 'Hangy.xcodeproj'), { recursive: true });
  await writeFile(join(docs, 'ios', 'main.swift'), 'swift');
  await mkdir(join(docs, 'web'), { recursive: true });
  await writeFile(join(docs, 'web', 'package.json'), '{}');
  await writeFile(join(docs, 'package.json'), '{}');
  const walk = await walkRoots([docs]);
  assert.deepEqual(walk.bundles.map((bundle) => [bundle.rel, bundle.kind]), [['apps/myapp', 'git'], ['ios', 'xcode'], ['notes', 'obsidian'], ['web', 'node']]);
  assert.ok(!walk.files.some((file) => /^(apps|notes|ios|web)\//.test(file.rel)), 'nothing inside a bundle is listed');
  assert.ok(walk.files.some((file) => file.rel === 'package.json'), 'the chosen folder is walked even with a mark');
});

void test('the look order: name and place first, the fixed-rule files before everything, then the highest score, oldest first', async (t) => {
  const today = '2026-12-13';
  const score = (rel, root = '/u/Documents', modifiedAt = '2026-01-01T00:00:00Z') => record.earlyScore({ root, rel, name: rel.split('/').pop(), modifiedAt }, today);
  assert.equal(score('a.txt'), 0);
  assert.equal(score('サークル/新歓.pdf'), 4);
  assert.equal(score('新歓 説明会 クーポン チラシ.pdf'), 6, 'six at most from words');
  assert.equal(score('Zoom.dmg', '/u/Downloads'), 4);
  assert.equal(score('a.txt', '/u/Documents', '2023-12-12T00:00:00Z'), 1, 'over three years old');
  assert.equal(score('a.txt', '/u/Documents', '2023-12-13T00:00:00Z'), 0);

  const { docs, state } = await fixture(t);
  await writeFile(join(docs, 'old-flyer-チラシ.txt'), 'チラシ');
  const order = [];
  await lookOver({
    roots: [docs],
    client: null,
    dir: state,
    now: NOW,
    platform: 'linux',
    deps: { spotlightFacts: async (path) => (order.push(path.slice(docs.length + 1)), {}) },
  });
  // Copies, protect words in the name and installers come out first; then the flyer (score 2), then the rest by age.
  assert.deepEqual(order.slice(0, 2).sort((a, b) => (a < b ? -1 : 1)), ['Downloads/Zoom.dmg', 'Downloads/fieldtrip copy.jpg']);
  assert.equal(order[2], 'old-flyer-チラシ.txt');
});

void test('results come piece by piece: 5,000 files, 100 items at most and under 400,000 bytes per reply', async (t) => {
  const files = Array.from({ length: 5000 }, (_, i) => {
    const rel = `大学/${'とても長いフォルダの名前'.repeat(8)}/${String(i).padStart(5, '0')}-${'長い名前'.repeat(12)}.txt`;
    return { path: `/home/u/Documents/${rel}`, root: '/home/u/Documents', rel, name: rel.split('/').pop(), size: 10, mtimeMs: i, modifiedAt: '2020-01-01T00:00:00.000Z', createdAt: null, cloudOnly: false };
  });
  const deps = {
    walkRoots: async () => ({ files, truncated: false, skipped: [], bundles: [] }),
    findDuplicates: async () => new Map(),
    spotlightFacts: async () => ({}),
    readExcerpt: async () => ({ kind: 'text', text: '本文', readable: true, method: 'head' }),
  };
  const fast = { spec: 'fake:fast', tag: 'fast', vision: false, ask: async () => JSON.stringify({ what: 'とても長い説明'.repeat(6), evidence: '本文', q1: 'no', q2: 'not-taken', q3: 'no', q4: 'yes', q5: 'no', q6: 'yes', q8: 'discard', question: '' }) };
  const state = await mkdtemp(join(tmpdir(), 'noah-letting-go-5000-'));
  t.after(() => rm(state, { recursive: true, force: true }));
  const jobs = createJobs({ dir: state });
  const { jobId } = jobs.start({ roots: ['/home/u/Documents'], client: fast, deps, now: NOW, platform: 'linux', remember: false });
  const seen = new Set();
  let since = 0;
  let replies = 0;
  for (;;) {
    const status = jobs.status(jobId, since);
    const bytes = Buffer.byteLength(JSON.stringify(status));
    assert.ok(status.items.length <= 100, `${status.items.length} items`);
    assert.ok(bytes < 400_000, `${bytes} bytes`);
    for (const item of status.items) seen.add(item.id);
    since = status.next;
    replies++;
    if (status.status !== 'running' && !status.more) {
      assert.equal(status.status, 'judged');
      assert.equal(status.counts['let-go'], 5000);
      assert.match(status.reportId, record.REPORT_ID_PATTERN);
      break;
    }
    await new Promise((done) => setImmediate(done));
  }
  assert.equal(seen.size, 5000);
  assert.ok(replies >= 50);
  assert.ok([...seen].every((id) => record.ID_PATTERN.test(id)), 'ids hold no digit (the connector guard)');
  // A page is cut by bytes before it is cut by count.
  const big = Array.from({ length: 100 }, (_, i) => ({ id: String(i), text: 'あ'.repeat(5000) }));
  assert.ok(fitItems(big).length < 100);
  assert.ok(Buffer.byteLength(JSON.stringify(fitItems(big))) <= 400_000);
});

void test('stopping: the report keeps what was looked at, and nothing after', async (t) => {
  const { docs, state } = await fixture(t);
  let calls = 0;
  let release;
  const gate = new Promise((done) => (release = done));
  const slow = { spec: 'fake:slow', tag: 'slow', vision: false, ask: async () => { calls++; if (calls === 1) await gate; return '{}'; } };
  const jobs = createJobs({ dir: state });
  const { jobId } = jobs.start({ roots: [docs], client: slow, now: NOW, platform: 'linux' });
  await waitFor(() => calls === 1);
  const stopping = jobs.cancel(jobId, { waitMs: 2000 });
  release();
  const result = await stopping;
  assert.equal(result.state, 'cancelled');
  const report = await loadReport(result.reportId, { dir: state });
  assert.equal(report.status, 'cancelled');
  assert.ok(report.items.length < 7, `${report.items.length} items`);
  assert.equal(calls, 1, 'no question after the stop');
  assert.equal(jobs.status(jobId).status, 'cancelled');
});

void test('remembered answers: the second look asks nothing, a changed card asks again, and the files are owner-only', async (t) => {
  const { docs, state } = await fixture(t);
  const model = fakeModel();
  const client = { ...model.client, tag: 'fake' };
  const first = await lookOver({ roots: [docs], client, profile: { doingNow: ['事業'] }, dir: state, now: NOW, platform: 'linux' });
  const asked = model.seen.length;
  assert.ok(asked > 0);
  const second = await lookOver({ roots: [docs], client, profile: { doingNow: ['事業'] }, dir: state, now: NOW, platform: 'linux' });
  // Only the file the model never answered is asked again; a failed answer is not remembered.
  assert.ok(model.seen.slice(asked).every((text) => text.includes('置き場所: research/fieldtrip.jpg')), 'nothing answered is asked twice');
  assert.equal(second.remembered, 3);
  assert.deepEqual(second.items.map((item) => [item.name, item.category]).sort(), first.items.map((item) => [item.name, item.category]).sort());
  await lookOver({ roots: [docs], client, profile: { doingNow: ['別の仕事'] }, dir: state, now: NOW, platform: 'linux' });
  assert.ok(model.seen.length > asked, 'a new card asks again');
  const cached = await readdir(join(state, 'cache'));
  assert.ok(cached.length > 0);
  assert.equal((await stat(join(state, 'cache', cached[0]))).mode & 0o777, 0o600);
  // The key holds the version, the model and the card, never the decisions.
  const file = { path: '/a', size: 1, mtimeMs: 1 };
  assert.notEqual(cacheKey(file, { tag: 'a', profile: {} }), cacheKey(file, { tag: 'b', profile: {} }));
  assert.equal(cacheKey(file, { tag: 'a', profile: { updatedAt: '2026-01-01' } }), cacheKey(file, { tag: 'a', profile: { updatedAt: '2026-12-01' } }));
});

void test('the picture: Quick Look and sips on a Mac (by their arguments), pdftoppm or the file itself here, and the work folder is cleaned', async (t) => {
  const { docs, state } = await fixture(t);
  const tmpDir = join(state, 'tmp');
  await mkdir(tmpDir, { recursive: true });
  const calls = [];
  const macExec = async (file, args) => {
    calls.push([file, args]);
    if (file === '/usr/bin/sips') await writeFile(args[args.length - 1], Buffer.from('JPEGDATA'));
    return { stdout: '' };
  };
  const mac = await pageImage('/Users/n/Documents/flyer.pdf', 'flyer.pdf', { platform: 'darwin', exec: macExec, tmpDir });
  assert.deepEqual(mac, { jpegBase64: Buffer.from('JPEGDATA').toString('base64'), bytes: 8, mime: 'image/jpeg' });
  assert.equal(calls[0][0], '/usr/bin/qlmanage');
  assert.deepEqual(calls[0][1].slice(0, 4), ['-t', '-s', '1024', '-o']);
  assert.equal(calls[0][1][5], '/Users/n/Documents/flyer.pdf');
  assert.deepEqual(calls[1][1].slice(0, 6), ['-s', 'format', 'jpeg', '-s', 'formatOptions', '70']);
  assert.ok(calls[1][1][8].endsWith('/flyer.pdf.png'));
  assert.deepEqual(await readdir(tmpDir), [], 'the work folder is removed');
  // The preview size for the page (277 E-3).
  calls.length = 0;
  await pageImage('/Users/n/a.docx', 'a.docx', { platform: 'darwin', exec: macExec, tmpDir, size: 360, quality: 60 });
  assert.deepEqual(calls[1][1].slice(4, 8), ['formatOptions', '60', '-Z', '360']);
  // A failing tool gives null and still cleans up.
  assert.equal(await pageImage('/x.pdf', 'x.pdf', { platform: 'darwin', exec: async () => { throw new Error('no'); }, tmpDir }), null);
  assert.deepEqual(await readdir(tmpDir), []);
  // Here: an image goes as it is; a large one or an unknown type gives nothing.
  const png = await pageImage(join(docs, 'research', 'fieldtrip.jpg'), 'fieldtrip.jpg', { platform: 'linux', tmpDir });
  assert.equal(png.mime, 'image/jpeg');
  assert.equal(await pageImage(join(docs, 'research', 'fieldtrip.jpg'), 'fieldtrip.jpg', { platform: 'linux', tmpDir, maxDirectBytes: 10 }), null);
  assert.equal(await pageImage(join(docs, 'piano.txt'), 'piano.txt', { platform: 'linux', tmpDir }), null);
  const pdfCalls = [];
  await pageImage('/d/a.pdf', 'a.pdf', { platform: 'linux', tmpDir, exec: async (file, args) => { pdfCalls.push([file, args]); await writeFile(`${args[args.length - 1]}.jpg`, 'J'); return { stdout: '' }; } });
  assert.equal(pdfCalls[0][0], 'pdftoppm');
  assert.deepEqual(pdfCalls[0][1].slice(0, 9), ['-jpeg', '-jpegopt', 'quality=70', '-r', '60', '-f', '1', '-l', '1']);
  assert.deepEqual(await readdir(tmpDir), []);
});

void test('the scan tool: no fitting model -> a plain answer instead of a start; "none" runs the fixed rules only', async (t) => {
  const { home, state } = await fixture(t);
  const jobs = createJobs({ dir: state });
  const box = toolBox();
  const folderOptions = { home, platform: 'linux' };
  addFileTools(box.sky, { dir: state, folderOptions, options: { ollama: { env: {}, fetchImpl: fakeOllama({ installed: [] }).fetchImpl, totalGB: 16 }, now: NOW }, jobs });
  const missing = await box.call(record.TOOL_NAMES.scan, { folders: ['~/Documents'] });
  assert.equal(missing.status, 'model-missing');
  assert.equal(missing.recommend, 'gemma4:12b');
  assert.equal(missing.sizeGB, 8);
  assert.match(missing.message, /ollama pull gemma4:12b/);
  const stoppedBox = toolBox();
  addFileTools(stoppedBox.sky, { dir: state, folderOptions, options: { ollama: { env: {}, fetchImpl: fakeOllama({ running: false }).fetchImpl, totalGB: 8 } }, jobs });
  const stopped = await stoppedBox.call(record.TOOL_NAMES.scan, { folders: ['~/Documents'] });
  assert.equal(stopped.status, 'ollama-not-running');
  assert.match(stopped.message, /^この Mac の AI を起動してください。/);
  const started = await box.call(record.TOOL_NAMES.scan, { folders: ['~/Documents'], model: 'none' });
  assert.equal(started.status, 'started');
  assert.equal(started.model, null);
  const done = await waitFor(async () => {
    const status = await box.call(record.TOOL_NAMES.scanStatus, { jobId: started.jobId });
    return status.status === 'judged' ? status : null;
  });
  assert.equal(done.counts.unjudged + done.counts['let-go'] + done.counts.protect, done.total);
  const report = await loadReport(done.reportId, { dir: state });
  assert.equal(byName(report, 'Zoom.dmg').category, CATEGORIES.unjudged, 'without a model nothing is a candidate (R-02・R-03)');
  assert.equal(done.counts['let-go'], 0);
  const chosen = await decide({ reportId: report.reportId, itemId: byName(report, 'piano.txt').id, decision: 'let-go', dir: state, now: NOW });
  // The batch name keeps the date and time apart, so the connector guard never reads it as a card number.
  const moved = await moveToCandidates({ reportId: chosen.reportId, itemIds: [byName(report, 'piano.txt').id], dir: state, now: NOW });
  assert.match(moved.batch, BATCH_PATTERN);
  assert.ok(moved.batch.includes('_'));
});

void test('look --counts shows only counts: no name, reason, evidence or question of the person\'s files (277 K-3)', async (t) => {
  const { docs, home, state } = await fixture(t);
  const model = fakeModel();
  const report = await lookOver({ roots: [docs], client: { ...model.client, tag: 'fake' }, dir: state, now: NOW, platform: 'linux' });
  const secret = report.items.flatMap((item) => [item.name, item.rel, item.reason, item.evidence, item.question]).filter((text) => typeof text === 'string' && text.length > 1);
  assert.ok(secret.length >= report.items.length * 2, 'the sample has names and reasons to hide');
  const assertCountsOnly = (text, exact) => {
    for (const word of [...secret, 'tennis', 'thesis', 'Zoom', '決め手', '問い:']) assert.ok(!text.includes(word), `counts must not show "${word}"`);
    assert.match(text, /判定の番号: [a-p]{24}（7 件。/);
    for (const row of report.summary) assert.match(text, new RegExp(`${row.label}: ${exact ? row.count : '\\d+'}`), row.label);
    assert.match(text, /まとまり（中を見ない物）: \d+/);
    assert.match(text, /雲の上だけにある物: \d+/);
  };
  const text = countsText(report, 1.234);
  assertCountsOnly(text, true);
  assert.match(text, /かかった時間: 1\.2 秒/);
  // The command itself prints the same lines and nothing else on stdout.
  const out = await new Promise((resolve, reject) => {
    execFile(process.execPath, ['toolkits/noah-letting-go/letting-go.mjs', 'look', docs, '--model', 'none', '--counts'], { env: { ...process.env, NOAH_LETTING_GO_HOME: join(home, '.cli-state') } }, (error, stdout) => (error ? reject(error) : resolve(stdout)));
  });
  assertCountsOnly(out, false);
  assert.match(out, /モデル: なし/);
  assert.match(out, /かかった時間: \d+\.\d 秒/);
});
