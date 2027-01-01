/** Local-only voice input and output for a continuous Eve conversation. */

import { eveIsEcho, EVE_ECHO_TAIL_MS, eveLocalSynth, type EveSynth } from './eve-voice.ts';
import { startEveDictation } from './eve-dictation.ts';
import { NOAH_VOICE_TEXT } from './noah-wish-voice.ts';
import { EveWhisper, type EveWhisperListenOptions } from './eve-whisper.ts';

export type EveLiveVoicePhase = 'preparing' | 'listening' | 'muted' | 'stopped';
type StopInput = () => void;
type InputHandlers = {
  level?: (value: number) => void;
  heard(text: string, final: boolean, alternatives?: string[]): void;
  ended(message?: string, reason?: 'ended' | 'timeout' | 'error'): void;
  offerInstall?(quality: 'dictation' | 'command'): void;
  finishing?(): void;
};
type WhisperLike = {
  prepare(signal: AbortSignal, install: boolean, progress?: (percent: number) => void): Promise<void>;
  release?(): void;
  listen(
    signal: AbortSignal,
    handlers: InputHandlers,
    limitMs?: number,
    language?: string,
    context?: boolean,
    progress?: (percent: number) => void,
    deviceId?: string,
    options?: EveWhisperListenOptions,
  ): Promise<StopInput>;
};
type LocalStarter = (signal: AbortSignal, handlers: InputHandlers) => Promise<StopInput>;

export const EVE_LIVE_VOICE_DOWNLOAD_MESSAGE = '端末内Whisperの初回準備には約1.1 GBの取得が必要です。';
export const EVE_LIVE_VOICE_WHISPER_OPTIONS: EveWhisperListenOptions = { autoEndSilenceMs: 850, speechOnsetMs: 200 };

export type EveLiveVoiceOptions = {
  onPartial(text: string): void;
  onText(text: string): void;
  onPhase(phase: EveLiveVoicePhase): void;
  onSpeaking(value: boolean): void;
  onNotice(message: string): void;
  allowWhisperDownload?: boolean;
  onDownloadRequired?: () => void;
  /** Optional local-only test seams. */
  browser?: Window;
  synth?: EveSynth | null;
  whisper?: WhisperLike | null;
  startLocal?: LocalStarter;
  supportsWhisper?: () => boolean;
  now?: () => number;
};

function errorText(error: unknown) {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : '';
}

function localSpeechUnavailable(error: unknown) {
  const message = errorText(error);
  return message === NOAH_VOICE_TEXT.unsupported
    || message === NOAH_VOICE_TEXT.unprepared
    || /端末の中で聞き取る準備|この言語を端末の中で聞き取る準備/u.test(message);
}

function whisperAvailable() {
  const hasAudioContext = typeof AudioContext !== 'undefined'
    || typeof (globalThis as typeof globalThis & { webkitAudioContext?: unknown }).webkitAudioContext !== 'undefined';
  return typeof Worker !== 'undefined'
    && typeof MediaRecorder !== 'undefined'
    && typeof OfflineAudioContext !== 'undefined'
    && hasAudioContext
    && typeof navigator !== 'undefined'
    && !!navigator.mediaDevices?.getUserMedia;
}

/**
 * Keep the microphone and local synthesis in one cancellable session. Browser
 * recognition is preferred; Whisper is used only when browser-local speech is
 * unavailable and the local model is cached or its download was explicitly
 * allowed by the caller.
 */
