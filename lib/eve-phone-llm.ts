/**
 * 普通の携帯の中で LLM を動かすかを、測った数字で決める（R-eve-local-llm-02・03、W-eve-local-llm-1・2）。
 * 通信も保存もしない。測るのは toolkits/noah-llm-trial/。
 * 会話の心配「結構遅くなかった」（P-20261218-b9f7e8）に、機種ごとの数字で答える。
 */
import { chooseEvePlacement, type EvePlacement, type EvePlacementAgent, type EvePlacementDevice } from './eve-placement.ts';
import { NOAH_PHONE_MODELS } from './noah-model-catalog.mjs';

/** 下限。候補（変えるのは本人）。measuredMs は、測った結果を使ってよい長さ。 */
export const PHONE_LLM_FLOOR = Object.freeze({ charsPerSecond: 5, firstCharMs: 5_000, measuredMs: 30 * 86_400_000 });

export type PhoneLlmMeasure = {
  modelDigest: string;
  measuredAt: number;
  /** 頼んでから、最初の 1 文字が出るまで。 */
  firstCharMs: number;
  /** 最初の 1 文字の後の、1 秒に出る字の数。 */
  charsPerSecond: number;
  /** 電池の減り（0〜1）と、使ったメモリ。端末が教えない時は null（作った数を入れない）。 */
  batteryDrop: number | null;
  memoryBytes: number | null;
};

const graphemes = (text: string) => [...new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(text)].length;

/** 文が出た時刻の列から数字を出す。最初の 1 回に出た字は、待った時間の中で出た物なので、速さに数えない。測れない時は null。 */
export function measurePhoneRun(startedAt: number, pieces: readonly { at: number; text: string }[]): { firstCharMs: number; charsPerSecond: number } | null {
  const spoken = pieces.filter(piece => piece.text.length > 0);
  if (spoken.length < 2) return null;
  const first = spoken[0].at, elapsed = spoken[spoken.length - 1].at - first;
  const count = graphemes(spoken.map(piece => piece.text).join('')) - graphemes(spoken[0].text);
  if (first < startedAt || elapsed <= 0 || count <= 0) return null;
  return { firstCharMs: first - startedAt, charsPerSecond: count * 1000 / elapsed };
}

export type PhoneLlmVerdict = { ok: true } | { ok: false; reason: 'not-measured' | 'old' | 'model' | 'first-char' | 'speed' };
export function phoneLlmVerdict(measure: PhoneLlmMeasure | null, modelDigest: string, now: number): PhoneLlmVerdict {
  if (!measure || !Number.isFinite(measure.firstCharMs) || !Number.isFinite(measure.charsPerSecond) || measure.firstCharMs < 0) return { ok: false, reason: 'not-measured' };
  if (measure.modelDigest !== modelDigest) return { ok: false, reason: 'model' };
  if (!(measure.measuredAt <= now && now - measure.measuredAt <= PHONE_LLM_FLOOR.measuredMs)) return { ok: false, reason: 'old' };
  if (measure.firstCharMs > PHONE_LLM_FLOOR.firstCharMs) return { ok: false, reason: 'first-char' };
  if (measure.charsPerSecond < PHONE_LLM_FLOOR.charsPerSecond) return { ok: false, reason: 'speed' };
  return { ok: true };
}

/** 台帳の版のモデルが入っていて、下限を超えた携帯だけ、その中で動かす。超えない時は、本人の別の端末（Mac・mii）→ クラウドの順（lib/eve-placement.ts）。 */
export function choosePhonePlacement(input: {
  requesterDeviceId: string; devices: readonly EvePlacementDevice[]; agent: EvePlacementAgent; allowCloud: boolean; now?: number;
  phone: { modelId: string; modelDigest: string; modelReady: boolean; measure: PhoneLlmMeasure | null };
}): EvePlacement {
  const { phone, ...rest } = input, now = input.now ?? Date.now();
  const listed = NOAH_PHONE_MODELS.some(model => model.id === phone.modelId && model.digest === phone.modelDigest);
  if (listed && phone.modelReady && phone.modelId === input.agent.modelId && phoneLlmVerdict(phone.measure, phone.modelDigest, now).ok)
    return { place: 'device', deviceId: input.requesterDeviceId };
  return chooseEvePlacement({ ...rest, now, devices: input.devices.filter(device => device.deviceId !== input.requesterDeviceId) });
}

export type PhoneModelSource = 'ready' | 'ask-own-device' | 'copy-same-wifi' | 'download';
/**
 * モデルの手に入れ方。手間の少ない順: もう入っている → 取り込まずに本人の別の端末へ計算を頼む → 同じ Wi-Fi の本人の端末から写す → 配る元から取る。
 * ほかの人の端末からは受け取らない（すれ違いの設計書の守りがそろうまで）。placement は choosePhonePlacement の答え。
 */
export function phoneModelSource(input: { modelReady: boolean; placement: EvePlacement; requesterDeviceId: string; sameWifiShare: boolean }): PhoneModelSource {
  if (input.modelReady) return 'ready';
  if (input.placement.place === 'device' && input.placement.deviceId !== input.requesterDeviceId) return 'ask-own-device';
  return input.sameWifiShare ? 'copy-same-wifi' : 'download';
}
