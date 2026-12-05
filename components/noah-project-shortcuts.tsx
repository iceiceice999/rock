'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { NOAH_AGENT_OFFICE_HREF, NOAH_PROJECT_ID } from '@/lib/noah-agent-office';
import { noahProjectHref } from '@/lib/noah-project-view';
import { useNoahLocale } from './noah-locale';
import styles from './noah-project-detail.module.css';

const storageKey = 'noah.project-shortcuts';
const changed = 'noah-project-shortcuts-changed';
type Shortcut = { id: string; name: string };

function snapshot() {
  try { return window.localStorage.getItem(storageKey) ?? '[]'; }
  catch { return '[]'; }
}

function subscribe(update: () => void) {
  window.addEventListener('storage', update);
  window.addEventListener(changed, update);
  return () => {
    window.removeEventListener('storage', update);
    window.removeEventListener(changed, update);
  };
}

function shortcuts(value: string): Shortcut[] {
  try {
    const items: unknown = JSON.parse(value);
    return Array.isArray(items) ? items.filter((item): item is Shortcut =>
      typeof item?.id === 'string' && NOAH_PROJECT_ID.test(item.id) &&
      typeof item.name === 'string' && item.name.length > 0 && item.name.length <= 200) : [];
  } catch { return []; }
}

function write(items: Shortcut[]) {
  window.localStorage.setItem(storageKey, JSON.stringify(items));
  window.dispatchEvent(new Event(changed));
}

export function useNoahProjectShortcuts() {
  return shortcuts(useSyncExternalStore(subscribe, snapshot, () => '[]'));
}

export function NoahProjectShortcut({ id, name }: Shortcut) {
  const { t } = useNoahLocale();
  const items = useNoahProjectShortcuts();
  const added = items.some(item => item.id === id);
  const [failed, setFailed] = useState(false);

  function add() {
    try {
      const current = shortcuts(window.localStorage.getItem(storageKey) ?? '[]');
      if (!current.some(item => item.id === id)) write([{ id, name: name.slice(0, 200) }, ...current]);
      setFailed(false);
    } catch { setFailed(true); }
  }

  return <div className={styles.shortcutActions}>
    {added ? <Link className={styles.routeLink} href={NOAH_AGENT_OFFICE_HREF}>
      {t('プロフィールの仕事場を見る')}
    </Link> : <button type="button" onClick={add}>{t('このブラウザに追加')}</button>}
    <output>{added && t('このブラウザに追加済み')}</output>
    {failed && <span role="alert">{t('このブラウザに追加できませんでした。')}</span>}
  </div>;
}

export function NoahProjectShortcuts() {
  const { t } = useNoahLocale();
  const items = useNoahProjectShortcuts();
  const [failed, setFailed] = useState(false);
  if (!items.length) return null;
  return <section className={styles.shortcutList} id="noah-added-agents" aria-labelledby="noah-added-agents-title">
    <h2 id="noah-added-agents-title">{t('このブラウザに追加したAgent')}</h2>
    <ul>{items.map(item => <li key={item.id}>
      <Link className={styles.routeLink} href={noahProjectHref(item.id)}>{item.name}</Link>
      <button className={styles.routeLink} type="button" aria-label={t('{name}を外す', { name: item.name })} onClick={() => {
        try { write(shortcuts(window.localStorage.getItem(storageKey) ?? '[]').filter(row => row.id !== item.id)); setFailed(false); }
        catch { setFailed(true); }
      }}>{t('外す')}</button>
    </li>)}</ul>
    {failed && <p role="alert">{t('変更を保存できませんでした。')}</p>}
  </section>;
}
