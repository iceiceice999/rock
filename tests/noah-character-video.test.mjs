// Agent のキャラクターの動画（task 150）: モデルの表と選び方・できた動画の確かめ方・記録・作る道具・Mac に入れる道具・本人の Mac の入口・画面からの呼び方。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import {
  NOAH_CHARACTER_CLIP_LIMITS, NOAH_CHARACTER_RIFE, NOAH_CHARACTER_VIDEO_MODELS, checkNoahCharacterClip, measureNoahCharacterFrames,
  noahCharacterPinVideo, noahCharacterVideoBytes, noahCharacterVideoProblems, parseNoahCharacterClip, pickNoahCharacterVideoTrial, selectNoahCharacterVideoModel,
} from '../lib/noah-character-video.ts';
import { NOAH_CHARACTER_COLORS, noahAgentCharacter } from '../lib/noah-agent-character.ts';
import { parseNoahPinVideo } from '../lib/noah-pin-video.ts';
import { noahCharacterVideoTable, noahCharacterVideos, withNoahCharacterVideo } from '../lib/noah-character-videos.ts';
import { requestNoahCharacterVideo } from '../lib/noah-character-video-client.ts';
import { cropNoahPinVideo, makeNoahPinVideo } from '../scripts/noah-pin-video.mjs';
import { makeNoahCharacterClip, noahCharacterSeed, readNoahCharacterLibrary, writeNoahCharacterLibrary } from '../scripts/noah-character-video.mjs';
import { downloadNoahCharacterFile, noahCharacterDownloads, noahCharacterSetupProblems, verifyNoahCharacterFile } from '../scripts/noah-character-video-setup.mjs';
import { characterVideoMiddleware, createNoahCharacterVideoJobs, noahCharacterVideoRequest } from '../scripts/noah-character-video-middleware.mjs';

const [model] = NOAH_CHARACTER_VIDEO_MODELS;
const GiB = 1024 ** 3;
const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const mac = { platform: 'darwin', arch: 'arm64', macos: 15, memoryGiB: 24 };

void test('モデルの表は、版とファイルの sha256 を固定している（配布元の 17 ファイル・約 13.4GB）', () => {
  assert.equal(NOAH_CHARACTER_VIDEO_MODELS.length, 1);
  assert.equal(model.id, 'fastmetal-1.3b-qad');
  assert.match(model.revision, /^[a-f0-9]{40}$/u);
  assert.match(model.runtime.commit, /^[a-f0-9]{40}$/u);
  assert.equal(model.files.length, 17);
  assert.equal(noahCharacterVideoBytes(model), 13_399_965_056);
  assert.equal(new Set(model.files.map((item) => item.path)).size, 17);
  for (const item of [...model.files, ...NOAH_CHARACTER_RIFE.files]) {
    assert.match(item.sha256, /^[a-f0-9]{64}$/u);
    assert.ok(Number.isInteger(item.bytes) && item.bytes > 0);
    assert.ok(!item.path.startsWith('/') && !item.path.split('/').includes('..'));
  }
  assert.ok(model.files.every((item) => !item.path.endsWith('.pth') && !item.path.endsWith('.bin') && !item.path.endsWith('.pkl')), '重みは safetensors だけ');
  assert.equal(model.license, 'apache-2.0');
  assert.deepEqual(model.requires, { platform: 'darwin', arch: 'arm64', macos: 14, memoryGiB: 16 });
});

