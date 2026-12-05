/**
 * Noah の Agent のキャラクターの動画（本人の指示 2026-12-04。task 170）。
 *
 * 本人の言葉: 「いいやつだけ取ってきて厳選した上で動画を生成する…それも一緒に生成してほしい」「Mac1 台でもギリギリ生成できないぐらいの重さだから、
 * もっと軽いやつ探してきて、なんか蒸留された、なんかすごい軽いモデル」。
 *
 * ここは、通信も保存もしない式だけ:
 * - 動画を作るモデルの表（版とファイルの sha256 を固定）と、端末と時間の予算から 1 つ選ぶ式（PR #168 の LLM の選び方と同じ考え）。
 * - できた動画を、機械で測れる条件で確かめる式（明るさ・動き・分野の色）。
 * - 1 本の記録の形と、カードの動画（NoahPinVideo）への直し方。
 * 動画を作るのは scripts/noah-character-video.mjs、Mac に入れるのは scripts/noah-character-video-setup.mjs。
 */
import { NOAH_CHARACTER_COLORS, NOAH_CHARACTER_STYLE_VERSION, type NoahAgentCharacter } from './noah-agent-character.ts';
import type { NoahPinVideo } from './noah-pin-video.ts';

/** 作り方。standard＝そのまま。fast＝コマを半分作って補う（RIFE）。draft＝半分の大きさで作って引き伸ばす（配布元が「実験的」と書く。頼まれた時だけ）。 */
export const NOAH_CHARACTER_VIDEO_MODES = ['standard', 'fast', 'draft'] as const;
export type NoahCharacterVideoMode = (typeof NOAH_CHARACTER_VIDEO_MODES)[number];
/** 復号器。wan-vae はモデルと一緒の safetensors。taehv は速いが PyTorch の .pth（Spider の決まりで、本人が選んだ時だけ）。 */
export const NOAH_CHARACTER_VIDEO_DECODERS = ['wan-vae', 'taehv'] as const;
export type NoahCharacterVideoDecoder = (typeof NOAH_CHARACTER_VIDEO_DECODERS)[number];

export type NoahCharacterVideoFile = { path: string; bytes: number; sha256: string };
export type NoahCharacterVideoModel = {
  id: string; name: string; repo: string; revision: string; license: string; page: string;
  files: readonly NoahCharacterVideoFile[];
  /** 動かす道具（FastVideo）。読んで確かめたコミットに固定する。 */
  runtime: { repo: string; commit: string; entry: string; python: string; extra: string; license: string };
  requires: { platform: 'darwin'; arch: 'arm64'; macos: number; memoryGiB: number };
  output: { width: number; height: number; frames: number; fps: number };
  /** 配布元の計測（秒。文を読む所から書き出しまで。TAEHV で復号した値）。無い作り方は null。 */
  published: Readonly<Record<NoahCharacterVideoMode, { seconds: number; machine: string } | null>>;
  evidence: string;
};

const file = (sha256: string, bytes: number, path: string): NoahCharacterVideoFile => ({ path, bytes, sha256 });

/**
 * 候補の表。最初は 1 つ（FastMetal-1.3B-QAD。Wan2.1 の 1.3B を 3 ステップに蒸留して 8bit にした、Apple Silicon 専用の版）。
 * 選ばなかった候補と理由は codex/tasks/170-noah-agent-characters.md の 3 章。足す時は、全部のファイルの sha256 とバイトを書く。
 */
