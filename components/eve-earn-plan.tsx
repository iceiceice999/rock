'use client';
/**
 * 「稼ぎたい」の一言への答え（W-eve-earn-phrase-2・4）。願いの答えの所（noah-wish-home.tsx）と、Eve の相談（noah-engineering-eve.tsx）が、同じ部品を出す。
 * 受け取るのは GET /api/eve/earn の答えだけ。登録情報の中身は、ここへ来ない。押しても、応募・公開・登録・支払いは起きない。
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { EveEarnRun, EveEarnSheetView, EveEarnView } from '@/lib/eve-earn-api';
import type { EveEarnNeed, EveEarnOption, EveEarnSend } from '@/lib/eve-earn-plan';
import { noahCharacterOf } from '@/lib/noah-character';
import { NOAH_PROFILE_DATA_HREF } from '@/lib/noah-management-routes';
import NoahCharacterTile from './noah-character';
import { useNoahLocale } from './noah-locale';
import wish from './noah-wish.module.css';
import styles from './eve-earn-plan.module.css';

type OpenView = Extract<EveEarnView, { open: true }> & { readAt: number };
const NEED_LABELS: Record<EveEarnNeed, string> = { email: 'メール', phone: '電話番号', address: '住所', bank: '受取口座', identity: '本人確認書類' };
const SEND_LABELS: Record<EveEarnSend, string> = {
  owner: '応募は、あなたが送ります（Eve は文を作ります）。',
  consent: '同意すると、あなたの端末が送ります。同意が無ければ、あなたが送ります。',
  confirm: '応募は、あなたが 1 件ずつ確かめて、押すと送ります。',
};
/** 運転の記録が、この時間より古い時は「探しています」と言わない（運転は 15 分ごと）。 */
const RUN_FRESH_MS = 30 * 60_000;

/** active の時だけ読む。閉じている時・読めない時は view が null（出す所は、今までのまま動く）。 */
export function useEveEarn(active: boolean) {
  const [choice, setChoice] = useState<string | null>(null);
  const [view, setView] = useState<OpenView | null>(null);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void fetch(`/api/eve/earn${choice ? `?${new URLSearchParams({ pick: choice })}` : ''}`, { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]) })
      .then(async (response) => {
        const next = await response.json() as EveEarnView;
        if (!response.ok) throw Error();
        if (controller.signal.aborted) return;
        setView(next.open === true ? { ...next, readAt: Date.now() } : null);
      }).catch(() => { if (!controller.signal.aborted) setChoice(null); });
    return () => controller.abort();
  }, [active, choice]);
  const pick = useCallback((id: string) => setChoice(id), []);
  return { view: active ? view : null, pick };
}

/** Eve の様子。本当に動いている運転の記録を受け取った時だけ出す。記録が無ければ、何も出さない。 */
export function EveEarnStatus({ run, at }: { run: EveEarnRun | null | undefined; at: number }) {
  const { t } = useNoahLocale();
  if (run?.state !== 'running' || !Number.isFinite(run.updatedAt) || at - run.updatedAt > RUN_FRESH_MS) return null;
  return <output className={wish.say}>{t('Eve が探しています。')}</output>;
}

function Option({ option }: { option: EveEarnOption }) {
  const { t } = useNoahLocale();
  const skill = option.skill ? t(option.skill) : '';
  const why = option.why === 'skill' ? t('スキルの「{skill}」に合うので、選びました。', { skill })
    : option.why === 'picked' ? t('「{skill}」が得意と聞いて、選びました。', { skill })
    : t(option.kind === 'job' ? '仕事を受ける形から、1 つ選びました。' : option.kind === 'work' ? '作った物を売る形から、1 つ選びました。' : '店を出す形から、1 つ選びました。');
  return <li>
    <div className={styles.name}><strong>{t(option.what)} × {t(option.where)}</strong>{option.ready && <em>{t('登録情報はそろっています')}</em>}</div>
    <p>{why}</p>
    <dl>
      <div><dt>{t('始められる所')}</dt><dd>{option.steps.map((step) => t(step)).join(' → ')}</dd></div>
      {option.yours.length > 0 && <div><dt>{t('あなたがする所')}</dt><dd>{option.yours.map((step) => t(step.text, step.place ? { place: t(step.place) } : undefined)).join(' → ')}</dd></div>}
      {option.send && <div><dt>{t('応募の送り方')}</dt><dd>{t(SEND_LABELS[option.send])}</dd></div>}
      {option.gaps.length > 0 && <div><dt>{t('まだ Eve ができない所')}</dt><dd>{option.gaps.map((gap) => t(gap)).join('・')}</dd></div>}
      {option.missing.length > 0 && <div><dt>{t('足りない登録')}</dt><dd>{option.missing.map((need) => t(NEED_LABELS[need])).join('・')}</dd></div>}
    </dl>
  </li>;
}

