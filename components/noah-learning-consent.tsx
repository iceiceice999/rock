'use client';
/**
 * 成果データの画面の節「専門家の学習に使ってよい」（task 248。設計: docs/noah/model-shelf-design-20261211.md の 3 章）。
 *
 * - 注意の文・工程・期間・ラベルは、API（/api/noah/learning）の返事をそのまま見せる（lib を直接読まない）。
 * - 設定 EVE_LEARNING_GATE が閉の時、API は 404 を返す。その時、この節は何も出さない。
 * - 成果データの提供（品質確認と不具合調査）とは別の同意。部品と見た目は、成果データの画面の物をそのまま使う。
 * - アカウントが変わった・読み直しに失敗した時は、前の人の同意と記録を画面に残さない（成果データの画面と同じ守り方）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNoahLocale } from './noah-locale';
import { readOwnerScope, OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import type { EveLearningResponse } from '@/lib/eve-learning-contract';
import styles from './noah-result-data.module.css';

const API = '/api/noah/learning';
// 押す所は 44 px 以上（本番の確かめ: AGENTS.md §8）。値は言語の選択（components/noah-locale.tsx）と同じ。
const row = { display: 'flex', alignItems: 'center', minHeight: 44 } as const;
const tap = { minHeight: 44 } as const;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export default function NoahLearningConsent() {
  const { t } = useNoahLocale();
  const [data, setData] = useState<EveLearningResponse | null>(null), [absent, setAbsent] = useState(false);
  const [steps, setSteps] = useState<string[]>([]), [days, setDays] = useState<number | null>(null);
  const [thirdParty, setThirdParty] = useState(false), [agree, setAgree] = useState(false);
  const [pending, setPending] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const session = useRef({ epoch: 0, scope: null as string | null, mounted: false, busy: false });
  const operation = useRef<{ key: string; id: string } | null>(null);
  const resetChoice = useCallback(() => { setSteps([]); setDays(null); setThirdParty(false); setAgree(false); }, []);
  const erase = useCallback(() => {
    session.current.epoch++; session.current.scope = null; session.current.busy = false; operation.current = null;
    setData(null); resetChoice(); setPending(false); setNotice('');
  }, [resetChoice]);
  const request = useCallback(async (body?: unknown): Promise<EveLearningResponse | null> => {
    const { epoch, scope } = session.current;
    const response = await fetch(API, { cache: 'no-store', method: body ? 'POST' : 'GET', headers: { ...(scope ? { [OWNER_SCOPE_HEADER]: scope } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!session.current.mounted || epoch !== session.current.epoch) throw Error('STALE');
    // 設定が閉: 節そのものが無い。
    if (response.status === 404 && !body) return null;
    const value = await response.json() as EveLearningResponse;
    if (!response.ok || !readOwnerScope(value.ownerScope) || (scope && value.ownerScope !== scope)) throw Error(value.error ?? 'アカウントを確認できません。読み直してください。');
    session.current.scope = value.ownerScope;
    return value;
  }, []);
  const load = useCallback(async () => {
    const value = await request();
    if (!value) { setAbsent(true); setData(null); return; }
    setAbsent(false); setData(value);
  }, [request]);
  async function perform(action: () => Promise<void>) {
    if (!session.current.mounted || session.current.busy) return;
    const epoch = session.current.epoch;
    session.current.busy = true; setPending(true); setError(''); setNotice('');
    try { await action(); }
    catch (e) {
      if (session.current.mounted && epoch === session.current.epoch && !(e instanceof Error && e.message === 'STALE')) {
        // 失敗した時は、前の人の同意と記録を画面に残さない。操作の番号は、同じ内容の再送のために残す。
        const kept = operation.current;
        erase(); operation.current = kept;
        setError(e instanceof Error ? e.message : '同意を確認できません。接続を確認してください。');
      }
    } finally {
      if (session.current.mounted && epoch === session.current.epoch) { session.current.busy = false; setPending(false); }
    }
  }
  useEffect(() => {
    const state = session.current;
    state.mounted = true;
    const refresh = () => {
      if (document.hidden) return;
      erase(); setError('');
      const epoch = session.current.epoch;
      session.current.busy = true; setPending(true);
      void load().catch((e: unknown) => {
        if (session.current.mounted && epoch === session.current.epoch && !(e instanceof Error && e.message === 'STALE')) { erase(); setError('同意を確認できません。読み直してください。'); }
      }).finally(() => { if (session.current.mounted && epoch === session.current.epoch) { session.current.busy = false; setPending(false); } });
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => { document.removeEventListener('visibilitychange', refresh); state.mounted = false; state.epoch++; };
  }, [erase, load]);

  if (absent) return null;
  const ready = !!data?.ready;
  const canAgree = ready && steps.length > 0 && days !== null && thirdParty;
  const stepLabel = (ref: string) => data?.steps.find(step => step.ref === ref)?.name ?? ref;
  async function consent() {
    if (!data || !canAgree || !agree || days === null) return;
    const input = { action: 'consent', noticeVersion: data.notice.version, stepRefs: data.steps.map(step => step.ref).filter(ref => steps.includes(ref)), days, thirdPartyFree: true };
    const key = `${session.current.scope}:${JSON.stringify(input)}`;
    if (operation.current?.key !== key) operation.current = { key, id: crypto.randomUUID() };
    await request({ ...input, id: operation.current.id });
    operation.current = null;
    await load(); resetChoice();
    setNotice('同意を保存しました。');
  }
  async function revoke(id: string) {
    await request({ action: 'revoke', id });
    await load();
    setNotice('同意を取り消しました。このあとに作る学習の束には、あなたの記録は入りません。');
  }
  return <section data-eye-lock="consent" className={styles.detail} aria-labelledby="eve-learning-title">
    <h2 id="eve-learning-title">{t('専門家の学習に使ってよい')}</h2>
    {error && <p role="alert">{t(error)}</p>}
    {!data && !pending && <p><button style={tap} onClick={() => { void perform(load); }}>{t('読み直す')}</button></p>}
    {data && <>
      <ul>{data.notice.lines.map(line => <li key={line}>{t(line)}</li>)}</ul>
      {!ready ? <p>{t('準備中です。まだ同意を保存できません。')}</p> : <>
        <fieldset disabled={pending}><legend>{t('対象の工程')}</legend>
          {data.steps.map(step => <label key={step.ref} style={row}><input type="checkbox" checked={steps.includes(step.ref)} onChange={event => { const checked = event.target.checked; setSteps(previous => checked ? [...previous, step.ref] : previous.filter(ref => ref !== step.ref)); setAgree(false); }} />{t(step.label)}</label>)}
        </fieldset>
        <fieldset disabled={pending}><legend>{t('期間（同意した時から）')}</legend>
          {data.periods.map(period => <label key={period.days} style={row}><input type="radio" name="eve-learning-period" checked={days === period.days} onChange={() => { setDays(period.days); setAgree(false); }} />{t(period.label)}</label>)}
        </fieldset>
        <fieldset disabled={pending}><legend>{t('確かめる事')}</legend>
          <label style={row}><input type="checkbox" checked={thirdParty} onChange={event => { setThirdParty(event.target.checked); setAgree(false); }} />{t(data.notice.thirdPartyLabel)}</label>
          <label style={row}><input type="checkbox" checked={agree} disabled={!canAgree} onChange={event => setAgree(event.target.checked)} />{t(data.notice.agreeLabel)}</label>
        </fieldset>
        <p><button style={tap} disabled={pending || !canAgree || !agree} onClick={() => { void perform(consent); }}>{t('専門家の学習に使う事に同意する')}</button></p>
        <h3>{t('自分の同意')}</h3>
        {data.consents.length === 0 ? <p>{t('まだ同意はありません。')}</p> : <ul className={styles.list}>{data.consents.map(item => <li key={item.id}>
          <span>{item.stepRefs.map(ref => t(stepLabel(ref))).join('・')} · {day(item.startsAt)} 〜 {day(item.endsAt)} · {t(item.state === 'active' ? '有効' : item.state === 'revoked' ? '取り消し済み' : '期間の外')}</span>
          {item.state === 'active' && <button style={tap} disabled={pending} onClick={() => { void perform(() => revoke(item.id)); }}>{t('この同意を取り消す')}</button>}
        </li>)}</ul>}
        <h3>{t('自分の記録の結果')}</h3>
        {data.records.length === 0 ? <p>{t('判定した記録はまだありません。今の仕事の記録には、判定に要る欄（手直しの回数や、氏名・連絡先などを消す検査の結果など）がまだ無いため、今は学習に入る記録はありません。')}</p>
          : <ul className={styles.list}>{data.records.map(item => <li key={`${item.workId}:${item.stepRef}:${item.gateVersion}`}>
            {item.workId.slice(0, 8)} · {t(stepLabel(item.stepRef))} · {item.eligible ? t('学習に入ります') : `${t('学習に入りません')}: ${item.reasons.map(reason => t(reason.label)).join('・')}`}
          </li>)}</ul>}
      </>}
    </>}
    {pending && <output>{t('確認しています…')}</output>}
    {notice && <output>{t(notice)}</output>}
  </section>;
}
