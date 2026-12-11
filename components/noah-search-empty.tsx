'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { noahReadWish } from '@/lib/noah-wish';
import { NOAH_WISH_CAST } from '@/lib/noah-wish-cast';
import { NOAH_WISH_EVE_KEY } from '@/lib/noah-wish-store';
import type { NoahInstantId } from '@/lib/noah-wish-instant';
import { noahMakeSearchAnswer, NOAH_MAKE_SEARCH_BUILD, type NoahMakeOnMissAnswer, type NoahMakeOnMissInput } from '@/lib/noah-make-on-miss';
import { useNoahLocale } from './noah-locale';
import styles from './noah-pins.module.css';
import unified from './noah-unified.module.css';
import own from './noah-search-empty.module.css';

/**
 * 困りごとの入力欄へ文を渡す鍵（lib/eve-pain-intake.ts の NOAH_PAIN_DRAFT_KEY と同じ値。試験で同じ事を確かめる）。
 * ここで lib/eve-pain-intake.ts を読まないのは、この部品を描くホームの試験の台（tests/fixtures/noah/screen.mjs）が、その lib を持たないため。
 */
const PAIN_DRAFT_KEY = 'noah-pain-draft-v1';
const PAIN_DRAFT_MAX_CHARS = 400;
/** 小さな Agent を出す数。 */
const HELPER_LIMIT = 3;

/**
 * Eve の「作る」の相談の入口（lib/noah-engineering-eve.ts の engineeringEveHref('create', locale) と同じ形。試験で同じ事を確かめる）。
 * URL には段と言語だけを載せ、入れた言葉は載せない。言葉は、願いの入口と同じ鍵（NOAH_WISH_EVE_KEY）で Eve の相談欄に渡す。
 */
export const noahSearchEveHref = (locale: string) => `/noah/engineering?${new URLSearchParams({ step: 'create', lang: locale }).toString()}#eve-compose`;
export const noahSearchPainHref = '/noah/pain';

/** ブラウザの中の保存先に 1 つ書く。書けない時は、渡さずに開くだけ（開いた先で書いてもらう）。 */
export function noahSearchHandOver(key: string, value: string) {
  try { window.sessionStorage.setItem(key, value); } catch { /* 渡せない時は、開いた先で書いてもらう。 */ }
}

type NoahSearchMakeOfferProps = {
  words: string;
  compact?: boolean;
  /** Only a server- or route-level adapter with all five proofs may supply this. */
  evidence?: Pick<NoahMakeOnMissInput, 'candidates' | 'connected'>;
  /** The existing Agent/package flow is deliberately injected after the person presses. */
  onReady?: (candidateIds: readonly string[]) => void;
  onConnect?: (candidateId: string, connections: readonly string[]) => void;
};

const waitBecauseUnavailable = (answer: NoahMakeOnMissAnswer, actionMissing: boolean): NoahMakeOnMissAnswer => {
  if (!actionMissing) return answer;
  return { kind: 'wait', ...NOAH_MAKE_SEARCH_BUILD };
};

export function NoahSearchMakeOffer({ words, compact = false, evidence, onReady, onConnect }: NoahSearchMakeOfferProps) {
  const { t, locale } = useNoahLocale();
  const rawAnswer = noahMakeSearchAnswer(words, evidence);
  const answer = rawAnswer && waitBecauseUnavailable(rawAnswer,
    (rawAnswer.kind === 'ready' && !onReady) || (rawAnswer.kind === 'connect' && !onConnect));
  if (answer?.kind === 'unavailable') return <section className={own.makeOffer} data-noah-make-offer="unavailable">
    <h2 className={own.heading}>{t('できない')}</h2>
    <p>{t(answer.reason)}</p>
    <Link className={styles.recovery} href="/noah/inbox">{t(answer.alternative)}</Link>
  </section>;
  if (answer?.kind === 'ready') return <section className={own.makeOffer} data-noah-make-offer="ready">
    <h2 className={own.heading}>{t('すぐ使える')}</h2>
    <p>{t(answer.reason)}</p>
    <p>{t('確認済みの型が {count} 件あります。', { count: answer.candidateIds.length })}</p>
    <button type="button" className={compact ? styles.recovery : unified.primary} data-noah-search-make="ready"
      onClick={() => onReady?.(answer.candidateIds)}>
      {t('この Agent を作る')}
    </button>
  </section>;
  if (answer?.kind === 'connect') return <section className={own.makeOffer} data-noah-make-offer="connect">
    <h2 className={own.heading}>{t('つないで作る')}</h2>
    <p>{t(answer.reason)}</p>
    <p>{t('必要な連携: {connections}', { connections: answer.connections.join('、') })}</p>
    <button type="button" className={compact ? styles.recovery : unified.primary} data-noah-search-make="connect"
      onClick={() => onConnect?.(answer.candidateId, answer.connections)}>
      {t('必要な連携をつないで作る')}
    </button>
  </section>;
  if (answer?.kind !== 'wait') return null;
  return <section className={own.makeOffer} data-noah-make-offer="wait">
    <h2 className={own.heading}>{t('作るのに少し待つ')}</h2>
    <p>{t(answer.reason)} {t(answer.timeEstimate)}</p>
    <p>{t('Eve の相談画面に文を渡します。クラウドへの送信は相談画面で確認できます。')}</p>
    <Link className={compact ? styles.recovery : unified.primary} href={noahSearchEveHref(locale)} data-noah-search-eve=""
      onClick={() => noahSearchHandOver(NOAH_WISH_EVE_KEY, t('「{query}」に合う Agent を作りたいです。', { query: words }))}>
      {t(compact ? 'Eve に作ってもらう' : 'この困りごとを Eve に伝えて、Agent を作る')}
    </Link>
  </section>;
}

