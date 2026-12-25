'use client';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import type { NoahCreateMissingView, NoahCreateView } from '@/lib/noah-create-api';
import { NOAH_PROFILE_DATA_HREF } from '@/lib/noah-management-routes';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import type { NoahTimelineCreate } from './noah-result-timeline';
import styles from './noah-create-start.module.css';

const ENDPOINT = '/api/noah/create';
const SNS_HREF = '/noah/sns', REGISTRATION_HREF = '/noah/registration';

/** 今、何をしているか（動いている仕事の、工程ごとの 1 行）。 */
const LINES: Record<Exclude<NonNullable<NoahCreateView['stage']>, 'stopped'>, string> = {
  'waiting-owner': 'あなたの確認を待っています',
  planning: '30 日の投稿の計画を作っています',
  making: '投稿の画像と文を作っています',
  checking: '投稿を出す前の検査をしています',
  scheduled: '次の投稿の時刻を待っています',
  publishing: 'インスタに投稿を出しています',
  reading: '投稿の数字を読んでいます',
  revising: '次の投稿の計画を直しています',
  'needs-owner': 'あなたの確認を待っています',
};
/** 公式の決まりの門で、自動の投稿が止まっている時の 1 行。 */
const HELD: Record<NonNullable<NoahCreateView['held']>, string> = {
  owner: '投稿は、あなたがする工程です',
  never: '自動の投稿はできません（インスタの決まり）',
};
type Need = { text: string; href?: string; label?: string };
/** 足りない物と、今ある画面への道。 */
const INSTAGRAM: Record<Extract<NoahCreateMissingView, { kind: 'instagram' }>['need'], Need> = {
  connect: { text: '先に、インスタをつないでください', href: SNS_HREF, label: 'インスタをつなぐ' },
  reconnect: { text: '先に、インスタをつなぎ直してください', href: SNS_HREF, label: 'インスタをつなぎ直す' },
  resume: { text: 'インスタの自動の送信が止まっています。先に、動かしてください', href: SNS_HREF, label: 'SNS の画面を開く' },
  preparing: { text: 'インスタに投稿を出す連携は準備中です。まだ始められません' },
};
const REGISTRATION: Record<Extract<NoahCreateMissingView, { kind: 'registration' }>['item'], Need> = {
  identity: { text: '本人確認の書類を、登録情報で確かめてください', href: NOAH_PROFILE_DATA_HREF, label: '登録情報を開く' },
  login: { text: '仕事に使うサービスへのログインが、まだ済んでいません', href: REGISTRATION_HREF, label: '登録の画面を開く' },
  'affiliate-consent': { text: '紹介の申込への同意が、まだ済んでいません', href: REGISTRATION_HREF, label: '登録の画面を開く' },
  other: { text: '登録の項目が足りません', href: REGISTRATION_HREF, label: '登録の画面を開く' },
};
/** 済んだかを確かめる口が、まだ Noah の側に無い物。本人にできる事が無いので、画面へ案内しない。 */
const PREPARING: Partial<Record<keyof typeof REGISTRATION, string>> = {
  login: 'サービスへのログインを確かめる仕組みは準備中です。まだ始められません',
  'affiliate-consent': '紹介の申込の同意を受け取る仕組みは準備中です。まだ始められません',
};
function needOf(item: NoahCreateMissingView): Need {
  if (item.kind === 'instagram') return INSTAGRAM[item.need];
  const preparing = item.preparing && PREPARING[item.item];
  return preparing ? { text: preparing } : REGISTRATION[item.item];
}

/**
 * ホームの「仕事を作る」（W-noah-job-create-4、R-noah-job-create-03）。成果のタイムラインの見出しの行（成果が無い人は、1 行の案内）の中に差し込む物を作り、
 * 描く所（children）へ渡す。自分では行を作らない（R-noah-home-10）。
 * サーバーが open: true と返すまでは null を渡す（NOAH_CREATE が閉じている時は、ホームの見た目が変わらない）。
 */
export default function NoahCreateStart({ ready, children }: { /** 本人の印が決まった後に読む。 */ ready: boolean; children: (create: NoahTimelineCreate | null) => ReactNode }) {
  const { t } = useNoahLocale();
  const [view, setView] = useState<NoahCreateView | null>(null);
  const [busy, setBusy] = useState(false);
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

  if (!view) return children(null);
  const { ownerScope, stage, missing, repliesRunning = false } = view;

  async function send(action: 'start' | 'stop') {
    if (busy || !ownerScope) return;
    const failed = action === 'start' ? '始められませんでした。もう一度お試しください' : '止められませんでした。もう一度お試しください';
    setBusy(true);
    setError('');
    try {
      const response = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope }, body: JSON.stringify({ action }) });
      const body = await response.json() as NoahCreateView & { error?: string };
      if (response.ok) setView(body);
      else setError(body.error ?? failed);
    } catch { setError(failed); } finally { setBusy(false); }
  }
  const close = () => { setError(''); setView({ ...view, missing: [] }); };

  const paused = view.waitingFor === 'instagram-link';
  // 動いている仕事の記録がある時だけ、今の工程を言う。押した直後の見込みや、止まった仕事の事は言わない。
  const running = stage !== null && stage !== 'stopped' && !paused;
  const line = !running ? null
    : view.preparing ? 'まだ何も作っていません。準備中です'
    : view.held && stage !== 'planning' && stage !== 'publishing' ? HELD[view.held] : LINES[stage];
  const message = error || (repliesRunning ? '投稿の予約は止めました。返事はまだ止まっていません。もう一度「止める」を押してください' : '');
  const needs = message ? [] : missing.map(needOf);
  const label = t('仕事を作る');
  // 動いている間は、始めるボタンを出さない（1 人に 1 つ）。返事が止まりきるまでは、始め直させず、「止める」を残す。
  return children({
    status: line && t(line),
    action: <span className={styles.create} data-noah-create={stage ?? 'none'} aria-busy={busy}>
      {!running && !repliesRunning && (ownerScope
        ? <button type="button" className={styles.start} title={t('AI の人物の投稿を、あなたのインスタで Agent が続けます')} disabled={busy} onClick={() => void send('start')}>{label}</button>
        : <Link className={styles.start} href={noahEsimAccessHref('/noah')}>{label}</Link>)}
      {(running || paused || repliesRunning) && ownerScope && <button type="button" disabled={busy} onClick={() => void send('stop')}>{t('止める')}</button>}
    </span>,
    panel: (message || needs.length > 0) && <div className={styles.panel} data-noah-create-panel="">
      <output>
        {message && <p>{t(message)}</p>}
        {needs.map(({ text, href, label: open }) => <p key={text}>{t(text)}{href && open && <Link href={href}>{t(open)}</Link>}</p>)}
      </output>
      {!repliesRunning && <button type="button" aria-label={t('閉じる')} onClick={close}><X size={16} aria-hidden="true" /></button>}
    </div>,
  });
}
