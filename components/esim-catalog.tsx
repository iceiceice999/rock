'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, RadioTower, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import type { EsimPublicCatalogState } from '@/lib/esim-public-catalog';
import { PROFILE_CONSENT_TEXT, PROFILE_CONSENT_DETAILS } from '@/lib/noah-profile-contract';
import { noahEsimMonthlyYenText } from '@/lib/noah-esim-price';
import { NOAH_PROFILE_DATA_HREF } from '@/lib/noah-management-routes';
import EsimCancellationSection from './esim-cancellation';
import NoahRewardPreview from './noah-reward-preview';
import { useNoahLocale } from './noah-locale';
import styles from '@/components/sky-commerce.module.css';

type PublicPlan = {
  id: string;
  name: string;
  description: string;
  coverageCountryCodes: string[];
  roamingCountryCodes: string[];
  dataAllowance: { kind: 'fixed'; amountMb: number } | { kind: 'unlimited' };
  validityDays: number;
  serviceStarts: 'after_profile_installation' | 'after_first_network_attach';
  installPrerequisites: string[];
  starterAgentPack: {
    id: string;
    version: string;
    packages: Array<{
      packageKey: string;
      name: string | null;
      summary: string | null;
      reviewState: 'active' | 'unavailable';
    }>;
  };
};

type CatalogResponse = {
  catalogVersion?: string;
  commerceState?: 'catalog_not_configured' | 'contract_pending';
  purchaseEnabled: false;
  plans: PublicPlan[];
  error?: string;
};

type NoahTranslate = (source: string, values?: Record<string, string | number>) => string;

function formatData(plan: PublicPlan, t: NoahTranslate, number: Intl.NumberFormat) {
  return plan.dataAllowance.kind === 'unlimited'
    ? <>{t('データ量は、提供条件を読んでください')}<br /><Link href="#conditions" className={styles.secondary}>{t('提供条件を読む')}</Link></>
    : t('{amount} MB', { amount: number.format(plan.dataAllowance.amountMb) });
}

function formatStart(value: PublicPlan['serviceStarts'], t: NoahTranslate) {
  return value === 'after_profile_installation' ? t('プロファイル導入後') : t('対応網へ初回接続後');
}

