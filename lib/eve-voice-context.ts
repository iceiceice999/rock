import { safeVoiceSuggestion } from './eve-proofread.ts';
import { voiceAlternatives } from './eve-voice-alternatives.ts';

export const EVE_CONTEXT_KEY = 'eve:voice-context:qwen3-0.6b:q8';
export const EVE_LANGUAGE_KEY = 'eve:voice-language';

export type VoicePassage = { text: string; before: string; after: string; language: string; alternatives: string[] };
export type VoiceRequest = { install: true } | VoicePassage;

// Only the words next to this selection can inform the suggestion. No conversation history.
export function voicePassage(text: string, draft: string, start: number, end: number, language: string, heard: string[] = []): VoicePassage {
  const choices = [...heard.slice(0, 4), ...voiceAlternatives(text, language)];
  const checked = choices.map(value => safeVoiceSuggestion(text, value, language)).filter((s): s is string => !!s);
  const alternatives = Array.from(new Set(checked)).slice(0, 6);
  return { text, before: draft.slice(Math.max(0, start - 96), start), after: draft.slice(end, end + 64), language, alternatives };
}

// A short-lived worker keeps the two large inference sessions from sharing memory.
// Installation never receives a transcript. Every correction runs from the local cache.
export async function eveVoiceContext(signal: AbortSignal, input: VoiceRequest, progress?: (percent: number) => void) {
  signal.throwIfAborted();
  const install = 'install' in input;
  if ('alternatives' in input && !input.alternatives.length) return;
  const worker = new Worker(new URL('./eve-voice-context-worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<string | undefined>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
      };
      function abort() { cleanup(); reject(signal.reason); }
      function fail() { cleanup(); reject(Error('voice-context')); }
      const timer = setTimeout(fail, install ? 600_000 : 120_000);
      signal.addEventListener('abort', abort, { once: true });
      worker.onerror = worker.onmessageerror = fail;
      worker.onmessage = ({ data }) => {
        if (typeof data.percent === 'number') { progress?.(data.percent); return; }
        cleanup();
        if ('install' in input && data.ready) resolve(undefined);
        else if ('text' in input && typeof data.text === 'string') {
          resolve(input.alternatives.includes(data.text) ? safeVoiceSuggestion(input.text, data.text, input.language) : undefined);
        }
        else fail();
      };
      try { worker.postMessage(input); } catch { fail(); }
    });
  } finally {
    worker.terminate();
  }
}
