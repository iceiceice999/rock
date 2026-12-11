'use client';

import { useEffect, useRef, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import type { NoahRecommendationSettings } from '@/lib/noah-recommendation-policy';
import type { NoahFeedPreference } from '@/lib/noah-recommendations';
import { useNoahLocale } from './noah-locale';
import styles from './noah-pins.module.css';
import NoahNeedSettings from './noah-need-settings';

type Settings = { settings: NoahRecommendationSettings; preferences: NoahFeedPreference[]; ownerScope: string };
type Props = { ownerScope: string; onChange: () => void };

export default function NoahRecommendations({ ownerScope, onChange }: Props) {
  const { t } = useNoahLocale();
  const [state, setState] = useState<Settings | null>(null);
  const [tag, setTag] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/noah/recommendations', { signal: controller.signal, cache: 'no-store' }).then(async response => {
      const data = await response.json() as Settings & { error?: string };
      if (controller.signal.aborted) return;
      if (!response.ok || data.ownerScope !== ownerScope) throw new Error(data.error);
      setState(data);
      setError('');
    }).catch(() => {
      if (!controller.signal.aborted) setError('おすすめの設定を読み込めませんでした。');
    });
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, [ownerScope, attempt]);

  async function save(path: string, body: object) {
    if (!state || pending.current) return false;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(path, {
        method: 'PUT', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope },
        body: JSON.stringify(body),
      });
      const data = await response.json() as Partial<Settings> & { error?: string };
      if (controller.signal.aborted) return false;
      if (!response.ok || data.ownerScope !== ownerScope) throw new Error(data.error);
      setState({ ...state, ...data });
      onChange();
      return true;
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error && error.message ? error.message : 'おすすめの設定を保存できませんでした。');
      return false;
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const preference = (kind: 'interest' | 'personalize', subject: string, active: boolean) =>
    save('/api/noah/feed', { kind, subject, active });
  const history = (historyEnabled: boolean, clearHistory = false) => {
    if (state) {
      const { revision, runtime } = state.settings;
      void save('/api/noah/recommendations', { revision, runtime, historyEnabled, clearHistory });
    }
  };
  const enabled = Boolean(state?.preferences.some(p => p.kind === 'personalize' && p.subject === 'enabled'));

  return <div className={styles.recommendations} aria-busy={busy}>
    {state && <>
      <label><input type="checkbox" checked={enabled} disabled={busy} onChange={event => void preference('personalize', 'enabled', event.target.checked)} />{t('興味と利用履歴でおすすめを調整する')}</label>
      <form onSubmit={async event => {
        event.preventDefault();
        if (tag.trim() && await preference('interest', tag, true)) setTag('');
      }}>
        <label>{t('興味タグ')}<input type="text" maxLength={160} value={tag} onChange={event => setTag(event.target.value)} /></label>
        <button disabled={busy || !tag.trim()}>{t('興味を追加')}</button>
      </form>
      {state.preferences.filter(p => p.kind === 'interest').map(p =>
        <button key={p.subject} type="button" disabled={busy} onClick={() => void preference('interest', p.subject, false)} aria-label={t('興味タグ「{tag}」を削除', { tag: p.subject })}>{p.subject} ×</button>
      )}
      <label><input type="checkbox" checked={state.settings.historyEnabled} disabled={busy} onChange={event => history(event.target.checked)} />{t('これからの利用履歴をおすすめに使う')}</label>
      <p>{t('同意後に成功した仕事のうち、直近30日のAgentの公開タグを使います。')}</p>
      {state.settings.historyEnabled && <button type="button" disabled={busy} onClick={() => history(true, true)}>{t('推薦に使う履歴を消去')}</button>}
      <details>
        <summary>負の入口を選ぶ</summary>
        <NoahNeedSettings onChange={onChange} />
      </details>
    </>}
    {error && <p role="alert">{t(error)} {!state && <button type="button" onClick={() => setAttempt(n => n + 1)}>{t('再試行')}</button>}</p>}
  </div>;
}
