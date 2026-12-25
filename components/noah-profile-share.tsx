'use client';

import { useCallback, useEffect, useState } from 'react';
import { Link2 } from 'lucide-react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import type { NoahProfileLink } from '@/lib/noah-profile-links';
import { useNoahLocale } from './noah-locale';
import dynamic from 'next/dynamic';
import type { NoahLinkShareState } from './noah-link-page-editor';
import styles from './noah-profile.module.css';

const endpoint = '/api/noah/profile/share';
// リンクのページの編集は、共有を始めた人が共有の設定を開いた時だけ読む（task 233）。
const NoahLinkPageEditor = dynamic(() => import('./noah-link-page-editor'), { ssr: false });

export default function NoahProfileShare({ ownerScope, profileRevision, links, saveLinks }: {
  ownerScope: string; profileRevision: number; links?: readonly NoahProfileLink[]; saveLinks?: (links: NoahProfileLink[]) => Promise<boolean>;
}) {
  const { t } = useNoahLocale();
  const [status, setStatus] = useState<NoahLinkShareState | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const readStatus = useCallback(async (response: Response) => {
    const data = await response.json() as NoahLinkShareState & { ownerScope?: string; error?: string };
    if (!response.ok) throw Error(data.error || '共有設定を読み込めませんでした。');
    if (data.ownerScope !== ownerScope) throw Error('アカウントが変わりました。読み直してください。');
    // リンクのページ（task 233）の名前・設定・足した Agent も、同じ revision の中にあるので一緒に持つ。
    return { href: data.href, revision: data.revision, handle: data.handle, page: data.page, pinnedAgents: data.pinnedAgents } satisfies NoahLinkShareState;
  }, [ownerScope]);

  useEffect(() => {
    if (!editing) return;
    const controller = new AbortController();
    void fetch(endpoint, { cache: 'no-store', signal: controller.signal }).then(readStatus).then(data => {
      if (!controller.signal.aborted) setStatus(data);
    }).catch((reason: Error) => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [editing, readStatus, attempt]);

  async function update(action: 'publish' | 'unpublish') {
    if (!status || busy) return;
    setBusy(true);
    setError('');
    setCopied(false);
    try {
      const response = await fetch(endpoint, { method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope },
        body: JSON.stringify({ action, revision: status.revision, profileRevision }), signal: AbortSignal.timeout(20000),
      });
      setStatus(await readStatus(response));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '共有設定を読み込めませんでした。');
    } finally { setBusy(false); }
  }

  const url = status?.href ? new URL(status.href, window.location.origin).href : '';
  return <div className={styles.profileShare}>
    <button type="button" className={styles.appearanceToggle} aria-expanded={editing} aria-controls="profile-share" onClick={() => { setEditing(open => !open); setError(''); }}>
      <Link2 size={16} aria-hidden="true" />{t('プロフィールを共有')}
    </button>
    {editing && <div className={styles.sharePanel} id="profile-share">
      <p>{t('リンクを知っている人に表示名・写真・登録したリンク・掲載中のAgentを表示します。')}</p>
      {error && <div role="alert" className={styles.shareError}>{t(error)} <button type="button" className={styles.profileAgentAction} onClick={() => { setStatus(null); setError(''); setAttempt(n => n + 1); }}>{t('読み直す')}</button></div>}
      {status?.href && <>
        <a className={styles.shareUrl} href={status.href} target="_blank" rel="noreferrer">{url}</a>
        <button type="button" className={styles.appearanceToggle} onClick={() => {
          if (!navigator.clipboard) { setError('リンクを選択してコピーしてください。'); return; }
          void navigator.clipboard.writeText(url).then(() => setCopied(true)).catch(() => setError('リンクを選択してコピーしてください。'));
        }}>{t('リンクをコピー')}</button>
        {copied && <output>{t('コピーしました')}</output>}
      </>}
      {status && <div className={styles.shareActions}>
        <button type="button" className={styles.appearanceToggle} disabled={busy} onClick={() => void update('publish')}>{t(status.href ? '公開プロフィールを更新' : '公開リンクを作る')}</button>
        {status.href && <button type="button" className={styles.profileAgentAction} disabled={busy} onClick={() => void update('unpublish')}>{t('公開を停止')}</button>}
      </div>}
      {!status && !error && <output>{t('読み込み中…')}</output>}
      {status?.href && <NoahLinkPageEditor ownerScope={ownerScope} status={status} onChange={setStatus} links={links} saveLinks={saveLinks} />}
    </div>}
  </div>;
}
