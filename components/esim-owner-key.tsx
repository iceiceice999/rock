'use client';
import { useEffect, useState } from 'react';
import type { EsimOwnerKeyView } from '@/lib/esim-owner-key';
import {
  browserOwnerKeyVault,
  prepareOwnerKey,
  restoreOwnerKey,
  savePreparedOwnerKey,
  type PreparedOwnerKey,
} from '@/lib/esim-owner-key-device';
import type { OwnerKeyWrap } from '@/lib/owner-key';
import styles from './sky-commerce.module.css';

async function send(orderId: string, body: { ownerScope: string; wrap: OwnerKeyWrap }) {
  const response = await fetch(`/api/esim/orders/${encodeURIComponent(orderId)}/owner-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as { ownerKey?: string };
  if (!response.ok || (data.ownerKey !== 'saved' && data.ownerKey !== 'exists'))
    throw new Error('owner_key_unconfirmed');
  return data.ownerKey;
}

/** 利用権が有効になった後・最初の 1 件の前の、本人の鍵の 1 段（R-esim-design-06）。失敗しても、飛ばしても、先へ進める。 */
export default function EsimOwnerKey({
  orderId,
  view,
  onRefresh,
}: {
  orderId: string;
  view: EsimOwnerKeyView;
  onRefresh: () => Promise<void>;
}) {
  const [saved, setSaved] = useState<EsimOwnerKeyView | null>(null),
    [prepared, setPrepared] = useState<PreparedOwnerKey | null>(null),
    [copied, setCopied] = useState(false),
    [code, setCode] = useState(''),
    [device, setDevice] = useState<{ keyId: string; here: boolean } | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  const current = saved ?? view;
  const scope = current.state === 'unavailable' ? null : current.ownerScope;
  const keyId = current.state === 'ready' ? current.keyId : null;
  const here = device && device.keyId === keyId ? device.here : null;

  useEffect(() => {
    if (!scope || !keyId) return;
    let live = true;
    void browserOwnerKeyVault
      .has(scope, keyId)
      .catch(() => false)
      .then((found) => {
        if (live) setDevice({ keyId, here: found });
      });
    return () => {
      live = false;
    };
  }, [scope, keyId]);

  async function create(ownerScope: string) {
    setBusy(true);
    setNotice('');
    setCopied(false);
    try {
      setPrepared(await prepareOwnerKey(ownerScope));
    } catch {
      setNotice('この端末では鍵を作れませんでした。利用開始は、このまま続けられます。');
    } finally {
      setBusy(false);
    }
  }
  // 鍵が無い人には、この段が出た時に 1 回だけ自分で始める。作れなかった時は、ボタンから後で作れる。
  const start = current.state === 'none';
  useEffect(() => {
    if (!start || !scope) return;
    let live = true;
    void prepareOwnerKey(scope)
      .then((value) => {
        if (live) setPrepared((before) => before ?? value);
      })
      .catch(() => {
        if (live)
          setNotice('この端末では鍵を作れませんでした。利用開始は、このまま続けられます。');
      });
    return () => {
      live = false;
    };
  }, [start, scope]);

  async function save(value: PreparedOwnerKey) {
    setBusy(true);
    setNotice('');
    const result = await savePreparedOwnerKey(value, browserOwnerKeyVault, (body) => send(orderId, body));
    if (result === 'saved') {
      setDevice({ keyId: value.wrap.keyId, here: true });
      setSaved({ state: 'ready', ownerScope: value.ownerScope, keyId: value.wrap.keyId, recovery: value.wrap });
      setPrepared(null);
    } else if (result === 'unknown') {
      setNotice('鍵を保存できたか、確かめられません。もう一度押すと、同じ鍵を送ります。利用開始は、このまま続けられます。');
    } else {
      // この復旧コードでは、もう何も開かない。画面から消す。
      setPrepared(null);
      setCopied(false);
      setNotice(
        result === 'exists'
          ? '鍵は、別の画面でもう作られていました。今の復旧コードは使えません。先に書き写した復旧コードを使ってください。'
          : 'この端末に鍵を置けませんでした。今の復旧コードは使えません。利用開始は、このまま続けられます。',
      );
      if (result === 'exists') await onRefresh().catch(() => {});
    }
    setBusy(false);
  }

  async function restore(ownerScope: string, wrap: OwnerKeyWrap) {
    setBusy(true);
    setNotice('');
    try {
      await restoreOwnerKey(ownerScope, wrap, code, browserOwnerKeyVault);
      setCode('');
      setDevice({ keyId: wrap.keyId, here: true });
    } catch {
      setNotice('この端末に鍵を戻せませんでした。鍵の復旧コードを確かめてください。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.offerForm} aria-label="本人の鍵" aria-busy={busy}>
      <h4>本人の鍵</h4>
      {current.state === 'unavailable' ? (
        <p>鍵の状態を確認できません。利用開始は、このまま続けられます。</p>
      ) : current.state === 'ready' ? (
        here === null ? (
          <p>この端末の鍵を確認しています…</p>
        ) : here ? (
          <p>この端末に鍵があります。</p>
        ) : current.recovery ? (
          <>
            <p>鍵は作成済みですが、この端末にはありません。書き写した鍵の復旧コードで戻せます。</p>
            <label>
              鍵の復旧コード
              <input
                type="text"
                value={code}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <button
              type="button"
              className={styles.primary}
              disabled={busy || !code.trim()}
              onClick={() => void restore(current.ownerScope, current.recovery!)}
            >
              この端末に鍵を戻す
            </button>
          </>
        ) : (
          <p>鍵は作成済みですが、この端末にはありません。</p>
        )
      ) : prepared ? (
        <>
          <p>
            鍵の復旧コードです。この端末を無くした時に、鍵を戻すために使います。見せるのは、この1回だけです。保存した後に使えるようになります。会社には送りません。
          </p>
          <label>
            鍵の復旧コード
            <textarea value={prepared.code} readOnly rows={2} spellCheck={false} />
          </label>
          <p>
            アカウントの復旧コードとは別の物です。この端末の鍵と、このコードを両方無くすと、会社も鍵を戻せません。保存しないで先へ進み、後で作ることもできます。
          </p>
          <label className={styles.checkbox} style={{ minHeight: 44 }}>
            <input
              type="checkbox"
              checked={copied}
              onChange={(e) => setCopied(e.target.checked)}
            />
            鍵の復旧コードを書き写しました。
          </label>
          <button
            type="button"
            className={styles.primary}
            disabled={busy || !copied}
            onClick={() => void save(prepared)}
          >
            この端末に鍵を保存する
          </button>
        </>
      ) : (
        <>
          <p>
            鍵はまだありません。鍵はこの端末の中で作ります。会社へ送るのは、復旧コードで包んだ鍵だけです。作らなくても先へ進めます。後で、この画面から作れます。
          </p>
          <button
            type="button"
            className={styles.primary}
            disabled={busy}
            onClick={() => void create(current.ownerScope)}
          >
            この端末に鍵を作る
          </button>
        </>
      )}
      {notice ? <p className={styles.notice} role="alert">{notice}</p> : null}
    </section>
  );
}
