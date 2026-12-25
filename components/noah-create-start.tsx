'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { NoahCreateMissingView, NoahCreateView } from '@/lib/noah-create-api';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-create-start.module.css';

const ENDPOINT = '/api/noah/create';
const SNS_HREF = '/noah/sns', REGISTRATION_HREF = '/noah/registration';

/** 今、何をしているか（工程ごとの 1 行）。 */
const LINES: Record<NonNullable<NoahCreateView['stage']>, string> = {
  'waiting-owner': 'あなたの確認を待っています',
  planning: '30 日の投稿の計画を作っています',
  making: '投稿の画像と文を作っています',
  checking: '投稿を出す前の検査をしています',
  scheduled: '次の投稿の時刻を待っています',
  publishing: 'インスタに投稿を出しています',
  reading: '投稿の数字を読んでいます',
  revising: '次の投稿の計画を直しています',
  stopped: '止まっています。もう一度押すと、新しく始めます',
  'needs-owner': 'あなたの確認を待っています',
};
/** 足りない物と、今ある画面への道。 */
const NEEDS: Record<Extract<NoahCreateMissingView, { kind: 'instagram' }>['need'], { text: string; href?: string; label?: string }> = {
  connect: { text: '先に、インスタをつないでください', href: SNS_HREF, label: 'インスタをつなぐ' },
  reconnect: { text: '先に、インスタをつなぎ直してください', href: SNS_HREF, label: 'インスタをつなぎ直す' },
  resume: { text: 'インスタの自動の送信が止まっています。先に、動かしてください', href: SNS_HREF, label: 'SNS の画面を開く' },
  preparing: { text: 'インスタに投稿を出す連携は準備中です。まだ始められません' },
};
const needOf = (item: NoahCreateMissingView) => item.kind === 'instagram' ? NEEDS[item.need] : { text: '登録の項目が足りません', href: REGISTRATION_HREF, label: '登録の画面を開く' };

/**
 * ホームの「仕事を作る」（W-noah-job-create-4、R-noah-job-create-03）。成果のタイムラインの上に 1 つだけ置く。
 * サーバーが open: true と返すまで、何も描かない（NOAH_CREATE が閉じている時は、ホームの見た目が変わらない）。
 */
export default function NoahCreateStart({ ready }: { /** 本人の印が決まった後に読む。 */ ready: boolean }) {
  const { t } = useNoahLocale();
  const [view, setView] = useState<NoahCreateView | null>(null);
  const [busy, setBusy] = useState<'start' | 'stop' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    fetch(ENDPOINT, { cache: 'no-store', signal: controller.signal }).then(async (response) => {
      const body = await response.json() as Partial<NoahCreateView>;
      if (!controller.signal.aborted && response.ok && body.open === true) setView(body as NoahCreateView);
    }).catch(() => { /* 読めない時は、出さない。 */ });
    return () => controller.abort();
  }, [ready]);

  if (!view) return null;

  async function send(action: 'start' | 'stop', ownerScope: string) {
    if (busy) return;
    const failed = action === 'start' ? '始められませんでした。もう一度お試しください' : '止められませんでした。もう一度お試しください';
    setBusy(action);
    setError('');
    try {
      const response = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope }, body: JSON.stringify({ action }) });
      const body = await response.json() as NoahCreateView & { error?: string };
      if (response.ok) setView(body);
      else setError(body.error ?? failed);
    } catch { setError(failed); } finally { setBusy(null); }
  }

  const { ownerScope, stage, missing } = view;
  const paused = view.waitingFor === 'instagram-link';
  // 動いている間は、始めるボタンを出さない（1 人に 1 つ）。返事が止まりきるまでは、始め直させず、「止める」を残す。
  const running = stage !== null && (view.repliesRunning || (stage !== 'stopped' && !paused));
  const stoppable = running || paused;
  const line = busy ? busy === 'start' ? '始めています…' : '止めています…'
    : error || (missing.length ? '' : paused ? 'インスタの連携が切れて、止まっています。つなぎ直してから、もう一度押してください'
      : view.repliesRunning ? '投稿の予約は止めました。返事はまだ止まっていません。もう一度「止める」を押してください'
      : view.preparing ? '受け付けました。計画を作る仕組みは準備中で、まだ何も作っていません'
      : stage ? LINES[stage] : 'AI の人物の投稿を、あなたのインスタで Agent が続けます');
  const needs = busy || error ? [] : missing.length ? missing.map(needOf) : paused ? [{ ...NEEDS.reconnect, text: '' }] : [];
  return <section className={styles.create} aria-label={t('仕事を作る')} data-noah-create={stage ?? 'none'}>
    {running ? <strong>{t('仕事を作る')}</strong>
      : ownerScope ? <button type="button" disabled={busy !== null} onClick={() => void send('start', ownerScope)}>{t('仕事を作る')}</button>
      : <a className={styles.go} href={noahEsimAccessHref('/noah')}>{t('仕事を作る')}</a>}
    <output>
      {line && <span>{t(line)}</span>}
      {needs.map(({ text, href, label }) => <span key={label ?? text}>{text && t(text)}{href && label && <Link href={href}>{t(label)}</Link>}</span>)}
    </output>
    {stoppable && ownerScope && <button type="button" disabled={busy !== null} onClick={() => void send('stop', ownerScope)}>{t('止める')}</button>}
  </section>;
}
