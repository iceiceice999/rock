/** Eve の相談欄。音声は端末内でのみ認識し、言語データの取得は本人の操作に限る。 */
import type { LocalSpeech } from './mini-local-speech.ts';
import { NOAH_VOICE_TEXT } from './noah-wish-voice.ts';
import { EVE_AUTO_LANGUAGE, eveVoiceTag } from './eve-voice-language.ts';

type Quality = 'dictation' | 'command';
type Engine = LocalSpeech & {
  stop(): void;
  quality?: Quality;
  maxAlternatives?: number;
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
  level?: (value: number) => void;
  heard(text: string, final: boolean, alternatives?: string[]): void;
  ended(message?: string, reason?: 'ended' | 'timeout' | 'error'): void;
  offerInstall?(quality: Quality): void;
  finishing?(): void;
};

function options(quality: Quality, tag: string): Options {
  return { langs: [tag], processLocally: true, ...(quality === 'dictation' && { quality }) };
}

function unprepared(tag: string) {
  return tag === 'ja-JP' ? NOAH_VOICE_TEXT.unprepared
    : 'この言語を端末の中で聞き取る準備が、このブラウザにありません。キーボードのマイクで話してください。';
}

function recognition(browser: SpeechWindow) {
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

/** 取得後もマイクは始めない。 */
export async function installEveDictation(browser: Window, quality: Quality, language = 'ja'): Promise<boolean> {
  if (language === EVE_AUTO_LANGUAGE) return false;
  try { return await recognition(browser)?.install?.(options(quality, eveVoiceTag(language))) === true; }
  catch { return false; }
}

async function checkPacks(Recognizer: Recognizer, supportsQuality: boolean, signal: AbortSignal, tag: string) {
  // 2 種類の確認を合わせて 8 秒まで。確認中に会話を離れた場合も、マイクは開かない。
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  const interrupted = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    timer = setTimeout(() => reject(Error(unprepared(tag))), 8000);
  });
  async function check(quality: Quality) {
    signal.throwIfAborted();
    try { return await Recognizer.available?.(options(quality, tag)); }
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

function localEngine(Recognizer: Recognizer, tag: string) {
  const engine = new Recognizer();
  if (typeof engine.processLocally !== 'boolean') throw Error(NOAH_VOICE_TEXT.unsupported);
  engine.processLocally = true;
  if (!engine.processLocally) throw Error(NOAH_VOICE_TEXT.unsupported);
  engine.lang = tag;
  engine.continuous = true;
  engine.interimResults = true;
  try { engine.maxAlternatives = 3; } catch { /* 候補がなくても第一候補で続ける。 */ }
  if ('unspokenPunctuation' in engine) {
    try { engine.unspokenPunctuation = true; } catch { /* 句読点の補完は任意。 */ }
  }
  return engine;
}

/** 端末が返した別候補を一か所だけ使う。前後と区切りの空白は元の聞き取りを保つ。 */
function alternativeTexts(results: ArrayLike<{ [rank: number]: { transcript: string } }>, original: string) {
  const choices = new Set<string>();
  const first = original.trim();
  let offset = 0;
  for (let i = 0; i < results.length && choices.size < 4; i++) {
    const part = results[i];
    const end = offset + (part[0]?.transcript.length ?? 0);
    for (let rank = 1; rank < 3 && choices.size < 4; rank++) {
      const alternate = part[rank]?.transcript;
      if (!alternate?.trim()) continue;
      const text = (original.slice(0, offset) + alternate + original.slice(end)).trim();
      if (text !== first) choices.add(text);
    }
    offset = end;
  }
  return [...choices];
}

function addHints(engine: Engine, Phrase: SpeechWindow['SpeechRecognitionPhrase'], context: string) {
  if (!Phrase || !('phrases' in engine)) return false;
  try {
    const names = ['Eve', 'Noah', 'GPT', 'ChatGPT', 'Claude', 'GitHub', 'Codex'];
    // 直近の固有名詞や略語を少数だけ使う。会話本文をヒントにせず、認識結果の強制置換もしない。
    const words = context.slice(-640).replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+/gi, ' ').match(/[A-Za-z0-9_-]+/g) ?? [];
    const seen = new Set(names.map(name => name.toLowerCase()));
    let extras = 0;
    for (const word of words.reverse()) {
      if (!/^[A-Za-z][A-Za-z0-9-]{1,29}$/.test(word) || !/[A-Z]/.test(word) || seen.has(word.toLowerCase())) continue;
      seen.add(word.toLowerCase());
      names.push(word);
      if (++extras === 6) break;
    }
    engine.phrases = names.map(word => new Phrase(word, 2));
    return true;
  } catch { return false; }
}

