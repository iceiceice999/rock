'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { EsimCancellation, EsimContract, EsimContractList } from '@/lib/esim-cancellation';
import { useNoahLocale } from './noah-locale';
import styles from '@/components/sky-commerce.module.css';

const ENDPOINT = '/api/esim/cancellation';

type View = 'loading' | 'signed_out' | 'failed' | EsimContractList;

async function request<T>(init?: RequestInit): Promise<T | 'signed_out'> {
  const response = await fetch(ENDPOINT, {
    ...init, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 401 || response.type === 'opaqueredirect') return 'signed_out';
  if (!response.ok) throw new Error('cancellation_unavailable');
  return await response.json() as T;
}

async function readContracts(): Promise<View> {
  try {
    const result = await request<Partial<EsimContractList>>();
    if (result === 'signed_out') return result;
    // 途中で設定が閉じた時は、契約が返らない。「契約が無い」とは出さない。
    return result.contracts ? { contracts: result.contracts, unverified: result.unverified === true, more: result.more === true,
      cloudContract: result.cloudContract ?? 'unknown' } : 'failed';
  } catch { return 'failed'; }
}

/** 契約ごとの、期限・請求・残る物と、ボタン 1 つ。 */
export function EsimCancellationContracts({ contracts, unverified, more, cloudContract, pending, failed, onCancel }: EsimContractList & {
  pending: string | null;
  failed: string | null;
  onCancel: (orderId: string) => void;
}) {
  const { t, locale } = useNoahLocale();
  const date = (value: number) => new Date(value).toLocaleDateString(locale, { dateStyle: 'long' });
  const cloudUntil = (contract: EsimContract) => contract.usableUntil === null
    ? t('専用クラウドの利用期限は、まだ確かめられません。支払い済みの期間は、解約しても短くなりません。')
    : contract.expired
      ? t('専用クラウドの利用期限（{date}）は過ぎています。', { date: date(contract.usableUntil) })
      : t('専用クラウドは{date}まで使えます。解約しても短くなりません。', { date: date(contract.usableUntil) });
  return <>
    {contracts.length === 0 && !unverified && <p className={styles.noEsimPlans}>
      {t('このアカウントに、解約できるeSIMの契約はありません。ほかの店で買った回線は、買った店で解約してください。')}</p>}
    {unverified && <p className={styles.notice}>
      {t('eSIMかどうかを確かめられない注文があります。時間をおいて、もう一度開いてください。')}</p>}
    {more && <p className={styles.notice}>
      {t('契約が多いため、100件まで出しています。続きは、解約した後にもう一度開くと出ます。')}</p>}
    {contracts.length > 0 && <div className={styles.esimPlanList}>
      {contracts.map((contract: EsimContract) => <article className={styles.esimPlanCard} key={contract.orderId}>
        <h3>{contract.name}</h3>
        <dl className={styles.connectionFees}>
          <div><dt>{t('申し込んだ日')}</dt><dd>{date(contract.orderedAt)}</dd></div>
          <div><dt>{t('回線を使える期間')}</dt><dd>{t('申し込んだプランの有効期間です。終わる日は、この画面では確かめられません。')}</dd></div>
          <div><dt>{t('専用クラウドの利用期限')}</dt><dd>{cloudUntil(contract)}</dd></div>
          <div><dt>{t('次の請求')}</dt><dd>{t('解約すると、eSIMの次の請求はありません。Agentを使った分の従量の料金は別です。')}</dd></div>
          {cloudContract !== 'none' && <div><dt>{t('専用クラウドの基本月額')}</dt><dd>
            {cloudContract === 'unknown'
              ? t('専用クラウドの契約があるかを確かめられませんでした。契約がある時、基本月額はこの操作では止まりません。')
              : t('専用クラウドの基本月額は別の契約です。この操作では止まりません。')}<br />
            <Link className={styles.secondary} href={cloudContract === 'workspace' ? '/noah/linux' : '/connect/service'}>
              {t('専用クラウドの契約と、やめる条件を見る')}</Link>
          </dd></div>}
          <div><dt>{t('返金')}</dt><dd>{t('返金は別の手続きです。条件は購入履歴で確認できます。')}</dd></div>
          <div><dt>{t('残る物')}</dt><dd>{t('成果はあなたの物です。解約しても消しません。注文・請求・利用権の記録は、会社に残ります。')}</dd></div>
        </dl>
        {contract.cancelledAt === null
          ? <button className={styles.secondary} type="button" disabled={pending !== null}
              aria-label={t('{name}を解約する', { name: contract.name })} onClick={() => onCancel(contract.orderId)}>
              {pending === contract.orderId ? t('受け付けています…') : t('解約する')}
            </button>
          : <output className={styles.notice}>
              {t('{date}に解約を受け付けました。', { date: date(contract.cancelledAt) })}{' '}
              {contract.carrierNotice === 'sent'
                ? t('通信の会社へ連絡しました。')
                : t('通信の会社への連絡は、まだ済んでいません。あなたがする事はありません。')}
            </output>}
        {failed === contract.orderId && <p className={styles.error} role="alert">
          {t('結果を確かめられませんでした。もう一度押してください。2回押しても、解約は1件だけです。')}</p>}
      </article>)}
    </div>}
  </>;
}

/** eSIM の案内の中の、解約の欄。この欄だけで終わる。 */
export default function EsimCancellationSection() {
  const { t } = useNoahLocale();
  const [view, setView] = useState<View>('loading');
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void readContracts().then((next) => { if (live) setView(next); });
    return () => { live = false; };
  }, []);

  async function cancel(orderId: string) {
    setPending(orderId);
    setFailed(null);
    try {
      const result = await request<{ cancellation: EsimCancellation }>({
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId }),
      });
      if (result === 'signed_out') { setView('signed_out'); return; }
      const { cancelledAt, carrierNotice } = result.cancellation;
      setView((current) => typeof current === 'string' ? current : {
        ...current,
        contracts: current.contracts.map((item) => item.orderId === orderId
          ? { ...item, cancelledAt, carrierNotice } : item),
      });
    } catch {
      setFailed(orderId);
    } finally {
      setPending(null);
    }
  }

  return <section id="esim-cancel" className={styles.esimCatalog} aria-labelledby="esim-cancel-title">
    <div className={styles.esimCatalogTitle}>
      <h2 id="esim-cancel-title">{t('eSIMの解約')}</h2>
      <p>{t('いつでも解約できます')}{' — '}{t('「解約する」を1回押すと受け付けます。理由は聞きません。')}</p>
    </div>
    {view === 'loading' && <output className={styles.subtle}>{t('契約を確認しています…')}</output>}
    {view === 'signed_out' && <>
      <p className={styles.notice}>{t('申し込んだ時のアカウントでサインインしてから、この画面を開いてください。')}</p>
      <Link href="/noah/purchases?next=esim-cancel" className={styles.secondary}>{t('購入履歴でサインインする')}</Link>
    </>}
    {view === 'failed' && <>
      <p className={styles.error} role="alert">{t('契約を確認できませんでした。解約は、まだ受け付けていません。')}</p>
      <button className={styles.secondary} type="button"
        onClick={() => { setView('loading'); void readContracts().then(setView); }}>{t('もう一度確認する')}</button>
    </>}
    {typeof view === 'object' && <EsimCancellationContracts {...view} pending={pending} failed={failed}
      onCancel={(orderId) => void cancel(orderId)} />}
  </section>;
}
