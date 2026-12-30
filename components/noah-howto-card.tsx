'use client';

import { useId, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { useNoahLocale } from './noah-locale';
import styles from './noah-howto-card.module.css';

/**
 * 初めての人に、一覧の 1 枚目で 1 回だけ見せる「使い方」の 4 行（docs/noah/spec-250-first-look.md の 4.4）。
 * 形（名前と引数）は、呼ぶ側（components/noah-pin-home.tsx）との約束。変えない。
 */

/** 見たかどうかの cookie。段 3 でサーバーが一覧を描く時にも読めるように、HttpOnly にしない。 */
export const NOAH_HOWTO_COOKIE = 'noah_howto';
/** cookie が書けない人のための、開いている間だけの印。 */
export const NOAH_HOWTO_SESSION_KEY = 'noah-howto-v1';

/** 「はじめての流れ」の 4 行。/noah/learn?guide=help（components/sky-service-help.tsx）も、この表をそのまま出す。 */
export const NOAH_FIRST_STEPS = [
  ['見つける', 'ホームのカードから選びます。上の検索に、名前・提供元・やりたい事を入れても探せます。'],
  ['接続する', 'Agentの画面で「接続」を押します。利用権の確認が必要な場合は、Noah用eSIMで接続します。'],
  ['頼む', 'やってほしい事を言葉で書いて送ります。送る前に、送信先と任せる範囲を確かめられます。'],
  ['受け取る', '成果は、実行の履歴に残ります。後から見直せます。'],
] as const;

export type NoahHowtoStore = {
  /** document.cookie の全体（読めない時は throw してよい）。 */
  readCookie: () => string;
  /** cookie を 1 つ書く（値だけ。属性は書く側が付ける）。 */
  writeCookie: (value: 'seen' | 'closed') => void;
  /** cookie が使えない時だけ見る、開いている間の保存先。無い時は null。 */
  session: Pick<Storage, 'getItem' | 'setItem'> | null;
};

function hasHowtoCookie(store: NoahHowtoStore): boolean {
  return store.readCookie().split(';').some(part => part.trim().startsWith(`${NOAH_HOWTO_COOKIE}=`));
}

/**
 * 初めての人かを決め、決めた時に「見た」を書く（純粋ではないが、読む先と書く先は引数だけ）。
 * cookie がある → 出さない。無い → `seen` を書いて出す。書いても読めない（cookie を止めている）→ 開いている間の保存先で 1 回だけ。
 * どちらも使えない時は、出さない。
 */
export function noahHowtoFirstVisit(store: NoahHowtoStore): boolean {
  try {
    if (hasHowtoCookie(store)) return false;
    store.writeCookie('seen');
    if (hasHowtoCookie(store)) return true;
  } catch { /* cookie を使えない。下の保存先を見る。 */ }
  try {
    if (!store.session || store.session.getItem(NOAH_HOWTO_SESSION_KEY)) return false;
    store.session.setItem(NOAH_HOWTO_SESSION_KEY, 'seen');
    return true;
  } catch {
    return false;
  }
}

/** 閉じた事を書く。cookie と、開いている間の保存先の両方（片方が使えなくてもよい）。 */
export function noahHowtoClose(store: NoahHowtoStore): void {
  try { store.writeCookie('closed'); } catch { /* 書けない時は、開いている間の保存先だけ。 */ }
  try { store.session?.setItem(NOAH_HOWTO_SESSION_KEY, 'closed'); } catch { /* どちらも使えない時は、この頁の間だけ閉じる。 */ }
}

function browserStore(): NoahHowtoStore {
  let session: NoahHowtoStore['session'] = null;
  try { session = window.sessionStorage; } catch { /* 保存先を止めている。 */ }
  return {
    readCookie: () => document.cookie,
    writeCookie: value => {
      document.cookie = `${NOAH_HOWTO_COOKIE}=${value}; Path=/noah; Max-Age=31536000; SameSite=Lax${window.location.protocol === 'https:' ? '; Secure' : ''}`;
    },
    session,
  };
}

// 同じ頁を見ている間（再読み込みまで）は、一度決めた答えを使う。一覧を描き直しても、出したカードが消えないように。
let decided: boolean | null = null;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
/** ブラウザで初めて読まれた時に 1 回だけ決める（決めた時に cookie を書く）。後は同じ答え。 */
function decide(): boolean {
  if (decided === null) decided = noahHowtoFirstVisit(browserStore());
  return decided;
}

export function useNoahHowtoCard(initial = false): { show: boolean; dismiss: () => void } {
  // The plain home can tell the server whether the cookie exists.  Keeping the
  // same value as the hydration snapshot prevents the help card from shifting
  // the first row after SSR.
  const show = useSyncExternalStore(subscribe, decide, () => initial);
  return {
    show,
    dismiss: () => {
      decided = false;
      noahHowtoClose(browserStore());
      listeners.forEach(listener => listener());
    },
  };
}

export default function NoahHowtoCard({ onClose, onShowPlaces }: { onClose: () => void;
  /** ホームの本物の場所を指す案内（components/noah-home-guide.tsx）を開く。無い時は、ボタンを出さない。 */
  onShowPlaces?: () => void }) {
  const { t } = useNoahLocale();
  const titleId = useId();
  // Agent のカードは <article> なので、使い方のカードは <section> にする（一覧の中の <article> を「Agent のカード」として数える所と混ざらないように）。
  return <section className={styles.card} aria-labelledby={titleId} data-noah-howto-card="">
    <header className={styles.head}>
      <h2 id={titleId}>{t('はじめての方へ')}</h2>
      <button type="button" className={styles.close} aria-label={t('使い方を閉じる')} onClick={onClose}>
        <X size={18} aria-hidden="true" />
      </button>
    </header>
    <ol className={styles.steps}>
      {NOAH_FIRST_STEPS.map(([title, text], index) => <li key={title}>
        <span className={styles.number} aria-hidden="true">{index + 1}</span>
        <span><strong>{t(title)}</strong>{t(text)}</span>
      </li>)}
    </ol>
    {onShowPlaces && <button type="button" className={styles.places} onClick={onShowPlaces}>{t('場所を見る')}</button>}
    <Link className={styles.more} href="/noah/learn?guide=help" prefetch={false}>{t('使い方を見る')}</Link>
  </section>;
}