function EveEarnSheetPreview() {
  const { t } = useNoahLocale();
  const [result, setResult] = useState<EveEarnSheetView | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'closed' | 'error'>('idle');

  async function readSheet() {
    setStatus('loading');
    try {
      const response = await fetch('/api/eve/earn?action=sheet', { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw Error();
      const next = await response.json() as EveEarnSheetView | { open: false };
      setResult(next.open ? next : null);
      setStatus(next.open ? 'idle' : 'closed');
    } catch {
      setStatus('error');
    }
  }

  const sheet = result?.sheet;
  return <section className={styles.sheet} aria-label={t('任せる事の紙')}>
    <button type="button" className={wish.open} disabled={status === 'loading'} onClick={() => {
      if (sheet) setResult(null);
      else void readSheet();
    }}>{t(sheet ? '紙を閉じる' : '任せる事の紙を読む')}</button>
    {status === 'loading' && <p role="status">{t('紙を読んでいます。')}</p>}
    {status === 'closed' && <p role="status">{t('まだ開いていません。')}</p>}
    {status === 'error' && <p role="status">{t('紙を読めませんでした。')}</p>}
    {sheet && <div data-eve-earn-sheet>
      <h3>{t('任せる事の紙')}</h3>
      <p>{t('下書きです。ここから仕事の運転は始まりません。')}</p>
      <dl>
        <dt>{t('する事')}</dt><dd>{t(sheet.work)}<ul>{sheet.tasks.map(task => <li key={task}>{t(task)}</li>)}</ul></dd>
        <dt>{t('1 日の応募の上限')}</dt><dd>{t('{count} 件', { count: String(sheet.dailyLimit) })}</dd>
        <dt>{t('期限')}</dt><dd>{t('{days} 日', { days: String(sheet.days) })}</dd>
        <dt>{t('登録情報の段')}</dt><dd>{t('連絡先')}<ul>{sheet.registration.map(({ field, present }) =>
          <li key={field}>{t(NEED_LABELS[field])}　{t(present === null ? '未確認' : present ? 'あり' : 'なし')}</li>)}</ul></dd>
        <dt>{t(sheet.venue.label)}</dt><dd>{t(sheet.venue.send === 'confirm' ? SEND_LABELS.confirm : SEND_LABELS.owner)}
          {!sheet.venue.readReady && <p>{t('公式接続口で募集を読む機能は準備中です。')}</p>}</dd>
        <dt>{t('止め方')}</dt><dd>{t(sheet.stop)}</dd>
      </dl>
    </div>}
  </section>;
}

export default function EveEarnPlanCard({ view, onPick }: { view: OpenView; onPick: (id: string) => void }) {
  const { t } = useNoahLocale();
  const { plan } = view;
  return <article className={`${wish.answer} ${styles.earn}`} aria-label={t('あなたにできる事')} data-eve-earn={plan.state}>
    <header>
      <NoahCharacterTile character={noahCharacterOf('eve')} motion="sway" size="mini" />
      <div><strong>Eve</strong><small>{t(plan.state === 'ready' ? 'あなたの登録情報でできる事' : '今、始められる事')}</small></div>
    </header>
    <EveEarnStatus run={view.run} at={view.readAt} />
    {view.sheetAvailable && <EveEarnSheetPreview />}
    {plan.state === 'stopped' && <>
      <p className={wish.text}>{t('登録情報の再利用が止まっています。使ってよい時は、登録情報の画面で同意してください。')}</p>
      <Link className={wish.open} href={NOAH_PROFILE_DATA_HREF}><span>{t('登録情報の画面を開く')}</span><ArrowRight size={18} aria-hidden="true" /></Link>
    </>}
    <ul className={styles.options}>{plan.options.map((option) => <Option key={option.id} option={option} />)}</ul>
    {plan.ask.length > 0 && <fieldset className={styles.ask}>
      <legend className={wish.question}>{t('得意な事は、どれに近いですか？')}</legend>
      <p className={wish.say}>{t('答えなくても、かまいません。')}</p>
      <div>{plan.ask.map((item) => <button key={item.id} type="button" onClick={() => onPick(item.id)}>{t(item.label)}</button>)}</div>
    </fieldset>}
    {(plan.gains.length > 0 || plan.needSkill) && <ul className={styles.gains} aria-label={t('登録を足すと、できる事')}>
      {plan.gains.map((gain) => <li key={gain.add.join()}><Link href={NOAH_PROFILE_DATA_HREF}>
        <span>{t(gain.markets.length > 0 ? '{names}を足すと、応募できる売り場が {markets} つ、稼ぎ方が {ways} つ増えます。' : '{names}を足すと、稼ぎ方が {ways} つ増えます。',
          { names: gain.add.map((need) => t(NEED_LABELS[need])).join('・'), markets: gain.markets.length, ways: gain.ways })}</span><ArrowRight size={18} aria-hidden="true" />
      </Link>
      {(['consent', 'confirm', 'owner'] as const).map((send) => ({ send, places: gain.markets.filter((market) => market.send === send) })).filter((group) => group.places.length > 0)
        .map(({ send, places }) => <p key={send}><strong>{places.map((market) => t(market.place)).join('・')}</strong> — {t(SEND_LABELS[send])}</p>)}</li>)}
      {plan.needSkill && <li><Link href={NOAH_PROFILE_DATA_HREF}><span>{t('得意な事をスキルに書くと、合う仕事も選べます。')}</span><ArrowRight size={18} aria-hidden="true" /></Link></li>}
    </ul>}
    <p className={styles.promise}>{t('応募・公開・登録・支払いは、あなたが許すまで、しません。')}</p>
  </article>;
}

/** Eve の相談の中に出す形。閉じている時は、何も出さない。 */
export function EveEarnInChat() {
  const { view, pick } = useEveEarn(true);
  return view ? <EveEarnPlanCard view={view} onPick={pick} /> : null;
}