export const NOAH_CHARACTER_VIDEO_MODELS: readonly NoahCharacterVideoModel[] = [{
  id: 'fastmetal-1.3b-qad', name: 'FastMetal 1.3B（Wan2.1 を 3 ステップに蒸留・8bit）',
  repo: 'FastVideo/FastMetal-1.3B-QAD', revision: '2dac0154b217adabf8895d6cde7d6d93e68b7bec', license: 'apache-2.0',
  page: 'https://huggingface.co/FastVideo/FastMetal-1.3B-QAD',
  files: [
    file('db5603223f17a03051d36e4a3a218477dd48a7723117743d5d916d1db3f87691', 31908, 'mlx_dit.json'),
    file('a48f7370cab9664ebc71afefa6cbc2ea2ab1970b06aa9ad77712179cf52213ff', 1509010656, 'mlx_dit.safetensors'),
    file('acd0efd1c9d9ba8756e82ac8372ea0b1f8029457187baf0eb56ee3c5a99ec39e', 403, 'model_index.json'),
    file('3fed2abbd9bbc301a74db01947198057ec5049808910dccab320925bf27bea6e', 751, 'scheduler/scheduler_config.json'),
    file('4087b6192155a4643f6d29fd326c4610103130674011ef4d0a53f8bce5de967d', 854, 'text_encoder/config.json'),
    file('b85d3e6786eb336eb142f848bdf2d6f748c6f6721d11c95705ccb07090c0f7fb', 2486195496, 'text_encoder/model-00001-of-00005.safetensors'),
    file('b15815443b2b02721218cb789b7144fc1683a22577af00c4aa66ffe687bc2d3c', 2449616904, 'text_encoder/model-00002-of-00005.safetensors'),
    file('6cf0ddc58a3abe02075f68943a82aad5836b4bf8ce718fb0a952fe42789395a0', 2483158592, 'text_encoder/model-00003-of-00005.safetensors'),
    file('4878a4de8628a1442ec1c2842d5940bbee30266dcab86de199a8e7959392699a', 2499944384, 'text_encoder/model-00004-of-00005.safetensors'),
    file('9509bb91196dbc201a10cc4518fd503149afc4ed2571cddf1851bbddb943acc4', 1442935408, 'text_encoder/model-00005-of-00005.safetensors'),
    file('40200aa11c724f0be0611c1468b3517eed2d5ac77bbc5b638baec55945b4f59f', 22475, 'text_encoder/model.safetensors.index.json'),
    file('456b58fd240a06c743a7c2cf8008bec501240d68ebd1fc4018ea569505fea270', 7079, 'tokenizer/special_tokens_map.json'),
    file('e3909a67b780650b35cf529ac782ad2b6b26e6d1f849d3fbb6a872905f452458', 4548313, 'tokenizer/spiece.model'),
    file('20a46ac256746594ed7e1e3ef733b83fbc5a6f0922aa7480eda961743de080ef', 16837459, 'tokenizer/tokenizer.json'),
    file('1d8d2a216bf8e70ac15b7ddcea566c4dd0433c024b39a58ca5e4c66bd78defbd', 61758, 'tokenizer/tokenizer_config.json'),
    file('f0c1cc1d7decb5badc384f54691746a27a9aeff49f7ebca974e583389342d527', 724, 'vae/config.json'),
    file('d6e524b3fffede1787a74e81b30976dce5400c4439ba64222168e607ed19e793', 507591892, 'vae/diffusion_pytorch_model.safetensors'),
  ],
  runtime: {
    repo: 'https://github.com/hao-ai-lab/FastVideo', commit: 'da7e57344e8f2edc9f112c7c74ea7c89a3f674ec',
    entry: 'examples/inference/basic/mlx_wan_prompt_to_video.py', python: '3.12', extra: 'mlx', license: 'Apache-2.0',
  },
  requires: { platform: 'darwin', arch: 'arm64', macos: 14, memoryGiB: 16 },
  output: { width: 832, height: 480, frames: 81, fps: 16 },
  // 13 インチの MacBook Air（M5・24GB・ファンなし）の平均。M4 Max 36GB では 110.14 秒・45.19 秒。
  published: {
    standard: { seconds: 156.2, machine: 'MacBook Air M5 24GB' },
    fast: { seconds: 58.2, machine: 'MacBook Air M5 24GB' },
    draft: null,
  },
  evidence: 'https://haoailab.com/blogs/fastmetal/',
}];

