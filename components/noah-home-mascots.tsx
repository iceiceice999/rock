'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import Link from 'next/link';
import { NOAH_PIN_TOPIC_LABELS, noahCardOrigin } from '@/lib/noah-pins';
import { noahCardHref } from '@/lib/noah-project-view';
import { noahReadyDetailHref } from '@/lib/noah-ready-view';
import { noahWalkingLook } from '@/lib/noah-worn-character';
import type { NoahAgentCard } from '@/lib/noah-agent-cards';
import { useNoahEra } from './noah-era';
import { useNoahLocale } from './noah-locale';
import { useNoahIdle } from './use-noah-idle';
import { useNoahWorn } from './use-noah-worn';
import settingStyles from './noah-interaction.module.css';
import styles from './noah-home-mascots.module.css';
import pinStyles from './noah-pins.module.css';

const storageKey = 'noah-home-mascot-motion';
const motionQuery = '(prefers-reduced-motion: reduce)';
const listeners = new Set<() => void>();
let memory = true;

function enabled() {
  try {
    const value = localStorage.getItem(storageKey);
    if (value !== null) return value !== 'off';
  } catch { /* Retain the session preference. */ }
  return memory;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const read = (event: StorageEvent) => { if (!event.key || event.key === storageKey) listener(); };
  window.addEventListener('storage', read);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', read);
  };
}

function setEnabled(value: boolean) {
  memory = value;
  try { localStorage.setItem(storageKey, value ? 'on' : 'off'); } catch { /* Session preference still works. */ }
  listeners.forEach(listener => listener());
}

function reduced() {
  return window.matchMedia?.(motionQuery)?.matches ?? true;
}

function watchReduced(listener: () => void) {
  const media = window.matchMedia?.(motionQuery);
  media?.addEventListener?.('change', listener);
  return () => media?.removeEventListener?.('change', listener);
}

export function NoahMascotMotionSetting() {
  const { t } = useNoahLocale();
  const checked = useSyncExternalStore(subscribe, enabled, () => true);
  return <section className={settingStyles.setting}>
    <label aria-label={t('キャラクターの散歩')}>
      <span><strong>{t('キャラクターの散歩')}</strong><small>{t('NoahのホームでシルバとEveが歩きます')}</small></span>
      <input type="checkbox" checked={checked} onChange={event => setEnabled(event.target.checked)} />
    </label>
  </section>;
}

export function NoahMascotMotionToggle() {
  const { t } = useNoahLocale();
  const checked = useSyncExternalStore(subscribe, enabled, () => true);
  const reduceMotion = useSyncExternalStore(watchReduced, reduced, () => true);
  if (reduceMotion) return null;
  return <label className={styles.toggle} aria-label={t('キャラクターの散歩')}>
    {t('キャラクターの散歩')}
    <input type="checkbox" checked={checked} onChange={event => setEnabled(event.target.checked)} />
  </label>;
}

type MascotProps = {
  eraParam: string | null;
  cards: readonly NoahAgentCard[];
  loading: boolean;
  error?: string;
  loadingMore: boolean;
  onMore?: () => Promise<void>;
  /** 文字の入口「シルバ: 銘柄情報」（R-noah-home-11。components/noah-pin-home.tsx の一覧の表示設定の中）が、シルバを押した時と同じ銘柄情報を開くための口。 */
  sheetRef?: RefObject<(() => void) | null>;
};

