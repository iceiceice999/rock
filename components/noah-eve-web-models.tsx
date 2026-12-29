'use client';

import { useEffect, useRef, useState } from 'react';
import { browserModels, routerAuthorization, takeWebInvite, webModelName } from '@/lib/eve-browser-session';
import { eveWebRoute, type EveWebProvider } from '@/lib/eve-web-routing';

type Session = ReturnType<typeof browserModels>;

// Registration is explicit. A normal visit never probes localhost or an outside provider.
export function useEveWebModels(owner: string | undefined) {
  const current = useRef<Session | null>(null);
  const invite = useRef<string | undefined>(undefined);
  const pending = useRef<(() => void) | undefined>(undefined);
  const [offer, setOffer] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [link, setLink] = useState<{session: Session; providers: EveWebProvider[]} | null>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const secret = takeWebInvite();
    if (secret) {
      invite.current = secret;
      void Promise.resolve().then(() => { if (invite.current === secret) setOffer(true); });
    }
  }, []);
  useEffect(() => {
    if (!owner) return;
    const session = browserModels(owner);
    current.current = session;
    return () => {
      pending.current?.();
      session.close();
      current.current = null;
    };
  }, [owner]);
  const active = link && link.session.owner === owner ? link : null;
  const stop = () => {
    pending.current?.();
    current.current?.close();
    current.current = owner ? browserModels(owner) : null;
    invite.current = undefined;
    setOffer(false); setLink(null); setWaiting(false); setNotice('');
  };
  async function pair() {
    const target = current.current;
    const secret = invite.current;
    if (!target || !secret || waiting) return;
    setWaiting(true); setNotice('');
    try {
      const found = await target.pair(secret);
      if (current.current !== target) return;
      setLink({session:target, providers:found});
      invite.current = undefined; setOffer(false);
    } catch {
      if (current.current === target) setNotice('PC に接続できません。連携用の画面とブラウザーのローカルネットワーク許可を確認してください。');
    } finally { if (current.current === target) setWaiting(false); }
  }
  async function openRouter() {
    const target = current.current;
    if (waiting || !target || window.location.origin !== 'https://avoado.si') return;
    setWaiting(true); setNotice('');
    // Reserve the new tab in the user's click. COOP isolates it when it leaves Eve.
    const popup = window.open('about:blank','_blank');
    if (!popup) { setWaiting(false); setNotice('ポップアップの許可が必要です。'); return; }
    popup.opener = null;
    try {
      const auth = await routerAuthorization();
      if (current.current !== target) { popup.close(); return; }
      const channel = new BroadcastChannel(auth.state);
      const done = () => {
        channel.close(); window.clearTimeout(timeout);
        pending.current = undefined;
      };
      const timeout = window.setTimeout(() => {
        done(); setWaiting(false); setNotice('連携の時間が切れました。');
      }, 600000);
      pending.current = done;
      channel.onmessage = async event => {
        if (event.origin !== window.location.origin || event.data?.state !== auth.state || current.current !== target) return;
        channel.postMessage('received');
        done();
        try {
          const found = await target.authorize(auth, event);
          if (current.current === target) setLink({session:target, providers:found});
        } catch {
          if (current.current === target) setNotice('OpenRouter に接続できませんでした。');
        } finally { if (current.current === target) setWaiting(false); }
      };
      popup.location.replace(auth.url);
    } catch {
      pending.current?.();
      popup.close(); setWaiting(false); setNotice('このブラウザーでは連携を開始できません。');
    }
  }
  return {
    offer, pair, waiting, notice, openRouter, stop,
    providers: active?.providers ?? [],
    select(text: string) {
      if (!active) return null;
      const selected = eveWebRoute(text, active.providers);
      if (!selected) return null;
      return { name:webModelName[selected.provider],
        ask: (valid: () => boolean) => active.session.ask(text, selected, () => current.current === active.session && valid()) };
    },
  };
}
