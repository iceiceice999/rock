/**
 * W-noah-letting-go-9 (R-02・R-09): the words of a photo, a screenshot and a
 * PDF without words. The text recognition of macOS is faked here: a test gives
 * the reply of the program, or runs the script with a made-up PDF.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import vm from 'node:vm';
import * as record from '../toolkits/noah-letting-go/record.mjs';
import { cacheKey, lookOver } from '../toolkits/noah-letting-go/judge.mjs';
import { OCR_LIMITS, clearOldWork, readExcerpt } from '../toolkits/noah-letting-go/extract.mjs';
import { moveToCandidates } from '../toolkits/noah-letting-go/move.mjs';
import { NOW, age, byName, zip } from './noah-letting-go-fixtures.mjs';

const NOTICE = '集まりの説明会のご案内 2019年4月5日 メンバー募集';
const LET_GO = { what: '入らなかった集まりの案内', evidence: 'メンバー募集', q1: 'no', q2: 'not-taken', q3: 'no', q4: 'yes', q5: 'no', q6: 'yes', q8: 'discard', question: '' };
const PICTURE = async () => ({ jpegBase64: 'AAAA', bytes: 3, mime: 'image/jpeg' });
const verdict = (report, name) => record.verdictOf(byName(report, name)).verdict;

/** A model that wants to let everything go. */
function reckless(extra = {}) {
  const seen = [];
  const ask = async (messages) => (seen.push(messages.find((message) => message.role === 'user').content), JSON.stringify(LET_GO));
  return { seen, client: { spec: 'fake:reckless', tag: 'reckless', local: true, ...extra, ask } };
}

async function folder(t, files) {
  const home = await mkdtemp(join(tmpdir(), 'noah-letting-go-ocr-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const docs = join(home, 'Documents');
  await mkdir(docs);
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(docs, name), content);
    await age(join(docs, name));
  }
  return { docs, state: join(home, '.state') };
}

/** A Mac whose PDFs have no words of their own, and whose recognizer reads `seen(path)`. */
function mac(seen, { layer = '' } = {}) {
  const calls = [];
  const exec = async (file, args, options) => {
    const script = args[3];
    calls.push({ file, script, args: args.slice(4), options });
    return { stdout: script.includes('VNRecognizeTextRequest') ? seen(args[4]) : layer };
  };
  return { calls, exec };
}

const look = ({ docs, state }, client, exec, deps = {}) =>
  lookOver({ roots: [docs], client, profile: {}, dir: state, now: NOW, platform: 'linux', deps: { readExcerpt: (path, name, options) => readExcerpt(path, name, { ...options, platform: 'darwin', exec }), ...deps } });

const attachedPhoto = (bytes) => [
  'Subject: hello\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="b1"\r\n',
  '--b1\r\nContent-Type: text/plain\r\n\r\nhello',
  `--b1\r\nContent-Type: image/jpeg\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="photo.jpg"\r\n\r\n${Buffer.from(bytes).toString('base64')}`,
  '--b1--\r\n',
].join('\r\n');

void test('(i) a photo, a screenshot and a scanned PDF with words are candidates; with almost no words they are unread, never a candidate', async (t) => {
  const place = await folder(t, { 'photo.jpg': 'a', 'screen.png': 'ab', 'scan.pdf': '%PDF', 'view.jpg': 'abcd', 'icon.png': 'abcde', 'blank.pdf': '%PDF-1' });
  const words = { 'photo.jpg': NOTICE, 'screen.png': NOTICE, 'scan.pdf': NOTICE, 'view.jpg': '', 'icon.png': 'SALE 50%', 'blank.pdf': '3' };
  for (const vision of [false, true]) {
    const { client, seen } = reckless({ vision, tag: `reckless-${vision}` });
    const report = await look(place, client, mac((path) => words[path.split('/').pop()]).exec, { pageImage: PICTURE });
    for (const name of ['photo.jpg', 'screen.png', 'scan.pdf']) assert.equal(verdict(report, name), 'candidate', `${name} ${vision}`);
    for (const name of ['view.jpg', 'icon.png', 'blank.pdf']) {
      assert.equal(verdict(report, name), 'unread', `${name} ${vision}`);
      assert.equal(byName(report, name).read.readable, false);
      assert.ok(byName(report, name).reason.length > 0);
    }
    assert.equal(seen.length, 3, 'what was not read is not shown to the model');
  }
});

