/**
 * 415 の固定見本だけを手元で試す。macOS のローカル読み上げ、ffmpeg、ffprobe を使用。
 * 音声・映像・作業ファイルは一時領域のみ。検査後に消し、数値と指紋だけを返す。
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import satori from 'satori';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { EVE_MEDIA_SCRIPT, EVE_MEDIA_RATE as rate, EVE_MEDIA_FPS as fps, eveVoiceLines, eveVideoCues, eveMediaVerdict } from '../lib/eve-earn-media.ts';
import { EVE_IMAGE_FONT } from '../lib/eve-part-image-node.ts';
import input from '../data/eve-verifications/415-cover.json' with { type: 'json' };

const sha = (value) => createHash('sha256').update(value).digest('hex');
const cmd = (name, args, opts = {}) => execFileSync(name, args, { timeout: 90_000, maxBuffer: 24_000_000, ...opts });
const run = (args, opts) => cmd('ffmpeg', ['-nostdin', '-loglevel', 'error', '-threads', '2', ...args], opts);

function voice(line, path) {
  cmd('/usr/bin/say', ['-v', 'Kyoko', '-r', '220', '-o', path, '--data-format=BEI16@22050', line]);
  return run(['-i', path, '-f', 's16le', '-ar', String(rate), '-ac', '1', 'pipe:1']);
}

const fonts = [{ name: 'Noto Sans JP', data: readFileSync(EVE_IMAGE_FONT), weight: 400, style: 'normal' }];
const row = (style, children) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children } });
async function slide(text, position, total, cover) {
  const sheet = row({ width: 720, height: 1280, backgroundColor: '#122e33', color: '#fcf8ec',
    fontFamily: 'Noto Sans JP', flexDirection: 'column', padding: '104px 48px' }, [
    row({ justifyContent: 'space-between', alignItems: 'center', fontSize: 32 }, [
      row({ background: '#c2ef9d', padding: '8px 23px', borderRadius: 10, color: '#112e31' }, 'PR'),
      row({ color: '#c2ef9d' }, String(position + 1).padStart(2, '0') + '   /   ' + total),
    ]),
    row({ fontSize: 47, marginTop: 63, marginBottom: 32 }, '道具を選ぶときの手順'),
    { type: 'img', props: { src: 'data:image/png;base64,' + cover.base64, width: 624, height: 328, style: { borderRadius: 18 } } },
    row({ marginTop: 62, backgroundColor: '#2e5053', height: 7, borderRadius: 4 }, [
      row({ height: 7, width: Math.floor(624 * (position + 1) / total), backgroundColor: '#c2ef9d' }, ''),
    ]),
    row({ marginTop: 46, lineHeight: 1.5, fontSize: 46, width: 604 }, text),
  ]);
  const svg = await satori(sheet, { width: 720, height: 1280, fonts });
  const resvg = new Resvg(svg);
  try {
    const frame = resvg.render();
    try { return Buffer.from(frame.asPng()); } finally { frame.free(); }
  } finally { resvg.free(); }
}

function soundInEachCue(audio, cues) {
  return cues.map(({ start, end }) => {
    let peak = 0;
    for (let i = Math.floor(rate * start / fps); i < Math.floor(rate * end / fps) && 2 * i + 1 < audio.length; i++) {
      peak = Math.max(peak, Math.abs(audio.readInt16LE(2 * i)));
    }
    return peak > 256;
  });
}

function inspect(file, cues, frames) {
  const probe = JSON.parse(cmd('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', file]).toString());
  const v = probe.streams.find((s) => s.codec_type === 'video');
  const a = probe.streams.find((s) => s.codec_type === 'audio');
  const decoded = run(['-i', file, '-f', 's16le', '-ar', String(rate), '-ac', '1', 'pipe:1']);
  // それぞれの字幕の中央フレームを読み戻し、白い文字と背景の分布を焼込み前の画像と照合する。
  const visible = cues.map(({ start, end }, i) => {
    const crop = ['-vf', 'crop=624:340:48:768,scale=312:170', '-frames:v', '1', '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'];
    const actual = run(['-ss', String((start + end) / 2 / fps), '-i', file, ...crop]);
    const expected = run(['-i', 'pipe:0', ...crop], { input: frames[i] });
    let ink = 0, matched = 0;
    for (let j = 0; j < expected.length; j++) if (expected[j] >= 180) {
      ink++;
      if (actual[j] >= 140) matched++;
    }
    return ink > 100 && matched / ink > 0.95;
  });
  // 見出し画像の領域も比較する。字幕だけの映像に合格を出さない。
  const pictured = cues.map(({ start, end }, i) => {
    const crop = ['-vf', 'crop=600:270:60:350,scale=150:68', '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'];
    const actual = run(['-ss', String((start + end) / 2 / fps), '-i', file, ...crop]);
    const expected = run(['-i', 'pipe:0', ...crop], { input: frames[i] });
    if (expected.length !== 150 * 68 * 3 || expected.length !== actual.length) return false;
    const error = actual.reduce((total, value, i) => total + Math.abs(expected[i] - value), 0);
    return error / expected.length < 8 && Math.max(...actual) - Math.min(...actual) > 60;
  });
  return { width: v?.width, height: v?.height, frames: Number(v?.nb_read_frames), duration: Number(v?.duration),
    codec: v?.codec_name, sound: a?.codec_name, audioRate: Number(a?.sample_rate), audioSeconds: Number(a?.duration),
    cueCount: cues.length, pictured, visible, audible: soundInEachCue(decoded, cues), bytes: readFileSync(file).length };
}

async function check(dir) {
  await initWasm(readFileSync(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm')));
  const lines = eveVoiceLines(EVE_MEDIA_SCRIPT);
  const parts = lines.map((line, i) => voice(line, join(dir, i + '.aiff')));
  const { cover, cues } = await eveVideoCues(EVE_MEDIA_SCRIPT, input, parts.map((v) => v.length / 2));
  const audio = Buffer.alloc(15 * rate * 2);
  const frames = [], timeline = [];
  for (const [i, cue] of cues.entries()) {
    parts[i].copy(audio, 2 * Math.floor(cue.start * rate / fps));
    const frame = await slide(cue.text, i, cues.length, cover);
    frames.push(frame);
    for (let f = cue.start; f < cue.end; f++) timeline.push(frame);
  }
  const path = join(dir, 'sound.raw'), video = join(dir, 'clip.mp4');
  writeFileSync(path, audio);
  run(['-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'png', '-i', 'pipe:0', '-f', 's16le', '-ar', String(rate), '-ac', '1',
    '-i', path, '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '80k', '-map_metadata', '-1', '-t', '15', video], { input: Buffer.concat(timeline) });
  const result = inspect(video, cues, frames);
  const passed = eveMediaVerdict(result);
  const version = sha(['lib/eve-earn-media.ts', 'scripts/eve-check-media.mjs']
    .map((file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')).join('\n'));
  console.log(JSON.stringify({ version, at: new Date().toISOString(), localOnly: true, scriptSha256: sha(EVE_MEDIA_SCRIPT),
    imageSha256: cover.sha256, voiceSha256: sha(audio), videoSha256: sha(readFileSync(video)), result, passed }, null, 2));
  if (!passed) process.exitCode = 1;
}

const dir = mkdtempSync(join(tmpdir(), 'eve-local-clip-'));
try { await check(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
