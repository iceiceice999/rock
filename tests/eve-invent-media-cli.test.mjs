import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, readdir, stat, symlink, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const root = new URL('..', import.meta.url);
const cli = new URL('../scripts/eve-invent-media.mjs', import.meta.url);
const now = () => new Date(Date.now() - 2_000).toISOString();
const grant = (reference = 'permit-1') => ({ reference, expires: '2099-01-01T00:00:00.000Z', analyze: true, derive: true, transcribe: true });

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'eve-invent-media-cli-'));
  const inbox = join(dir, 'inbox'), out = join(dir, 'out'), bin = join(dir, 'bin');
  await Promise.all([mkdir(inbox), mkdir(out), mkdir(bin)]);
  const count = join(dir, 'whisper-count');
  await writeFile(count, '0');
  const script = (body) => `#!/usr/bin/env node\n${body}`;
  const ffprobe = join(bin, 'ffprobe');
  const ffmpeg = join(bin, 'ffmpeg');
  const whisper = join(bin, 'whisper-cli');
  await writeFile(ffprobe, script("process.stdout.write(JSON.stringify({format:{duration:'1'}}));"));
  await writeFile(ffmpeg, script("const fs=require('node:fs');fs.writeFileSync(process.argv.at(-1),Buffer.alloc(128));"));
  await writeFile(whisper, script(`const fs=require('node:fs');const c=Number(fs.readFileSync(${JSON.stringify(count)},'utf8'))+1;fs.writeFileSync(${JSON.stringify(count)},String(c));const i=process.argv.indexOf('-of');const p=process.argv[i+1]+'.vtt';fs.writeFileSync(p,'WEBVTT\\n\\n00:00.000 --> 00:02.000\\n<v Host>在庫が毎日变化して、欠品と手入力のミスが大変。\\n');`));
  await Promise.all([chmod(ffprobe, 0o755), chmod(ffmpeg, 0o755), chmod(whisper, 0o755)]);
  const model = join(dir, 'model.bin'); await writeFile(model, 'local model');
  return { dir, inbox, out, bin, count, model, env: { EVE_WHISPER_MODEL: model, EVE_WHISPER_CLI: whisper, EVE_MEDIA_FFMPEG: ffmpeg, EVE_MEDIA_FFPROBE: ffprobe, EVE_MEDIA_COMMAND_TIMEOUT_MS: '2000', EVE_MEDIA_POLL_MS: '50', EVE_MEDIA_WATCH_MS: '120' } };
}

async function mkdir(path) { const { mkdir: make } = await import('node:fs/promises'); await make(path, { recursive: true, mode: 0o700 }); }
async function descriptor(inbox, name, value) { await writeFile(join(inbox, name), JSON.stringify(value, null, 2)); }
function run(f, extra = []) {
  return spawnSync(process.execPath, ['--experimental-strip-types', cli.pathname, f.inbox, f.out, ...extra], { cwd: new URL(root).pathname, env: { ...process.env, ...f.env }, encoding: 'utf8', timeout: 20_000 });
}
async function json(path) { return JSON.parse(await readFile(path, 'utf8')); }

void test('許諾済み音声を一度だけ転写し、出力は所有者専用で、次回はキャッシュを使う', async t => {
  const f = await fixture();
  t.after(async () => { await import('node:fs/promises').then(fs => fs.rm(f.dir, { recursive: true, force: true })); });
  const audio = join(f.inbox, 'episode.wav'); await writeFile(audio, 'audio-1');
  await descriptor(f.inbox, 'episode.media.json', { url: 'https://example.com/episode', speaker: 'Host', grant: grant(), format: 'audio', capturedAt: now(), file: 'episode.wav' });
  await writeFile(join(f.inbox, 'checks.json'), '[]'); await writeFile(join(f.inbox, 'results.json'), '[]');
  const first = run(f); assert.equal(first.status, 0, first.stderr); assert.doesNotMatch(first.stdout, /变化|欠品|手入力/u);
  const packet = await json(join(f.out, 'packet.json')); const ideas = await json(join(f.out, 'ideas.json'));
  assert.equal(packet.sources.length, 1); assert.equal(packet.sources[0].file, 'episode.wav'); assert.match(packet.sources[0].text, /WEBVTT/u); assert.ok(ideas.groups.length >= 1);
  assert.equal(await readFile(f.count, 'utf8'), '1');
  assert.equal((await stat(f.out)).mode & 0o077, 0); assert.equal((await stat(join(f.out, 'packet.json'))).mode & 0o077, 0);
  const second = run(f); assert.equal(second.status, 0, second.stderr); assert.equal(await readFile(f.count, 'utf8'), '1');
});

