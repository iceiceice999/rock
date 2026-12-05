#!/usr/bin/env node
/**
 * Agent のキャラクターの動画を作る道具（task 170。本人の指示 2026-12-04「それも一緒に生成してほしい」）。
 *
 * 1 本の流れ: Agent → キャラクターの属性（lib/noah-agent-character.ts）→ 英語の文 → 動画モデル（本人の Mac の FastVideo。子プロセス）
 * → 6 秒・横 16:9 のループの mp4・GIF・最初の絵（scripts/noah-pin-video.mjs）→ 明るさ・動き・分野の色を測る → 合わなければ seed を変えて作り直す（3 回まで）。
 *
 * 使い方（本人の Mac。先に scripts/noah-character-video-setup.mjs で入れる）:
 *   node --experimental-strip-types scripts/noah-character-video.mjs --id <Agent の id> --name <名前> [--summary <説明>] [--topic money]
 *   node --experimental-strip-types scripts/noah-character-video.mjs --agents 一覧.json        （[{ id, name, summary, topic? }]。作った物は飛ばす）
 *   共通: [--out public/noah/characters] [--library data/noah-characters/library.json] [--mode standard|fast|draft]
 *         [--decoder wan-vae|taehv --taehv-checkpoint <taew2_1.pth の道>] [--variation 0] [--attempts 3] [--force]
 * 動画モデルは通信しない（HF_HUB_OFFLINE=1）。重みは setup が版と sha256 を確かめて置いた物だけを使う。
 */
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  NOAH_CHARACTER_STYLE_VERSION, inheritNoahAgentCharacter, noahAgentCharacter, noahAgentCharacterPrompt,
} from '../lib/noah-agent-character.ts';
import {
  NOAH_CHARACTER_CLIP_SCHEMA, NOAH_CHARACTER_CLIP_SIZE, NOAH_CHARACTER_TAEHV, NOAH_CHARACTER_VIDEO_DECODERS, NOAH_CHARACTER_VIDEO_MODES,
  checkNoahCharacterClip, measureNoahCharacterFrames, noahCharacterVideoModel, parseNoahCharacterClip,
} from '../lib/noah-character-video.ts';
import { makeNoahPinVideo, probeNoahPinVideo, NOAH_PIN_VIDEO_MAKE } from './noah-pin-video.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** 入れる所（.gitignore 済みの work/ の下）。 */
export const NOAH_CHARACTER_HOME = join(ROOT, 'work/runtime-state/noah-character-video');
export const NOAH_CHARACTER_LIBRARY = join(ROOT, 'data/noah-characters/library.json');
export const NOAH_CHARACTER_OUT = join(ROOT, 'public/noah/characters');
/** 1 本を作るのに待つ時間の上限（ミリ秒）。配布元の計測は MacBook Air で約 156 秒。重い復号器と初回の読み込みを足して余裕を持たせた。 */
const GENERATE_TIMEOUT = 20 * 60 * 1000;
const fail = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra });
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** setup が書いた ready.json を読む。無いか形が違えば null。 */
export function readNoahCharacterVideoReady(home = NOAH_CHARACTER_HOME) {
  try {
    const ready = JSON.parse(readFileSync(join(home, 'ready.json'), 'utf8'));
    const model = noahCharacterVideoModel(ready?.model);
    if (ready?.schema !== 'noah-character-video-ready/1' || !model || ready.revision !== model.revision || ready.fastvideoCommit !== model.runtime.commit) return null;
    return { ...ready, home, modelDir: join(home, 'models', model.id), rifeDir: join(home, 'models', 'rife-4.25'),
      checkout: join(home, 'FastVideo'), python: join(home, 'venv', 'bin', 'python') };
  } catch { return null; }
}

/** Agent ごとの seed（id から決まる数。作り直す時は variation を足す）。 */
export function noahCharacterSeed(agentId, variation = 0) {
  return (Number.parseInt(sha256(`noah-character-seed|${agentId}`).slice(0, 8), 16) % 1_000_000_000 + Math.max(0, Math.trunc(variation)) * 7919) % 2 ** 31;
}

