'use client';
/**
 * 試験に通っていない Agent の頁に出す「もう一度試す」（W-eve-search-to-build-12）。押す所は 1 つ。
 *
 * 設定 EVE_MAKE_ONE_TAP が閉じている時は、何も描かない（通信もしない）。開いている時も、押すまで通信しない。
 * 試すのは、設計案の入力例（無い時は、試運転の見本と同じ文）。合否を決めて印を替えるのは、サーバーの Jev（lib/eve-trial-retry.ts）。
 * 通った時は、親に知らせて、頁を読み直してもらう（印は、サーバーから読んだ物だけを見せる）。
 */
import { useEffect, useRef, useState } from 'react';
import { eveMakeRunDevice, eveMakeRunForget } from '@/lib/eve-make-run';
import { eveOneTapCloudReason, eveOneTapNeedText, eveOneTapTrialInput } from '@/lib/eve-one-tap';
import { eveRetrialRun, type EveRetrialOutcome } from '@/lib/eve-trial-retry-run';
import { useEveOneTap } from './eve-one-tap';
import { useNoahLocale } from './noah-locale';

type Agent = { id: string; name: string; summary: string; input: string; typeTrialOpen?: true; typeExamplePassed?: true };

export default function EveTrialRetry({ agent, ownerScope, className, onPassed }: { agent: Agent; ownerScope: string; className?: string; onPassed: () => void }) {
  const { t } = useNoahLocale();
  const { open } = useEveOneTap();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<EveRetrialOutcome | null>(null);
  const [error, setError] = useState('');
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  if (!open && !agent.typeTrialOpen) return null;
  async function retry() {
    // 2 回押しても、この画面から始めるのは 1 つ。ほかの画面と重なった時は、サーバーが同じ番号を返す。
    if (running.current) return;
    const stop = running.current = new AbortController();
    setBusy(true); setError(''); setOutcome(null);
    try {
      const result = await eveRetrialRun({ owner: ownerScope, agentId: agent.id, prompt: eveOneTapTrialInput(agent), signal: stop.signal });
      if (stop.signal.aborted) return;
      setOutcome(result);
      if (result.state === 'passed') { eveMakeRunForget(eveMakeRunDevice(), agent.id); onPassed(); }
    } catch (reason) {
      if (stop.signal.aborted) return;
      setError(reason instanceof Error && reason.name !== 'TimeoutError' ? eveOneTapCloudReason(reason.message) : '試した結果を確かめられませんでした。もう一度試してください。');
    } finally {
      if (running.current === stop) running.current = null;
      if (!stop.signal.aborted) setBusy(false);
    }
  }
  const state = outcome?.state;
  return <div data-eve-trial-retry={busy ? 'busy' : state ?? 'idle'} aria-live="polite">
    {busy && <output>{t('試しています。このまま待つだけです。')}</output>}
    {state === 'passed' && <p>{t('試験に通りました。')}</p>}
    {state === 'running' && <p>{t('まだ試しています。少し待ってから、もう一度押してください。')}</p>}
    {state === 'failed' && <div role="alert">
      <p>{t('試した結果が、合格条件に届きませんでした。')}</p>
      {!!outcome?.missing?.length && <ul>{outcome.missing.map((need, index) => <li key={index}>{t(...eveOneTapNeedText(need))}</li>)}</ul>}
      {outcome?.missing?.some(need => need.kind === 'refused') && <p>{t('短い断りの文は、今は機械で見分けられないので、通りません。')}</p>}
    </div>}
    {state === 'stopped' && <p role="alert">{t(eveOneTapCloudReason(outcome?.error))}</p>}
    {state === 'unreadable' && <p role="alert">{t('合格条件を、機械で確かめられませんでした。')} {t('Eve で改良版を作ると、合格条件を直せます。')}</p>}
    {error && <p role="alert">{t(error)}</p>}
    {state !== 'passed' && state !== 'unreadable' && <button type="button" className={className} disabled={busy} onClick={() => void retry()}>{t(agent.typeExamplePassed ? '試運転する' : 'もう一度試す')}</button>}
  </div>;
}
