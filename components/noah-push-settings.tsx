'use client';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { noahPanelNoticeOn, noahPanelNoticeSubscribe, setNoahPanelNotice } from '@/lib/noah-panel-notice';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import styles from './noah-workspace-panel.module.css';
type State = { ownerScope: string; enabled: boolean; publicKey: string | null };
type PushResult = { ownerScope: string; revision: number; active: boolean; error?: string };

async function requestPush(owner: string, action: 'check' | 'subscribe' | 'unsubscribe', endpoint: string, revision?: number) {
  const response = await fetch('/api/noah/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: owner },
    body: JSON.stringify({ action, endpoint, revision }),
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json() as PushResult;
  if (!response.ok) throw Error(result.error || '通知の設定を読み直してください。');
  if (result.ownerScope !== owner) throw Error('アカウントが変わりました。読み直してください。');
  return result;
}

// Noah とサイト全体の登録が共存する端末でも、本人が現在使っている購読を両方確認する。
async function registrations() {
  const found = new Map<string, ServiceWorkerRegistration>();
  for (const scope of ['/noah', '/']) {
    const worker = await navigator.serviceWorker.getRegistration(scope);
    if (worker?.active) found.set(worker.scope, worker);
  }
  return Array.from(found.values());
}

async function activeSubscriptions(owner: string) {
  const current = [];
  for (const worker of await registrations()) {
    const sub = await worker.pushManager.getSubscription();
    if (!sub) continue;
    const result = await requestPush(owner, 'check', sub.endpoint);
    if (result.active) current.push({ sub, revision: result.revision });
  }
  return current;
}

export default function NoahPushSettings() {
  const [data, setData] = useState<State | null>(null),
    [active, setActive] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const picture = useSyncExternalStore(noahPanelNoticeSubscribe, noahPanelNoticeOn, () => true);
  const supported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;
  const read = useCallback(async (expected?: string) => {
    try {
      const r = await fetch('/api/noah/push', {
          cache: 'no-store',
          signal: AbortSignal.timeout(15000),
        }),
        v = (await r.json()) as State & { error?: string };
      if (!r.ok) throw Error(v.error);
      if (expected && v.ownerScope !== expected) throw Error('アカウントが変わりました。読み直してください。');
      const enabled = supported && (await activeSubscriptions(v.ownerScope)).length > 0;
      setActive(enabled);
      setData(v);
      setMessage('');
      return enabled;
    } catch (e) {
      setData(null);
      setMessage(e instanceof Error ? e.message : '通知を確認できません。');
    }
  }, [supported]);
  useEffect(() => {
    const timer = setTimeout(() => void read(), 0);
    return () => clearTimeout(timer);
  }, [read]); // explicit changes also refresh the owner scope
  async function change(enable: boolean) {
    if (!data || busy || !supported) return;
    setBusy(true);
    setMessage('');
    try {
      if (enable) {
        if (!data.enabled || !data.publicKey)
          throw Error('画面外通知の接続を準備しています。');
        if ((await Notification.requestPermission()) !== 'granted')
          throw Error('ブラウザの通知許可を確認してください。');
        const worker = (await registrations()).find(item => !item.waiting);
        if (!worker) throw Error('Noahの画面をすべて閉じて、もう一度開いてください。');
        const key = Uint8Array.from(
          atob(data.publicKey.replaceAll('-', '+').replaceAll('_', '/')),
          (c) => c.charCodeAt(0),
        );
        const sub = await worker.pushManager.getSubscription() ?? await worker.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
        const before = await requestPush(data.ownerScope, 'check', sub.endpoint);
        if (!before.active) await requestPush(data.ownerScope, 'subscribe', sub.endpoint, before.revision);
      } else {
        for (const { sub, revision } of await activeSubscriptions(data.ownerScope)) {
          await requestPush(data.ownerScope, 'unsubscribe', sub.endpoint, revision);
          await sub.unsubscribe();
        }
      }
      const observed = await read(data.ownerScope);
      if (observed === undefined) return;
      if (observed !== enable) throw Error('通知の設定を確認できません。設定を読み直してください。');
      setMessage(
        enable
          ? 'この端末への通知を有効にしました。'
          : 'この端末への通知を停止しました。',
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '通知を設定できません。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.panel}>
      <h2>画面外通知</h2>
      <p>
        依頼の完了や確認が必要になったとき、この端末に知らせます。依頼文・成果・接続情報は通知に含めません。
      </p>
      {!supported && (
        <p>
          このブラウザは画面外通知に対応していません。iPhoneではホーム画面に追加して開いてください。
        </p>
      )}
      {data && !data.enabled && <p>通知サービスの接続を準備しています。</p>}
      <button
        disabled={!supported || !data || busy || (!active && !data.enabled)}
        onClick={() => void change(!active)}
      >
        {active ? 'この端末の通知を停止' : 'この端末で通知を受け取る'}
      </button>
      <button disabled={busy} onClick={() => void read()}>
        設定を読み直す
      </button>
      {message && <output>{message}</output>}
      <label>
        <input type="checkbox" checked={picture} onChange={(event) => setNoahPanelNotice(event.target.checked)} />
        ホームの成果に、終わりの1枚の絵を付ける（この端末だけの設定。画面外通知には絵が付きません）
      </label>
    </section>
  );
}