export function createEveLiveVoice(options: EveLiveVoiceOptions) {
  const browser = options.browser ?? (typeof window === 'undefined' ? undefined : window);
  const whisper = options.whisper === undefined ? new EveWhisper() : options.whisper;
  const startLocal: LocalStarter = options.startLocal ?? ((signal, handlers) => {
    if (!browser) throw Error(NOAH_VOICE_TEXT.unsupported);
    // Japanese is preferred and the existing dictation path never installs a
    // browser language pack without an explicit user action.
    return startEveDictation(browser, signal, handlers, 30_000, 'ja');
  });
  const now = options.now ?? Date.now;

  let active = false;
  let muted = false;
  let run = 0;
  let segment = 0;
  let currentController: AbortController | undefined;
  let currentStop: StopInput | undefined;
  let restartTimer: ReturnType<typeof setTimeout> | undefined;
  let quickEnds = 0;
  let phase: EveLiveVoicePhase | undefined;
  let speaking = false;
  let currentSpeech = '';
  let endedAt = Number.NEGATIVE_INFINITY;
  let speechTurn = 0;
  let activeSynth: EveSynth | null = null;

  const setPhase = (next: EveLiveVoicePhase) => {
    if (phase === next) return;
    phase = next;
    options.onPhase(next);
  };
  const valid = (id: number) => active && !muted && run === id;

  function scheduleRestart(id: number, segmentStartedAt: number, heard = false) {
    clearTimeout(restartTimer);
    const endedQuickly = !heard && now() - segmentStartedAt < 1000;
    quickEnds = endedQuickly ? quickEnds + 1 : 0;
    if (quickEnds >= 6) {
      finish('音声の聞き取りがすぐに終了しました。マイクの状態を確認して、もう一度お試しください。');
      return;
    }
    const delay = endedQuickly ? Math.min(1200, 150 * (2 ** (quickEnds - 1))) : 100;
    restartTimer = setTimeout(() => {
      restartTimer = undefined;
      if (valid(id)) void startSegment(id);
    }, delay);
  }

  function hush() {
    if (!speaking) return;
    speaking = false;
    endedAt = now();
    speechTurn += 1;
    const current = activeSynth;
    activeSynth = null;
    current?.cancel();
    options.onSpeaking(false);
  }

  function releaseWhisper() { whisper?.release?.(); }

  function finish(message?: string) {
    if (!active) return;
    active = false;
    muted = false;
    run += 1;
    clearTimeout(restartTimer);
    restartTimer = undefined;
    currentController?.abort();
    currentController = undefined;
    const stop = currentStop;
    currentStop = undefined;
    stop?.();
    hush();
    options.onPartial('');
    releaseWhisper();
    if (message) options.onNotice(message);
    setPhase('stopped');
  }

  function isEcho(text: string) {
    return (speaking || now() - endedAt < EVE_ECHO_TAIL_MS) && eveIsEcho(text, currentSpeech);
  }

  async function startWhisper(id: number, signal: AbortSignal, handlers: InputHandlers) {
    if (!whisper || !(options.supportsWhisper ?? whisperAvailable)()) {
      finish('この端末では音声入力を使えません。画面の文字入力から続けてください。');
      return;
    }
    const allowDownload = options.allowWhisperDownload === true;
    let lastNoticePercent = -10;
    if (allowDownload) options.onNotice('端末内Whisperを準備しています。');
    try {
      await whisper.prepare(signal, allowDownload, percent => {
        if (!allowDownload || !valid(id) || signal.aborted) return;
        const value = Math.max(0, Math.min(100, Math.round(percent / 10) * 10));
        if (value === lastNoticePercent) return;
        lastNoticePercent = value;
        options.onNotice(value >= 100
          ? '端末内Whisperの準備ができました。'
          : `端末内Whisperを準備しています。${value}%`);
      });
      if (!valid(id) || signal.aborted) return;
      try {
        const stop = await whisper.listen(
          signal,
          handlers,
          30_000,
          'auto',
          false,
          undefined,
          '',
          EVE_LIVE_VOICE_WHISPER_OPTIONS,
        );
        if (!valid(id) || signal.aborted) { stop(); return; }
        currentStop = stop;
        setPhase('listening');
      } catch (error) {
        if (!valid(id) || signal.aborted) return;
        finish(errorText(error) || NOAH_VOICE_TEXT.failed);
      }
    } catch {
      if (!valid(id) || signal.aborted) return;
      if (!allowDownload) {
        options.onNotice(`${EVE_LIVE_VOICE_DOWNLOAD_MESSAGE} 音声は端末内で処理します。`);
        options.onDownloadRequired?.();
        finish();
      } else {
        finish('音声モデルを準備できませんでした。通信と端末の空き容量を確認してください。');
      }
    }
  }

  async function startSegment(id: number) {
    if (!valid(id)) return;
    const segmentId = ++segment;
    const controller = new AbortController();
    const segmentStartedAt = now();
    currentController = controller;
    let backend: 'browser' | 'whisper' = 'browser';
    let inputStop: StopInput | undefined;
    let ended = false;
    let lastFinal = '';
    let lastPartial = '';

    const handlers: InputHandlers = {
      heard(text, final) {
        if (!valid(id) || segmentId !== segment || controller.signal.aborted) return;
        const value = text.trim();
        if (!value || isEcho(value)) return;
        quickEnds = 0;
        if (speaking) hush();
        if (!final) {
          lastPartial = value;
          options.onPartial(value);
          return;
        }
        if (value === lastFinal) return;
        lastFinal = value;
        lastPartial = '';
        options.onPartial('');
        options.onText(value);
        // Browser SpeechRecognition can otherwise keep the complete transcript
        // in its result list. Reopen after its final event to begin a fresh turn.
        if (backend === 'browser') inputStop?.();
      },
      ended(message, reason) {
        if (!valid(id) || segmentId !== segment || ended) return;
        ended = true;
        currentStop = undefined;
        if (backend === 'browser' && lastPartial && lastPartial !== lastFinal) options.onPartial('');
        const quietTurn = message && backend === 'whisper' && /音声が小さすぎます/u.test(message);
        const idleBrowserTurn = message === NOAH_VOICE_TEXT.failed && backend === 'browser'
          && (reason === 'ended' || reason === 'timeout');
        if (quietTurn || idleBrowserTurn) {
          scheduleRestart(id, segmentStartedAt);
          return;
        }
        if (message) { finish(message); return; }
        // Interim recognition is never promoted to a final transcript when a
        // recognizer closes or the owner stops the session.
        scheduleRestart(id, segmentStartedAt, !!lastFinal);
      },
      finishing() { if (backend === 'whisper' && valid(id) && segmentId === segment) setPhase('preparing'); },
    };

    try {
      try {
        inputStop = await startLocal(controller.signal, handlers);
      } catch (error) {
        if (!valid(id) || controller.signal.aborted) return;
        if (!localSpeechUnavailable(error)) { finish(errorText(error) || NOAH_VOICE_TEXT.failed); return; }
        backend = 'whisper';
        setPhase('preparing');
        await startWhisper(id, controller.signal, handlers);
        return;
      }
      if (!valid(id) || controller.signal.aborted || segmentId !== segment) {
        inputStop();
        return;
      }
      currentStop = inputStop;
      setPhase('listening');
    } catch (error) {
      if (valid(id) && !controller.signal.aborted) finish(errorText(error) || NOAH_VOICE_TEXT.failed);
    }
  }

  function start() {
    if (active && !muted) return Promise.resolve();
    active = true;
    const id = ++run;
    if (muted) { setPhase('muted'); return Promise.resolve(); }
    setPhase('preparing');
    return startSegment(id);
  }

  function stop() {
    if (!active && phase === 'stopped') return;
    active = false;
    muted = false;
    run += 1;
    clearTimeout(restartTimer);
    restartTimer = undefined;
    currentController?.abort();
    currentController = undefined;
    const inputStop = currentStop;
    currentStop = undefined;
    inputStop?.();
    hush();
    options.onPartial('');
    releaseWhisper();
    setPhase('stopped');
  }

  function setMuted(value: boolean) {
    const next = value === true;
    if (muted === next) return;
    muted = next;
    run += 1;
    clearTimeout(restartTimer);
    restartTimer = undefined;
    currentController?.abort();
    currentController = undefined;
    const inputStop = currentStop;
    currentStop = undefined;
    inputStop?.();
    if (next) setPhase('muted');
    else if (active) {
      const id = run;
      setPhase('preparing');
      void startSegment(id);
    } else setPhase('stopped');
  }

  function say(text: string) {
    const value = text.trim();
    if (!active || !value) return;
    hush();
    const utterance = browser as (Window & { SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance }) | undefined;
    const synth = options.synth !== undefined
      ? options.synth
      : browser ? eveLocalSynth(browser.speechSynthesis, utterance?.SpeechSynthesisUtterance) : null;
    if (!synth) { options.onNotice('端末内の日本語の声が見つからないため、返答を文字で表示します。'); return; }
    activeSynth = synth;
    currentSpeech = value;
    const mine = ++speechTurn;
    speaking = true;
    options.onSpeaking(true);
    try {
      synth.speak(value, () => {
        if (mine !== speechTurn) return;
        speaking = false;
        endedAt = now();
        options.onSpeaking(false);
      });
    } catch {
      if (mine === speechTurn) {
        speaking = false;
        endedAt = now();
        options.onSpeaking(false);
      }
    }
  }

  return { start, stop, setMuted, say, hush };
}
