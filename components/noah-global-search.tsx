'use client';
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import Link from 'next/link';
import { Clock3, Search, X } from 'lucide-react';
import type { NoahAgentCard } from '@/lib/noah-agent-cards';
import { noahCardHref } from '@/lib/noah-project-view';
import { noahReadyDetailHref } from '@/lib/noah-ready-view';
import { noahAdultCard } from '@/lib/noah-adult';
import { noahWishChips, noahReadWish } from '@/lib/noah-wish';
import { NOAH_WISH_CAST } from '@/lib/noah-wish-cast';
import { NOAH_PIN_RANK } from '@/lib/noah-pins';
import { noahNeedRemember } from '@/lib/noah-need-store';
import type { NoahInstantId } from '@/lib/noah-wish-instant';
import { NOAH_LIVE_SEARCH_DELAY, announceNoahSearch } from './noah-live-search';
import { useNoahAdultAllowed } from './noah-adult';
import { useNoahLocale } from './noah-locale';
import { NoahPinMotion } from './noah-art-motion';
import { noahGlobalSearchCopy } from './noah-global-search-copy';
import {
  clearNoahSearchHistory,
  noahGlobalSearchHref,
  noahGlobalSearchLinkParams,
  readNoahSearchHistory,
  rememberNoahSearch,
} from './noah-global-search-model';
import styles from './noah-global-search.module.css';

export const NOAH_GLOBAL_SEARCH_REQUEST_EVENT = 'noah:request-global-search';

type SearchRequest = { query?: string };
type CatalogCard = NoahAgentCard & { homeVideo?: true };
type CatalogPage = { items?: CatalogCard[]; error?: string };
type CatalogState = {
  status: 'loading' | 'ready' | 'failed';
  items: CatalogCard[];
  near?: boolean;
};

/** Opens the one shared Noah search input. Safe to call from the mobile bottom navigation. */
export function requestNoahGlobalSearch(query?: string) {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined')
    return;
  window.dispatchEvent(
    new CustomEvent<SearchRequest>(NOAH_GLOBAL_SEARCH_REQUEST_EVENT, {
      detail: typeof query === 'string' ? { query: query.slice(0, 200) } : {},
    }),
  );
}

function currentNoahQuery() {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  return url.pathname.startsWith('/noah')
    ? (
        url.searchParams.get('q') ??
        url.searchParams.get('collectionQuery') ??
        ''
      ).slice(0, 200)
    : '';
}

