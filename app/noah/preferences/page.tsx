'use client';
import NoahScamGuard from '@/components/noah-scam-guard';
import NoahPushSettings from '@/components/noah-push-settings';
import NoahTrustSettings from '@/components/noah-trust-settings';
import NoahBunshinSettings from '@/components/noah-bunshin-settings';
import NoahOAuthSettings from '@/components/noah-oauth-settings';
import NoahEnvironmentSettings from '@/components/noah-environment';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import NoahManagementPage from '@/components/noah-management-page';
import { noahConnectionItems } from '@/components/noah-management-groups';
import SkyConnectedRuntime from '@/components/sky-connected-runtime';
import SkyNetwork from '@/components/sky-network';
import { RockstarDeviceAuthorization } from '@/components/rockstar-device-authorization';
import NoahRegistrationBrowser from '@/components/noah-registration-browser';
import { NoahProfileRegistrationSettings } from '@/components/noah-profile';
import NoahAppearanceSetting from '@/components/noah-appearance';
import { NoahMascotMotionSetting } from '@/components/noah-home-mascots';
import { NoahHapticsSetting } from '@/components/noah-interaction';
import { NoahAdultSetting } from '@/components/noah-adult';
import { NoahLanguageSetting, useNoahLocale } from '@/components/noah-locale';
import styles from '@/components/noah-unified.module.css';
const SystemSettings = dynamic(() => import('@/components/system-settings'));

const settingsLinks = [
  ['/noah/shared-compute', '参加型計算'],
  ['/noah/learn?guide=help', '使い方・制限'],
] as const;

export default function NoahPreferences() {
  const { t } = useNoahLocale();
  const query = useSearchParams();
  const view = noahConnectionItems.find(([key]) => key === query.get('view'))?.[0] ?? 'devices';
  const panels = {
    devices: <SkyConnectedRuntime embedded initialAgent={query.get('agent') ?? undefined} />,
    network: <SkyNetwork />,
    pair: <RockstarDeviceAuthorization key="pair" initialCode={query.get('user_code') ?? undefined} />,
    mac: <RockstarDeviceAuthorization key="mac" initialCode={query.get('user_code') ?? undefined} noah />,
    registration: <NoahRegistrationBrowser job={query.get('job') ?? ''} provider={query.get('provider') ?? ''} />,
    'profile-data': <NoahProfileRegistrationSettings />,
    account: <SystemSettings importPro={query.get('import') === 'pro'} />,
  };
  return <main className={styles.page}>
    <header className={styles.heading}><h1>{t('操作の設定')}</h1></header>
    {query.get('guard') === '1' && <NoahScamGuard />}
    <NoahManagementPage groupId="connections" view={view} embedded>{panels[view]}</NoahManagementPage>
    <NoahLanguageSetting />
    <NoahAppearanceSetting />
    <NoahMascotMotionSetting />
    <NoahHapticsSetting />
    <NoahAdultSetting />
    {query.get('guard') !== '1' && <nav className={styles.settingsLinks}><Link href="/noah/preferences?guard=1">詐欺チェックと大切な人への連絡</Link></nav>}
    <NoahTrustSettings />
    <NoahBunshinSettings />
    <NoahPushSettings />
    <NoahOAuthSettings />
    <NoahEnvironmentSettings />
    <nav className={styles.settingsLinks} aria-label={t('操作の設定')}>
      {settingsLinks.map(([href, label]) => <Link key={href} href={href}>{t(label)}</Link>)}
    </nav>
  </main>;
}
