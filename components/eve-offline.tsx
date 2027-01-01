'use client';
import { useEffect, useRef, useState } from 'react';
import { EveInBrowser } from '@/lib/eve-in-browser';
import type { EveChatMessage, EveChatPlan } from '@/lib/eve-chat';
import { useNoahLocale } from './noah-locale';
import { EveBrowserWork } from './eve-browser-work';
import { EveExtractionPanel } from './eve-in-browser';
import styles from './eve-offline.module.css';

/** 通信が切れている時に開くエヴァ。端末に届いた頭脳だけで答える。会話は、この画面を閉じると消える。 */
export function EveOffline() {
  const { t, locale } = useNoahLocale(), [make, setMake] = useState(false), [draft, setDraft] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [working, setWorking] = useState(false);
  const [talk, setTalk] = useState<(EveChatMessage & { plan?: EveChatPlan | null })[]>([]), eve = useRef<EveInBrowser | null>(null), stop = useRef<AbortController | null>(null);
  const getEve = () => eve.current ??= new EveInBrowser();
  useEffect(() => () => { stop.current?.abort(); void eve.current?.close(); eve.current = null; }, []);
  async function send() {
    const words = draft.trim(); if (!words || working || extracting || stop.current) return;
    const next = [...talk, { role: 'user' as const, content: words }], mine = stop.current = new AbortController();
    setTalk(next); setDraft(''); setError(''); setBusy(true);
    try {
      const active = getEve();
      const result = make ? await active.design(words, mine.signal, locale) : await active.talk(next.slice(-10).map(({ role, content }) => ({ role, content })), { signal: mine.signal });
      setTalk([...next, { role: 'assistant', content: result.reply, plan: result.plan }]);
    } catch (reason) { setTalk(talk); setDraft(words); if (!mine.signal.aborted) setError(reason instanceof Error ? reason.message : '返答を受け取れませんでした。もう一度送信できます。'); }
    finally { stop.current = null; setBusy(false); }
  }
  return <main className={styles.eve}>
    <header><strong>Eve</strong><small>{t('オフライン・この端末の中だけ')}</small></header>
    <div className={styles.talk} role="log" aria-live="polite">{talk.map((item, index) => <article key={index} data-role={item.role}><p dir="auto">{item.content}</p>
      {item.plan && <ol>{item.plan.steps.map((step, at) => <li key={at} dir="auto"><strong>{step.role}</strong><p>{step.output}</p></li>)}</ol>}</article>)}
      {busy && <output>{t('Eveが考えています…')}</output>}</div>
    {error && <p role="alert">{t(error)}</p>}
    <EveExtractionPanel eve={getEve} disabled={busy || working} onBusy={setExtracting} />
    <form onSubmit={event => { event.preventDefault(); void send(); }}>
      <fieldset aria-label={t('Eve の使い方')}>
        <button type="button" disabled={busy || working || extracting} aria-pressed={!make} onClick={() => setMake(false)}>{t('ふつうに相談')}</button>
        <button type="button" disabled={busy || working || extracting} aria-pressed={make} onClick={() => setMake(true)}>{t('Agentを作る')}</button>
      </fieldset>
      <textarea rows={3} maxLength={3000} value={draft} disabled={busy || working || extracting} aria-label={t('Eveに相談する')} placeholder={t('Eveに相談する')} onChange={event => setDraft(event.target.value)} />
      {busy ? <button type="button" onClick={() => stop.current?.abort()}>{t('止める')}</button> : <button className={styles.send} disabled={working || extracting || !draft.trim()}>{t('送る')}</button>}
    </form>
    <EveBrowserWork temporary scope="offline" request={draft} edit={setDraft} eve={getEve} onBusy={setWorking}
      disabled={busy || extracting} reset={async () => { const previous = eve.current; eve.current = null; await previous?.close(); }} />
  </main>;
}