void test('選び方: 入る Mac では、絵がいい作り方から、予算に収まる物を選ぶ。入らない端末には理由を返す', () => {
  const fresh = selectNoahCharacterVideoModel({ machine: mac });
  assert.equal(fresh.model?.id, model.id);
  assert.equal(fresh.mode, 'standard');
  assert.equal(fresh.seconds, 156.2);
  assert.equal(fresh.install, true);
  assert.match(fresh.reason, /まだ入っていない/u);
  const installed = selectNoahCharacterVideoModel({ machine: mac, installed: [model.id] });
  assert.equal(installed.install, false);
  assert.equal(selectNoahCharacterVideoModel({ machine: mac, budgetSeconds: 100 }).mode, 'fast');
  // その Mac で測った値が、配布元の計測より先。
  const measured = selectNoahCharacterVideoModel({ machine: mac, budgetSeconds: 100, measured: { [`${model.id}:standard`]: 90 } });
  assert.equal(measured.mode, 'standard');
  assert.equal(measured.measured, true);
  assert.match(measured.reason, /実測/u);
  assert.equal(selectNoahCharacterVideoModel({ machine: mac, budgetSeconds: 30 }).model, null);
  assert.equal(selectNoahCharacterVideoModel({ machine: mac, budgetSeconds: 30, allowDraft: true, measured: { [`${model.id}:draft`]: 25 } }).mode, 'draft');
  const linux = selectNoahCharacterVideoModel({ machine: { platform: 'linux', arch: 'x64', memoryGiB: 64 } });
  assert.equal(linux.model, null);
  assert.ok(linux.problems.some((text) => text.includes('Apple Silicon')));
  assert.ok(noahCharacterVideoProblems(model, { ...mac, memoryGiB: 8 }).some((text) => text.includes('16GB')));
  assert.ok(noahCharacterVideoProblems(model, { ...mac, macos: 13 }).some((text) => text.includes('macOS 14')));
  assert.deepEqual(noahCharacterVideoProblems(model, mac), []);
});

void test('試し作りの結果からは、全部の条件に合った物の中で速い物を選ぶ（同じなら小さい物）', () => {
  const rows = [
    { model: 'a', mode: 'standard', passed: 2, total: 3, seconds: 10, bytes: 1 },
    { model: 'b', mode: 'standard', passed: 3, total: 3, seconds: 90, bytes: 5 },
    { model: 'c', mode: 'fast', passed: 3, total: 3, seconds: 60, bytes: 9 },
    { model: 'd', mode: 'fast', passed: 3, total: 3, seconds: 60, bytes: 2 },
  ];
  assert.equal(pickNoahCharacterVideoTrial(rows).model, 'd');
  assert.equal(pickNoahCharacterVideoTrial(rows.slice(0, 1)), null);
  assert.equal(pickNoahCharacterVideoTrial([{ ...rows[1], total: 0, passed: 0 }]), null);
});

/** 塗りつぶしのコマ（RGB）に、四角を 1 つ描く。 */
function frame(width, height, [r, g, b], box) {
  const bytes = new Uint8Array(width * height * 3);
  for (let at = 0; at < width * height; at++) bytes.set([r, g, b], at * 3);
  if (box) for (let y = box.y; y < box.y + box.size; y++) for (let x = box.x; x < box.x + box.size; x++) bytes.set(box.color, (y * width + x) * 3);
  return bytes;
}
const hex = (value) => [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));

void test('できた動画の確かめ方: 暗い・止まった・分野と違う色・白とグレーの分野で色が多すぎる物を落とす', () => {
  const W = 32, H = 18;
  const moving = (ground, box) => [0, 1, 2, 3].map((at) => frame(W, H, ground, { x: 2 + at * 5, y: 4, size: 8, color: box }));
  const money = noahAgentCharacter({ id: 'a', name: 'x', topic: 'money' });
  const yellow = measureNoahCharacterFrames(moving(hex(NOAH_CHARACTER_COLORS.money.hex), [30, 30, 30]), W, H);
  assert.ok(yellow.hues.yellow > 0.9 && yellow.motion > NOAH_CHARACTER_CLIP_LIMITS.motionMin, JSON.stringify(yellow));
  assert.deepEqual(checkNoahCharacterClip(yellow, money), []);
  assert.deepEqual(checkNoahCharacterClip(yellow, noahAgentCharacter({ id: 'a', name: 'x', topic: 'dev' })), ['wrong_color']);
  const dark = measureNoahCharacterFrames(moving([5, 5, 5], [20, 20, 20]), W, H);
  assert.deepEqual(checkNoahCharacterClip(dark, money), ['too_dark', 'no_color']);
  const still = measureNoahCharacterFrames([0, 1, 2].map(() => frame(W, H, hex(NOAH_CHARACTER_COLORS.money.hex))), W, H);
  assert.equal(still.motion, 0);
  assert.deepEqual(checkNoahCharacterClip(still, money), ['still']);
  const words = noahAgentCharacter({ id: 'w', name: 'x', topic: 'words' });
  const gray = measureNoahCharacterFrames(moving([210, 210, 210], [250, 250, 250]), W, H);
  assert.deepEqual(checkNoahCharacterClip(gray, words), []);
  assert.deepEqual(checkNoahCharacterClip(yellow, words), ['too_colorful']);
  assert.throws(() => measureNoahCharacterFrames([new Uint8Array(5)], W, H));
  // 8 色はどれも、自分の色にいちばん近いと測られる（色の向きが離れている）。
  for (const color of Object.values(NOAH_CHARACTER_COLORS).filter((item) => !['white', 'gray'].includes(item.id))) {
    assert.ok(measureNoahCharacterFrames([frame(W, H, hex(color.hex))], W, H).hues[color.id] === 1, color.id);
  }
});