function localHistory() {
  if (typeof window === 'undefined') return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function cardLabel(card: CatalogCard, japanese: boolean) {
  return japanese ? (card.summaryJa ?? card.summary) : card.summary;
}

function SearchAgentLink({
  card,
  tone,
  japanese,
  onSelect,
}: {
  card: CatalogCard;
  tone: number;
  japanese: boolean;
  onSelect: () => void;
}) {
  const href =
    typeof window === 'undefined'
      ? noahReadyDetailHref(card.id)
      : (noahCardHref(card, noahGlobalSearchLinkParams(window.location.href)) ??
        noahReadyDetailHref(card.id));
  const title = card.pin?.title ?? card.name;
  return (
    <Link href={href} className={styles.agentLink} onClick={onSelect}>
      <span className={styles.agentArt}>
        <NoahPinMotion
          id={card.id}
          name={title}
          summary={card.summary}
          caption={japanese ? (card.summaryJa ?? undefined) : undefined}
          cover={card.marketplace?.cover}
          video={card.pinVideo}
          diagram={card.pin ? { scene: card.pin.scene, tone } : undefined}
        />
      </span>
      <span className={styles.agentText}>
        <strong>{title}</strong>
        <small>{cardLabel(card, japanese)}</small>
      </span>
    </Link>
  );
}

export default function NoahGlobalSearch() {
  const { locale } = useNoahLocale();
  const adultAllowed = useNoahAdultAllowed();
  const copy = noahGlobalSearchCopy(locale);
  const panelTitle = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<CatalogState>({
    status: 'loading',
    items: [],
  });
  const loadedCatalog = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [now] = useState(() => new Date());

  function show(query?: string) {
    const focused = document.activeElement as HTMLElement | null;
    returnFocus.current = focused && focused !== document.body ? focused : null;
    setValue(query ?? currentNoahQuery());
    setHistory(readNoahSearchHistory(localHistory()));
    if (!loadedCatalog.current) setCatalog({ status: 'loading', items: [] });
    setOpen(true);
  }

  function close(restoreFocus = false) {
    setOpen(false);
    if (restoreFocus) {
      const opener = returnFocus.current;
      requestAnimationFrame(() =>
        (opener?.isConnected ? opener : trigger.current)?.focus(),
      );
    }
  }

  useEffect(() => {
    const request = (event: Event) => {
      const detail = (event as CustomEvent<SearchRequest>).detail;
      show(typeof detail?.query === 'string' ? detail.query : undefined);
    };
    window.addEventListener(NOAH_GLOBAL_SEARCH_REQUEST_EVENT, request);
    return () =>
      window.removeEventListener(NOAH_GLOBAL_SEARCH_REQUEST_EVENT, request);
  }, []);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.select();
    });
    const outside = (event: PointerEvent | FocusEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        close();
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('focusin', outside);
    const keyboard = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !composing.current) {
        event.preventDefault();
        close(true);
      }
    };
    window.addEventListener('keydown', keyboard);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('focusin', outside);
      window.removeEventListener('keydown', keyboard);
    };
  }, [open]);

  useEffect(() => {
    if (!open || loadedCatalog.current) return;
    const abort = new AbortController();
    const query = new URLSearchParams({
      q: '',
      source: '',
      order: 'hot',
      cursor: '0',
    });
    void fetch(`/api/noah/discover?${query}`, {
      cache: 'no-store',
      signal: abort.signal,
    })
      .then(async (response) => {
        const page = (await response.json()) as CatalogPage;
        if (!response.ok || !Array.isArray(page.items))
          throw Error(page.error ?? 'catalog unavailable');
        if (!abort.signal.aborted) {
          loadedCatalog.current = true;
          setCatalog({ status: 'ready', items: page.items });
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setCatalog({ status: 'failed', items: [] });
      });
    return () => abort.abort();
  }, [open, attempt]);

  // Suggestions while typing use the same directory search as the full page.
  // Keep the URL untouched until Enter, so merely opening the search cannot
  // change a shareable route.
  useEffect(() => {
    if (!open || !value.trim()) return;
    const query = value.trim().slice(0, 200);
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q: query, source: '', order: 'hot', cursor: '0', lang: locale });
      void fetch(`/api/noah/discover?${params}`, { cache: 'no-store', signal: abort.signal })
        .then(async response => {
          const page = (await response.json()) as CatalogPage & { near?: boolean };
          if (!response.ok || !Array.isArray(page.items)) throw Error(page.error ?? 'catalog unavailable');
          if (!abort.signal.aborted) setCatalog({ status: 'ready', items: page.items, near: page.near });
        })
        .catch(() => { if (!abort.signal.aborted) setCatalog({ status: 'failed', items: [] }); });
    }, NOAH_LIVE_SEARCH_DELAY);
    return () => { window.clearTimeout(timer); abort.abort(); };
  }, [locale, open, value]);

  function submitSearch(query: string) {
    const word = query.trim().slice(0, 200);
    if (word) void noahNeedRemember({ source: 'noah-search', text: word, at: Date.now() });
    setHistory(rememberNoahSearch(localHistory(), word));
    window.location.assign(noahGlobalSearchHref(window.location.href, word));
  }

  function submit(event: SyntheticEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    if (!composing.current) submitSearch(value);
  }

  const suggestions = adultAllowed
    ? catalog.items
    : catalog.items.filter((item) => !noahAdultCard(item));
  const popular = suggestions.filter(item => item.users >= NOAH_PIN_RANK.minPeople).slice(0, 5);
  const helpers = value.trim() && locale === 'ja'
    ? noahReadWish(value.trim(), now).helpers
      .filter((helper): helper is { kind: 'instant'; id: NoahInstantId } => helper.kind === 'instant' && Object.hasOwn(NOAH_WISH_CAST, helper.id))
      .map(helper => helper.id)
      .filter((id, index, list) => list.indexOf(id) === index)
      .slice(0, 2)
    : [];
  const chips = locale === 'ja' && !value.trim() ? noahWishChips(now).slice(0, 4) : [];
  const hasTypedSuggestions = helpers.length > 0 || suggestions.length > 0;
  return (
    <div ref={root} className={styles.root} data-open={open || undefined}>
      {!open ? (
        <button
          ref={trigger}
          type="button"
          className={styles.trigger}
          aria-label={copy.search}
          data-tooltip={copy.search}
          onClick={() => show()}
        >
          <Search size={22} aria-hidden="true" />
        </button>
      ) : (
        <>
          <search>
            <form className={styles.form} onSubmit={submit}>
              <Search size={20} aria-hidden="true" />
              <input
                ref={input}
                name="q"
                type="search"
                value={value}
                maxLength={200}
                autoComplete="off"
                enterKeyHint="search"
                aria-label={copy.searchAria}
                placeholder={copy.placeholder}
                onChange={(event) => {
                  const next = event.currentTarget.value;
                  setValue(next);
                  announceNoahSearch(next);
                }}
                onCompositionStart={() => {
                  composing.current = true;
                }}
                onCompositionEnd={(event) => {
                  composing.current = false;
                  setValue(event.currentTarget.value);
                  announceNoahSearch(event.currentTarget.value);
                }}
              />
              <button
                type="button"
                className={styles.close}
                aria-label={copy.close}
                onClick={() => close(true)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </form>
          </search>
          <section className={styles.panel} aria-labelledby={panelTitle}>
            <h2 id={panelTitle} className={styles.srOnly}>
              {copy.search}
            </h2>
            {!value.trim() && history.length > 0 && <div className={styles.recentBlock}>
              <div className={styles.sectionHeading}>
                <h3>{copy.recent}</h3>
                <button
                  type="button"
                  onClick={() => {
                    clearNoahSearchHistory(localHistory());
                    setHistory([]);
                  }}
                >
                  {copy.clearRecent}
                </button>
              </div>
              <ul className={styles.recentList}>
                {history.slice(0, 5).map((item) => (
                  <li key={item}>
                    <button type="button" onClick={() => submitSearch(item)}>
                      <Clock3 size={16} aria-hidden="true" />
                      <span>{item}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>}
            {!value.trim() && chips.length > 0 && <section className={styles.chipBlock}>
              <h3>{copy.chips}</h3>
              <ul className={styles.recentList}>
                {chips.map((chip) => <li key={chip}><button type="button" onClick={() => submitSearch(chip)}>{chip}</button></li>)}
              </ul>
            </section>}
            {catalog.status === 'loading' && (
              <output className={styles.catalogStatus}>{copy.loading}</output>
            )}
            {catalog.status === 'failed' && (
              <div className={styles.catalogStatus} role="alert">
                <span>{copy.loadFailed}</span>
                <button
                  type="button"
                  onClick={() => {
                    setCatalog({ status: 'loading', items: [] });
                    setAttempt((value) => value + 1);
                  }}
                >
                  {copy.retry}
                </button>
              </div>
            )}
            <div className={styles.catalogGrid} aria-busy={catalog.status === 'loading'}>
              {value.trim() ? <>
                {helpers.length > 0 && <section>
                  <h3>{copy.helpers}</h3>
                  <ul className={styles.ideaList}>
                    {helpers.map((id) => {
                      const cast = NOAH_WISH_CAST[id];
                      return <li key={id}><Link href={'/noah?helper=' + id} className={styles.agentLink} onClick={() => close()}>
                        <span className={styles.agentText}><strong>{cast.name}</strong><small>{cast.does}</small></span>
                      </Link></li>;
                    })}
                  </ul>
                </section>}
                {suggestions.length > 0 && <section>
                  <h3>{catalog.near ? copy.near : copy.results}</h3>
                  <ul className={styles.ideaList}>
                    {suggestions.slice(0, 5).map((card, index) => <li key={card.id}><SearchAgentLink card={card} tone={index} japanese={locale === 'ja'} onSelect={() => close()} /></li>)}
                  </ul>
                </section>}
                {catalog.status === 'ready' && !hasTypedSuggestions && <output className={styles.empty}>{copy.noMatches}</output>}
              </> : <section>
                {popular.length > 0 && <>
                  <h3>{copy.popular}</h3>
                  <ol className={styles.popularList}>
                    {popular.map((card, index) => <li key={card.id}>
                      <span className={styles.rank}>{index + 1}</span>
                      <SearchAgentLink card={card} tone={index} japanese={locale === 'ja'} onSelect={() => close()} />
                    </li>)}
                  </ol>
                </>}
              </section>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
