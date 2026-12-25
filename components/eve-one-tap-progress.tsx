'use client';
import { Check, Minus } from 'lucide-react';
import { EVE_ONE_TAP_STEPS, eveOneTapNeedText, type EveOneTapView } from '@/lib/eve-one-tap';
import { useNoahLocale } from './noah-locale';
import { NoahNeuronSlap, NoahNeuronsOutText, type NoahNeuronRefusal } from './noah-neurons-out';
import styles from './noah-engineering-eve.module.css';

const NEXT = { send: '続きから作る', build: '続きから作る', trial: 'もう一度試す', remake: '直して作り直す' };

/** 作っている間の 4 段（W-eve-search-to-build-2）。印は、本当に終わった段だけに付ける。押せる物は、止まった時の 1 つだけ。advice は、設計案に「先に試す」が出ているか（出ている時は「ほかに押す物はありません」と言わない）。 */
export default function EveOneTapProgress({ view, advice = false, refusal, disabled, onNext }: { view: EveOneTapView; advice?: boolean; refusal: NoahNeuronRefusal | null; disabled: boolean; onNext: () => void }) {
  const { t } = useNoahLocale();
  const { done, state, next } = view;
  return <section className={styles.oneTap} data-eve-one-tap={state} aria-label={t('Agent を作る進み具合')} aria-live="polite">
    <ol>{EVE_ONE_TAP_STEPS.map((step, index) => <li key={step} data-done={index < done} aria-current={index === done ? 'step' : undefined}>
      {index < done ? <Check size={17} aria-hidden="true" /> : <Minus size={17} aria-hidden="true" />}
      <span>{t(step)}<span className={styles.srOnly}> · {t(index < done ? '済み' : 'まだ')}</span></span>
    </li>)}</ol>
    {state === 'running' && <p>{t(done === EVE_ONE_TAP_STEPS.length ? '試験に通りました。できた Agent を開いています。'
      : view.remakes ? '合格条件に届かなかったので、設計を直して作り直しています。'
      : advice ? 'このまま待てば、作り終わります。上の「先に試す」は、押さなくてもかまいません。' : 'このまま待つだけです。ほかに押す物はありません。')}</p>}
    {state === 'ask' && <p>{t('Eve の質問に答えて送ると、続きから自動で作ります。')}</p>}
    {state === 'confirm' && <p>{t('毎回の確認を選んでいるので、送る前に止めました。下で確かめてください。')}</p>}
    {(state === 'stopped' || state === 'full') && <div role="alert">
      <strong>{t('まだ使えません')}</strong>
      <NoahNeuronsOutText refusal={refusal} place="tap" />
      {view.note && refusal?.place !== 'tap' && <p>{t(view.note)}</p>}
      {!!view.missing?.length && <ul>{view.missing.map((need, index) => <li key={index}>{t(...eveOneTapNeedText(need))}</li>)}</ul>}
      {view.missing?.some(need => need.kind === 'refused') && <p>{t('短い断りの文は、今は機械で見分けられないので、通りません。')}</p>}
      {state === 'full' && <p>{t('言葉は残してあります。枠が空いたら押してください。')}</p>}
      {next && <NoahNeuronSlap refusal={refusal} place="tap"><button type="button" className={styles.primary} disabled={disabled} onClick={onNext}>{t(NEXT[next])}</button></NoahNeuronSlap>}
    </div>}
  </section>;
}