export default function NoahHomeMascots({ eraParam, cards, loading, error, loadingMore, onMore, sheetRef }: MascotProps) {
  const { locale, t } = useNoahLocale();
  const era = useNoahEra(eraParam);
  const allowed = useSyncExternalStore(subscribe, enabled, () => true);
  const reduceMotion = useSyncExternalStore(watchReduced, reduced, () => true);
  const idle = useNoahIdle();
  // 相棒に着せた姿に歩く絵があれば、シルバの代わりに歩く。無ければシルバのまま。Eve と、歩く数は変えない（R-noah-character-02・09）。
  const walking = noahWalkingLook(useNoahWorn());
  const layer = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  // 昭和の画面でも出す（押せる物の数を同じにする。R-noah-free-paid-02）。昭和では歩かせず、置いたままにする。
  const visible = idle && allowed;
  const still = reduceMotion || era === 'showa';

  useEffect(() => {
    if (!visible || !layer.current) return;
    const element = layer.current;
    let cancelled = false;
    let stop: (() => void) | undefined;
    void import('@/lib/noah-mascot-walk').then(({ startNoahMascotWalk }) => {
      if (!cancelled) stop = startNoahMascotWalk(element, still);
    }, () => { /* The controls remain at their CSS positions. */ });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [visible, still]);

  // 2 体が出ていない時（散歩を切った時・手が止まる前）も、銘柄情報の画面は置いておく（文字の入口から開ける。R-noah-home-11）。
  useEffect(() => {
    if (!sheetRef) return;
    sheetRef.current = () => {
      if (!dialog.current?.open) dialog.current?.showModal();
      setOpen(true);
    };
    return () => { sheetRef.current = null; };
  }, [sheetRef]);

  return <>
    {visible && <div ref={layer} className={styles.layer} data-noah-home-mascots="">
      <button type="button" className={`${styles.character} ${styles.byakko}`} data-noah-mascot="byakko"
        aria-label={t('シルバとタイムラインの銘柄を見る')} aria-haspopup="dialog" onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}>
        <span className={styles.sprite} data-noah-mascot-art="" aria-hidden="true"
          data-noah-walking={walking?.id} style={walking ? { backgroundImage: `url(${walking.sheet})` } : undefined} /><span className={styles.name}>{t('シルバ')}</span>
      </button>
      <Link href="/noah/engineering" prefetch={false} className={`${styles.character} ${styles.eve}`} data-noah-mascot="eve" data-noah-guide="eve" aria-label={t('Eve を開く')}>
        <span className={styles.sprite} data-noah-mascot-art="" aria-hidden="true" /><span className={styles.name}>Eve</span>
      </Link>
    </div>}
    <dialog ref={dialog} className={`${pinStyles.sheet} ${styles.sheet}`} aria-labelledby="noah-silva-title" onClose={() => setOpen(false)}>
      <header><h2 id="noah-silva-title">{t('タイムラインの銘柄')}</h2>
        <button type="button" onClick={() => dialog.current?.close()} aria-label={t('閉じる')}><span aria-hidden="true">×</span></button>
      </header>
      {open && <>
      <div className={pinStyles.firstJobLinks}>
        <Link href="/noah?tab=activity#noah-activity" onClick={()=>dialog.current?.close()}>{t('活動記録')}</Link>
      </div>
      {loading && <output>{t('読み込んでいます…')}</output>}
      {error && <output>{t(error)}</output>}
      {!loading && !error && cards.length === 0 && <p>{t('表示できる銘柄はまだありません。')}</p>}
      {cards.length > 0 && <ul className={styles.list}>{cards.map(card => {
        const title = locale === 'ja' && card.pinVideoTitleJa ? card.pinVideoTitleJa : card.pinVideo ? card.name : card.pin?.title ?? card.name;
        const summary = (locale === 'ja' ? card.summaryJa || card.summary : card.summary).trim();
        const href = noahCardHref(card) ?? noahReadyDetailHref(card.id);
        const topic = NOAH_PIN_TOPIC_LABELS[card.topic];
        return <li key={card.feedbackId ?? card.id}><Link href={href} prefetch={false}>
          <strong>{title}</strong>
          {summary && <span className={styles.summary}>{summary}</span>}
          <small>{[t(noahCardOrigin(card)), topic ? t(topic) : null].filter(Boolean).join(' · ')}</small>
        </Link></li>;
      })}</ul>}
      {onMore && <button className={styles.more} type="button" disabled={loadingMore} onClick={() => void onMore()}>
        {t(loadingMore ? '読み込んでいます…' : 'もっと見る')}
      </button>}
      </>}
    </dialog>
  </>;
}
