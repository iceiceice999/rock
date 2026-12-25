'use client';
import { useEffect, useState } from 'react';
import { Check, Minus } from 'lucide-react';
import { EVE_MAKE_LONG_MS, EVE_MAKE_LONG_NOTE } from '@/lib/eve-make-run';
import { EVE_ONE_TAP_STEPS, eveOneTapMarks, eveOneTapNeedText, type EveOneTapView } from '@/lib/eve-one-tap';
import { useNoahLocale } from './noah-locale';
import { NoahNeuronSlap, NoahNeuronsOutText, type NoahNeuronRefusal } from './noah-neurons-out';
import styles from './noah-engineering-eve.module.css';

const NEXT = { send: '続きから作る', build: '続きから作る', trial: 'もう一度試す', remake: '直して作り直す' };

/**
 * 作っている間の進み方の印（W-eve-search-to-build-2・10）。Eve の画面の印は、この 1 組だけ。名前は「聞く・確かめ方・部品・作って試す」。
 * 印は、本当に終わった工程だけに付ける。押せる物は、止まった時の 1 つだけ。
 */
export default function EveOneTapProgress({ view, since = 0, refusal, disabled, onNext }: { view: EveOneTapView; since?: number; refusal: NoahNeuronRefusal | null; disabled: boolean; onNext: () => void }) {
  const { t } = useNoahLocale();
  const { done, state, next } = view;
  const lit = eveOneTapMarks(done);
  // 押してから 10 分（候補）を超えても作っている時は、閉じてよい事と、知らせで戻れる事を出す（W-eve-search-to-build-9）。since は、押した時刻。
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (!since || state !== 'running') return;
    const timer = setTimeout(() => setLong(true), Math.max(0, since + EVE_MAKE_LONG_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [since, state]);
  return <section className={styles.oneTap} data-eve-one-tap={state} aria-label={t('Agent を作る進み具合')} aria-live="polite">
    <ol>{EVE_ONE_TAP_STEPS.map((step, index) => <li key={step} data-done={index < lit} aria-current={index === lit ? 'step' : undefined}>
      {index < lit ? <Check size={17} aria-hidden="true" /> : <Minus size={17} aria-hidden="true" />}
      <span>{t(step)}<span className={styles.srOnly}> · {t(index < lit ? '済み' : 'まだ')}</span></span>
    </li>)}</ol>
    {state === 'running' && <p>{t(done >= 4 ? '試験に通りました。できた Agent を開いています。'
      : view.remakes ? '合格条件に届かなかったので、設計を直して作り直しています。' : 'このまま待つだけです。ほかに押す物はありません。')}</p>}
    {state === 'running' && long && done < 4 && <p data-eve-one-tap-long="">{t(EVE_MAKE_LONG_NOTE)}</p>}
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