export async function startEveDictation(browser: Window, signal: AbortSignal, handlers: Handlers, limitMs = 30_000, language = 'ja', context = ''): Promise<() => void> {
  signal.throwIfAborted();
  if (language === EVE_AUTO_LANGUAGE) throw Error('自動判定はオンライン音声入力で利用できます。認識方法をオンラインに切り替えてください。');
  const Recognizer = recognition(browser);
  if (!Recognizer?.available) throw Error(NOAH_VOICE_TEXT.unsupported);
  const tag = eveVoiceTag(language);
  let engine = localEngine(Recognizer, tag);
  const { dictation, standard } = await checkPacks(Recognizer, 'quality' in engine, signal, tag);
  signal.throwIfAborted();
  if (Recognizer.install && (dictation === 'downloadable' || standard === 'downloadable')) {
    handlers.offerInstall?.(dictation === 'downloadable' ? 'dictation' : 'command');
  }
  signal.throwIfAborted();
  if (dictation !== 'available' && standard !== 'available') throw Error(unprepared(tag));

  let closed = false, stopping = false, hasText = false, limitReached = false;
  let timer = setTimeout(() => { limitReached = true; stop(); }, limitMs);
  function detach() {
    engine.onresult = null;
    engine.onerror = null;
    engine.onend = null;
    try { engine.abort(); } catch { /* 既に終了している。 */ }
  }
  function close(message?: string, reason?: 'ended' | 'timeout' | 'error') {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
    detach();
    if (!signal.aborted) handlers.ended(message ?? (hasText ? undefined : NOAH_VOICE_TEXT.failed), reason);
  }
  function cancel() { close(); }
  function stop() {
    if (closed || stopping) return;
    stopping = true;
    clearTimeout(timer);
    // stop() の後にも語尾の確定結果が来る。end が来ない場合も入力欄を戻す。
    timer = setTimeout(() => close(undefined, limitReached ? 'timeout' : 'error'), 1800);
    handlers.finishing?.();
    try { engine.stop(); } catch { close(); }
  }
  const listen = (current: Engine, hints: boolean) => {
    if (dictation === 'available') current.quality = 'dictation';
    const hinted = hints && addHints(current, (browser as SpeechWindow).SpeechRecognitionPhrase, context);
    current.onresult = ({ results }) => {
      if (closed || current !== engine) return;
      // results は確定済みの文を含む全体。前回の途中の文を足すと二重になる。
      let text = '', final = true;
      for (let i = 0; i < results.length; i++) {
        text += results[i][0]?.transcript ?? '';
        final &&= results[i].isFinal;
      }
      const primary = text.trim();
      if (!primary && !hasText) return;
      hasText = !!primary;
      const choices = final && hasText ? alternativeTexts(results, text) : [];
      if (choices.length) handlers.heard(primary, true, choices);
      else handlers.heard(primary, final);
    };
    current.onend = () => { if (current === engine) close(undefined, limitReached ? 'timeout' : 'ended'); };
    current.onerror = ({ error }) => {
      if (closed || current !== engine) return;
      // 一部の端末は開始後に語彙ヒントを拒否する。発話前に限り、同じ制限時間内で一度だけやり直す。
      if (error === 'phrases-not-supported' && hinted && !stopping && !hasText) {
        detach();
        try { engine = localEngine(Recognizer, tag); listen(engine, false); } catch { close(NOAH_VOICE_TEXT.failed); }
        return;
      }
      if (error === 'no-speech' || (error === 'aborted' && stopping)) {
        close(undefined, limitReached ? 'timeout' : 'ended');
        return;
      }
      if (error === 'not-allowed' || error === 'service-not-allowed') close('マイクの使用を許可してから、もう一度お試しください。', 'error');
      else if (error === 'audio-capture') close('マイクを使えません。接続と入力設定を確認してください。', 'error');
      else close(undefined, 'error');
    };
    current.start();
  };
  signal.addEventListener('abort', cancel, { once: true });
  try { listen(engine, true); } catch { close(NOAH_VOICE_TEXT.failed); }
  return stop;
}
