'use client';

import { NOAH_PROFILE_APPEARANCE_CHANGED } from '@/lib/noah-profile-contract';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { noahCharacter, type NoahCompanion } from '@/lib/noah-companion';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import { useNoahBrowserReady } from './noah-browser-ready';
import { NOAH_COMPANION_SLOT } from '@/lib/noah-worn-character';
import NoahCompanionPortrait from './noah-companion-portrait';
import styles from './noah-companion-tutorial.module.css';

const endpoint = '/api/noah/profile/companion';
type OwnerDraw = { ownerScope: string; available: boolean; companion: NoahCompanion | null };

export default function NoahCompanionTutorial() {
  const { t } = useNoahLocale();
  const [owner, setOwner] = useState<OwnerDraw | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const current = useRef({ generation: 0, locked: false });
  const title = useRef<HTMLHeadingElement>(null);
  // 相棒（本人の物）は、保存先ができてから読む。登録なしで読むと 401 になり「読み込めませんでした」を出してしまう（docs/noah/spec-251-first-result.md の 2.3）。
  const browserReady = useNoahBrowserReady();

  useEffect(() => {
    if (!browserReady) return;
    const state = current.current;
    const controller = new AbortController();
    async function read() {
      const epoch = ++state.generation;
      setOwner(null);
      setError(false);
      setBusy(false);
      state.locked = false;
      if (document.hidden) return;
      try {
        const response = await fetch(endpoint, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw Error('read');
        const data: OwnerDraw = await response.json();
        if (state.generation === epoch && !controller.signal.aborted) {
          setOwner(data);
          setRevealed(false);
        }
      } catch {
        if (state.generation === epoch && !controller.signal.aborted) setError(true);
      }
    }
    void read();
    document.addEventListener('visibilitychange', read);
    return () => {
      state.generation++;
      controller.abort();
      document.removeEventListener('visibilitychange', read);
    };
  }, [attempt, browserReady]);

  useEffect(() => { if (revealed) title.current?.focus(); }, [revealed]);

  async function draw() {
    const state = current.current;
    if (!owner?.available || owner.companion || state.locked) return;
    const epoch = state.generation;
    state.locked = true;
    setBusy(true);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: owner.ownerScope },
        body: '{}',
        cache: 'no-store',
      });
      if (!response.ok) throw Error('draw');
      const result: OwnerDraw = await response.json();
      if (!result.companion || result.ownerScope !== owner.ownerScope) throw Error('owner');
      if (state.generation === epoch) {
        setOwner(result);
        window.dispatchEvent(new Event(NOAH_PROFILE_APPEARANCE_CHANGED));
        setRevealed(true);
      }
    } catch {
      if (state.generation === epoch) { setOwner(null); setError(true); }
    } finally {
      if (state.generation === epoch) { state.locked = false; setBusy(false); }
    }
  }

  if (error) return <div className={styles.retry}><span>{t('相棒を読み込めませんでした。')}</span><button onClick={() => setAttempt(n => n + 1)}>{t('再読み込み')}</button></div>;
  if (!owner?.available) return null;

  const companion = owner.companion;
  if (companion && !revealed) return <aside className={styles.returning}>
    <Link href="/aries?from=companion" aria-label={t('相棒の{name}に会う', { name: t(noahCharacter(companion.characterId).name) })}>
      <NoahCompanionPortrait characterId={companion.characterId} slot={NOAH_COMPANION_SLOT} size={48}/>
      <span className={styles.welcome}>
        <strong>{t(noahCharacter(companion.characterId).welcome)}</strong>
        <span>{t('相棒の{name}に会う', { name: t(noahCharacter(companion.characterId).name) })}</span>
      </span>
      <ArrowRight size={16} aria-hidden="true"/>
    </Link>
  </aside>;

  return <section className={styles.tutorial} data-intro={!companion || undefined} aria-labelledby="noah-companion-title">
    <div className={styles.stage} aria-hidden="true">
      {companion ? <NoahCompanionPortrait characterId={companion.characterId} slot={NOAH_COMPANION_SLOT} size={100} mood="celebrate"/> : <span className={styles.capsule}/>}
    </div>
    {companion ? <div className={styles.copy}>
      <h2 id="noah-companion-title" ref={title} tabIndex={-1}>{t('あなたの相棒、{name}', { name: t(noahCharacter(companion.characterId).name) })}</h2>
      <p>{t(noahCharacter(companion.characterId).greeting)}</p>
      <p>{t('名前などを一度預けておくと、次の登録で必要な欄だけ入力できるよ。')}</p>
      <div className={styles.actions}>
        <Link className={styles.primary} href="/aries?from=companion">{t('相棒に覚えてもらう')} <ArrowRight size={16} aria-hidden="true"/></Link>
        <button type="button" className={styles.later} onClick={() => setRevealed(false)}>{t('あとで')}</button>
      </div>
    </div> : <div className={styles.copy}>
      <h2 id="noah-companion-title">{t('ガチャで、あなたの相棒に出会おう。')}</h2>
      <p>{t('最初に引いたキャラクターが、あなたの登録を手伝うAgentになります。')}</p>
      <button type="button" className={styles.primary} onClick={draw} disabled={busy}>{t(busy ? 'カプセルを開けています…' : 'ガチャを引く')}</button>
    </div>}
  </section>;
}