/** fast で使うコマの補い（RIFE 4.25 の MLX 版）。FastVideo は版を固定せずに取るので、こちらで版を固定して先に置き、RIFE_MLX_WEIGHTS_DIR で渡す。 */
export const NOAH_CHARACTER_RIFE = {
  repo: 'mlx-community/RIFE-4.25', revision: '6b650eaa5664aab280119511fe944861491aa15e', license: 'mit',
  files: [
    file('ea2ed44511141528db10b78461073ec2106a64bd7439849b01b56cd83296fa2e', 403, 'config.json'),
    file('40bd5bdc9b41d22ad2fad79da325dcd68988a90d8b8e8fb7b67ed5eedebccf5f', 22674262, 'model.safetensors'),
  ],
} as const;

/** taehv を選んだ時の復号器（PyTorch の .pth）。FastVideo が照合する sha256 と同じ。ファイルは本人が置き、道を渡す。 */
export const NOAH_CHARACTER_TAEHV = {
  url: 'https://raw.githubusercontent.com/madebyollin/taehv/main/taew2_1.pth',
  sha256: 'd26151e76cdc2c9424bef988de874b33d9a53f30ef3060cd556c429c469c797e', license: 'MIT',
} as const;

export const noahCharacterVideoModel = (id: string) => NOAH_CHARACTER_VIDEO_MODELS.find((model) => model.id === id);
export const noahCharacterVideoBytes = (model: NoahCharacterVideoModel) => model.files.reduce((sum, item) => sum + item.bytes, 0);

export type NoahCharacterVideoMachine = { platform: string; arch: string; macos?: number | null; memoryGiB: number };

/** その端末に入らない理由（日本語）。空なら入る。 */
export function noahCharacterVideoProblems(model: NoahCharacterVideoModel, machine: NoahCharacterVideoMachine): string[] {
  const problems: string[] = [];
  if (machine.platform !== model.requires.platform || machine.arch !== model.requires.arch) problems.push('Apple Silicon の Mac が要ります。');
  if (machine.platform === 'darwin' && (machine.macos == null || machine.macos < model.requires.macos)) problems.push(`macOS ${model.requires.macos} 以上が要ります。`);
  if (!(machine.memoryGiB >= model.requires.memoryGiB)) problems.push(`メモリが ${model.requires.memoryGiB}GB 以上要ります。`);
  return problems;
}

export type NoahCharacterVideoChoice =
  | { model: NoahCharacterVideoModel; mode: NoahCharacterVideoMode; seconds: number; measured: boolean; install: boolean; reason: string }
  | { model: null; problems: string[] };

/**
 * 端末と時間の予算から、モデルと作り方を 1 つ選ぶ。
 * 1. 入らないモデルを外す。2. 入っているモデルを先にする（無ければ、入れる候補として返す）。
 * 3. 絵がいい作り方から順に（standard → fast。draft は頼まれた時だけ）、予算に収まるモデルの中で、時間が短い物。同じなら容量の小さい物、次に id。
 * 時間は、その端末で測った値（measured の「モデル:作り方」）があればそれ、無ければ配布元の計測。
 */
