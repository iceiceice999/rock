import type { startEveDictation } from './eve-dictation.ts';
import { EVE_AUTO_LANGUAGE, eveVoiceLanguage } from './eve-voice-language.ts';
import { NOAH_VOICE_TEXT } from './noah-wish-voice.ts';

type Handlers = Parameters<typeof startEveDictation>[2];
type SonioxToken = { text?: unknown; is_final?: unknown; language?: unknown };
type SonioxMessage = { tokens?: SonioxToken[]; finished?: boolean; error_code?: number; error_message?: string };

const SONIOX_WS = 'wss://stt-rt.soniox.com/transcribe-websocket';

function userMessage(status?: number) {
  if (status === 401) return 'オンライン音声認識の認証が切れました。もう一度開始してください。';
  if (status === 402 || status === 403) return 'オンライン音声認識の利用設定または上限を確認してください。';
  return 'オンライン音声認識が途切れました。通信を確認して、もう一度お試しください。';
}

/** Stream browser WebM/Opus audio to Soniox with a short-lived credential. */
export async function startEveSoniox(
  signal: AbortSignal,
  handlers: Handlers,
  limitMs = 30_000,
  language = EVE_AUTO_LANGUAGE,
): Promise<() => void> {
  signal.throwIfAborted();
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
    throw Error('このブラウザーはオンライン音声入力に対応していません。');

  const mimeType = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus']
    .find(type => MediaRecorder.isTypeSupported?.(type));
  if (!mimeType) throw Error('このブラウザーはオンライン音声形式に対応していません。');

  const credentialResponse = await fetch('/api/eve/voice-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
  });
  const credential = await credentialResponse.json().catch(() => ({})) as { api_key?: string; error?: string };
  if (!credentialResponse.ok || !credential.api_key)
    throw Error(credential.error || 'オンライン音声認識の接続情報を取得できませんでした。');
  signal.throwIfAborted();

  const stream = await navigator.mediaDevices.getUserMedia({ audio: {
    channelCount: 1,
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  } }).catch(() => { throw Error('マイクの使用許可と接続を確認してください。'); });
  if (signal.aborted) {
    stream.getTracks().forEach(track => track.stop());
    signal.throwIfAborted();
  }

  let recorder: MediaRecorder;
  try { recorder = new MediaRecorder(stream, { mimeType }); }
  catch {
    stream.getTracks().forEach(track => track.stop());
    throw Error('このブラウザーで音声を録音できません。');
  }

  let socket: WebSocket;
  try { socket = new WebSocket(SONIOX_WS, ['soniox-api-key', credential.api_key]); }
  catch {
    stream.getTracks().forEach(track => track.stop());
    throw Error('オンライン音声認識へ接続できません。');
  }

  return await new Promise<() => void>((resolve, reject) => {
    let started = false, closed = false, stopping = false, hasText = false;
    let confirmed = '', provisional = '';
    let connectTimer: ReturnType<typeof setTimeout> | undefined;
    let limitTimer: ReturnType<typeof setTimeout> | undefined;
    let finishTimer: ReturnType<typeof setTimeout> | undefined;

    const detach = () => {
      clearTimeout(connectTimer); clearTimeout(limitTimer); clearTimeout(finishTimer);
      signal.removeEventListener('abort', abort);
      recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
      stream.getTracks().forEach(track => track.stop());
      if (recorder.state !== 'inactive') { try { recorder.stop(); } catch { /* Recorder is already stopping. */ } }
    };
    const finish = (message?: string, report = true) => {
      if (closed) return;
      closed = true;
      detach();
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        try { socket.close(); } catch { /* The connection already closed. */ }
      }
      if (report && !signal.aborted) handlers.ended(message ?? (hasText ? undefined : NOAH_VOICE_TEXT.failed));
    };
    const fail = (message: string) => {
      if (closed) return;
      if (!started) {
        closed = true;
        detach();
        try { socket.close(); } catch { /* The connection already closed. */ }
        reject(Error(message));
      } else finish(message);
    };
    const abort = () => finish(undefined, false);
    signal.addEventListener('abort', abort, { once: true });

    const stop = () => {
      if (closed || stopping) return;
      stopping = true;
      clearTimeout(limitTimer);
      handlers.finishing?.();
      finishTimer = setTimeout(() => finish(undefined), 5_000);
      if (recorder.state === 'inactive') {
        if (socket.readyState === WebSocket.OPEN) socket.send('');
        else finish(userMessage());
        return;
      }
      try { recorder.stop(); } catch { finish(userMessage()); }
    };

    recorder.ondataavailable = event => {
      if (closed || !event.data.size || socket.readyState !== WebSocket.OPEN) return;
      try { socket.send(event.data); } catch { fail(userMessage()); }
    };
    recorder.onerror = () => fail('マイクの音声を読み取れませんでした。');
    recorder.onstop = () => {
      if (closed) return;
      if (socket.readyState !== WebSocket.OPEN) { finish(userMessage()); return; }
      try { socket.send(''); } catch { finish(userMessage()); }
    };

    socket.onopen = () => {
      if (closed || signal.aborted) { finish(undefined, false); return; }
      const code = eveVoiceLanguage(language);
      socket.send(JSON.stringify({
        model: 'stt-rt-v6',
        audio_format: 'auto',
        ...(code !== EVE_AUTO_LANGUAGE && { language_hints: [code] }),
        enable_language_identification: true,
        enable_endpoint_detection: true,
        max_endpoint_delay_ms: 1200,
      }));
      try { recorder.start(200); }
      catch { fail('マイクの音声を読み取れませんでした。'); return; }
      started = true;
      clearTimeout(connectTimer);
      limitTimer = setTimeout(stop, limitMs);
      resolve(stop);
    };
    socket.onmessage = event => {
      if (closed || typeof event.data !== 'string') return;
      let data: SonioxMessage;
      try { data = JSON.parse(event.data) as SonioxMessage; } catch { return; }
      if (typeof data.error_code === 'number') { fail(userMessage(data.error_code)); return; }
      if (Array.isArray(data.tokens)) {
        let finalized = '', current = '';
        for (const token of data.tokens) {
          if (typeof token.text !== 'string') continue;
          if (token.is_final === true) finalized += token.text;
          else current += token.text;
        }
        if (finalized) confirmed += finalized;
        provisional = current;
        const text = (confirmed + provisional).trim();
        if (text) {
          hasText = true;
          handlers.heard(text, !provisional);
        }
      }
      if (data.finished) finish(undefined);
    };
    socket.onerror = () => fail(userMessage());
    socket.onclose = () => {
      if (!closed) finish(stopping ? undefined : userMessage());
    };
    connectTimer = setTimeout(() => fail('オンライン音声認識の接続が時間切れになりました。'), 10_000);
  });
}
