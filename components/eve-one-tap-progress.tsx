'use client';
import { useEffect, useState } from 'react';
import { Check, Minus } from 'lucide-react';
import { EVE_MAKE_LONG_MS, eveMakeLongNote, eveMakePushOn } from '@/lib/eve-make-run';
import { EVE_ONE_TAP_STEPS, eveOneTapMarks, eveOneTapNeedText, type EveOneTapView } from '@/lib/eve-one-tap';
import { useNoahLocale } from './noah-locale';
import { NoahNeuronSlap, NoahNeuronsOutText, type NoahNeuronRefusal } from './noah-neurons-out';
import styles from './noah-engineering-eve.module.css';

const NEXT = { send: '続きから作る', build: '続きから作る', trial: 'もう一度試す', remake: '直して作り直す' };

/** 本人が知らせを開いているかを、文を出す時に読む（今ある口）。読めない時は false（「知らせます」と言わない）。 */
async function readPush(owner: string, signal: AbortSignal) {
  try {
    const response = await fetch('/api/noah/push', { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) });
    return response.ok && eveMakePushOn(await response.json(), owner);
  } catch { return false; }
}

/**
 * 作っている間の進み方の印（W-eve-search-to-build-2・10）。Eve の画面の印は、この 1 組だけ。名前は「聞く・確かめ方・部品・作って試す」。
 * 印は、本当に終わった工程だけに付ける。押せる物は、止まった時の 1 つだけ。
 * advice は、設計案に「先に試す」が出ているか（出ている時は「ほかに押す物はありません」と言わない）。
 */
export default function EveOneTapProgress({ view, since = 0, kept, owner, advice = false, refusal, disabled, onNext }: { view: EveOneTapView; since?: number; kept?: boolean; owner?: string; advice?: boolean; refusal: NoahNeuronRefusal | null; disabled: boolean; onNext: () => void }) {
  const { t } = useNoahLocale();
  const { done, state, next } = view;
  const lit = eveOneTapMarks(done);
  // 作っている時間が 10 分（候補）を超えたら、閉じてよいかどうかを、本当の事だけで出す（W-eve-search-to-build-9）。
  // kept は、端末の控えがこの番の物か。違う時は、「次に開くと続きから」と言わない。
  // since は、押した時刻に、本人を待った時間（Eve の質問に答えるまで など）を足した物。待った後は since が変わり、数え直しになる。
  const [longFor, setLongFor] = useState(0), [push, setPush] = useState<string | null>(null);
  const long = !!since && longFor === since && state === 'running' && done < 4;
  useEffect(() => {
    if (!since || state !== 'running') return;
    const timer = setTimeout(() => setLongFor(since), Math.max(0, since + EVE_MAKE_LONG_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [since, state]);
  const asks = long && done === 3 && !!view.cloud;
  useEffect(() => {
    if (!asks || !owner) return;
    const controller = new AbortController();
    void readPush(owner, controller.signal).then(on => { if (!controller.signal.aborted) setPush(on ? owner : null); });
    return () => controller.abort();
  }, [asks, owner]);
  return <section className={styles.oneTap} data-eve-one-tap={state} aria-label={t('Agent を作る進み具合')} aria-live="polite">
    <ol>{EVE_ONE_TAP_STEPS.map((step, index) => <li key={step} data-done={index < lit} aria-current={index === lit ? 'step' : undefined}>
      {index < lit ? <Check size={17} aria-hidden="true" /> : <Minus size={17} aria-hidden="true" />}
      <span>{t(step)}<span className={styles.srOnly}> · {t(index < lit ? '済み' : 'まだ')}</span></span>
    </li>)}</ol>
    {state === 'running' && <p>{t(done >= 4 ? '試験に通りました。できた Agent を開いています。'
      : view.remakes ? '合格条件に届かなかったので、設計を直して作り直しています。'
      : advice ? 'このまま待てば、作り終わります。上の「先に試す」は、押さなくてもかまいません。' : 'このまま待つだけです。ほかに押す物はありません。')}</p>}
    {long && <p data-eve-one-tap-long="">{t(eveMakeLongNote(view, !!owner && push === owner, kept))}</p>}
    {state === 'other' && <p>{t('ほかの画面で作っています。この画面では、押す物はありません。')}</p>}
    {state === 'ended' && <p>{t('ほかの画面で、この番は終わりました。自分用 Agent の一覧で確かめられます。')}</p>}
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
