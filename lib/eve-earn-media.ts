/** 作業票415。無料の候補を確かめる。音声・画像の生成先や送信権限をここで追加しない。 */
import { eveCheckAd } from './eve-part-adcheck.ts';
import { evePublicImage } from './eve-part-public-image.ts';

export const EVE_MEDIA_SCRIPT = [
  'PR',
  'あたらしい道具を選ぶとき、どんなところを見ていますか。',
  'ためしてみたい使い方を、ひとつだけ先に書いておきましょう。',
  '次に、無料で使える回数や期間を、公式の案内でたしかめます。',
  '申しこむ前に、やめたいときの手順も、忘れずに見てください。',
].join('\n');
export const EVE_MEDIA_FRAMES = 360;
export const EVE_MEDIA_FPS = 24;
export const EVE_MEDIA_RATE = 22050;

export function eveVoiceLines(script: unknown): string[] {
  if (typeof script !== 'string' || !script.startsWith('PR\n') || !eveCheckAd(script).ok ||
      Array.from(script).length < 120 || Array.from(script).length > 600 ||
      !/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー、。？！? \n]+$/u.test(script.slice(3)) ||
      /暗証|秘密|口座|パスワード|電話|連絡先|住所|見込|予測|推定|概算/u.test(script)) throw Error('広告表示と台本の内容を確認できません。');
  const lines = script.slice(3).split(/(?<=[。？！?])|\n/u).map((s) => s.trim()).filter(Boolean);
  if (!lines.length || lines.some((s) => Array.from(s).length > 36)) throw Error('字幕が収まりません。');
  return lines.map((line, i) => i === 0 ? '広告です。' + line : line);
}

export async function eveVideoCues(script: unknown, image: unknown, samples: readonly number[]) {
  const captions = eveVoiceLines(script);
  const cover = await evePublicImage(image);
  if (captions.length !== samples.length || samples.some((n) => !Number.isSafeInteger(n) || n <= 0)) throw Error('音声に欠落があります。');
  const lengths = samples.map((n) => Math.ceil(n * EVE_MEDIA_FPS / EVE_MEDIA_RATE));
  const rest = EVE_MEDIA_FRAMES - lengths.reduce((n, m) => n + m, 0);
  if (rest < 0) throw Error('音声が15秒を超えます。末尾を切らずに止めます。');
  let frame = 0;
  const cues = captions.map((text, i) => {
    const start = frame;
    frame += lengths[i] + Math.floor(rest / lengths.length) + (i < rest % lengths.length ? 1 : 0);
    return { text, start, end: frame };
  });
  return { cover, cues };
}

/** 検査は出力をデコードして得た値で行う。作成側の申告や拡張子だけでは通さない。 */
export function eveMediaVerdict(probe: {
  width: number; height: number; frames: number; duration: number; codec: string; sound: string; audioRate: number;
  audioSeconds: number; cueCount: number; pictured: readonly boolean[]; visible: readonly boolean[]; audible: readonly boolean[]; bytes: number;
}) {
  const all = (checks: readonly boolean[]) => checks.length === probe.cueCount && checks.every((ok) => ok === true);
  return probe.width === 720 && probe.height === 1280 && probe.frames === EVE_MEDIA_FRAMES &&
    probe.duration === 15 && probe.codec === 'h264' && probe.sound === 'aac' && probe.audioRate === EVE_MEDIA_RATE &&
    Math.abs(probe.audioSeconds - 15) <= 0.05 && Number.isSafeInteger(probe.bytes) && probe.bytes > 0 &&
    Number.isSafeInteger(probe.cueCount) && probe.cueCount > 0 && all(probe.pictured) && all(probe.visible) && all(probe.audible);
}
