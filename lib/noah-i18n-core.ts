/** Locale metadata and translation mechanics that do not import the full dictionaries. */
export const NOAH_LOCALES = ['ja', 'en', 'zh-CN', 'ko', 'es', 'ar'] as const;
export type NoahLocale = (typeof NOAH_LOCALES)[number];
export const NOAH_LANGUAGE_NAMES: Record<NoahLocale, string> = {
  ja: '日本語',
  en: 'English',
  'zh-CN': '简体中文',
  ko: '한국어',
  es: 'Español',
  ar: 'العربية',
};
export const NOAH_LOCALE_KEY = 'noah-language-v1';

export function resolveNoahLocale(languages: readonly string[]): NoahLocale {
  for (const language of languages) {
    const value = language.toLowerCase().replaceAll('_', '-');
    if (value.startsWith('zh')) return 'zh-CN';
    const base = value.split('-')[0];
    if (NOAH_LOCALES.includes(base as NoahLocale)) return base as NoahLocale;
  }
  return 'en';
}

export type NoahMessageTable = Readonly<Record<string, string>>;

/** Translate with one locale's table. Japanese is the source language. */
export function noahTranslateWith(
  table: NoahMessageTable,
  locale: NoahLocale,
  source: string,
  values: Record<string, string | number> = {},
): string {
  const translated = (key: string, replacements: Record<string, string | number> = {}) =>
    noahTranslateWith(table, locale, key, replacements);
  if (locale !== 'ja' && !Object.hasOwn(table, source)) {
    const patterns: [RegExp, string, string][] = [
      [/^道具 (\d+) 個$/, '道具 {count} 個', 'count'],
      [/^([\d,]+) 人が利用$/, '{count} 人が利用', 'count'],
      [/^相手のサーバー（(.+)）$/, '相手のサーバー（{host}）', 'host'],
      [/^最後に確かめた日 (.+)$/, '最後に確かめた日 {date}', 'date'],
      [/^この端末で同時に動かせるのは (\d+) 個までです。止めるか、順番を待ちます$/, 'この端末で同時に動かせるのは {limit} 個までです。止めるか、順番を待ちます', 'limit'],
    ];
    for (const [pattern, key, field] of patterns) {
      const match = source.match(pattern);
      // 表がまだ届いていない時（ブラウザで言葉の表を読み込む前）は、型の文も表に無い。型の文を訳し直すと、同じ型に当たり続けて止まらないので、元の文のまま返す。
      if (match) return Object.hasOwn(table, key) ? translated(key, { [field]: match[1] }) : source;
    }
    const taps = source.match(/^あと (\d+) タップ(?:（(.+)）)?$/);
    if (taps) return translated('あと {count} タップ', { count: taps[1] }) + (taps[2] ? ` (${translated(taps[2])})` : '');
    const setup = source.match(/^準備が必要（(.+)）$/);
    if (setup) return `${translated('準備が必要')} (${translated(setup[1])})`;
  }
  const template = locale === 'ja' ? source : table[source] ?? source;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => Object.hasOwn(values, name) ? String(values[name]) : match);
}
