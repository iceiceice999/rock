import { startEveDictation } from './eve-dictation.ts';
import { startEveSoniox } from './eve-soniox.ts';
import type { EveWhisper } from './eve-whisper.ts';

export type EveSttProviderId = 'browser' | 'whisper' | 'soniox';
export type EveSttHandlers = Parameters<typeof startEveDictation>[2];
export type EveSttRequest = {
  signal: AbortSignal;
  handlers: EveSttHandlers;
  language: string;
  limitMs: number;
  contextEnabled: boolean;
  contextText: string;
  setupProgress?: (percent: number) => void;
};

/** Common lifecycle contract for local and online speech recognition. */
export interface EveSttProvider {
  readonly id: EveSttProviderId;
  readonly sendsAudioOnline: boolean;
  listen(request: EveSttRequest): Promise<() => void>;
}

export function eveBrowserSttProvider(browser: Window): EveSttProvider {
  return {
    id: 'browser',
    sendsAudioOnline: false,
    listen: ({ signal, handlers, language, limitMs, contextText }) =>
      startEveDictation(browser, signal, handlers, limitMs, language, contextText),
  };
}

export function eveWhisperSttProvider(engine: EveWhisper): EveSttProvider {
  return {
    id: 'whisper',
    sendsAudioOnline: false,
    listen: ({ signal, handlers, language, limitMs, contextEnabled, setupProgress }) =>
      engine.listen(signal, handlers, limitMs, language, contextEnabled, setupProgress),
  };
}

export const eveSonioxSttProvider: EveSttProvider = {
  id: 'soniox',
  sendsAudioOnline: true,
  listen: ({ signal, handlers, language, limitMs }) =>
    startEveSoniox(signal, handlers, limitMs, language),
};