const clipRecord = (patch = {}) => ({
  schema: 'noah-character-clip/1', agentId: 'project-abc', signature: noahAgentCharacter({ id: 'project-abc', name: 'x', topic: 'money' }).signature,
  styleVersion: 1, promptSha256: 'a'.repeat(64), model: model.id, revision: model.revision, mode: 'standard', decoder: 'wan-vae', seed: 12, attempt: 0,
  file: 'b'.repeat(32), width: 576, height: 324, seconds: 6, bytes: { mp4: 300_000, gif: 400_000, jpg: 10_000 },
  stats: { brightness: 180, motion: 2, colorful: 0.5, hues: { yellow: 0.9, orange: 0.1 } }, generationSeconds: 150.5, madeAt: '2026-12-04T05:00:00.000Z', ...patch,
});

void test('1 本の記録は形を確かめ、カードの動画（16:9・6 秒・GIF つき）に直せる', () => {
  const { clip } = parseNoahCharacterClip(clipRecord());
  assert.ok(clip);
  const video = noahCharacterPinVideo(clip);
  assert.deepEqual(parseNoahPinVideo(video), { video, error: null });
  assert.equal(video.source, 'noah-character');
  assert.equal(video.gif, `/noah/characters/${'b'.repeat(32)}.gif`);
  assert.equal(video.sourceUrl, model.page);
  for (const [patch, error] of [[{ extra: 1 }, 'unknown_key:extra'], [{ model: 'other' }, 'model'], [{ revision: 'f'.repeat(40) }, 'model'], [{ mode: 'turbo' }, 'mode'],
    [{ decoder: 'gpu' }, 'decoder'], [{ file: 'x' }, 'file'], [{ width: 480 }, 'size'], [{ seconds: 9 }, 'size'], [{ signature: 'money' }, 'signature'],
    [{ agentId: 'bad id' }, 'agentId'], [{ bytes: { mp4: 1, gif: 1 } }, 'bytes'], [{ stats: { brightness: 300, motion: 1, colorful: 0, hues: {} } }, 'stats'], [{ madeAt: 'x' }, 'madeAt']]) {
    assert.equal(parseNoahCharacterClip(clipRecord(patch)).error, error, JSON.stringify(patch));
  }
});

void test('一覧から、作者の表紙もほかの動画も無いカードにだけ、キャラクターの動画を付ける', () => {
  const table = noahCharacterVideoTable({ schema: 'noah-character-library/1', clips: { 'project-abc': clipRecord(), 'project-mismatch': clipRecord(), 'project-bad': { schema: 'x' } } });
  assert.deepEqual([...table.keys()], ['project-abc']);
  const card = { id: 'family-1', feedbackId: 'project-abc' };
  assert.equal(withNoahCharacterVideo(card, table).pinVideo?.source, 'noah-character');
  const assigned = { ...card, pinVideo: { url: '/x.mp4' } };
  assert.equal(withNoahCharacterVideo(assigned, table), assigned);
  const authored = { ...card, marketplace: { cover: { url: '/author.png' } } };
  assert.equal(withNoahCharacterVideo(authored, table), authored);
  assert.equal(noahCharacterVideoTable(null).size, 0);
  // リポジトリの一覧: 全部の記録が通り、ファイルがあり、合計 40MB まで（リポジトリを重くしない）。
  const library = readNoahCharacterLibrary();
  let total = 0;
  for (const [id, record] of Object.entries(library.clips)) {
    assert.equal(parseNoahCharacterClip(record).error, null, id);
    for (const kind of ['mp4', 'gif', 'jpg']) {
      const path = new URL(`../public/noah/characters/${record.file}.${kind}`, import.meta.url);
      assert.ok(existsSync(path), `${id} ${kind}`);
      total += statSync(path).size;
    }
  }
  assert.equal(noahCharacterVideos.size, Object.keys(library.clips).length);
  assert.ok(total <= 40 * 1024 * 1024, String(total));
});

