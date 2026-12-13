'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useNoahEra } from './noah-era';
import { useNoahLocale } from './noah-locale';
import { useNoahIdle } from './use-noah-idle';
import settingStyles from './noah-interaction.module.css';
import styles from './noah-home-mascots.module.css';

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
      <span><strong>{t('キャラクターの散歩')}</strong><small>{t('Noahのホームで白虎とEveが歩きます')}</small></span>
      <input type="checkbox" checked={checked} onChange={event => setEnabled(event.target.checked)} />
    </label>
  </section>;
}

export function NoahMascotMotionToggle({ eraParam }: { eraParam: string | null }) {
  const { t } = useNoahLocale();
  const era = useNoahEra(eraParam);
  const checked = useSyncExternalStore(subscribe, enabled, () => true);
  const reduceMotion = useSyncExternalStore(watchReduced, reduced, () => true);
  if (era === 'showa' || reduceMotion) return null;
  return <label className={styles.toggle} aria-label={t('キャラクターの散歩')}>
    {t('キャラクターの散歩')}
    <input type="checkbox" checked={checked} onChange={event => setEnabled(event.target.checked)} />
  </label>;
}

export default function NoahHomeMascots({ eraParam }: { eraParam: string | null }) {
  const era = useNoahEra(eraParam);
  const allowed = useSyncExternalStore(subscribe, enabled, () => true);
  const reduceMotion = useSyncExternalStore(watchReduced, reduced, () => true);
  const idle = useNoahIdle();
  const layer = useRef<HTMLDivElement>(null);
  const animate = idle && allowed && !reduceMotion && era !== 'showa';

  useEffect(() => {
    if (!animate || !layer.current) return;
    const element = layer.current;
    let cancelled = false;
    let stop: (() => void) | undefined;
    void import('@/lib/noah-mascot-walk').then(({ startNoahMascotWalk }) => {
      if (!cancelled) stop = startNoahMascotWalk(element);
    }, () => { /* The walk is decorative. */ });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [animate]);

  return animate ? <div ref={layer} className={styles.layer} data-noah-home-mascots="" aria-hidden="true">
    <span className={`${styles.sprite} ${styles.byakko}`} data-noah-mascot="byakko" hidden />
    <span className={`${styles.sprite} ${styles.eve}`} data-noah-mascot="eve" hidden />
  </div> : null;
}
