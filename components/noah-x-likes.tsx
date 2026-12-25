'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Pause, Play, RefreshCw } from 'lucide-react';
import { X_LIKES_CONSENT } from '@/lib/noah-x-likes';
import { useNoahLocale } from './noah-locale';
import styles from './noah-x-likes.module.css';

type Job = { id: string; post_id: string; post_url: string; liked_at: number; understanding: string; route: string; route_reason: string; status: string; result_ref: string | null; error_code: string | null };
type Snapshot = { enabled: boolean; configured: boolean; connected: boolean; likeReadConsented: boolean; active: boolean; status: string; consentedAt: number; lastEventAt: number; error: string | null; jobs: Job[] };

async function readSnapshot() {
  const response = await fetch('/api/noah/x-likes', { cache: 'no-store' });
  if (response.status === 401) return null;
  const value = (await response.json()) as Snapshot & { error?: string };
  if (!response.ok) throw new Error(value.error || 'Xのいいね連携を読み込めませんでした。');
  return value;
}

export function NoahXLikesSettings() {
  const { t } = useNoahLocale();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const load = useCallback(async () => {
    try { setSnapshot(await readSnapshot()); setError(''); } catch (e) { setError(e instanceof Error ? e.message : t('接続を確認してください。')); }
  }, [t]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  if (!snapshot) return error ? <output className={styles.note}>{error}</output> : null;
  const current = snapshot;
  async function toggle() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/noah/x-likes', {
        method: current.active ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: current.active ? undefined : JSON.stringify({ action: 'begin', consent: X_LIKES_CONSENT }),
      });
      const value = (await response.json()) as Snapshot & { error?: string };
      if (!response.ok) throw new Error(value.error || t('設定を変更できませんでした。'));
      setSnapshot(value); setConfirmed(false);
    } catch (e) { setError(e instanceof Error ? e.message : t('接続を確認してください。')); }
    finally { setBusy(false); }
  }
  return <section className={styles.panel} aria-label={t('Xのいいねで動かす')} data-noah-x-likes-settings>
    <header><div><strong>𝕏 · {t('いいねの仕事')}</strong><p>{t('自分がいいねした公開投稿を、Noahが読む入口です。')}</p></div><button className={styles.iconButton} type="button" onClick={() => void load()} disabled={busy} aria-label={t('読み直す')}><RefreshCw size={17}/></button></header>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {!snapshot.likeReadConsented && <label data-eye-lock="consent" className={styles.consent}><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/><span>{t('いいねした公開投稿を読む追加許可を確認しました。投稿・いいね・DM・フォローの変更は許可しません。')}</span></label>}
    <p className={styles.note}>{current.active ? t('オン：通知を受け取った時だけ、許可後のいいねを読みます。') : t('オフ：Xのいいねは読みません。')}</p>
    <button className={styles.action} type="button" disabled={busy || !current.connected || !current.configured || (!current.active && !confirmed)} onClick={() => void toggle()}>{current.active ? <><Pause size={16}/>{t('いいねの仕事を停止')}</> : <><Play size={16}/>{t('いいねの仕事をオンにする')}</>}</button>
    <small>{t('投稿本文は処理中だけ使い、理解の1行と状態だけを残します。お金・送信・公開は行いません。')}</small>
  </section>;
}

export default function NoahXLikesJobs() {
  const { t, locale } = useNoahLocale();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => { try { setSnapshot(await readSnapshot()); setError(''); } catch (e) { setError(e instanceof Error ? e.message : t('読み込みに失敗しました。')); } }, [t]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  if (!snapshot && !error) return null;
  if (!snapshot) return <section className={styles.panel} aria-label={t('いいねの仕事')}><p className={styles.note}>{error}</p></section>;
  return <section className={styles.jobs} id="noah-x-likes-jobs" aria-labelledby="noah-x-likes-jobs-title" data-noah-x-likes-jobs>
    <header><div><h2 id="noah-x-likes-jobs-title">𝕏 · {t('いいねの仕事')}</h2><p>{t('Xでいいねした投稿の読み取りと道の状態。')}</p></div><button className={styles.iconButton} type="button" onClick={() => void load()} aria-label={t('読み直す')}><RefreshCw size={17}/></button></header>
    {!snapshot.jobs.length ? <p className={styles.note}>{t('まだ仕事はありません。いいねの仕事をオンにすると、許可後の通知だけを受け取ります。')}</p> : <ol>{snapshot.jobs.map(job => <li key={job.id}><div className={styles.jobTop}><a href={job.post_url} target="_blank" rel="noopener noreferrer">Xの投稿 {job.post_id}<ArrowUpRight size={14}/></a><time dateTime={new Date(job.liked_at).toISOString()}>{new Date(job.liked_at).toLocaleString(locale)}</time></div><p>{job.understanding || t('読み取り中です。')}</p><span>{job.route} · {job.status}</span>{job.result_ref?.startsWith('/') && <Link href={job.result_ref}>{t('結果を開く')}<ArrowUpRight size={14}/></Link>}</li>)}</ol>}
  </section>;
}

