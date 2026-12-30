'use client';
/**
 * 紹介リンクで来た人に出す物（作業票 402。設計 7.3・7.4）。Agent の詳細の、接続のボタンの下。
 * - 着いた事を 1 回だけサーバーへ知らせる。番号は、サーバーが応答の Cookie で覚える（ここでは保存しない）。
 * - 「このリンクは、紹介リンクです。」の 1 行。お礼の量は書かない。
 * - 登録の箱。結ぶのは、本人が「登録する」を押した時だけ。
 */
import { useEffect, useRef, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import type { NoahReferralView } from '@/lib/noah-referral';
import { useNoahLocale } from './noah-locale';
import styles from './noah-referral-link.module.css';

const API = '/api/noah/referral';

export default function NoahReferralArrival({ agentId, code, official, ownerScope }: { agentId: string; code: string | null; official: boolean; ownerScope: string | null }) {
  const { t } = useNoahLocale();
  const [shown, setShown] = useState(false), [pending, setPending] = useState<string | null>(null), [busy, setBusy] = useState(false), [said, setSaid] = useState('');
  const lock = useRef(false), sent = useRef(false);
  useEffect(() => {
    let live = true;
    void (async () => {
      if ((code || official) && !sent.current) {
        sent.current = true;
        const response = await fetch(`${API}/arrival`, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(code ? { agentId, r: code } : { agentId, src: 'x' }) });
        const { shown: yes } = await response.json() as { shown?: boolean };
        if (live && response.ok) setShown(yes === true);
      }
      if (!ownerScope || official) return;
      const response = await fetch(code ? `${API}?${new URLSearchParams({ r: code })}` : API, { cache: 'no-store' });
      const view = await response.json() as NoahReferralView;
      if (live && response.ok && view.open && view.ownerScope === ownerScope) setPending(view.link?.pending ?? null);
    })().catch(() => { /* 紹介が読めなくても、詳細と接続は今までどおり使える。 */ });
    return () => { live = false; };
  }, [agentId, code, official, ownerScope]);

  async function answer(body: { action: 'claim'; code: string } | { action: 'dismiss' }) {
    if (lock.current || !ownerScope) return;
    lock.current = true; setBusy(true);
    try {
      const response = await fetch(API, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope }, body: JSON.stringify(body) });
      const reply = await response.json() as { error?: string };
      setSaid(response.ok ? (body.action === 'claim' ? '紹介の番号を登録しました。' : '') : reply.error ?? '紹介を確かめられません。もう一度お試しください。');
      setPending(null);
    } catch { setSaid('紹介を確かめられません。もう一度お試しください。'); } finally { lock.current = false; setBusy(false); }
  }

  if (!shown && !pending && !said) return null;
  return <div className={styles.arrival} data-noah-referral-arrival="">
    {shown && <details>
      <summary>{t('このリンクは、紹介リンクです。')}</summary>
      <p>{t('あなたが条件を満たすと、紹介した人とあなたに、お礼のニューロンが出る事があります。')}</p>
      <p>{t('渡すのは、紹介された人が eSIM の最初の月を払い、最初の仕事を 1 つ終え、eSIM の回線を端末で確かめた後です。')}</p>
      <p>{t('登録するかは、サインインの後に選べます。登録しなくても、この Agent は同じように使えます。')}</p>
    </details>}
    {pending && <section aria-label={t('紹介の番号の登録')}>
      <p>{t('紹介の番号 {code} を登録しますか。', { code: pending })}</p>
      <p>{t('登録できるのは 1 回だけです。後から変えられません。')}</p>
      <div>
        <button type="button" disabled={busy} onClick={() => void answer({ action: 'claim', code: pending })}>{t('登録する')}</button>
        <button type="button" disabled={busy} onClick={() => void answer({ action: 'dismiss' })}>{t('しない')}</button>
      </div>
    </section>}
    {said && <output>{t(said)}</output>}
  </div>;
}
