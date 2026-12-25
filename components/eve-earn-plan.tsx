'use client';
/**
 * 「稼ぎたい」の一言への答え（W-eve-earn-phrase-2・4）。願いの答えの所（noah-wish-home.tsx）と、Eve の相談（noah-engineering-eve.tsx）が、同じ部品を出す。
 * 受け取るのは GET /api/eve/earn の答えだけ。登録情報の中身は、ここへ来ない。押しても、応募・公開・登録・支払いは起きない。
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { EveEarnRun, EveEarnView } from '@/lib/eve-earn-api';
import type { EveEarnNeed, EveEarnOption } from '@/lib/eve-earn-plan';
import { noahCharacterOf } from '@/lib/noah-character';
import { NOAH_PROFILE_DATA_HREF } from '@/lib/noah-management-routes';
import NoahCharacterTile from './noah-character';
import { useNoahLocale } from './noah-locale';
import wish from './noah-wish.module.css';
import styles from './eve-earn-plan.module.css';

type OpenView = Extract<EveEarnView, { open: true }> & { readAt: number };
const NEED_LABELS: Record<EveEarnNeed, string> = { email: 'メール', phone: '電話番号', address: '住所', bank: '受取口座', identity: '本人確認書類' };
/** 運転の記録が、この時間より古い時は「探しています」と言わない（運転は 15 分ごと）。 */
const RUN_FRESH_MS = 30 * 60_000;

/** active の時だけ読む。閉じている時・読めない時は view が null（出す所は、今までのまま動く）。 */
export function useEveEarn(active: boolean) {
  const [choice, setChoice] = useState<string | null>(null);
  const [view, setView] = useState<OpenView | null>(null);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void fetch(`/api/eve/earn${choice ? `?${new URLSearchParams({ pick: choice })}` : ''}`, { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]) })
      .then(async (response) => {
        const next = await response.json() as EveEarnView;
        if (!response.ok) throw Error();
        if (controller.signal.aborted) return;
        setView(next.open === true ? { ...next, readAt: Date.now() } : null);
        setSettled(true);
      }).catch(() => { if (!controller.signal.aborted) { setSettled(true); setChoice(null); } });
    return () => controller.abort();
  }, [active, choice]);
  const pick = useCallback((id: string) => setChoice(id), []);
  return { view: active ? view : null, settled: !active || settled, pick };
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
    : option.why === 'ready' ? t('要る登録情報が、そろっています。') : t('登録を待たずに、始められる所があります。');
  return <li>
    <div className={styles.name}><strong>{t(option.what)} × {t(option.where)}</strong><em data-now={option.now ? '' : undefined}>{t(option.now ? '今できる' : '途中まで始められる')}</em></div>
    <p>{why}</p>
    <dl>
      <div><dt>{t('始められる所')}</dt><dd>{option.steps.map((step) => t(step)).join(' → ')}</dd></div>
      {option.taps.length > 0 && <div><dt>{t('あなたが押す所')}</dt><dd>{option.taps.map((tap) => t(tap)).join('・')}</dd></div>}
      {option.missing.length > 0 && <div><dt>{t('足りない登録')}</dt><dd>{option.missing.map((need) => t(NEED_LABELS[need])).join('・')}</dd></div>}
    </dl>
  </li>;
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
    {plan.state === 'stopped' && <>
      <p className={wish.text}>{t('登録情報の再利用が止まっています。使ってよい時は、登録情報の画面で同意してください。')}</p>
      <Link className={wish.open} href={NOAH_PROFILE_DATA_HREF}><span>{t('登録情報の画面を開く')}</span><ArrowRight size={18} aria-hidden="true" /></Link>
    </>}
    {plan.ask.length > 0 && <fieldset className={styles.ask}>
      <legend className={wish.question}>{t('得意な事は、どれに近いですか？')}</legend>
      <div>{plan.ask.map((item) => <button key={item.id} type="button" onClick={() => onPick(item.id)}>{t(item.label)}</button>)}</div>
    </fieldset>}
    <ul className={styles.options}>{plan.options.map((option) => <Option key={option.id} option={option} />)}</ul>
    {(plan.gains.length > 0 || plan.needSkill) && <ul className={styles.gains} aria-label={t('登録を足すと、できる事')}>
      {plan.gains.map((gain) => <li key={gain.add.join()}><Link href={NOAH_PROFILE_DATA_HREF}>
        <span>{t('{names}を足すと、今できる売り場が、あと {count} つ増えます。', { names: gain.add.map((need) => t(NEED_LABELS[need])).join('・'), count: gain.more })}</span><ArrowRight size={18} aria-hidden="true" />
      </Link></li>)}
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