/**
 * 一覧が 0 件の時の画面（docs/noah/spec-250-first-look.md の 3.1）。
 * query は入れた言葉（絞り込みだけで 0 件の時は空）。onClear は「検索条件をクリア」を押した時。
 * 形（名前と引数）は、呼ぶ側（components/noah-pin-home.tsx）との約束。変えない。
 *
 * 上から: 見出し → その場で答える小さな Agent（日本語の時だけ。0〜3 個）→ 作れるかの案内 → 困りごとから選ぶ → クリアと、すぐ使える Agent。
 * 入れた言葉は、URL に載せない。外へ送らない。渡すのは、本人が押した時に、このタブの中の保存先（sessionStorage）だけ。
 */
export default function NoahSearchEmpty({ query, onClear }: { query: string; onClear?: () => void }) {
  const { t, locale } = useNoahLocale();
  const words = query.trim();
  // 願いの入口（/noah?wish=）と同じ読み方で、当たった小さな Agent を、当たりの強い順に 3 つまで。
  const helpers = useMemo<NoahInstantId[]>(() => {
    if (!words || locale !== 'ja') return [];
    const ids: NoahInstantId[] = [];
    for (const helper of noahReadWish(words, new Date()).helpers) if (helper.kind === 'instant' && !ids.includes(helper.id)) ids.push(helper.id);
    return ids.slice(0, HELPER_LIMIT);
  }, [words, locale]);

  return <div className={`${styles.status} ${own.empty}`} data-noah-search-empty="">
    <p className={own.title}>{words ? t('「{query}」に合う Agent は、まだありません。', { query: words }) : t('この条件のAgentはまだありません。')}</p>

    {helpers.length > 0 && <section className={own.helpers} aria-labelledby="noah-search-empty-helpers">
      <h2 id="noah-search-empty-helpers" className={own.heading}>{t('すぐ答えられる小さな Agent')}</h2>
      <ul className={own.helperList}>
        {helpers.map((id) => {
          const cast = NOAH_WISH_CAST[id];
          return <li key={id}>
            <Link className={own.helper} href={`/noah?helper=${id}`} data-noah-helper={id}>
              <strong>{cast.name}</strong>
              <span>{cast.does}</span>
              <small>{`例「${cast.example}」`}</small>
            </Link>
          </li>;
        })}
      </ul>
    </section>}

    {words && <NoahSearchMakeOffer words={words} />}
    <div className={own.actions}>
      <Link className={styles.recovery} href={noahSearchPainHref} data-noah-search-pain=""
        onClick={() => { if (words) noahSearchHandOver(PAIN_DRAFT_KEY, words.slice(0, PAIN_DRAFT_MAX_CHARS)); }}>
        {t('困りごとから選ぶ')}
      </Link>
      {onClear && <button type="button" className={styles.recovery} onClick={onClear}>{t('検索条件をクリア')}</button>}
      <Link className={styles.recovery} href="/noah?collectionSource=noah">{t('すぐ使えるAgentを見る')}</Link>
    </div>
  </div>;
}