void test('16:9 の切り出しは、少し縦長の生成動画（832×480）の上下を切る。3:4 は今までどおり', () => {
  assert.deepEqual(cropNoahPinVideo(832, 480, 0.5, '16:9'), { w: 832, h: 468, x: 0, y: 6 });
  assert.deepEqual(cropNoahPinVideo(1920, 1080, 0.5, '16:9'), { w: 1920, h: 1080, x: 0, y: 0 });
  assert.deepEqual(cropNoahPinVideo(1920, 1080), { w: 810, h: 1080, x: 554, y: 0 });
  assert.throws(() => cropNoahPinVideo(100, 100, 0.5, '1:1'), { code: 'bad_ratio' });
});

void test('seed は Agent の id から決まり、作り直すと変わる', () => {
  assert.equal(noahCharacterSeed('project-abc'), noahCharacterSeed('project-abc'));
  assert.notEqual(noahCharacterSeed('project-abc'), noahCharacterSeed('project-abd'));
  assert.notEqual(noahCharacterSeed('project-abc', 1), noahCharacterSeed('project-abc'));
  assert.ok(noahCharacterSeed('x', 1000) < 2 ** 31);
});

/** 動画モデルの代わり: 832×480・16 コマ/秒・81 コマ（約 5.06 秒）の、分野の色の地に四角が動く動画を ffmpeg で作る。 */
function fakeGenerator(colors) {
  const calls = [];
  const generate = async ({ prompt, seed, output, metrics }) => {
    const ground = colors[Math.min(calls.length, colors.length - 1)];
    calls.push({ prompt, seed });
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x${ground}:s=832x480:r=16:d=5.0625`,
      '-f', 'lavfi', '-i', 'color=c=0x202020:s=140x140:r=16:d=5.0625', '-filter_complex', "[0][1]overlay=x='mod(t*160,690)':y=170",
      '-frames:v', '81', '-pix_fmt', 'yuv420p', output]);
    writeFileSync(metrics, JSON.stringify({ total_s: 42.5 }));
  };
  return { generate, calls };
}

void test('作る道具: 生成 → 6 秒・16:9 のループと GIF と最初の絵 → 測る → 合わなければ seed を変えて作り直す', { skip: !hasFfmpeg }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'noah-character-'));
  try {
    const agent = { id: 'project-abc', name: '確定申告の下書き', summary: '税と会計' };
    // 1 回目は暗い動画（落ちる）、2 回目は黄色（通る）。
    const fake = fakeGenerator(['050505', 'F6C400']);
    const { clip, prompt, tried } = await makeNoahCharacterClip({ agent, outDir: dir, generate: fake.generate });
    assert.equal(fake.calls.length, 2);
    assert.notEqual(fake.calls[0].seed, fake.calls[1].seed);
    assert.equal(fake.calls[0].prompt, prompt);
    assert.ok(!prompt.includes('確定申告') && prompt.includes('bright yellow'));
    assert.deepEqual(tried[0].failures, ['too_dark', 'no_color']);
    assert.equal(clip.attempt, 1);
    assert.equal(clip.generationSeconds, 42.5);
    assert.equal(clip.promptSha256, createHash('sha256').update(prompt).digest('hex'));
    assert.deepEqual([clip.width, clip.height], [576, 324]);
    assert.ok(Math.abs(clip.seconds - 6) < 0.1, String(clip.seconds));
    assert.deepEqual(readdirSync(dir).sort(), ['gif', 'jpg', 'mp4'].map((kind) => `${clip.file}.${kind}`).sort());
    const gif = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'json', join(dir, `${clip.file}.gif`)], { encoding: 'utf8' })).streams[0];
    assert.deepEqual([gif.width, gif.height], [320, 180]);
    assert.equal(parseNoahPinVideo(noahCharacterPinVideo(clip)).error, null);
    // 一覧に書いて、読み戻せる。
    const file = join(dir, 'library.json');
    writeNoahCharacterLibrary({ schema: 'noah-character-library/1', clips: { [agent.id]: clip } }, file);
    assert.equal(noahCharacterVideoTable(readNoahCharacterLibrary(file)).size, 1);
    // 3 回とも合わなければ止まり、何も置かない。
    const empty = mkdtempSync(join(tmpdir(), 'noah-character-'));
    await assert.rejects(makeNoahCharacterClip({ agent, outDir: empty, generate: fakeGenerator(['1E63D6']).generate }), { code: 'checks_failed' });
    assert.deepEqual(readdirSync(empty), []);
    rmSync(empty, { recursive: true, force: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

void test('16:9 の変換は、短い動画をゆっくりにして 6 秒とつなぎを作る（今までの 3:4 の結果は変えない）', { skip: !hasFfmpeg }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'noah-pin-wide-'));
  try {
    const input = join(dir, 'in.mp4');
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=832x480:r=16:d=5.0625', '-pix_fmt', 'yuv420p', input]);
    assert.throws(() => makeNoahPinVideo({ input, outDir: dir, ratio: '16:9', stretch: 3 }), { code: 'bad_stretch' });
    const short = makeNoahPinVideo({ input, outDir: join(dir, 'a'), ratio: '16:9' });
    assert.ok(short.seconds < 5.1, '倍率 1 なら 5 秒・つなぎ無し');
    const slow = makeNoahPinVideo({ input, outDir: join(dir, 'b'), ratio: '16:9', stretch: 1.284, seconds: 6 });
    assert.deepEqual([slow.width, slow.height], [576, 324]);
    assert.ok(Math.abs(slow.seconds - 6) < 0.1, String(slow.seconds));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

void test('Mac に入れる道具: 入らない Mac を止め、版を固定した URL だけを取り、続きから取り、sha256 が違えば退ける', async () => {
  const ok = { platform: 'darwin', arch: 'arm64', macos: 15, memoryBytes: 24 * GiB, freeBytes: 100 * GiB };
  assert.deepEqual(noahCharacterSetupProblems(ok), []);
  assert.ok(noahCharacterSetupProblems({ ...ok, freeBytes: 5 * GiB }).some((text) => text.includes('空き容量')));
  assert.ok(noahCharacterSetupProblems({ ...ok, memoryBytes: 8 * GiB }).some((text) => text.includes('16GB')));
  assert.ok(noahCharacterSetupProblems({ ...ok, platform: 'linux', arch: 'x64', macos: null }).length);
  const home = mkdtempSync(join(tmpdir(), 'noah-setup-'));
  try {
    const plan = noahCharacterDownloads(home);
    assert.equal(plan.length, 19);
    for (const item of plan) {
      assert.ok(item.path.startsWith(home));
      assert.match(item.url, /^https:\/\/huggingface\.co\/[\w.-]+\/[\w.-]+\/resolve\/[a-f0-9]{40}\//u);
    }
    const content = Buffer.from('noah character weights');
    const item = { url: 'https://huggingface.co/x/y/resolve/' + 'a'.repeat(40) + '/w.safetensors', path: join(home, 'm', 'w.safetensors'),
      bytes: content.length, sha256: createHash('sha256').update(content).digest('hex') };
    const requests = [];
    const fetcher = async (url, options) => {
      requests.push(options.headers.Range ?? null);
      const from = options.headers.Range ? Number(/bytes=(\d+)-/u.exec(options.headers.Range)[1]) : 0;
      return new Response(Readable.toWeb(Readable.from([content.subarray(from)])), { status: from ? 206 : 200 });
    };
    // 途中まで取った .part があれば、続きから取る。
    mkdirSync(join(home, 'm'), { recursive: true });
    writeFileSync(`${item.path}.part`, content.subarray(0, 5));
    assert.equal(await downloadNoahCharacterFile(item, { fetcher }), 'downloaded');
    assert.deepEqual(requests, ['bytes=5-']);
    assert.equal(await verifyNoahCharacterFile(item.path, item), true);
    assert.equal(await downloadNoahCharacterFile(item, { fetcher }), 'kept');
    const wrong = { ...item, path: join(home, 'm', 'bad.safetensors'), sha256: 'f'.repeat(64) };
    await assert.rejects(downloadNoahCharacterFile(wrong, { fetcher }), { code: 'hash_mismatch' });
    assert.ok(existsSync(`${wrong.path}.bad`) && !existsSync(wrong.path));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

const scope = 'owner-v1:' + 'a'.repeat(64);
function call(handler, { method = 'GET', path = '/__noah/character-video', headers = {}, body } = {}) {
  const request = Readable.from(body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]);
  Object.assign(request, { url: path, method, socket: { remoteAddress: '127.0.0.1' },
    headers: { host: '127.0.0.1:3999', origin: 'http://127.0.0.1:3999', 'content-type': 'application/json', 'x-rock-owner-scope': scope, ...headers } });
  return new Promise((resolve) => {
    let status, type;
    handler(request, { writeHead: (code, head) => { status = code; type = head['Content-Type']; },
      end: (data) => resolve({ status, type, data: type === 'application/json' ? JSON.parse(data) : data }) }, () => resolve({ status: 'next' }));
  });
}

void test('本人の Mac の入口: この Mac の本人だけが作り始められ、できた mp4 を受け取れる', async () => {
  const home = mkdtempSync(join(tmpdir(), 'noah-character-jobs-'));
  try {
    let ready = null;
    const made = [];
    const jobs = createNoahCharacterVideoJobs({ home, readReady: () => ready, generator: () => async () => {},
      makeClip: async ({ agent, outDir, variation }) => {
        made.push({ agent, variation });
        mkdirSync(outDir, { recursive: true });
        writeFileSync(join(outDir, `${'c'.repeat(32)}.mp4`), 'mp4-bytes');
        return { clip: { file: 'c'.repeat(32) } };
      } });
    const owner = { ownerScope: scope, localHostOwner: true };
    const handler = characterVideoMiddleware({ port: 3999, getOwner: async () => owner, jobs });
    assert.equal((await call(handler, { path: '/__noah/other' })).status, 'next');
    assert.deepEqual((await call(handler)).data, { ownerScope: scope, ready: false, model: null });
    assert.equal((await call(handler, { method: 'POST', body: { name: 'x' } })).status, 409, 'モデルが入っていない');
    ready = { model: model.id };
    assert.equal((await call(handler)).data.ready, true);
    assert.equal((await call(handler, { method: 'POST', body: { name: 'x' }, headers: { origin: 'https://evil.example' } })).status, 403);
    assert.equal((await call(handler, { method: 'POST', body: { name: 'x' }, headers: { host: 'evil.example:3999' } })).status, 403);
    assert.equal((await call(handler, { method: 'POST', body: { name: 'x' }, headers: { 'x-rock-owner-scope': 'owner-v1:' + 'b'.repeat(64) } })).status, 409);
    assert.equal((await call(handler, { method: 'POST', body: 'x', headers: { 'content-type': 'text/plain' } })).status, 415);
    assert.equal((await call(handler, { method: 'POST', body: { name: 'x', command: 'rm' } })).status, 400);
    assert.equal((await call(handler, { method: 'POST', body: { name: 'x'.repeat(5000) } })).status, 413);
    const started = await call(handler, { method: 'POST', body: { name: '確定申告の下書き', summary: '税', variation: 2 } });
    assert.equal(started.status, 202);
    assert.equal(started.data.job.state, 'running');
    await jobs.settled();
    assert.match(made[0].agent.id, /^draft:[a-f0-9]{16}$/u, 'id の無い下書きは、名前から決まる id');
    assert.equal(made[0].variation, 2);
    const job = await call(handler, { path: `/__noah/character-video/${started.data.job.id}` });
    assert.equal(job.data.job.state, 'done');
    const video = await call(handler, { path: `/__noah/character-video/${started.data.job.id}/video` });
    assert.equal(video.type, 'video/mp4');
    assert.equal(String(video.data), 'mp4-bytes');
    // 別の本人には見えない。この Mac の本人でなければ入れない。
    owner.ownerScope = 'owner-v1:' + 'd'.repeat(64);
    assert.equal((await call(handler, { path: `/__noah/character-video/${started.data.job.id}`, headers: { 'x-rock-owner-scope': owner.ownerScope } })).status, 404);
    owner.localHostOwner = false;
    assert.equal((await call(handler)).status, 403);
    assert.throws(() => noahCharacterVideoRequest({ name: ' ' }), { status: 400 });
    assert.equal(noahCharacterVideoRequest({ id: 'project-abc', name: 'x' }).agent.id, 'project-abc');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

void test('画面からの呼び方: localhost で動画モデルがある時だけ作り、無い時は null（今までの絵の動画になる）', async () => {
  const mp4 = new Blob(['mp4-bytes'], { type: 'video/mp4' });
  const routes = (overrides = {}) => {
    const seen = [];
    let polls = 0;
    const fetcher = async (url, options = {}) => {
      seen.push([options.method ?? 'GET', url, options.headers?.['X-Rock-Owner-Scope'] ?? null]);
      const reply = overrides[url] ?? {
        '/api/noah/catalog/owner': { ownerScope: scope, localHostOwner: true },
        '/__noah/character-video': options.method === 'POST' ? { job: { id: 'j'.repeat(36), state: 'running', error: null } } : { ownerScope: scope, ready: true },
        [`/__noah/character-video/${'j'.repeat(36)}`]: { job: { id: 'j'.repeat(36), state: ++polls > 1 ? 'done' : 'running', error: null } },
      }[url];
      if (url.endsWith('/video')) return new Response(mp4, { status: 200, headers: { 'Content-Type': 'video/mp4' } });
      return reply instanceof Response ? reply : Response.json(reply ?? { error: 'no' }, { status: reply ? 200 : 404 });
    };
    return { fetcher, seen };
  };
  const wait = async () => {};
  assert.equal(await requestNoahCharacterVideo({ name: 'x', hostname: 'avoado.si', fetcher: routes().fetcher, wait }), null);
  assert.equal(await requestNoahCharacterVideo({ name: 'x', hostname: 'localhost', fetcher: routes({ '/api/noah/catalog/owner': { ownerScope: scope, localHostOwner: false } }).fetcher, wait }), null);
  assert.equal(await requestNoahCharacterVideo({ name: 'x', hostname: 'localhost', fetcher: routes({ '/__noah/character-video': new Response('', { status: 404 }) }).fetcher, wait }), null);
  const { fetcher, seen } = routes();
  const blob = await requestNoahCharacterVideo({ id: 'project-abc', name: 'x', summary: 'y', variation: 1, hostname: '127.0.0.1', fetcher, wait });
  assert.equal(blob.type, 'video/mp4');
  assert.deepEqual(seen.find(([method]) => method === 'POST'), ['POST', '/__noah/character-video', scope]);
  const failed = routes({ [`/__noah/character-video/${'j'.repeat(36)}`]: { job: { id: 'j'.repeat(36), state: 'failed', error: '色が合いませんでした。' } } });
  await assert.rejects(requestNoahCharacterVideo({ name: 'x', hostname: 'localhost', fetcher: failed.fetcher, wait }), /色が合いませんでした/u);
  let clock = 0;
  await assert.rejects(requestNoahCharacterVideo({ name: 'x', hostname: 'localhost', fetcher: routes({ [`/__noah/character-video/${'j'.repeat(36)}`]: { job: { id: 'j'.repeat(36), state: 'running', error: null } } }).fetcher,
    wait: async () => { clock += 60_000; }, now: () => clock, timeoutMs: 120_000 }), /時間内/u);
});