export function selectNoahCharacterVideoModel(input: {
  machine: NoahCharacterVideoMachine; installed?: readonly string[]; measured?: Readonly<Record<string, number>>;
  budgetSeconds?: number; allowDraft?: boolean; models?: readonly NoahCharacterVideoModel[];
}): NoahCharacterVideoChoice {
  const models = input.models ?? NOAH_CHARACTER_VIDEO_MODELS;
  const fits = models.filter((model) => noahCharacterVideoProblems(model, input.machine).length === 0);
  if (!fits.length) return { model: null, problems: [...new Set(models.flatMap((model) => noahCharacterVideoProblems(model, input.machine)))] };
  const installed = fits.filter((model) => input.installed?.includes(model.id));
  const pool = installed.length ? installed : fits;
  const modes: NoahCharacterVideoMode[] = input.allowDraft ? ['standard', 'fast', 'draft'] : ['standard', 'fast'];
  for (const mode of modes) {
    const options = pool.flatMap((model) => {
      const measured = input.measured?.[`${model.id}:${mode}`];
      const seconds = Number.isFinite(measured) ? measured! : model.published[mode]?.seconds;
      if (seconds === undefined || (input.budgetSeconds !== undefined && seconds > input.budgetSeconds)) return [];
      return [{ model, seconds, measured: Number.isFinite(measured) }];
    }).sort((a, b) => a.seconds - b.seconds || noahCharacterVideoBytes(a.model) - noahCharacterVideoBytes(b.model) || a.model.id.localeCompare(b.model.id));
    const best = options[0];
    if (!best) continue;
    const where = best.measured ? 'この Mac での実測' : `配布元の計測（${best.model.published[mode]!.machine}）`;
    return { model: best.model, mode, seconds: best.seconds, measured: best.measured, install: !installed.length,
      reason: `${best.model.name}を${mode === 'standard' ? '標準' : mode === 'fast' ? '速い' : '下書き'}の作り方で使います。1 本 約 ${Math.round(best.seconds)} 秒（${where}）。${installed.length ? '' : 'まだ入っていないので、先に入れます。'}` };
  }
  return { model: null, problems: [`1 本 ${input.budgetSeconds} 秒以内で作れる候補がありません。`] };
}

export type NoahCharacterVideoTrial = { model: string; mode: NoahCharacterVideoMode; passed: number; total: number; seconds: number; bytes: number };

/** 同じ文で試し作りをした結果から選ぶ（PR #168 と同じ）。全部の条件を満たした候補の中で、時間が短い物。同じなら容量の小さい物、次に名前。無ければ null。 */
export function pickNoahCharacterVideoTrial(results: readonly NoahCharacterVideoTrial[]): NoahCharacterVideoTrial | null {
  return [...results].filter((row) => row.total > 0 && row.passed === row.total)
    .sort((a, b) => a.seconds - b.seconds || a.bytes - b.bytes || `${a.model}:${a.mode}`.localeCompare(`${b.model}:${b.mode}`))[0] ?? null;
}

// ---------------------------------------------------------------------------
// できた動画を確かめる（通信しない。コマの画素だけを見る）
// ---------------------------------------------------------------------------

export type NoahCharacterFrameStats = {
  /** 明るさの平均（0〜255）。 */ brightness: number;
  /** 続くコマの間の、明るさの差の平均（0〜255）。止まった絵は 0。 */ motion: number;
  /** 色の付いた画素の割合（0〜1）。 */ colorful: number;
  /** 色の付いた画素が、8 色のどれにいちばん近いかの割合（0〜1。足すと 1）。 */ hues: Record<string, number>;
};

/** 測る値の決まり（最初の案。Mac で 20 本見てから直す）。 */
export const NOAH_CHARACTER_CLIP_LIMITS = {
  brightnessMin: 30, brightnessMax: 240, motionMin: 0.4,
  /** 色の付いた画素: あざやかさ・明るさの下限。 */ saturation: 0.18, value: 0.25,
  colorfulMin: 0.10, topicShareMin: 0.5, neutralColorfulMax: 0.35,
} as const;

const NEUTRAL = new Set(['white', 'gray']);

function hueSaturationValue(r: number, g: number, b: number) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), span = max - min;
  if (!max || !span) return { hue: 0, saturation: 0, value: max / 255 };
  const raw = max === r ? (g - b) / span : max === g ? 2 + (b - r) / span : 4 + (r - g) / span;
  return { hue: (raw * 60 + 360) % 360, saturation: span / max, value: max / 255 };
}

const HUED = Object.values(NOAH_CHARACTER_COLORS).filter((color) => !NEUTRAL.has(color.id)).map((color) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.hex.slice(at, at + 2), 16));
  return { id: color.id, hue: hueSaturationValue(r, g, b).hue };
});

