/** The worker holds model weights. Recorded audio stays in memory for one turn only. */
import { NOAH_VOICE_TEXT } from './noah-wish-voice.ts';
import type { startEveDictation } from './eve-dictation.ts';
import { eveVoiceLanguage } from './eve-voice-language.ts';

export const EVE_WHISPER_KEY = 'eve:whisper-large-v3-turbo:q8';
export type EveWhisperRequest = { install: boolean } | { samples: Float32Array; language: string; context?: boolean };
const unavailable = '音声モデルを準備できませんでした。通信と端末の空き容量を確認して、もう一度マイクを押してください。';

export function voiceEdit(draft: string, start: number, end: number, words: string) {
  const capacity = 3000 - draft.length + (end - start);
  const insert = words.slice(0, capacity).replace(/[\uD800-\uDBFF]$/u, '');
  return {
    value: insert ? draft.slice(0, start) + insert + draft.slice(end) : draft,
    cursor: start + insert.length,
    clipped: insert.length < words.length,
  };
}

// Reject silence and very short clicks before passing audio to an autoregressive model.
export function hasVoice(samples: Float32Array) {
  let voiced = 0;
  for (let i = 0; i + 320 <= samples.length; i += 320) {
    let energy = 0;
    for (let j = i; j < i + 320; j++) energy += samples[j] ** 2;
    if (energy > 320 * 0.003 ** 2 && ++voiced >= 6) return true;
  }
  return false;
}

// 16 kHz mono. Keep a short margin around the words and lift quiet recordings
// without amplifying the noise floor of silent clips.
export function prepareDictationAudio(input: Float32Array) {
  if (!hasVoice(input)) return null;
  let first = input.length, last = 0, peak = 0;
  for (let i = 0; i < input.length; i++) {
    const amplitude = Math.abs(input[i]);
    if (amplitude > 0.003) { first = Math.min(first, i); last = i; }
    peak = Math.max(peak, amplitude);
  }
  const clip = input.subarray(Math.max(0, first - 2400), last + 2401);
  const gain = Math.min(8, 0.85 / peak);
  const margin = Math.max(0, Math.min(16000, 30 * 16000 - clip.length));
  const offset = Math.floor(margin * 0.45);
  const padded = new Float32Array(clip.length + margin);
  for (let i = 0; i < clip.length; i++) padded[i + offset] = clip[i] * gain;
  return padded;
}

