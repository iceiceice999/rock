'use client';

import { useEffect, useState } from 'react';
import { Grid3X3 } from 'lucide-react';
import Link from 'next/link';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { NOAH_OWNER_PROFILE_HREF } from '@/lib/noah-management-routes';
import type { NoahUpload } from '@/lib/noah-agent-store';
import { noahPrivateCoverUrl } from '@/lib/noah-cover';
import { profilePortfolioTools, profilePublishedAgents, type ProfileAgent } from '@/lib/noah-profile-agent-view';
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

async function loadAgents(ownerScope: string, browserOwned: boolean, signal: AbortSignal): Promise<{ agents: ProfileAgent[]; incomplete: boolean }> {
  const [uploadResult, personalResult, packageResult] = await Promise.allSettled([
    ownerList<NoahUpload>('agents', 'agents', ownerScope, signal),
    ownerList<PersonalAgent>('personal-agents', 'agents', ownerScope, signal),
    browserOwned ? [] : ownerList<StoredSkyToolPackage>('publisher', 'packages', ownerScope, signal),
  ]);
  const uploads = uploadResult.status === 'fulfilled' ? uploadResult.value : [];
  const personal = personalResult.status === 'fulfilled' ? personalResult.value : [];
  const packages = packageResult.status === 'fulfilled' ? packageResult.value : [];
  const readyUploads = uploads.filter(item => item.uploadState === 'ready');
  const uploadsByPublication = new Map(readyUploads.map(item => [noahPublicationAgentId(ownerScope, item.id), item.id]));
  const published = profilePublishedAgents(packages).map(agent => {
    const uploadId = uploadsByPublication.get(agent.id);
    return uploadId ? { ...agent, href: `/noah/agents/${encodeURIComponent(uploadId)}` } : agent;
  });
  const publishedIds = new Set(published.map(agent => agent.id));
  const agents = [
    ...published,
    ...readyUploads.filter(item => !publishedIds.has(noahPublicationAgentId(ownerScope, item.id)))
      .map(({ id, manifest }) => ({ id, name: manifest.name, summary: manifest.summary,
        href: `/noah/agents/${encodeURIComponent(id)}`,
        cover: manifest.cover && { type: manifest.cover.type, url: noahPrivateCoverUrl(id) },
      })),
    ...personal.map(agent => ({ ...agent, id: `eve-${agent.id}`, characterId: agent.id, href: `/noah/engineering?${new URLSearchParams({ personal: agent.id })}` })),
  ];
  return { agents, incomplete: [uploadResult, personalResult, packageResult].some(result => result.status === 'rejected') };
}

export default function NoahProfileAgents() {
  const { profile } = useNoahProfile();
  return profile ? <AuthoredAgents key={profile.ownerScope} ownerScope={profile.ownerScope} browserOwned={profile.browserOwned} /> : null;
}

export function AuthoredAgents({ ownerScope, browserOwned = false, portfolioTools = [], onPortfolioTool, saving = false, portfolioError }: {
  ownerScope: string; browserOwned?: boolean; portfolioTools?: string[];
  onPortfolioTool?: (id: string, included: boolean) => void; saving?: boolean; portfolioError?: string;
}) {
  const { t } = useNoahLocale();
  const [result, setResult] = useState<Awaited<ReturnType<typeof loadAgents>> | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]);
    void loadAgents(ownerScope, browserOwned, signal).then(data => {
      if (!controller.signal.aborted) setResult(data);
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ agents: [], incomplete: true });
    });
    return () => controller.abort();
  }, [ownerScope, browserOwned, attempt]);

  const agents = [...profilePortfolioTools.filter(tool => portfolioTools.includes(tool.id)), ...(result?.agents ?? [])];
  return <section className={styles.profileAgents} aria-labelledby="profile-agents-title">
    <div className={styles.profileAgentsHeader}>
      <h2 id="profile-agents-title"><Grid3X3 size={19} aria-hidden="true" />{t('作成したAgent')}</h2>
      {onPortfolioTool && <details className={styles.portfolioPicker}>
        <summary className={styles.profileAgentAction}>{t('掲載作品を選ぶ')}</summary>
        <div>
          {profilePortfolioTools.map(tool => <label key={tool.id}>
            <input type="checkbox" checked={portfolioTools.includes(tool.id)} disabled={saving}
              onChange={event => onPortfolioTool(tool.id, event.target.checked)} />
            {t(tool.name)}
          </label>)}
        </div>
      </details>}
    </div>
    {portfolioError && <p role="alert" className={styles.projectSummary}>{t(portfolioError)}</p>}
    {agents.length > 0 && <NoahProfileAgentGrid agents={agents} />}
    {result === null && <output>{t('読み込み中…')}</output>}
    {result?.incomplete && <div className={styles.projectSummary}>
      <output>{t(agents.length ? '一部のAgentを読み込めませんでした。' : '作成したAgentを読み込めませんでした。')}</output>
      <button type="button" className={styles.profileAgentAction} onClick={() => setAttempt(n => n + 1)}>{t('読み直す')}</button>
    </div>}
    {result && !result.incomplete && agents.length === 0 && <div className={styles.profileAgentsEmpty}>
      {browserOwned ? <>
        <p>{t('別の保存先で作ったAgentは、作成時と同じアカウントまたはブラウザで開けます。')}</p>
        <Link className={styles.profileAgentAction} href={noahEsimAccessHref(NOAH_OWNER_PROFILE_HREF)}>{t('eSIMの利用案内')}</Link>
      </> : <p>{t('作成したAgentがここに並びます。')}</p>}
    </div>}
  </section>;
}
