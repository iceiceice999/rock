'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Grid3X3, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ProfileAgent } from '@/lib/noah-profile-agent-view';
import { NoahAgentPin } from './noah-agent-pin';
import { useNoahLocale } from './noah-locale';
import styles from './noah-profile.module.css';

export function NoahProfileHero({ displayName, avatar, homeHref = '/noah', shared = false, children }: {
  displayName?: string; avatar?: string; homeHref?: string; shared?: boolean; children?: ReactNode;
}) {
  const { t } = useNoahLocale();
  return <header className={styles.profileHeader} data-shared={shared ? '' : undefined}>
    <Link className={styles.homeLink} href={homeHref} aria-label={t('ホーム')}>
      <Image src="/brand/noah-icon-v2.png" width={30} height={30} alt="" unoptimized />
    </Link>
    <h1 className={styles.profileTitle} dir="auto">{shared && displayName ? displayName : t('プロフィール')}</h1>
    <div className={styles.avatar} data-portrait={avatar ? '' : undefined} aria-hidden="true">
      {avatar ? (
        /* oxlint-disable-next-line next/no-img-element -- Saved profile photos are bounded JPEG data URLs. */
        <img src={avatar} alt="" />
      ) : displayName ? Array.from(displayName)[0] : <UserRound size={42} strokeWidth={1.2} />}
    </div>
    {(children || (!shared && displayName)) && <div className={styles.profileIdentity}>
      {!shared && displayName && <p dir="auto">{displayName}</p>}
      {children}
    </div>}
  </header>;
}

export function NoahProfileAgentGrid({ agents, shared = false }: { agents: ProfileAgent[]; shared?: boolean }) {
  const { t } = useNoahLocale();
  return <ul className={styles.profileAgentGrid}>
    {agents.map(({ published, ...agent }) => <NoahAgentPin key={agent.id} {...agent} shape={1} plain prefetch={false}
      meta={shared ? undefined : t(published ? '掲載中' : '自分だけに表示')} />)}
  </ul>;
}

export function NoahPublicProfile({ displayName, avatar, agents }: { displayName: string; avatar?: string; agents: ProfileAgent[] }) {
  const { t } = useNoahLocale();
  return <main className={styles.page} data-noah-profile>
    <NoahProfileHero displayName={displayName} avatar={avatar} shared />
    <section className={styles.profileAgents} aria-labelledby="profile-agents-title">
      <div className={styles.profileAgentsHeader}>
        <h2 id="profile-agents-title"><Grid3X3 size={19} aria-hidden="true" />{t('作成したAgent')}</h2>
      </div>
      {agents.length ? <NoahProfileAgentGrid agents={agents} shared /> : <p className={styles.profileAgentsEmpty}>{t('掲載中のAgentはまだありません。')}</p>}
    </section>
    <div className={styles.profileLinks}>
      <Link href="/noah" className={styles.usageSummary}>{t('NoahでAgentを探す')}</Link>
    </div>
  </main>;
}