export default function EsimCatalog({ initialCatalog, initialError, returnTo, cancellation = false }: {
  initialCatalog: EsimPublicCatalogState | null;
  initialError: boolean;
  returnTo?: string;
  /** 解約の操作が開いている時だけ true。文・ボタン・操作を一緒に出す。 */
  cancellation?: boolean;
}) {
  const { t, locale } = useNoahLocale();
  const pathname = usePathname();
  const heading = t('続けて使うための eSIM');
  useEffect(() => {
    if (pathname !== '/noah/esim') return;
    const previousTitle = document.title;
    const nextTitle = `${heading} — Noah`;
    document.title = nextTitle;
    return () => {
      if (document.title === nextTitle) document.title = previousTitle;
    };
  }, [heading, pathname]);
  const number = new Intl.NumberFormat(locale);
  const countries = new Intl.ListFormat(locale);
  const [catalog, setCatalog] = useState<CatalogResponse | null>(initialCatalog);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialError);
  const purchaseCopy = t(
    '購入済みの方は、同じRockstar IDの{link}を開いてください。回線を追加した後も、そこで端末の状態と次の操作を確認できます。',
    { link: '__NOAH_LINK__' },
  );
  const [purchaseBefore, purchaseAfter] = purchaseCopy.split('__NOAH_LINK__');

  async function refresh() {
    setLoading(true);
    setError(false);
    try {
      const response = await fetch('/api/esim/catalog', { cache: 'no-store' });
      if (!response.ok) throw new Error('catalog_unavailable');
      const data = await response.json() as CatalogResponse;
      if (data.purchaseEnabled !== false || !Array.isArray(data.plans)) throw new Error('invalid_catalog');
      setCatalog(data);
    } catch {
      setCatalog(null);
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return <main className={styles.shell}>
    <div className={styles.page}>
      <Link href={returnTo ?? "/noah"} className={styles.back}><ArrowLeft size={15} /> {returnTo ? t("戻る") : t('ホームへ戻る')}</Link>
      <header className={styles.header}>
        <div><span className={styles.eyebrow}>{t('RockstarOSの利用案内')}</span><h1>{heading}</h1>
          <p>{t('対応端末にRockstarOSの回線を追加し、NoahでAgentに仕事を頼むための利用案内です。')}</p>
          <p>{purchaseBefore}<Link href="/noah/purchases">{t('購入履歴・eSIM設定')}</Link>{purchaseAfter}</p>
        </div>
        <button className={styles.secondary} type="button" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw size={14} />{loading ? t('確認中…') : t('提供状況を再確認')}
        </button>
      </header>
      <section id="conditions" className={styles.esimCatalog} aria-labelledby="noah-connection-conditions">
        <div className={styles.esimCatalogTitle}>
          <h2 id="noah-connection-conditions">{t('継続利用のeSIM　月{yen}円（予定）', { yen: noahEsimMonthlyYenText(locale) })}</h2>
          <p>{t('提供準備中です。初回体験は無料です。継続利用の契約・課金は現在受け付けていません。')}</p>
        </div>
        <dl className={styles.connectionFees}>
          <div><dt>{t('Agentの接続枠')}</dt><dd>{t('標準5件、Pro 18件を検討しています。Proの価格は未定です。')}</dd></div>
          <div><dt>{t('Agentの購入・実行')}</dt><dd>{t('個別の購入費と実行ごとの従量料金は、各Agentの利用条件で確認できます。')}</dd></div>
          <div><dt>{t('外部サービス')}</dt><dd>{t('接続先のサービス利用料は別途です。')}</dd></div>
          <div><dt>{t('実行場所・同時実行数')}</dt><dd>{t('手元の端末・クラウドなどの実行場所はAgentによって異なります。同時に実行できる件数は未定です。')}</dd></div>
        </dl>
        <Link href="/noah/guides/how-to-use-noah" className={styles.secondary}>{t('初回の使い方を見る')}</Link>
      </section>
      <section className={styles.esimCatalog} aria-labelledby="esim-company-keeps-title">
        <div className={styles.esimCatalogTitle}><h2 id="esim-company-keeps-title">{t('eSIMの利用で、会社に残る物')}</h2></div>
        <dl className={styles.connectionFees}>
          <div><dt>{t('会社に残る物')}</dt><dd>{t('注文・請求・利用権の記録です。ほかに、保存した登録情報・Memory・成果も残ります。公開の鍵と、番号から作った照合用の値（ハッシュ）も置きます。eSIMを追加するための情報は、受け取りを確認するまで会社の鍵で暗号にして預かり、その後に消します。')}</dd></div>
          <div><dt>{t('通信の会社に残る物')}</dt><dd>{t('回線の契約の情報です。通信の会社が持ちます。')}</dd></div>
          <div><dt>{t('会社に置かない物')}</dt><dd>{t('あなたの秘密の鍵です。')}</dd></div>
        </dl>
      </section>
      <section className={styles.esimCatalog} aria-labelledby="esim-registration-title">
        <div className={styles.esimCatalogTitle}>
          <h2 id="esim-registration-title">{t('登録情報を次のAgentでも使う')}</h2>
          <p>{t('eSIMの申込みとAgentの登録で使う情報を、Noahの「登録情報」にまとめられます。保存・再利用への同意は、回線契約とは別に選べます。')}</p>
        </div>
        <details>
          <summary>{t('保存・再利用の同意内容を読む')}</summary>
          <p>{t(PROFILE_CONSENT_TEXT)}</p>
          {PROFILE_CONSENT_DETAILS.map(section=><div key={section.title}><h3>{t(section.title)}</h3><p>{t(section.text)}</p></div>)}
        </details>
        <p>{t('このページを開いただけでは情報を保存・送信しません。Apple・Googleからの自動取込みと、eSIM事業者への申込連携は準備中です。')}</p>
        <Link href={NOAH_PROFILE_DATA_HREF} className={styles.secondary}>{t('登録情報を確認・保存する')}</Link>
      </section>
      {cancellation && <EsimCancellationSection />}
      <NoahRewardPreview />
      <section className={styles.esimCatalog} aria-labelledby="esim-catalog-title">
        <div className={styles.esimCatalogTitle}>
          <h2 id="esim-catalog-title"><RadioTower size={17} /> {t('回線とサービス利用条件')}</h2>
          <p>{t('回線料金とCloud LLM/Agentの従量料金は分けて表示します。販売主体・契約・料金条件が確定し、端末で開通確認できるまでは購入できません。')}</p>
          {cancellation && <p>{t('いつでも解約できます')}</p>}
        </div>
        {cancellation && <Link href="#esim-cancel" className={styles.secondary}>{t('解約の手続きへ')}</Link>}
        {error && <p className={styles.error} role="alert"><AlertCircle size={16} /> {t('eSIM情報を取得できません。購入操作は停止中です。時間をおいて再確認してください。')}</p>}
        {!error && loading && <output className={styles.subtle}>{t('eSIM提供条件を読み込んでいます。')}</output>}
        {!error && !loading && <output className={styles.esimContractState}>
          <ShieldCheck size={17} />
          {catalog?.commerceState === 'contract_pending'
            ? t('プラン情報は準備中です。供給元との契約・販売条件の確認が終わるまで購入できません。')
            : t('供給元・販売条件が未設定です。契約準備中のため購入できません。')}
        </output>}
        {!error && !loading && catalog?.plans?.length === 0 &&
          <p className={styles.noEsimPlans}>{t('現在公開できるeSIMプランはありません。契約や提供条件を確認できていないプランは表示しません。')}</p>}
        {!error && !loading && !!catalog?.plans?.length && <div className={styles.esimPlanList}>
          {catalog.plans.map((plan) => <article className={styles.esimPlanCard} key={plan.id}>
            <h3>{plan.name}</h3>
            <p>{plan.description}</p>
            <dl>
              <div><dt>{t('利用対象国')}</dt><dd>{countries.format(plan.coverageCountryCodes)}</dd></div>
              <div><dt>{t('ローミング対象')}</dt><dd>{plan.roamingCountryCodes.length ? countries.format(plan.roamingCountryCodes) : t('公開条件なし')}</dd></div>
              <div><dt>{t('データ量')}</dt><dd>{formatData(plan, t, number)}</dd></div>
              <div><dt>{t('有効期間')}</dt><dd>{t('{days}日', { days: number.format(plan.validityDays) })}</dd></div>
              <div><dt>{t('利用開始')}</dt><dd>{formatStart(plan.serviceStarts, t)}</dd></div>
            </dl>
            <div>
              <strong>{t('初期エージェントpack: {id} v{version}', { id: plan.starterAgentPack.id, version: plan.starterAgentPack.version })}</strong>
              <ul>{plan.starterAgentPack.packages.map((item) => <li key={item.packageKey}>
                <strong>{item.name || item.packageKey}</strong>{' '}
                <span>({item.reviewState === 'active' ? t('審査有効') : t('現在は利用不可')})</span>
                {item.summary && <span> — {item.summary}</span>}
              </li>)}</ul>
              <p className={styles.esimDeviceNote}>{t('ここに示すのは初期候補です。端末への導入、利用権、実行許可を個別に確認します。ほかのAgentもNoahで探せます。')}</p>
            </div>
            {plan.installPrerequisites.length > 0 && <div><strong>{t('導入前提')}</strong><ul>{plan.installPrerequisites.map((item) => <li key={item}>{item}</li>)}</ul></div>}
            <button className={styles.secondary} type="button" disabled aria-disabled="true">{t('契約準備中 — 購入できません')}</button>
          </article>)}
        </div>}
        <p className={styles.esimDeviceNote}><Smartphone size={15} /> {t('端末、地域SKU、SIMロック、携帯通信会社、対応周波数で利用可否が異なります。実機でeSIMを追加し、通信できることを確認するまで対応済みとは表示しません。物理SIMの販売・配送と他チャネルの権利連携は未接続です。')}</p>
      </section>
    </div>
  </main>;
}