/** RGB（1 画素 3 バイト）のコマの並びを測る。 */
export function measureNoahCharacterFrames(frames: readonly Uint8Array[], width: number, height: number): NoahCharacterFrameStats {
  const pixels = width * height;
  if (!frames.length || !Number.isInteger(pixels) || pixels <= 0 || frames.some((frame) => frame.length !== pixels * 3)) throw new Error('コマの大きさが合いません。');
  const { saturation, value } = NOAH_CHARACTER_CLIP_LIMITS;
  let light = 0, colorful = 0, motion = 0;
  const counts: Record<string, number> = Object.fromEntries(HUED.map((color) => [color.id, 0]));
  let previous: Float32Array | null = null;
  for (const frame of frames) {
    const luma = new Float32Array(pixels);
    let diff = 0;
    for (let at = 0; at < pixels; at++) {
      const r = frame[at * 3], g = frame[at * 3 + 1], b = frame[at * 3 + 2];
      luma[at] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      light += luma[at];
      if (previous) diff += Math.abs(luma[at] - previous[at]);
      const hsv = hueSaturationValue(r, g, b);
      if (hsv.saturation >= saturation && hsv.value >= value) {
        colorful++;
        let best = HUED[0], gap = 360;
        for (const color of HUED) {
          const distance = Math.min(Math.abs(hsv.hue - color.hue), 360 - Math.abs(hsv.hue - color.hue));
          if (distance < gap) { gap = distance; best = color; }
        }
        counts[best.id]++;
      }
    }
    if (previous) motion += diff / pixels;
    previous = luma;
  }
  const hues = Object.fromEntries(Object.entries(counts).map(([id, count]) => [id, colorful ? count / colorful : 0]));
  return { brightness: light / (pixels * frames.length), motion: frames.length > 1 ? motion / (frames.length - 1) : 0, colorful: colorful / (pixels * frames.length), hues };
}

/** 測った値が、キャラクターの分野の色と合っているか。合わない理由の札を返す（空なら合格）。 */
export function checkNoahCharacterClip(stats: NoahCharacterFrameStats, character: Pick<NoahAgentCharacter, 'color'>): string[] {
  const limits = NOAH_CHARACTER_CLIP_LIMITS, failures: string[] = [];
  if (!(stats.brightness >= limits.brightnessMin)) failures.push('too_dark');
  if (!(stats.brightness <= limits.brightnessMax)) failures.push('too_bright');
  if (!(stats.motion >= limits.motionMin)) failures.push('still');
  if (NEUTRAL.has(character.color.id)) {
    if (!(stats.colorful <= limits.neutralColorfulMax)) failures.push('too_colorful');
  } else {
    if (!(stats.colorful >= limits.colorfulMin)) failures.push('no_color');
    else if (!((stats.hues[character.color.id] ?? 0) >= limits.topicShareMin)) failures.push('wrong_color');
  }
  return failures;
}

// ---------------------------------------------------------------------------
// 1 本の記録と、カードの動画への直し方
// ---------------------------------------------------------------------------

export const NOAH_CHARACTER_CLIP_SCHEMA = 'noah-character-clip/1';
/** カードに出す大きさ（本人が配った 17 本と同じ 16:9。PR #161）。 */
export const NOAH_CHARACTER_CLIP_SIZE = { width: 576, height: 324, seconds: 6 } as const;

export type NoahCharacterClip = {
  schema: typeof NOAH_CHARACTER_CLIP_SCHEMA; agentId: string; signature: string; styleVersion: number; promptSha256: string;
  model: string; revision: string; mode: NoahCharacterVideoMode; decoder: NoahCharacterVideoDecoder; seed: number; attempt: number;
  /** できた mp4 の SHA-256 の頭 32 字。<file>.mp4・<file>.gif・<file>.jpg を置く。 */ file: string;
  width: number; height: number; seconds: number; bytes: { mp4: number; gif: number; jpg: number };
  stats: NoahCharacterFrameStats; generationSeconds: number | null; madeAt: string;
};

const KEYS = ['schema', 'agentId', 'signature', 'styleVersion', 'promptSha256', 'model', 'revision', 'mode', 'decoder', 'seed', 'attempt', 'file',
  'width', 'height', 'seconds', 'bytes', 'stats', 'generationSeconds', 'madeAt'];
