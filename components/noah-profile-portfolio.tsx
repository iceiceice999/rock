'use client';

import Link from 'next/link';
import Image from 'next/image';
import { ArrowUpRight, Grid3X3 } from 'lucide-react';
import type { NoahProfileLink } from '@/lib/noah-profile-links';
import type { ReactNode } from 'react';
import { profileAgentCharacterVideo, type ProfileAgent } from '@/lib/noah-profile-agent-view';
import { NoahPinMotion } from './noah-art-motion';
import { useNoahLocale } from './noah-locale';
import styles from './noah-profile.module.css';

export const noahPortfolioPortrait = '/brand/noah-portfolio-silhouette.webp';

export function NoahProfileHero({ displayName, avatar, homeHref = '/noah', shared = false, children }: {
  displayName?: string; avatar?: string; homeHref?: string | null; shared?: boolean; children?: ReactNode;
}) {
  const { t } = useNoahLocale();
  return <header className={styles.profileHeader} data-noah-portfolio-hero>
    {homeHref && <Link className={styles.homeLink} href={homeHref} aria-label={t('ホーム')}>
      <Image src="/brand/noah-icon-v2.png" width={28} height={28} alt="" unoptimized />
    </Link>}
    <h1 className={styles.profileTitle}><span className={styles.visuallyHidden}>{t('プロフィール')}</span><span aria-hidden="true">PORTFOLIO</span></h1>
    <div className={styles.avatar} data-portrait={avatar ? '' : undefined} aria-hidden="true">
      {avatar ? (
        /* oxlint-disable-next-line next/no-img-element -- Saved profile photos are bounded JPEG data URLs. */
        <img src={avatar} alt="" />
      ) : <Image src={noahPortfolioPortrait} width={900} height={823} alt="" unoptimized />}
    </div>
    {displayName && <p className={styles.profileName} dir="auto">{displayName}</p>}
    {children && !shared && <div className={styles.profileIdentity}>{children}</div>}
  </header>;
}

export function NoahProfileAgentGrid({ agents, shared = false }: { agents: ProfileAgent[]; shared?: boolean }) {
  const { t } = useNoahLocale();
  return <ul className={styles.profileAgentGrid}>
    {agents.map(agent => {
      const { id, name, summary, href, cover, published, catalogTool } = agent;
      const video = profileAgentCharacterVideo(agent);
      const fallback = <span className={styles.projectPoster}>{summary || name}</span>;
      return <li key={id} data-agent-pin-id={id}>
        <Link href={href} prefetch={false} className={styles.portfolioProject}>
          <h3 dir="auto">{catalogTool ? t(name) : name}</h3>
          <span className={styles.projectCover} data-character-art={cover ? 'cover' : video ? 'video' : 'poster'} aria-hidden="true">
            <NoahPinMotion id={id} name={name} summary={summary} cover={cover} video={video}
              fallback={catalogTool && !cover && !video ? undefined : fallback} />
          </span>
          {summary && <span className={styles.projectSummary} dir="auto">{summary}</span>}
          {!shared && <span className={styles.projectStatus}>{t(catalogTool ? '掲載作品' : published ? '掲載中' : '自分だけに表示')}</span>}
        </Link>
      </li>;
    })}
  </ul>;
}

export function NoahProfileLinks({ links }: { links?: NoahProfileLink[] }) {
  const { t } = useNoahLocale();
  if (!links?.length) return null;
  return <section className={styles.profileExternalLinks} aria-labelledby="profile-links-title">
    <h2 id="profile-links-title">{t('リンク')}</h2>
    <ul>{links.map(({ label, url }, index) => <li key={`${index}:${url}`}>
      <a href={url} rel="ugc nofollow noreferrer">
        <span dir="auto">{label}<small dir="ltr">{new URL(url).hostname}</small></span>
        <ArrowUpRight size={17} aria-hidden="true" />
      </a>
    </li>)}</ul>
  </section>;
}

export function NoahPublicProfile({ displayName, avatar, agents, links }: { displayName: string; avatar?: string; agents: ProfileAgent[]; links?: NoahProfileLink[] }) {
  const { t } = useNoahLocale();
  return <main className={styles.page} data-noah-profile>
    <NoahProfileHero displayName={displayName} avatar={avatar} shared />
    <NoahProfileLinks links={links} />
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
