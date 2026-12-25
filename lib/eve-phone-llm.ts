/**
 * 普通の携帯の中で LLM を動かすかを、測った数字で決める（R-eve-local-llm-02・03、W-eve-local-llm-1・2）。
 * 通信も保存もしない。測るのは toolkits/noah-llm-trial/。
 * 速さの心配（P-20261218-b9f7e8）に、機種ごとの数字で答える。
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

/** 下限を超えない機種で、本人に出す文。 */
export const PHONE_SLOW_NOTICE = 'この端末では遅い';
/** slowPhone は、測った数字が下限に届かない時だけ付く。別の端末やクラウドで動く時も付くので、呼ぶ側はいつも notice を出す。 */
export type PhonePlacement = EvePlacement & { slowPhone?: { reason: 'first-char' | 'speed'; notice: string } };

/**
 * 台帳の版のモデルが入っていて、下限を超えた携帯だけ、その中で動かす。超えない時は「この端末では遅い」を付けて、本人の別の端末（Mac・mii）を使う。
 * クラウドは、本人がこの依頼で選んだ時だけ（W-eve-local-llm-1）。cloudChoice には、本人が選んだ依頼の番号を入れる。
 * 番号が今の依頼と違う時（前の依頼や、端末の設定の持ち越し）と、無い時は、どこにも送らずに止まる。
 * 仮の決め: クラウドを選んだ時も、使える本人の端末があれば、そちらを先に使う（外へ出さない側）。
 */
export function choosePhonePlacement(input: {
  requestId: string; cloudChoice?: { requestId: string } | null;
  requesterDeviceId: string; devices: readonly EvePlacementDevice[]; agent: EvePlacementAgent; now?: number;
  phone: { modelId: string; modelDigest: string; modelReady: boolean; measure: PhoneLlmMeasure | null };
}): PhonePlacement {
  const { phone, agent, requesterDeviceId, requestId, cloudChoice } = input, now = input.now ?? Date.now();
  const listed = NOAH_PHONE_MODELS.some(model => model.id === phone.modelId && model.digest === phone.modelDigest);
  const verdict = phoneLlmVerdict(phone.measure, phone.modelDigest, now);
  if (listed && phone.modelReady && phone.modelId === agent.modelId && verdict.ok) return { place: 'device', deviceId: requesterDeviceId };
  const allowCloud = typeof requestId === 'string' && requestId !== '' && cloudChoice?.requestId === requestId;
  const placement = chooseEvePlacement({ requesterDeviceId, agent, allowCloud, now, devices: input.devices.filter(device => device.deviceId !== requesterDeviceId) });
  if (verdict.ok || (verdict.reason !== 'first-char' && verdict.reason !== 'speed')) return placement;
  const slowPhone = { reason: verdict.reason, notice: PHONE_SLOW_NOTICE };
  // 外へ出さない担当の理由は、そのまま残す。
  return placement.place === 'none' && !agent.keepOnDevice ? { place: 'none', reason: PHONE_SLOW_NOTICE, slowPhone } : { ...placement, slowPhone };
}

export type PhoneModelSource = 'ready' | 'ask-own-device' | 'copy-same-wifi' | 'download';
/**
 * モデルの手に入れ方。手間の少ない順: もう入っている → 取り込まずに本人の別の端末へ計算を頼む → 同じ Wi-Fi の本人の端末から写す → 配る元から取る。
 * ここは本人の端末だけを見る。ほかの人の端末に計算を頼む形（W-eve-local-llm-2 の段 4）は lib/eve-peer-compute.ts（設定は既定で閉）。placement は choosePhonePlacement の答え。
 */
export function phoneModelSource(input: { modelReady: boolean; placement: EvePlacement; requesterDeviceId: string; sameWifiShare: boolean }): PhoneModelSource {
  if (input.modelReady) return 'ready';
  if (input.placement.place === 'device' && input.placement.deviceId !== input.requesterDeviceId) return 'ask-own-device';
  return input.sameWifiShare ? 'copy-same-wifi' : 'download';
}
