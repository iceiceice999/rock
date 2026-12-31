import { NOAH_LANGUAGE_NAMES } from './noah-i18n-core.ts';

// Whisper takes ISO language codes. Browser-local SpeechRecognition takes BCP-47 tags.
export const EVE_AUTO_LANGUAGE = 'auto';

export const eveVoiceLanguages = [
  { code: 'ja', label: NOAH_LANGUAGE_NAMES.ja, tag: 'ja-JP' },
  { code: 'en', label: NOAH_LANGUAGE_NAMES.en, tag: 'en-US' },
  { code: 'zh', label: NOAH_LANGUAGE_NAMES['zh-CN'], tag: 'zh-CN' },
  { code: 'ko', label: NOAH_LANGUAGE_NAMES.ko, tag: 'ko-KR' },
  { code: 'es', label: NOAH_LANGUAGE_NAMES.es, tag: 'es-ES' },
  { code: 'ar', label: NOAH_LANGUAGE_NAMES.ar, tag: 'ar-SA' },
] as const;

function canonicalLocale(locale: string) {
  const value = locale.trim().replaceAll('_', '-');
  if (value.toLowerCase() === EVE_AUTO_LANGUAGE) return EVE_AUTO_LANGUAGE;
  try { return Intl.getCanonicalLocales(value)[0] ?? ''; } catch { return ''; }
}

/** Keep valid language codes outside Eve's curated UI list instead of silently changing them to Japanese. */
export function eveVoiceLanguage(locale: string): string {
  const canonical = canonicalLocale(locale);
  if (canonical === EVE_AUTO_LANGUAGE) return EVE_AUTO_LANGUAGE;
  const code = canonical.split('-', 1)[0]?.toLowerCase() ?? '';
  return /^[a-z]{2,3}$/.test(code) ? code : 'ja';
}

/** 自動判定の時、認識した文の文字から言葉を決める（文脈補正の候補を選ぶため）。漢字だけの文とラテン文字の文は、画面の言葉を手がかりにする。 */
export function eveSpokenLanguage(text: string, locale: string): string {
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return 'ja';
  if (/\p{Script=Hangul}/u.test(text)) return 'ko';
  if (/\p{Script=Arabic}/u.test(text)) return 'ar';
  const shown = eveVoiceLanguage(locale);
  if (/\p{Script=Han}/u.test(text)) return shown === 'zh' ? 'zh' : 'ja';
  return ['ja', 'zh', 'ko', 'ar', EVE_AUTO_LANGUAGE].includes(shown) ? 'en' : shown;
}

/** Keep the selected regional tag for local browser recognition. */
export function eveVoiceTag(locale: string): string {
  const canonical = canonicalLocale(locale);
  if (canonical === EVE_AUTO_LANGUAGE) return EVE_AUTO_LANGUAGE;
  if (!canonical) return 'ja-JP';
  const code = canonical.split('-', 1)[0]?.toLowerCase();
  const configured = eveVoiceLanguages.find(language => language.code === code);
  return configured && !canonical.includes('-') ? configured.tag : canonical;
}

export function eveVoiceLanguageLabel(code: string, displayLocale = 'ja'): string {
  if (code === EVE_AUTO_LANGUAGE) return displayLocale.toLowerCase().startsWith('ja') ? '自動判定（多言語）' : 'Automatic (multilingual)';
  const configured = eveVoiceLanguages.find(language => language.code === code);
  if (configured) return configured.label;
  try { return new Intl.DisplayNames([displayLocale], { type: 'language' }).of(code) ?? code; }
  catch { return code; }
}
