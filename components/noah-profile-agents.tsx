'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Grid3X3, Plus } from 'lucide-react';
import { isNoahAgentPackage } from '@/lib/noah-agent-package-view';
import type { NoahUpload } from '@/lib/noah-agent-store';
import { noahPrivateCoverUrl, noahReleaseCoverUrl } from '@/lib/noah-cover';
import { noahMarketplaceHref } from '@/lib/noah-marketplace-view';
import { noahPublicationAgentId } from '@/lib/noah-publication-form';
import type { StoredSkyToolPackage } from '@/lib/sky-tool-package-store';
import { NoahAgentPin } from './noah-agent-pin';
import type { NoahCoverView } from './noah-art-motion';
import { useNoahLocale } from './noah-locale';
import styles from './noah-profile.module.css';

type PersonalAgent = { id: string; name: string; summary: string };
type ProfileAgent = { id: string; name: string; summary: string; href: string; cover?: NoahCoverView; published?: boolean };

async function ownerList<T>(path: string, field: 'agents' | 'packages', ownerScope: string, signal: AbortSignal): Promise<T[]> {
  const response = await fetch(`/api/noah/${path}`, { cache: 'no-store', signal });
  if (!response.ok) throw Error('Agent list unavailable');
  const data = await response.json() as { ownerScope?: string } & Partial<Record<typeof field, T[]>>;
  const list = data[field];
  if (data.ownerScope !== ownerScope || !Array.isArray(list)) throw Error('Agent list owner mismatch');
  return list;
}

async function loadAgents(ownerScope: string, signal: AbortSignal): Promise<ProfileAgent[]> {
  const [uploads, personal, packages] = await Promise.all([
    ownerList<NoahUpload>('agents', 'agents', ownerScope, signal),
    ownerList<PersonalAgent>('personal-agents', 'agents', ownerScope, signal),
    ownerList<StoredSkyToolPackage>('publisher', 'packages', ownerScope, signal),
  ]);
  const published = new Map<string, ProfileAgent>();
  for (const item of packages) {
    const { manifest, manifestSha256, packageKey } = item;
    if (!item.installable || !isNoahAgentPackage(manifest) || published.has(manifest.id)) continue;
    published.set(manifest.id, { id: manifest.id, name: manifest.name, summary: manifest.summary,
      href: noahMarketplaceHref({ package: packageKey }), published: true,
      cover: manifest.cover && { type: manifest.cover.type, url: noahReleaseCoverUrl(packageKey, manifestSha256, true) },
    });
  }
  return [
    ...published.values(),
    ...uploads.filter(item => item.uploadState === 'ready' && !published.has(noahPublicationAgentId(ownerScope, item.id)))
      .map(({ id, manifest }) => ({ id, name: manifest.name, summary: manifest.summary,
        href: `/noah/agents/${encodeURIComponent(id)}`,
        cover: manifest.cover && { type: manifest.cover.type, url: noahPrivateCoverUrl(id) },
      })),
    ...personal.map(agent => ({ ...agent, id: `eve-${agent.id}`, href: `/noah/engineering?${new URLSearchParams({ personal: agent.id })}` })),
  ];
}

export default function NoahProfileAgents({ ownerScope }: { ownerScope: string }) {
  const { t } = useNoahLocale();
  const [agents, setAgents] = useState<ProfileAgent[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]);
    void loadAgents(ownerScope, signal).then(items => {
      if (!controller.signal.aborted) setAgents(items);
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [ownerScope, attempt]);

  return <section className={styles.profileAgents} aria-labelledby="profile-agents-title">
    <div className={styles.profileAgentsHeader}>
      <h2 id="profile-agents-title"><Grid3X3 size={19} aria-hidden="true" />{t('作成したAgent')}</h2>
      <Link href="/noah/engineering" className={styles.profileAgentAction}><Plus size={17} aria-hidden="true" />{t('自分のAgentを作る')}</Link>
    </div>
    {error ? <div className={styles.error} role="alert">
      {t('作成したAgentを読み込めませんでした。')}
      <button type="button" className={styles.profileAgentAction} onClick={() => { setError(false); setAttempt(n => n + 1); }}>{t('読み直す')}</button>
    </div> : agents === null ? <output>{t('読み込み中…')}</output> : agents.length === 0 ?
      <p className={styles.profileAgentsEmpty}>{t('作成したAgentがここに並びます。')}</p> :
      <ul className={styles.profileAgentGrid}>
        {agents.map(({ published, ...agent }) => <NoahAgentPin key={agent.id} {...agent} shape={1} plain prefetch={false}
          meta={t(published ? '掲載中' : '自分だけに表示')} />)}
      </ul>}
  </section>;
}