// Reuse the recorder stream. Never open a second microphone just to draw a meter.
function audioContextConstructor() {
  if (typeof AudioContext !== 'undefined') return AudioContext;
  return (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
}

function monitorInput(stream: MediaStream, report?: (level: number) => void, activity?: (rms: number) => void) {
  const Audio = audioContextConstructor();
  if ((!report && !activity) || !Audio) return;
  let audio: AudioContext | undefined;
  try {
    audio = new Audio();
    const analyser = audio.createAnalyser();
    analyser.fftSize = 1024;
    audio.createMediaStreamSource(stream).connect(analyser);
    const frame = new Float32Array(analyser.fftSize);
    void audio.resume().catch(() => {});
    const timer = setInterval(() => {
      if (audio?.state !== 'running') return;
      analyser.getFloatTimeDomainData(frame);
      let energy = 0;
      for (const sample of frame) energy += sample * sample;
      const rms = Math.sqrt(energy / frame.length);
      if (report) report(rms < 0.003 ? 0 : Math.min(1, Math.sqrt(rms * 6)));
      activity?.(rms);
    }, 80);
    return () => { clearInterval(timer); void audio?.close().catch(() => {}); };
  } catch { void audio?.close().catch(() => {}); return; }
}

export type EveWhisperListenOptions = {
  /** Stop after speech has been followed by this much silence. */
  autoEndSilenceMs?: number;
  /** Require this much above-threshold audio before silence can end the turn. */
  speechOnsetMs?: number;
};

export class EveWhisper {
  private worker?: Worker;
  private idle?: ReturnType<typeof setTimeout>;

  release() {
    clearTimeout(this.idle);
    this.worker?.terminate();
    this.worker = undefined;
  }

  private async request(signal: AbortSignal, input: EveWhisperRequest, progress?: (percent: number) => void) {
    signal.throwIfAborted();
    clearTimeout(this.idle);
    const worker = this.worker ??= new Worker(new URL('./eve-whisper-worker.ts', import.meta.url), { type: 'module' });
    const inference = 'samples' in input;
    try {
      return await new Promise<{ text: string; alternatives?: string[] }>((resolve, reject) => {
        function fail() { cleanup(); reject(Error(inference ? NOAH_VOICE_TEXT.failed : unavailable)); }
        const setup = 'install' in input && input.install;
        const timer = setTimeout(fail, inference ? 120_000 : setup ? 1_800_000 : 600_000);
        const cleanup = () => {
          clearTimeout(timer);
          signal.removeEventListener('abort', abort);
          worker.onmessage = worker.onerror = worker.onmessageerror = null;
        };
        function abort() { cleanup(); reject(signal.reason); }
        signal.addEventListener('abort', abort, { once: true });
        worker.onerror = worker.onmessageerror = fail;
        worker.onmessage = ({ data }) => {
          if (typeof data.percent === 'number') { progress?.(data.percent); return; }
          if (!data.ready && typeof data.text !== 'string') { fail(); return; }
          cleanup();
          resolve({ text: data.text ?? '', alternatives: data.alternatives });
        };
        try { worker.postMessage(input, inference ? [input.samples.buffer] : []); } catch { fail(); }
      });
    } catch (error) {
      if (worker === this.worker) this.release();
      throw error;
    } finally {
      if (worker === this.worker) this.idle = setTimeout(() => this.release(), 180_000);
    }
  }

  async prepare(signal: AbortSignal, install: boolean, progress?: (percent: number) => void) {
    if (this.worker) { progress?.(100); return; }
    await this.request(signal, { install }, progress);
    progress?.(100);
  }

  async listen(signal: AbortSignal, handlers: Parameters<typeof startEveDictation>[2], limitMs = 30_000, language = 'auto', context = false, progress?: (percent: number) => void, deviceId = '', options: EveWhisperListenOptions = {}) {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined' || typeof OfflineAudioContext === 'undefined')
      throw Error(NOAH_VOICE_TEXT.unsupported);
    if (options.autoEndSilenceMs !== undefined && !audioContextConstructor()) throw Error(NOAH_VOICE_TEXT.unsupported);
    signal.throwIfAborted();
    // 通話用の補正で短い音が変わらないよう、書き取りでは元の音に近い入力を求める。
    const stream = await navigator.mediaDevices.getUserMedia({ audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false,
    } }).catch(() => { throw Error('マイクの使用許可と接続を確認してください。'); });
    let unmeter: (() => void) | undefined;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      unmeter?.();
      stream.getTracks().forEach(track => track.stop());
    };
    const chunks: Blob[] = [];
    let timer: ReturnType<typeof setTimeout>;
    let recorder: MediaRecorder;
    let stopped = false;
    const cancel = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      recorder.onstop = recorder.onerror = recorder.ondataavailable = null;
      release();
      chunks.length = 0;
    };
    const stop = () => {
      if (stopped || signal.aborted) return;
      stopped = true;
      clearTimeout(timer);
      handlers.finishing?.();
      if (recorder.state !== 'inactive') recorder.stop();
      release();
    };
    try {
      signal.throwIfAborted();
      if (document.hidden) throw Error();
      const pcm = 'audio/webm;codecs=pcm';
      try {
        recorder = MediaRecorder.isTypeSupported?.(pcm)
          ? new MediaRecorder(stream, { mimeType: pcm }) : new MediaRecorder(stream);
      } catch {
        // A browser may advertise WebM PCM but reject it for the selected input device.
        recorder = new MediaRecorder(stream);
      }
      signal.addEventListener('abort', cancel, { once: true });
      const ready = this.prepare(signal, true, progress).then(() => true, () => false);
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { cancel(); handlers.ended(NOAH_VOICE_TEXT.failed); };
      recorder.onstop = async () => {
        const audio = new Blob(chunks, { type: recorder.mimeType });
        cancel();
        handlers.finishing?.();
        try {
          const decoder = new OfflineAudioContext(1, 1, 16_000);
          const decoded = await decoder.decodeAudioData(await audio.arrayBuffer());
          const samples = prepareDictationAudio(decoded.getChannelData(0));
          if (signal.aborted) return;
          if (!samples) { handlers.ended('音声が小さすぎます。マイクのミュートと入力先を確認してください。'); return; }
          if (!(await ready)) { if (!signal.aborted) handlers.ended(unavailable); return; }
          signal.throwIfAborted();
          const { text, alternatives } = await this.request(signal, { samples, language: eveVoiceLanguage(language), context });
          if (signal.aborted) return;
          if (text && context) handlers.heard(text, true, alternatives ?? []);
          else if (text) handlers.heard(text, true);
          handlers.ended(text ? undefined : NOAH_VOICE_TEXT.failed);
        } catch { if (!signal.aborted) handlers.ended(NOAH_VOICE_TEXT.failed); }
      };
      recorder.start();
      let aboveThresholdMs = 0;
      let sawSpeech = false;
      let lastActiveAt = 0;
      unmeter = monitorInput(stream, handlers.level, options.autoEndSilenceMs === undefined ? undefined : rms => {
        const now = Date.now();
        if (rms >= 0.006) {
          aboveThresholdMs += 80;
          if (sawSpeech || aboveThresholdMs >= (options.speechOnsetMs ?? 200)) {
            sawSpeech = true;
            lastActiveAt = now;
          }
        } else {
          aboveThresholdMs = 0;
          if (sawSpeech && now - lastActiveAt >= options.autoEndSilenceMs!) stop();
        }
      });
      timer = setTimeout(stop, limitMs);
      return stop;
    } catch {
      release();
      throw Error(NOAH_VOICE_TEXT.failed);
    }
  }
}
