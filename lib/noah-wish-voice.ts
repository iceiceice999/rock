/**
 * 願いを声で言う（docs/services/noah-wish.md の 5 章）。
 *
 * 本人の指示（2026-12-04）「携帯の音声から」「考えるだけで、話すだけで」。
 * 決まりは、今ある声の入口と同じ（lib/mini-local-speech.ts）: 声は、端末の中だけで文字にする。外の音声認識には切り替えない。言葉の追加データも、勝手には落とさない。
 * 端末の中で聞き取れないブラウザでは、文字の欄に移って、キーボードのマイク（端末の音声入力）を使ってもらう。
 * 1 回話したら終わる（聞き続けない）。最長 30 秒。
 */

import type { LocalSpeech, LocalSpeechConstructor } from './mini-local-speech.ts';

export const NOAH_VOICE_TEXT = {
  unsupported: 'このブラウザでは、端末の中だけで声を聞き取れません。キーボードのマイクで話してください。',
  unprepared: '日本語を端末の中で聞き取る準備が、このブラウザにありません。キーボードのマイクで話してください。',
  failed: '聞き取れませんでした。もう一度話すか、文字で書いてください。',
} as const;

export type NoahVoiceHandlers = {
  /** 聞き取った文。final が false の間は、途中の文。 */
  heard: (text: string, final: boolean) => void;
  /** 終わった時。message がある時は、うまく行かなかった理由。 */
  ended: (message?: string) => void;
};

/** 聞き取りを始める。止める関数を返す。端末の中で聞き取れない時は、理由の文を投げる（呼ぶ側は、文字の欄へ移す）。 */
export async function startNoahWishVoice(Recognizer: LocalSpeechConstructor | undefined, handlers: NoahVoiceHandlers, limitMs = 30_000): Promise<() => void> {
  if (!Recognizer?.available) throw Error(NOAH_VOICE_TEXT.unsupported);
  const engine = new Recognizer();
  if (typeof (engine as Partial<LocalSpeech>).processLocally !== 'boolean') { engine.abort(); throw Error(NOAH_VOICE_TEXT.unsupported); }
  engine.processLocally = true; engine.lang = 'ja-JP'; engine.continuous = false; engine.interimResults = true;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  let availability: string;
  try {
    availability = await Promise.race([
      Recognizer.available({ langs: ['ja-JP'], processLocally: true }),
      new Promise<never>((_, reject) => { waiting = setTimeout(() => reject(Error('timeout')), 8000); }),
    ]);
  } catch { engine.abort(); throw Error(NOAH_VOICE_TEXT.unprepared); } finally { clearTimeout(waiting); }
  if (availability !== 'available') { engine.abort(); throw Error(NOAH_VOICE_TEXT.unprepared); }
  let closed = false, said = '';
  let lease: ReturnType<typeof setTimeout> | undefined;
  const close = (message?: string) => {
    if (closed) return;
    closed = true; clearTimeout(lease);
    engine.onresult = null; engine.onerror = null; engine.onend = null;
    try { engine.abort(); } catch { /* 止まっている時は、何もしない。 */ }
    handlers.ended(message);
  };
  engine.onresult = (event) => {
    if (closed) return;
    let text = '', final = true;
    for (let index = 0; index < event.results.length; index++) { text += event.results[index][0].transcript; final &&= event.results[index].isFinal; }
    said = text.trim();
    handlers.heard(said, final);
  };
  engine.onerror = () => close(said ? undefined : NOAH_VOICE_TEXT.failed);
  engine.onend = () => close(said ? undefined : NOAH_VOICE_TEXT.failed);
  lease = setTimeout(() => close(said ? undefined : NOAH_VOICE_TEXT.failed), limitMs);
  try { engine.start(); } catch { close(NOAH_VOICE_TEXT.failed); }
  return () => close();
}
