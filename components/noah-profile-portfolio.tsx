'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Grid3X3 } from 'lucide-react';
import type { ReactNode } from 'react';
import { profileAgentCharacterId, profileAgentCharacterVideo, type ProfileAgent } from '@/lib/noah-profile-agent-view';
import { noahCharacterOf } from '@/lib/noah-character';
import NoahCharacterTile from './noah-character';
import { noahPinTopic } from '@/lib/noah-pins';
import { NoahPinMotion } from './noah-art-motion';
import pins from './noah-pins.module.css';
import { useNoahLocale } from './noah-locale';
import styles from './noah-profile.module.css';

export function NoahProfileHero({ displayName, avatar, homeHref = '/noah', shared = false, children }: {
  displayName?: string; avatar?: string; homeHref?: string; shared?: boolean; children?: ReactNode;
}) {
  const { t } = useNoahLocale();
  return <header className={styles.profileHeader} data-noah-portfolio-hero>
    <Link className={styles.homeLink} href={homeHref} aria-label={t('ホーム')}>
      <Image src="/brand/noah-icon-v2.png" width={28} height={28} alt="" unoptimized />
    </Link>
    <h1 className={styles.profileTitle}><span className={styles.visuallyHidden}>{t('プロフィール')}</span><span aria-hidden="true">PORTFOLIO</span></h1>
    <div className={styles.avatar} data-portrait={avatar ? '' : undefined} aria-hidden="true">
      {avatar ? (
        /* oxlint-disable-next-line next/no-img-element -- Saved profile photos are bounded JPEG data URLs. */
        <img src={avatar} alt="" />
      ) : <Image src="/brand/noah-portfolio-silhouette.webp" width={768} height={768} alt="" unoptimized />}
    </div>
    {displayName && <p className={styles.profileName} dir="auto">{displayName}</p>}
    {children && !shared && <div className={styles.profileIdentity}>{children}</div>}
  </header>;
}

export function NoahProfileAgentGrid({ agents, shared = false }: { agents: ProfileAgent[]; shared?: boolean }) {
  const { t } = useNoahLocale();
  return <ul className={styles.profileAgentGrid}>
    {agents.map(agent => {
      const { id, name, summary, href, cover, published } = agent;
      const characterId = profileAgentCharacterId(agent);
      const character = noahCharacterOf(characterId);
      const sprite = <NoahCharacterTile character={character} size="page" />;
      const video = profileAgentCharacterVideo(agent);
      return <li key={id} data-agent-pin-id={id}>
        <Link href={href} prefetch={false} className={styles.portfolioProject} aria-label={name}>
          <h3 dir="auto">{name}</h3>
          <span className={`${styles.projectCover} ${pins.panel} ${pins.tone}`} data-topic={noahPinTopic(name, summary)} data-character-art={cover ? 'cover' : video ? 'video' : 'sprite'} aria-hidden="true">
            {cover || video ? <NoahPinMotion id={id} name={name} summary={summary} cover={cover} video={video} fallback={sprite} /> : sprite}
            {cover && <span className={styles.projectSprite}><NoahCharacterTile character={character} size="mini" /></span>}
          </span>
          {!shared && <span className={styles.projectStatus}>{t(published ? '掲載中' : '自分だけに表示')}</span>}
        </Link>
      </li>;
    })}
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
