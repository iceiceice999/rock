'use client';

/* oxlint-disable next/no-html-link-for-pages -- Sites sign-in is a top-level gateway route. */
import {
  Activity,
  ArrowRight,
  Cable,
  CheckCircle2,
  Cloud,
  Download,
  HardDrive,
  Palette,
  RefreshCw,
  Router,
  UserRound,
  Wifi,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { DeviceConnection } from '@/components/device-connection';
import dynamic from 'next/dynamic';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { deviceToken } from '@/lib/device';
import styles from './system-settings.module.css';

type AccountState = 'checking' | 'signed-in' | 'signed-out' | 'unavailable';

const ProAccountImport = dynamic(() => import('./pro-account-import'));
const Maintenance = dynamic(() => import('./system-maintenance'));

export default function SystemSettings({ importPro }: { importPro: boolean }) {
  const [maintenanceOpen, setMaintenanceOpen] = useState(false);
  const [online, setOnline] = useState(true);
  const [connector, setConnector] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [account, setAccount] = useState<AccountState>('checking');
  const [deviceOpen, setDeviceOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);

  useEffect(() => {
    const updateNetwork = () => setOnline(navigator.onLine);
    const updateConnector = () => setConnector(Boolean(deviceToken()));
    const initialize = window.setTimeout(() => {
      updateNetwork();
      updateConnector();
      setStandalone(window.matchMedia('(display-mode: standalone)').matches);
    }, 0);
    void navigator.serviceWorker?.register('/sw.js').catch(() => {});
    const controller = new AbortController();
    void fetch('/api/jobs', { cache: 'no-store', signal: controller.signal })
      .then((response) =>
        setAccount(
          response.status === 401
            ? 'signed-out'
            : response.ok
              ? 'signed-in'
              : 'unavailable',
        ),
      )
      .catch(() => {
        if (!controller.signal.aborted) setAccount('unavailable');
      });
    window.addEventListener('online', updateNetwork);
    window.addEventListener('offline', updateNetwork);
    window.addEventListener('loop-device', updateConnector);
    return () => {
      controller.abort();
      window.clearTimeout(initialize);
      window.removeEventListener('online', updateNetwork);
      window.removeEventListener('offline', updateNetwork);
      window.removeEventListener('loop-device', updateConnector);
    };
  }, []);

  const accountLabel =
    account === 'checking'
      ? '確認中'
      : account === 'signed-in'
        ? 'サインイン済み'
        : account === 'signed-out'
          ? 'サインインが必要'
          : '状態を確認できません';

  return (
    <section className={styles.page} aria-label="アカウントと復旧">
      {importPro && <section className={styles.archive} aria-labelledby="pro-import-title">
        <h3 id="pro-import-title">Proの原本を取り込む</h3>
        <div lang="en"><ProAccountImport /></div>
      </section>}
      <div className={styles.content}>
        <section className={styles.health} aria-label="システム状態">
          <HealthItem
            icon={<Wifi />}
            label="ブラウザ接続"
            value={online ? 'オンライン' : 'オフライン'}
            state={online ? 'ok' : 'warn'}
          />
          <HealthItem
            icon={<Cable />}
            label="PC Connector"
            value={connector ? '接続済み' : '未接続'}
            state={connector ? 'ok' : 'idle'}
          />
          <HealthItem
            icon={<UserRound />}
            label="利用者"
            value={accountLabel}
            state={account === 'signed-in' ? 'ok' : 'idle'}
          />
        </section>

        <SettingsGroup title="アカウントとデータ">
          {account === 'signed-out' ? (
            <SettingAnchor
              href="/signin-with-chatgpt?return_to=%2Fnoah%2Fpreferences%3Fview%3Daccount"
              icon={<UserRound />}
              tone="orange"
              title="サインイン"
              detail="自分の実行履歴を開く"
            />
          ) : (
            <SettingLink
              href="/noah/manage/cloud?view=profile"
              icon={<UserRound />}
              tone="orange"
              title="アカウントを確認"
              detail={accountLabel}
            />
          )}
          <SettingRow
            icon={<HardDrive />}
            tone="gray"
            title="保存"
            detail="外観は端末内、実行記録は本人アカウント"
          />
          {!importPro && <SettingLink
            href="/noah/preferences?view=account&import=pro"
            icon={<HardDrive />}
            tone="gray"
            title="Proの原本を取り込む"
            detail="書き出したファイルを確認して本人のアカウントに保存"
          />}
        </SettingsGroup>

        <SettingsGroup title="接続とアプリ">
          <SettingButton
            icon={<Cable />}
            tone="green"
            title="このPCとMCP"
            detail={connector ? 'Connector接続済み' : '接続アプリを準備する'}
            onClick={() => setDeviceOpen(true)}
          />
          <SettingLink
            href="/noah/preferences?view=network"
            icon={<Router />}
            tone="cyan"
            title="アプリごとの接続・権限"
            detail="MCP、実行場所、許可を確認"
          />
          <SettingLink
            href="/noah/preferences?view=devices"
            icon={<Cloud />}
            tone="sky"
            title="端末と実行先"
            detail="Agent・モデル・Toolの設定"
          />
        </SettingsGroup>

        <SettingsGroup title="ホーム">
          <SettingLink
            href="/"
            icon={<Palette />}
            tone="purple"
            title="ホームを開く"
            detail="依頼・仕事と成果・能力の入口"
          />
          <SettingButton
            icon={<Download />}
            tone="blue"
            title="ホーム画面に追加"
            detail={
              standalone ? 'アプリとして起動中' : 'iPhone / PCへ追加する手順'
            }
            expanded={installOpen}
            onClick={() => setInstallOpen((open) => !open)}
          />
          {installOpen && (
            <div className={styles.inlineHelp}>
              iPhoneはSafariの共有から「ホーム画面に追加」、PCはブラウザのインストールを選びます。これはWeb版の追加で、端末OSの書換えではありません。
            </div>
          )}
        </SettingsGroup>

        <SettingsGroup title="更新と復旧">
          <SettingButton
            expanded={maintenanceOpen}
            onClick={() => setMaintenanceOpen(open => !open)}
            icon={<Activity />}
            tone="green"
            title="システム診断と保全"
            detail="診断・暗号化バックアップ・復元・更新"
          />
          <SettingButton
            icon={<RefreshCw />}
            tone="blue"
            title="Web UIを更新"
            detail="公開中の最新版を読み直す"
            onClick={() => window.location.reload()}
          />
        </SettingsGroup>
      </div>
      {maintenanceOpen && <Maintenance embedded />}

      <Dialog open={deviceOpen} onOpenChange={setDeviceOpen}>
        <DialogContent className="rock-tool-dialog">
          <DialogTitle className="rock-dialog-title">
            このPCを接続
          </DialogTitle>
          <DialogDescription>
            接続アプリを起動すると、エヴァからこのPCのMCPを使えます。
          </DialogDescription>
          <DeviceConnection />
        </DialogContent>
      </Dialog>
    </section>
  );
}

function HealthItem({
  icon,
  label,
  value,
  state,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  state: 'ok' | 'idle' | 'warn';
}) {
  return (
    <div>
      <span className={styles[state]}>{icon}</span>
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}

function SettingsGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.group}>
      <h3>{title}</h3>
      <div>{children}</div>
    </section>
  );
}