void test('受入: the notice as a scanned PDF, a photo, a PowerPoint file and a saved mail attachment is a candidate four times, with a reason', async (t) => {
  const slides = zip({ '[Content_Types].xml': '<Types/>', 'ppt/slides/slide1.xml': `<a:t>${NOTICE}</a:t>` });
  const place = await folder(t, { 'notice.pdf': '%PDF', 'notice.jpg': 'photo', 'notice.pptx': slides, 'notice.eml': attachedPhoto('jpeg') });
  const report = await look(place, reckless().client, mac(() => NOTICE).exec);
  assert.equal(report.items.length, 4);
  for (const item of report.items) {
    assert.equal(record.verdictOf(item).verdict, 'candidate', item.name);
    assert.match(item.reason, /入らなかった集まりの案内/, item.name);
  }
});

void test('the edge is 20 letters, and spaces are not letters', async (t) => {
  assert.equal(OCR_LIMITS.minLetters, 20);
  const { docs } = await folder(t, { 'a.jpg': 'a', 'a.pdf': '%PDF' });
  for (const name of ['a.jpg', 'a.pdf']) {
    const read = async (text) => (await readExcerpt(join(docs, name), name, { platform: 'darwin', exec: mac(() => text).exec })).readable;
    assert.equal(await read('あ'.repeat(19)), false, name);
    assert.equal(await read('あ '.repeat(19)), false, name);
    assert.equal(await read('あ '.repeat(20)), true, name);
  }
});

void test('few words still protect: a photo of an identity card is kept, not only unread', async (t) => {
  const place = await folder(t, { 'card.jpg': 'a', 'card.pdf': '%PDF', 'card.eml': attachedPhoto('jpeg') });
  const report = await look(place, reckless().client, mac(() => '運転免許証 氏名').exec);
  for (const item of report.items) assert.equal(item.basis, 'protect-words', item.name);
});

void test('a PDF with its own words is not sent to the recognizer; elsewhere than on a Mac a scan is unread', async (t) => {
  const { docs } = await folder(t, { 'a.pdf': '%PDF' });
  const fake = mac(() => 'never', { layer: NOTICE });
  const read = await readExcerpt(join(docs, 'a.pdf'), 'a.pdf', { platform: 'darwin', exec: fake.exec });
  assert.deepEqual([read.readable, read.method, fake.calls.length], [true, 'pdfkit', 1]);
  const linux = await readExcerpt(join(docs, 'a.pdf'), 'a.pdf', { platform: 'linux', exec: async () => ({ stdout: '\f' }) });
  assert.deepEqual([linux.readable, linux.method], [false, 'no-ocr-here']);
});

/** Runs a script of the agent the way osascript does, with a made-up PDF of `pageCount` pages. */
function runScript(script, args, { pageCount, seen }) {
  const lines = (page) => ({ count: 1, objectAtIndex: () => ({ topCandidates: () => ({ count: 1, objectAtIndex: () => ({ string: `page ${page}` }) }) }) });
  const $ = Object.assign((value) => value, {
    NSURL: { fileURLWithPath: (path) => path },
    NSMakeSize: () => ({}),
    PDFDocument: { alloc: { initWithURL: () => ({ isNil: () => false, isLocked: false, pageCount, pageAtIndex: (i) => ({ thumbnailOfSizeForBox: () => ({ TIFFRepresentation: i + 1 }) }) }) } },
    VNRecognizeTextRequest: { alloc: { get init() { return { setRecognitionLevel() {}, setUsesLanguageCorrection() {}, setRecognitionLanguages() {} }; } } },
    VNImageRequestHandler: { alloc: { initWithDataOptions: (page) => ({ performRequestsError: ([request]) => { seen.push(page); request.results = lines(page); return true; } }) } },
  });
  return vm.runInNewContext(`${script}\nrun(args)`, { $, ObjC: { import() {}, unwrap: (value) => value }, args });
}