/** 本人の Mac の FastVideo で 1 本作る関数を返す（子プロセス。試験では別の関数に差し替える）。 */
export function fastvideoGenerator(ready, { taehvCheckpoint } = {}) {
  const model = noahCharacterVideoModel(ready.model);
  return ({ prompt, seed, mode, decoder, output, metrics, signal }) => new Promise((done, reject) => {
    const args = [model.runtime.entry, '--model-root', ready.modelDir, '--mlx-checkpoint', ready.modelDir, '--prompt', prompt, '--output-path', output,
      '--height', String(model.output.height), '--width', String(model.output.width), '--num-frames', String(model.output.frames), '--fps', String(model.output.fps),
      '--seed', String(seed), '--metrics-json', metrics, '--decode-backend', decoder];
    if (mode === 'fast') args.push('--fast', '--fast-factor', '2');
    if (mode === 'draft') args.push('--fast-spatial');
    if (decoder === 'taehv') {
      if (!taehvCheckpoint || sha256(readFileSync(taehvCheckpoint)) !== NOAH_CHARACTER_TAEHV.sha256) return reject(fail('taehv_unverified', 'taehv を使う時は、sha256 が合う taew2_1.pth の道を --taehv-checkpoint で渡してください。'));
      args.push('--taehv-checkpoint-path', taehvCheckpoint);
    }
    const child = spawn(ready.python, args, { cwd: ready.checkout, signal, timeout: GENERATE_TIMEOUT, stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1', HF_HUB_DISABLE_TELEMETRY: '1', RIFE_MLX_WEIGHTS_DIR: ready.rifeDir } });
    let tail = '';
    child.stderr.on('data', (chunk) => { tail = (tail + chunk).slice(-2000); });
    child.on('error', (error) => reject(fail('generator_failed', `動画モデルを起動できません: ${error.message}`)));
    child.on('close', (code) => (code === 0 && existsSync(output) ? done() : reject(fail('generator_failed', `動画モデルが止まりました（終了コード ${code}）。${tail.trim().split('\n').slice(-3).join(' / ')}`))));
  });
}

/** 動画から、測るためのコマを取り出す（1 秒 2 コマ・64×36 の RGB）。 */
export function readNoahCharacterFrames(file, { ffmpeg = 'ffmpeg', width = 64, height = 36 } = {}) {
  const raw = execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', `fps=2,scale=${width}:${height}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { maxBuffer: 64 * 1024 * 1024 });
  const size = width * height * 3, frames = [];
  for (let at = 0; at + size <= raw.length; at += size) frames.push(new Uint8Array(raw.subarray(at, at + size)));
  return { frames, width, height };
}

/**
 * 1 体のキャラクターの動画を作る。合格した物だけを outDir に置き、記録（noah-character-clip/1）を返す。
 * agent: { id, name, summary?, topic? }。parents は、組み合わせの親のキャラクター（あれば受け継ぐ）。
 * generate({ prompt, seed, mode, decoder, output, metrics, signal }) は、output に動画（mp4）を書く関数。
 */
export async function makeNoahCharacterClip({ agent, parents = [], outDir, generate, model = 'fastmetal-1.3b-qad', mode = 'standard', decoder = 'wan-vae',
  variation = 0, attempts = 3, signal, ffmpeg = 'ffmpeg', ffprobe = 'ffprobe', now = () => new Date() }) {
  const chosen = noahCharacterVideoModel(model);
  if (!chosen) throw fail('bad_model', '動画モデルの名前を確かめてください。');
  if (!NOAH_CHARACTER_VIDEO_MODES.includes(mode) || !NOAH_CHARACTER_VIDEO_DECODERS.includes(decoder)) throw fail('bad_mode', '作り方と復号器を確かめてください。');
  if (typeof agent?.id !== 'string' || !agent.id.trim() || typeof agent.name !== 'string' || !agent.name.trim()) throw fail('bad_agent', 'Agent の id と名前が要ります。');
  const character = parents.length ? inheritNoahAgentCharacter(agent, parents) : noahAgentCharacter(agent);
  const prompt = noahAgentCharacterPrompt(character);
  mkdirSync(outDir, { recursive: true });
  const work = mkdtempSync(join(outDir, '.character-'));
  const tried = [];
  try {
    for (let attempt = 0; attempt < attempts; attempt++) {
      signal?.throwIfAborted();
      const seed = noahCharacterSeed(agent.id, variation + attempt * 1000);
      const raw = join(work, `raw-${attempt}.mp4`), metrics = join(work, `metrics-${attempt}.json`), clipDir = join(work, `clip-${attempt}`);
      const started = Date.now();
      await generate({ prompt, seed, mode, decoder, output: raw, metrics, signal });
      const measuredSeconds = (() => { try { return JSON.parse(readFileSync(metrics, 'utf8')).total_s; } catch { return null; } })();
      const generationSeconds = Number.isFinite(measuredSeconds) ? measuredSeconds : Math.round((Date.now() - started) / 100) / 10;
      // 5 秒ほどの生成動画を、6 秒とつなぎ 0.5 秒が入る長さまでゆっくりにする（5 秒に足りない物は 1.0 のまま。8 秒を超える物は切る）。
      const duration = probeNoahPinVideo(raw, { ffprobe }).duration;
      const need = NOAH_CHARACTER_CLIP_SIZE.seconds + NOAH_PIN_VIDEO_MAKE.blend;
      const stretch = Math.min(2, Math.max(1, Math.ceil((need / duration) * 1000) / 1000));
      const made = makeNoahPinVideo({ input: raw, outDir: clipDir, ratio: '16:9', stretch, seconds: NOAH_CHARACTER_CLIP_SIZE.seconds, gif: true, ffmpeg, ffprobe });
      const { frames, width, height } = readNoahCharacterFrames(join(clipDir, made.file), { ffmpeg });
      const stats = measureNoahCharacterFrames(frames, width, height);
      const failures = checkNoahCharacterClip(stats, character);
      tried.push({ attempt, seed, failures, stats });
      if (failures.length) continue;
      const file = made.file.slice(0, -4);
      for (const name of [made.file, made.poster, made.gif]) renameSync(join(clipDir, name), join(outDir, name));
      const record = {
        schema: NOAH_CHARACTER_CLIP_SCHEMA, agentId: agent.id, signature: character.signature, styleVersion: NOAH_CHARACTER_STYLE_VERSION,
        promptSha256: sha256(prompt), model: chosen.id, revision: chosen.revision, mode, decoder, seed, attempt, file,
        width: made.width, height: made.height, seconds: made.seconds,
        bytes: { mp4: made.bytes, gif: made.gifBytes, jpg: statSync(join(outDir, made.poster)).size },
        stats, generationSeconds, madeAt: now().toISOString(),
      };
      const parsed = parseNoahCharacterClip(record);
      if (parsed.error) throw fail('bad_record', `記録の形が違います（${parsed.error}）。`);
      return { clip: parsed.clip, character, prompt, tried };
    }
    throw fail('checks_failed', `${attempts} 回作りましたが、明るさ・動き・色の条件に合いませんでした（${tried.map((row) => row.failures.join('+')).join(' / ')}）。`, { tried });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** 一覧（data/noah-characters/library.json）を読む。無ければ空。 */
export function readNoahCharacterLibrary(file = NOAH_CHARACTER_LIBRARY) {
  if (!existsSync(file)) return { schema: 'noah-character-library/1', clips: {} };
  const library = JSON.parse(readFileSync(file, 'utf8'));
  if (library?.schema !== 'noah-character-library/1' || !library.clips || typeof library.clips !== 'object') throw fail('bad_library', '一覧の形が違います。');
  return library;
}

/** 一覧に 1 本足して、途中で止まっても壊れないように書く（同じ所に一時ファイルを書いてから名前を変える）。 */
export function writeNoahCharacterLibrary(library, file = NOAH_CHARACTER_LIBRARY) {
  mkdirSync(dirname(file), { recursive: true });
  const sorted = { schema: library.schema, clips: Object.fromEntries(Object.entries(library.clips).sort(([a], [b]) => a.localeCompare(b))) };
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(sorted, null, 1) + '\n');
  renameSync(temporary, file);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { values } = parseArgs({ options: {
    id: { type: 'string' }, name: { type: 'string' }, summary: { type: 'string', default: '' }, topic: { type: 'string' }, agents: { type: 'string' },
    out: { type: 'string', default: NOAH_CHARACTER_OUT }, library: { type: 'string', default: NOAH_CHARACTER_LIBRARY }, home: { type: 'string', default: NOAH_CHARACTER_HOME },
    mode: { type: 'string', default: 'standard' }, decoder: { type: 'string', default: 'wan-vae' }, 'taehv-checkpoint': { type: 'string' },
    variation: { type: 'string', default: '0' }, attempts: { type: 'string', default: '3' }, force: { type: 'boolean', default: false },
  } });
  const ready = readNoahCharacterVideoReady(resolve(values.home));
  if (!ready) {
    console.error('動画モデルが入っていません。先に node --experimental-strip-types scripts/noah-character-video-setup.mjs を実行してください。');
    process.exit(2);
  }
  const agents = values.agents ? JSON.parse(readFileSync(resolve(values.agents), 'utf8')) : [{ id: values.id, name: values.name, summary: values.summary, ...(values.topic ? { topic: values.topic } : {}) }];
  const generate = fastvideoGenerator(ready, { taehvCheckpoint: values['taehv-checkpoint'] && resolve(values['taehv-checkpoint']) });
  const library = readNoahCharacterLibrary(resolve(values.library));
  let made = 0, failed = 0;
  for (const agent of agents) {
    if (!values.force && library.clips[agent.id]) continue;
    try {
      const { clip } = await makeNoahCharacterClip({ agent, outDir: resolve(values.out), generate, model: ready.model, mode: values.mode, decoder: values.decoder,
        variation: Number(values.variation), attempts: Number(values.attempts) });
      library.clips[agent.id] = clip;
      writeNoahCharacterLibrary(library, resolve(values.library));
      made++;
      console.log(JSON.stringify({ agentId: agent.id, file: clip.file, signature: clip.signature, seconds: clip.generationSeconds }));
    } catch (error) {
      failed++;
      console.error(`${agent.id}: ${error.code ?? 'error'}: ${error.message}`);
    }
  }
  console.error(`作った数 ${made}・作れなかった数 ${failed}`);
  process.exit(failed && !made ? 1 : 0);
}
