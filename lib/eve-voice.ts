/**
 * Eve の声の会話（端末の中だけ）。
 *
 * 2026-12-04 の本人の頼み「完全に音声だけでやりたい」「話すと止まってくれる」の、最初の段。
 *  - Eve が、今の状態を 2 文以内の声で返す。
 *  - 人が話し始めたら、Eve は話すのをやめる（割り込み）。
 *  - Eve 自身の声をマイクが拾った物（こだま）は、依頼として受け取らない。
 *
 * 守る決まり:
 *  - 音声は端末の外へ出さない。読み上げは、端末内の声（localService）だけを使う。無ければ、黙って文字だけを出す。
 *  - 声は、実行の承認にしない（lib/rockstar-eve-interaction.ts の決まりのまま）。承認は、今までどおり本人が押す。
 *  - 録音しない。保存しない。
 * ここは通信も保存もしない。読み上げの部品は外から渡す（試験では偽物を渡す）。
 */

import type { EveInteractionState } from './rockstar-eve-interaction.ts';

/** 読み上げの部品。done は、読み終わった時と、止められた時の両方で 1 回だけ呼ぶ。 */
export type EveSynth = { speak(text: string, done: () => void): void; cancel(): void };

const firstSentence = (text: string, max: number) => {
  const line = text.replace(/\s+/gu, ' ').trim();
  const end = line.search(/[。．.!?！？]/u);
  const sentence = end >= 0 ? line.slice(0, end + 1) : line;
  return sentence.length > max ? `${sentence.slice(0, max)}…` : sentence;
};

/**
 * 今の状態を、Eve が声で言う形にする。2 文以内。言う事が無い時は空の文字。
 * 成果は、最初の 1 文だけを言う。全部は画面と成果一覧に残る。
 */
export function eveSpokenForm(state: Pick<EveInteractionState, 'phase' | 'request' | 'result' | 'message'>): string {
  switch (state.phase) {
    case 'disabled': return '';
    case 'listening': return 'はい。何を手伝いましょうか。';
    case 'review': return state.request.trim() ? `「${firstSentence(state.request, 60)}」でよいですか。よければ、確認を押してください。` : '';
    case 'creating': return '担当を用意しています。';
    case 'running': return '進めています。';
    case 'result': return state.result.trim() ? `できました。${firstSentence(state.result, 80)}` : 'できました。';
    default: return firstSentence(state.message, 80);
  }
}

const plain = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

/** 聞こえた文が、Eve が今言っている文の一部か（マイクが拾った Eve 自身の声か）。 */
export function eveIsEcho(heard: string, speaking: string): boolean {
  const a = plain(heard), b = plain(speaking);
  return a.length >= 2 && b.includes(a);
}

/** 読み終わってから、この間に聞こえた同じ文は、こだまとして捨てる。 */
export const EVE_ECHO_TAIL_MS = 800;

/**
 * 声の会話の進行役。
 *  - announce: 状態が変わった時に、声で言う（同じ事は 2 回言わない）。
 *  - partial: 途中の聞き取り。Eve が話している間に、こだまでない声が聞こえたら、すぐ黙る（割り込み）。
 *  - final: 確定した聞き取り。こだまなら null（捨てる）。それ以外は、そのまま返す（依頼として渡す）。
 */
export function createEveVoice(options: { synth: EveSynth | null; now?: () => number; echoTailMs?: number }) {
  const now = options.now ?? Date.now, tail = options.echoTailMs ?? EVE_ECHO_TAIL_MS;
  let speaking = false, current = '', endedAt = Number.NEGATIVE_INFINITY, lastSaid = '', turn = 0;
  const hush = () => {
    if (!speaking) return false;
    speaking = false;
    endedAt = now();
    turn += 1;
    options.synth?.cancel();
    return true;
  };
  const echo = (text: string) => (speaking || now() - endedAt < tail) && eveIsEcho(text, current);
  return {
    get speaking() { return speaking; },
    /** 声で言ったら true。声の部品が無い時・言う事が無い時・同じ事を言ったばかりの時は false。 */
    announce(state: Pick<EveInteractionState, 'phase' | 'request' | 'result' | 'message'>): boolean {
      const text = eveSpokenForm(state);
      const key = `${state.phase}\u0000${text}`;
      if (!options.synth || !text || key === lastSaid) return false;
      lastSaid = key;
      hush();
      const mine = ++turn;
      speaking = true;
      current = text;
      options.synth.speak(text, () => {
        if (mine !== turn) return;
        speaking = false;
        endedAt = now();
      });
      return true;
    },
    /** 割り込んだら true。 */
    partial(text: string): boolean {
      if (!speaking || typeof text !== 'string' || plain(text).length < 2 || eveIsEcho(text, current)) return false;
      return hush();
    },
    final(text: string): string | null {
      if (typeof text !== 'string' || !text.trim()) return null;
      if (echo(text)) return null;
      hush();
      return text;
    },
    /** 待ち受けを止めた時。次に同じ状態になったら、もう一度言えるようにする。 */
    stop() {
      hush();
      lastSaid = '';
    },
  };
}

type VoiceLike = { lang: string; localService: boolean };
type UtteranceLike = { voice: unknown; lang: string; onend: null | (() => void); onerror: null | (() => void) };
type SynthEngineLike = { getVoices(): VoiceLike[]; speak(utterance: never): void; cancel(): void };

/**
 * ブラウザーの読み上げを、端末内の日本語の声だけで使う部品にする。
 * 端末内の声（localService）が無い時は null を返す。外の読み上げには切り替えない。
 */
export function eveLocalSynth(engine: SynthEngineLike | undefined, Utterance: (new (text: string) => UtteranceLike) | undefined): EveSynth | null {
  if (!engine || !Utterance) return null;
  const pick = () => engine.getVoices().find((voice) => voice.localService === true && voice.lang.toLowerCase().startsWith('ja')) ?? null;
  if (!pick()) return null;
  return {
    speak(text, done) {
      const voice = pick();
      if (!voice) { done(); return; }
      const utterance = new Utterance(text);
      let finished = false;
      const end = () => { if (!finished) { finished = true; done(); } };
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.onend = end;
      utterance.onerror = end;
      engine.cancel();
      engine.speak(utterance as never);
    },
    cancel() { engine.cancel(); },
  };
}