function IconBox({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <span className={`${styles.itemIcon} ${styles[tone]}`}>{children}</span>
  );
}

function SettingCopy({ title, detail }: { title: string; detail: string }) {
  return (
    <span className={styles.itemCopy}>
      <strong>{title}</strong>
      <small>{detail}</small>
    </span>
  );
}

type SettingProps = {
  icon: ReactNode;
  tone: string;
  title: string;
  detail: string;
};
function SettingLink({
  href,
  icon,
  tone,
  title,
  detail,
}: SettingProps & { href: string }) {
  return (
    <Link className={styles.item} href={href}>
      <IconBox tone={tone}>{icon}</IconBox>
      <SettingCopy title={title} detail={detail} />
      <ArrowRight size={17} />
    </Link>
  );
}

function SettingAnchor({
  href,
  icon,
  tone,
  title,
  detail,
}: SettingProps & { href: string }) {
  return (
    <a className={styles.item} href={href} target="_top">
      <IconBox tone={tone}>{icon}</IconBox>
      <SettingCopy title={title} detail={detail} />
      <ArrowRight size={17} />
    </a>
  );
}

function SettingButton({
  icon,
  tone,
  title,
  detail,
  onClick,
  expanded,
}: SettingProps & { onClick: () => void; expanded?: boolean }) {
  return (
    <button className={styles.item} onClick={onClick} aria-expanded={expanded}>
      <IconBox tone={tone}>{icon}</IconBox>
      <SettingCopy title={title} detail={detail} />
      <ArrowRight size={17} />
    </button>
  );
}

function SettingRow({ icon, tone, title, detail }: SettingProps) {
  return (
    <div className={styles.item}>
      <IconBox tone={tone}>{icon}</IconBox>
      <SettingCopy title={title} detail={detail} />
      <CheckCircle2 size={17} className={styles.rowCheck} />
    </div>
  );
}