const finite = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const shaped = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** 外から来た 1 本の記録を確かめる。形が違えば null と理由。 */
export function parseNoahCharacterClip(value: unknown): { clip: NoahCharacterClip; error: null } | { clip: null; error: string } {
  const fail = (error: string) => ({ clip: null, error });
  if (!shaped(value)) return fail('not_object');
  for (const key of Object.keys(value)) if (!KEYS.includes(key)) return fail(`unknown_key:${key}`);
  const v = value;
  if (v.schema !== NOAH_CHARACTER_CLIP_SCHEMA) return fail('schema');
  if (typeof v.agentId !== 'string' || !/^[\w:.@/-]{1,200}$/u.test(v.agentId)) return fail('agentId');
  if (typeof v.signature !== 'string' || !/^[a-z]+(?:\.[a-z][a-z-]*){6}$/u.test(v.signature)) return fail('signature');
  if (!Number.isInteger(v.styleVersion) || (v.styleVersion as number) < 1) return fail('styleVersion');
  if (typeof v.promptSha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(v.promptSha256)) return fail('promptSha256');
  const model = typeof v.model === 'string' ? noahCharacterVideoModel(v.model) : undefined;
  if (!model || v.revision !== model.revision) return fail('model');
  if (!(NOAH_CHARACTER_VIDEO_MODES as readonly unknown[]).includes(v.mode)) return fail('mode');
  if (!(NOAH_CHARACTER_VIDEO_DECODERS as readonly unknown[]).includes(v.decoder)) return fail('decoder');
  if (!Number.isInteger(v.seed) || (v.seed as number) < 0 || (v.seed as number) > 2 ** 31 || !Number.isInteger(v.attempt) || (v.attempt as number) < 0) return fail('seed');
  if (typeof v.file !== 'string' || !/^[a-f0-9]{32}$/u.test(v.file)) return fail('file');
  if (v.width !== NOAH_CHARACTER_CLIP_SIZE.width || v.height !== NOAH_CHARACTER_CLIP_SIZE.height || !finite(v.seconds, 5, 8)) return fail('size');
  if (!shaped(v.bytes) || Object.keys(v.bytes).length !== 3 || !['mp4', 'gif', 'jpg'].every((kind) => Number.isInteger((v.bytes as Record<string, unknown>)[kind]) && finite((v.bytes as Record<string, unknown>)[kind], 1, 8 * 1024 * 1024))) return fail('bytes');
  const stats = v.stats;
  if (!shaped(stats) || !finite(stats.brightness, 0, 255) || !finite(stats.motion, 0, 255) || !finite(stats.colorful, 0, 1) || !shaped(stats.hues)
    || Object.values(stats.hues).some((share) => !finite(share, 0, 1))) return fail('stats');
  if (v.generationSeconds !== null && !finite(v.generationSeconds, 0, 86400)) return fail('generationSeconds');
  if (typeof v.madeAt !== 'string' || Number.isNaN(Date.parse(v.madeAt))) return fail('madeAt');
  return { clip: v as unknown as NoahCharacterClip, error: null };
}

/** カードに出す動画の記録（lib/noah-pin-video.ts の形）。root は、mp4・gif・jpg を置いた同じサイトの道。 */
export function noahCharacterPinVideo(clip: NoahCharacterClip, root = '/noah/characters'): NoahPinVideo {
  const model = noahCharacterVideoModel(clip.model)!;
  return {
    url: `${root}/${clip.file}.mp4`, poster: `${root}/${clip.file}.jpg`, gif: `${root}/${clip.file}.gif`,
    width: clip.width, height: clip.height, seconds: clip.seconds, source: 'noah-character',
    sourceId: `${clip.model}@${clip.revision.slice(0, 12)}:${clip.signature}:style${clip.styleVersion}:seed${clip.seed}`, sourceUrl: model.page, ai: true,
  };
}

export { NOAH_CHARACTER_STYLE_VERSION };
