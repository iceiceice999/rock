import { NOAH_LANGUAGE_NAMES } from './noah-i18n-core.ts';

// Whisper は言語コード、端末内の Web Speech は地域を含む言語タグを受け取る。
export const eveVoiceLanguages = [
  { code: 'ja', label: NOAH_LANGUAGE_NAMES.ja, tag: 'ja-JP' },
  { code: 'en', label: NOAH_LANGUAGE_NAMES.en, tag: 'en-US' },
  { code: 'zh', label: NOAH_LANGUAGE_NAMES['zh-CN'], tag: 'zh-CN' },
  { code: 'ko', label: NOAH_LANGUAGE_NAMES.ko, tag: 'ko-KR' },
  { code: 'es', label: NOAH_LANGUAGE_NAMES.es, tag: 'es-ES' },
  { code: 'ar', label: NOAH_LANGUAGE_NAMES.ar, tag: 'ar-SA' },
] as const;

function matchingLanguage(locale: string) {
  const code = locale.trim().toLowerCase().split(/[-_]/, 1)[0];
  return eveVoiceLanguages.find(language => language.code === code) ?? eveVoiceLanguages[0];
}

export function eveVoiceLanguage(locale: string): string {
  return matchingLanguage(locale).code;
}

export function eveVoiceTag(locale: string): string {
  return matchingLanguage(locale).tag;
}