void test('a PDF without words: 20 pages at most are recognized', async (t) => {
  assert.equal(OCR_LIMITS.maxPages, 20);
  const { docs } = await folder(t, { 'long.pdf': '%PDF', 'short.pdf': '%PDF' });
  for (const [name, pageCount, expected] of [['long.pdf', 25, 20], ['short.pdf', 4, 4]]) {
    const seen = [];
    const exec = async (file, args) => ({ stdout: args[3].includes('VNRecognizeTextRequest') ? runScript(args[3], args.slice(4), { pageCount, seen }) : '' });
    const read = await readExcerpt(join(docs, name), name, { platform: 'darwin', exec });
    assert.equal(seen.length, expected, name);
    assert.ok(read.text.endsWith(`page ${expected}`), name);
  }
});

void test('nothing is sent: only osascript of this Mac runs, and its scripts open a file and no address', async (t) => {
  const { docs } = await folder(t, { 'a.jpg': 'a', 'a.pdf': '%PDF' });
  const fake = mac(() => NOTICE);
  for (const name of ['a.jpg', 'a.pdf']) await readExcerpt(join(docs, name), name, { platform: 'darwin', exec: fake.exec });
  assert.equal(fake.calls.length, 3);
  for (const call of fake.calls) {
    assert.equal(call.file, '/usr/bin/osascript');
    assert.doesNotMatch(call.script, /https?:|URLWithString|URLSession|doShellScript|Application\(/);
    assert.ok(call.options.timeout > 0 && call.options.timeout <= OCR_LIMITS.timeoutMs, 'every program has a time limit');
  }
});

void test('too slow: the program is killed at the limit, none is left, and the file is unread', async (t) => {
  assert.equal(OCR_LIMITS.timeoutMs, 30_000);
  const place = await folder(t, { 'slow.jpg': 'a', 'slow.pdf': '%PDF', 'slow.eml': attachedPhoto('jpeg') });
  const children = [];
  // A real program that never ends and does not listen to a polite stop.
  const exec = (file, args, options) => {
    if (!args[3].includes('VNRecognizeTextRequest')) return Promise.resolve({ stdout: '' });
    const running = promisify(execFile)(process.execPath, ['-e', "process.on('SIGTERM', () => {}); console.log('契約書'); setInterval(() => {}, 1000)"], options);
    children.push(running.child);
    return running;
  };
  const { client, seen } = reckless({ vision: true });
  const started = Date.now();
  const report = await look(place, client, exec, {
    pageImage: PICTURE,
    readExcerpt: (path, name, options) => readExcerpt(path, name, { ...options, platform: 'darwin', exec, timeoutMs: 400 }),
  });
  assert.ok(Date.now() - started < 10_000);
  assert.equal(children.length, 3);
  for (const child of children) {
    assert.equal(child.signalCode, 'SIGKILL');
    assert.throws(() => process.kill(child.pid, 0), { code: 'ESRCH' });
  }
  for (const item of report.items) assert.equal(record.verdictOf(item).verdict, 'unread', item.name);
  assert.equal(byName(report, 'slow.jpg').read.method, 'too-slow');
  assert.deepEqual(seen, []);
  assert.deepEqual(await readdir(join(place.state, 'tmp')), [], 'the copy of the attached photo is gone');
});

void test('one file has one limit: the time is shared by the steps, and no program starts after it', async (t) => {
  const { docs } = await folder(t, { 'a.pdf': '%PDF' });
  const fake = mac(() => NOTICE);
  const exec = async (...args) => {
    const reply = await fake.exec(...args);
    await new Promise((done) => setTimeout(done, 60));
    return reply;
  };
  const read = await readExcerpt(join(docs, 'a.pdf'), 'a.pdf', { platform: 'darwin', exec, timeoutMs: 40 });
  assert.deepEqual([read.readable, read.method, fake.calls.length], [false, 'too-slow', 1]);
});

/** Everything the agent wrote, as one text. */
async function written(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  const files = entries.filter((entry) => entry.isFile());
  return { names: files.map((entry) => entry.name), text: (await Promise.all(files.map((entry) => readFile(join(entry.parentPath, entry.name), 'utf8')))).join('\n') };
}

void test('the words that were read are not kept: not in the report, the remembered answers, the moves, the tmp folder or the log', async (t) => {
  const secret = 'ここは誰にも残さない長い本文です';
  const place = await folder(t, { 'photo.jpg': 'a', 'scan.pdf': '%PDF', 'mail.eml': attachedPhoto('jpeg'), 'few.png': 'abc' });
  const logged = [];
  for (const name of ['log', 'info', 'warn', 'error']) t.mock.method(console, name, (...args) => logged.push(args.join(' ')));
  const { client, seen } = reckless();
  const report = await look(place, client, mac((path) => (path.endsWith('few.png') ? '残さない短い字' : `${NOTICE} ${secret}`)).exec);
  assert.equal(seen.filter((text) => text.includes(secret)).length, 3, 'the model did see the words');
  await moveToCandidates({ reportId: report.reportId, itemIds: report.items.map((item) => item.id), dir: place.state, now: NOW });
  const state = await written(place.state);
  assert.ok(state.names.length >= 4, 'a report, three answers');
  assert.ok(state.text.includes('メンバー募集'), 'the short quote stays');
  const moved = await readFile(join(place.docs, record.CANDIDATE_DIR, (await readdir(join(place.docs, record.CANDIDATE_DIR))).find((name) => /^\d/.test(name)), 'moves.json'), 'utf8');
  for (const text of [state.text, moved, JSON.stringify(report), logged.join('\n')]) for (const word of [secret, '残さない短い字', NOTICE]) assert.ok(!text.includes(word), word);
  assert.deepEqual(await readdir(join(place.state, 'tmp')), []);
});

void test('an answer remembered from a picture alone does not make a photo without words a candidate', async (t) => {
  const place = await folder(t, { 'view.jpg': 'a' });
  const { client } = reckless({ vision: true });
  const first = await look(place, client, mac(() => NOTICE).exec, { pageImage: PICTURE });
  assert.equal(verdict(first, 'view.jpg'), 'candidate');
  const { path, size, mtimeMs } = byName(first, 'view.jpg');
  assert.ok(await readFile(join(place.state, 'cache', `${cacheKey({ path, size, mtimeMs }, { tag: 'reckless', profile: {} })}.json`), 'utf8'));
  const second = await look(place, client, mac(() => '海').exec, { pageImage: PICTURE });
  assert.equal(second.remembered, 0);
  assert.equal(verdict(second, 'view.jpg'), 'unread');
});

void test('a run that was killed: the next look removes its old work folder, and nothing else', async (t) => {
  const place = await folder(t, { 'a.txt': NOTICE });
  const tmpDir = join(place.state, 'tmp');
  const [old, fresh] = ['0f8fad5b-d9cb-469f-a165-70867728950e', '7c9e6679-7425-40de-944b-e07fc1f90ae7'];
  for (const name of [old, fresh, 'my-folder']) {
    await mkdir(join(tmpDir, name), { recursive: true });
    await writeFile(join(tmpDir, name, 'part.pdf'), 'copy');
  }
  await writeFile(join(tmpDir, 'note.txt'), 'x');
  const before = new Date(Date.now() - 2 * 60 * 60_000);
  for (const name of [old, 'my-folder', 'note.txt']) await utimes(join(tmpDir, name), before, before);
  await look(place, null, mac(() => '').exec);
  assert.deepEqual(new Set(await readdir(tmpDir)), new Set([fresh, 'my-folder', 'note.txt']));
  assert.deepEqual(await readdir(place.docs), ['a.txt']);
  await clearOldWork(join(place.state, 'not-there'));
});