void test('音声の変更は再転写し、撤回すると packet と cache から失効物を消す', async t => {
  const f = await fixture();
  t.after(async () => { await import('node:fs/promises').then(fs => fs.rm(f.dir, { recursive: true, force: true })); });
  await writeFile(join(f.inbox, 'episode.wav'), 'audio-1');
  const source = { url: 'https://example.com/episode', speaker: 'Host', grant: grant(), format: 'audio', capturedAt: now(), file: 'episode.wav' };
  await descriptor(f.inbox, 'episode.media.json', source); assert.equal(run(f).status, 0);
  await writeFile(join(f.inbox, 'episode.wav'), 'audio-2'); assert.equal(run(f).status, 0); assert.equal(await readFile(f.count, 'utf8'), '2');
  await descriptor(f.inbox, 'episode.media.json', { ...source, grant: { ...source.grant, revoked: true } });
  const stopped = run(f); assert.equal(stopped.status, 0, stopped.stderr); assert.deepEqual((await json(join(f.out, 'packet.json'))).sources, []);
  assert.deepEqual(await readdir(join(f.out, '.eve-invent-media-cache')), []);
});

void test('埋込記事を受け入れ、越境・symlink・未許諾の各ソースは単独で隔離する', async t => {
  const f = await fixture();
  t.after(async () => { await import('node:fs/promises').then(fs => fs.rm(f.dir, { recursive: true, force: true })); });
  await descriptor(f.inbox, 'article.media.json', { url: 'https://example.com/article', speaker: 'Author', grant: grant('article'), format: 'article', capturedAt: now(), text: '会社で、同じ質問に毎回答えるため返事が遅れる。' });
  await writeFile(join(f.dir, 'outside.txt'), '会社で、同じ質問に毎回答えるため返事が遅れる。');
  await descriptor(f.inbox, 'escape.media.json', { url: 'https://example.com/escape', speaker: 'Bad', grant: grant('escape'), format: 'article', capturedAt: now(), file: '../outside.txt' });
  await symlink(join(f.dir, 'outside.txt'), join(f.inbox, 'link.txt'));
  await descriptor(f.inbox, 'link.media.json', { url: 'https://example.com/link', speaker: 'Bad', grant: grant('link'), format: 'article', capturedAt: now(), file: 'link.txt' });
  await descriptor(f.inbox, 'denied.media.json', { url: 'https://example.com/denied', speaker: 'Bad', grant: { ...grant('denied'), analyze: false }, format: 'article', capturedAt: now(), text: '同じ質問に毎回答える。' });
  const result = run(f); assert.equal(result.status, 0, result.stderr); const packet = await json(join(f.out, 'packet.json'));
  assert.deepEqual(packet.sources.map(source => source.url), ['https://example.com/article']); assert.match(packet.sources[0].text, /同じ質問/u);
});

void test('watch は上限で停止し、停止用の状態を件数だけ返す', async t => {
  const f = await fixture();
  t.after(async () => { await import('node:fs/promises').then(fs => fs.rm(f.dir, { recursive: true, force: true })); });
  await descriptor(f.inbox, 'article.media.json', { url: 'https://example.com/article', speaker: 'Author', grant: grant(), format: 'article', capturedAt: now(), text: '会社で、同じ質問に毎回答えるため返事が遅れる。' });
  const result = run(f, ['--watch']); assert.equal(result.status, 0, result.stderr); const summary = JSON.parse(result.stdout.trim().split('\n').at(-1));
  assert.equal(summary.ok, true); assert.equal(summary.stoppedBy, 'limit'); assert.ok(summary.scans >= 1); assert.equal(summary.watchMs, 120);
});
