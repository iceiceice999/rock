/** Eve の相談欄。音声は端末内でのみ認識し、言語データの取得は本人の操作に限る。 */
import type { LocalSpeech } from './mini-local-speech.ts';
import { NOAH_VOICE_TEXT } from './noah-wish-voice.ts';

type Quality = 'dictation' | 'command';
type Engine = LocalSpeech & {
  stop(): void;
  quality?: Quality;
  unspokenPunctuation?: boolean;
  phrases?: unknown[];
};
type Options = { langs: string[]; processLocally: true; quality?: Quality };
type Recognizer = {
  new(): Engine;
  available?(options: Options): Promise<string>;
  install?(options: Options): Promise<boolean>;
};
type SpeechWindow = Window & {
  SpeechRecognition?: Recognizer;
  webkitSpeechRecognition?: Recognizer;
  SpeechRecognitionPhrase?: new (phrase: string, boost: number) => unknown;
};
type Handlers = {
  heard(text: string, final: boolean): void;
  ended(message?: string): void;
  offerInstall?(quality: Quality): void;
  finishing?(): void;
};

function options(quality: Quality): Options {
  return { langs: ['ja-JP'], processLocally: true, ...(quality === 'dictation' && { quality }) };
}

function recognition(browser: SpeechWindow) {
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

/** 取得後もマイクは始めない。 */
export async function installEveDictation(browser: Window, quality: Quality): Promise<boolean> {
  try { return await recognition(browser)?.install?.(options(quality)) === true; }
  catch { return false; }
}

async function checkPacks(Recognizer: Recognizer, supportsQuality: boolean, signal: AbortSignal) {
  // 2 種類の確認を合わせて 8 秒まで。確認中に会話を離れた場合も、マイクは開かない。
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  const interrupted = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    timer = setTimeout(() => reject(Error(NOAH_VOICE_TEXT.unprepared)), 8000);
  });
  async function check(quality: Quality) {
    signal.throwIfAborted();
    try { return await Recognizer.available?.(options(quality)); }
    catch { return 'unavailable'; }
  }
  try {
    const dictation = supportsQuality ? await Promise.race([check('dictation'), interrupted]) : 'unavailable';
    const standard = dictation === 'available' ? undefined : await Promise.race([check('command'), interrupted]);
    return { dictation, standard };
  } finally {
    clearTimeout(timer);
    if (cancel) signal.removeEventListener('abort', cancel);
  }
}

function localEngine(Recognizer: Recognizer) {
  const engine = new Recognizer();
  if (typeof engine.processLocally !== 'boolean') throw Error(NOAH_VOICE_TEXT.unsupported);
  engine.processLocally = true;
  if (!engine.processLocally) throw Error(NOAH_VOICE_TEXT.unsupported);
  engine.lang = 'ja-JP';
  engine.continuous = true;
  engine.interimResults = true;
  if ('unspokenPunctuation' in engine) {
    try { engine.unspokenPunctuation = true; } catch { /* 句読点の補完は任意。 */ }
  }
  return engine;
}

function addHints(engine: Engine, Phrase: SpeechWindow['SpeechRecognitionPhrase']) {
  if (!Phrase || !('phrases' in engine)) return false;
  try {
    engine.phrases = ['Eve', 'Noah', 'GPT', 'ChatGPT', 'Claude', 'GitHub', 'Codex'].map(word => new Phrase(word, 2));
    return true;
  } catch { return false; }
}

export async function startEveDictation(browser: Window, signal: AbortSignal, handlers: Handlers, limitMs = 30_000): Promise<() => void> {
  signal.throwIfAborted();
  const Recognizer = recognition(browser);
  if (!Recognizer?.available) throw Error(NOAH_VOICE_TEXT.unsupported);
  let engine = localEngine(Recognizer);
  const { dictation, standard } = await checkPacks(Recognizer, 'quality' in engine, signal);
  signal.throwIfAborted();
  if (Recognizer.install && (dictation === 'downloadable' || standard === 'downloadable')) {
    handlers.offerInstall?.(dictation === 'downloadable' ? 'dictation' : 'command');
  }
  signal.throwIfAborted();
  if (dictation !== 'available' && standard !== 'available') throw Error(NOAH_VOICE_TEXT.unprepared);

  let closed = false, stopping = false, hasText = false;
  let timer = setTimeout(stop, limitMs);
  function detach() {
    engine.onresult = null;
    engine.onerror = null;
    engine.onend = null;
    try { engine.abort(); } catch { /* 既に終了している。 */ }
  }
  function close(message?: string) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
    detach();
    if (!signal.aborted) handlers.ended(message ?? (hasText ? undefined : NOAH_VOICE_TEXT.failed));
  }
  function cancel() { close(); }
  function stop() {
    if (closed || stopping) return;
    stopping = true;
    clearTimeout(timer);
    // stop() の後にも語尾の確定結果が来る。end が来ない場合も入力欄を戻す。
    timer = setTimeout(close, 1800);
    handlers.finishing?.();
    try { engine.stop(); } catch { close(); }
  }
  const listen = (current: Engine, hints: boolean) => {
    if (dictation === 'available') current.quality = 'dictation';
    const hinted = hints && addHints(current, (browser as SpeechWindow).SpeechRecognitionPhrase);
    current.onresult = ({ results }) => {
      if (closed || current !== engine) return;
      // results は確定済みの文を含む全体。前回の途中の文を足すと二重になる。
      let text = '', final = true;
      for (let i = 0; i < results.length; i++) {
        text += results[i][0]?.transcript ?? '';
        final &&= results[i].isFinal;
      }
      text = text.trim();
      if (!text && !hasText) return;
      hasText = !!text;
      handlers.heard(text, final);
    };
    current.onend = () => { if (current === engine) close(); };
    current.onerror = ({ error }) => {
      if (closed || current !== engine) return;
      // 一部の端末は開始後に語彙ヒントを拒否する。発話前に限り、同じ制限時間内で一度だけやり直す。
      if (error === 'phrases-not-supported' && hinted && !stopping && !hasText) {
        detach();
        try { engine = localEngine(Recognizer); listen(engine, false); } catch { close(NOAH_VOICE_TEXT.failed); }
        return;
      }
      if (error === 'not-allowed' || error === 'service-not-allowed') close('マイクの使用を許可してから、もう一度お試しください。');
      else if (error === 'audio-capture') close('マイクを使えません。接続と入力設定を確認してください。');
      else close();
    };
    current.start();
  };
  signal.addEventListener('abort', cancel, { once: true });
  try { listen(engine, true); } catch { close(NOAH_VOICE_TEXT.failed); }
  return stop;
}
