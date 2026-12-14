'use client';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from 'react';
import {
  NOAH_LOCALES,
  NOAH_LOCALE_KEY,
  NOAH_LANGUAGE_NAMES,
  resolveNoahLocale,
  type NoahLocale,
  noahTranslateWith,
  type NoahMessageTable,
} from '@/lib/noah-i18n-core';
const LocaleContext = createContext<{
  locale: NoahLocale;
  choice: string;
  locked: boolean;
  setChoice: (value: string) => void;
  table: NoahMessageTable;
}>({ locale: 'ja', choice: 'auto', locked: false, setChoice: () => {}, table: {} });
export function NoahLocaleProvider({ children, locked = false }: { children: ReactNode; locked?: boolean }) {
  const [choice, setChoice] = useState('auto'),
    [preferred, setPreferred] = useState<NoahLocale>('ja');
  const locale = locked ? 'en' : preferred;
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadedTable, setLoadedTable] = useState<{ locale: NoahLocale; table: NoahMessageTable }>({ locale: 'ja', table: {} });
  useEffect(() => {
    const read = () => {
      let saved = 'auto';
      try {
        saved = localStorage.getItem(NOAH_LOCALE_KEY) ?? 'auto';
      } catch {
        /* Preference is optional. */
      }
      setChoice(saved);
      setPreferred(
        NOAH_LOCALES.includes(saved as NoahLocale)
          ? (saved as NoahLocale)
          : resolveNoahLocale(navigator.languages),
      );
    };
    read();
    window.addEventListener('storage', read);
    window.addEventListener('languagechange', read);
    return () => {
      window.removeEventListener('storage', read);
      window.removeEventListener('languagechange', read);
    };
  }, []);
  useEffect(() => {
    const before = {
      lang: document.documentElement.lang,
      dir: document.documentElement.dir,
    };
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    return () => {
      document.documentElement.lang = before.lang;
      document.documentElement.dir = before.dir;
    };
  }, [locale]);
  useEffect(() => {
    let active = true;
    if (locale === 'ja') return () => { active = false; };
    const load = locale === 'en'
      ? import('@/lib/generated/noah-locale-en.json')
      : locale === 'zh-CN'
        ? import('@/lib/generated/noah-locale-zh-CN.json')
        : locale === 'ko'
          ? import('@/lib/generated/noah-locale-ko.json')
          : locale === 'es'
            ? import('@/lib/generated/noah-locale-es.json')
            : import('@/lib/generated/noah-locale-ar.json');
    void load.then(module => {
      if (!active) return;
      setLoadFailed(false);
      setLoadedTable({ locale, table: module.default as NoahMessageTable });
    }).catch(() => { if (active && locale === 'en') setLoadFailed(true); });
    return () => { active = false; };
  }, [locale]);
  const change = (value: string) => {
    if (locked) return;
    const valid = NOAH_LOCALES.includes(value as NoahLocale) ? value : 'auto';
    setChoice(valid);
    setPreferred(
      valid === 'auto'
        ? resolveNoahLocale(navigator.languages)
        : (valid as NoahLocale),
    );
    try {
      localStorage.setItem(NOAH_LOCALE_KEY, valid);
    } catch {
      /* Works for this session. */
    }
  };
  return (
    <LocaleContext.Provider value={{ locale, locked, choice: locked ? 'en' : choice, setChoice: change, table: loadedTable.locale === locale ? loadedTable.table : {} }}>
      <div lang={locale} style={locked && loadedTable.locale !== 'en' && !loadFailed ? { visibility: 'hidden' } : undefined} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
        {children}
      </div>
    </LocaleContext.Provider>
  );
}
export function useNoahLocale() {
  const context = useContext(LocaleContext);
  const t = useCallback(
    (source: string, values?: Record<string, string | number>) =>
      noahTranslateWith(context.table, context.locale, source, values),
    [context.locale, context.table],
  );
  return { ...context, t };
}
export function NoahText({ text, values }: { text: string; values?: Record<string, string | number> }) {
  const { t } = useNoahLocale();
  return t(text, values);
}

export function NoahLanguageSelect({ className }: { className?: string }) {
  const { t, choice, setChoice, locked } = useNoahLocale();
  return (
    <select
      aria-label={t('言語')}
      className={className}
      style={{ minHeight: 44 }}
      disabled={locked}
      value={choice}
      onChange={(event) => setChoice(event.currentTarget.value)}
    >
      <option value="auto">{t('端末の言語')}</option>
      {NOAH_LOCALES.map((code) => (
        <option key={code} value={code} lang={code}>
          {NOAH_LANGUAGE_NAMES[code]}
        </option>
      ))}
    </select>
  );
}

export function NoahLanguageSetting() {
  const { t } = useNoahLocale();
  return (
    <label
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
        paddingBlock: 16,
      }}
    >
      <strong>{t('言語')}</strong>
      <NoahLanguageSelect />
    </label>
  );
}
