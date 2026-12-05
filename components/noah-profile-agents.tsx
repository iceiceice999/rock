'use client';

import { useEffect, useState } from 'react';
import { Grid3X3 } from 'lucide-react';
import type { NoahUpload } from '@/lib/noah-agent-store';
import { noahPrivateCoverUrl } from '@/lib/noah-cover';
import { profilePublishedAgents, type ProfileAgent } from '@/lib/noah-profile-agent-view';
import { noahPublicationAgentId } from '@/lib/noah-publication-form';
import type { StoredSkyToolPackage } from '@/lib/sky-tool-package-store';
import { NoahProfileAgentGrid } from './noah-profile-portfolio';
import { useNoahProfile } from './use-noah-profile';
import { useNoahLocale } from './noah-locale';
import styles from './noah-profile.module.css';

type PersonalAgent = { id: string; name: string; summary: string };

async function ownerList<T>(path: string, field: 'agents' | 'packages', ownerScope: string, signal: AbortSignal): Promise<T[]> {
  const response = await fetch(`/api/noah/${path}`, { cache: 'no-store', signal });
  if (!response.ok) throw Error('Agent list unavailable');
  const data = await response.json() as { ownerScope?: string } & Partial<Record<typeof field, T[]>>;
  const list = data[field];
  if (data.ownerScope !== ownerScope || !Array.isArray(list)) throw Error('Agent list owner mismatch');
  return list;
}

async function loadAgents(ownerScope: string, browserOwned: boolean, signal: AbortSignal): Promise<ProfileAgent[]> {
  const [uploads, personal, packages] = await Promise.all([
    ownerList<NoahUpload>('agents', 'agents', ownerScope, signal),
    ownerList<PersonalAgent>('personal-agents', 'agents', ownerScope, signal),
    browserOwned ? [] : ownerList<StoredSkyToolPackage>('publisher', 'packages', ownerScope, signal),
  ]);
  const readyUploads = uploads.filter(item => item.uploadState === 'ready');
  const uploadsByPublication = new Map(readyUploads.map(item => [noahPublicationAgentId(ownerScope, item.id), item.id]));
  const published = profilePublishedAgents(packages).map(agent => {
    const uploadId = uploadsByPublication.get(agent.id);
    return uploadId ? { ...agent, href: `/noah/agents/${encodeURIComponent(uploadId)}` } : agent;
  });
  const publishedIds = new Set(published.map(agent => agent.id));
  return [
    ...published,
    ...readyUploads.filter(item => !publishedIds.has(noahPublicationAgentId(ownerScope, item.id)))
      .map(({ id, manifest }) => ({ id, name: manifest.name, summary: manifest.summary,
        href: `/noah/agents/${encodeURIComponent(id)}`,
        cover: manifest.cover && { type: manifest.cover.type, url: noahPrivateCoverUrl(id) },
      })),
    ...personal.map(agent => ({ ...agent, id: `eve-${agent.id}`, characterId: agent.id, href: `/noah/engineering?${new URLSearchParams({ personal: agent.id })}` })),
  ];
}

export default function NoahProfileAgents() {
  const { profile } = useNoahProfile();
  return profile ? <AuthoredAgents key={profile.ownerScope} ownerScope={profile.ownerScope} browserOwned={profile.browserOwned} /> : null;
}

export function AuthoredAgents({ ownerScope, browserOwned = false }: { ownerScope: string; browserOwned?: boolean }) {
  const { t } = useNoahLocale();
  const [agents, setAgents] = useState<ProfileAgent[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]);
    void loadAgents(ownerScope, browserOwned, signal).then(items => {
      if (!controller.signal.aborted) setAgents(items);
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [ownerScope, browserOwned, attempt]);

  return <section className={styles.profileAgents} aria-labelledby="profile-agents-title">
    <div className={styles.profileAgentsHeader}>
      <h2 id="profile-agents-title"><Grid3X3 size={19} aria-hidden="true" />{t('作成したAgent')}</h2>
    </div>
    {error ? <div className={styles.error} role="alert">
      {t('作成したAgentを読み込めませんでした。')}
      <button type="button" className={styles.profileAgentAction} onClick={() => { setError(false); setAttempt(n => n + 1); }}>{t('読み直す')}</button>
    </div> : agents === null ? <output>{t('読み込み中…')}</output> : agents.length === 0 ?
      <p className={styles.profileAgentsEmpty}>{t('作成したAgentがここに並びます。')}</p> :
      <NoahProfileAgentGrid agents={agents} />}
  </section>;
}
