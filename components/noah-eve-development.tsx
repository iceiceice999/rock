'use client';
/* oxlint-disable next/no-html-link-for-pages -- Preserve the upload editor's native unsaved-changes prompt. */
import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { eveLocalStore } from '@/lib/eve-chat-local';
import { eveCloudBuildModels, eveLocalBuildModels, evePersonalBuildId } from '@/lib/eve-personal-build';
import { noahUploadPath } from '@/lib/noah-surface';
import { readOwnerScope } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-eve-development.module.css';

type Entry = { href: string; name: string; updatedAt: number; kind: '設計案' | '登録の下書き' };

async function loadDevelopment(signal: AbortSignal) {
  const get = async <T,>(path: string) => {
    const response = await fetch(path, { cache: 'no-store', signal });
    if (!response.ok) throw Error('開発中のAgentを読み込めませんでした。');
    return response.json() as Promise<T>;
  };
  const status = await get<{ ownerScope: string }>('/api/noah/eve-chat');
  const owner = readOwnerScope(status.ownerScope);
  if (!owner) throw Error('アカウントを確認できませんでした。');
  const [drafts, designs] = await Promise.allSettled([
    (async (): Promise<Entry[]> => {
      const data = await get<{ ownerScope: string; drafts: { id: string; name: string; updatedAt: number; adapter?: string }[] }>('/api/noah/drafts');
      if (data.ownerScope !== owner) throw Error('アカウントが変わりました。');
      return data.drafts.map(({ id, adapter, name, updatedAt }) => ({
        name, updatedAt, kind: '登録の下書き',
        href: noahUploadPath('', id, adapter && adapter !== 'source' ? 'connect' : 'create') + '#engineering-work',
      }));
    })(),
    (async (): Promise<Entry[]> => {
      const saved = await get<{ ownerScope: string; agents: { id: string }[] }>('/api/noah/personal-agents');
      if (saved.ownerScope !== owner) throw Error('アカウントが変わりました。');
      const completed = new Set(saved.agents.map(agent => agent.id));
      const proposals = await eveLocalStore().listDesigns(owner);
      const choices = [...eveCloudBuildModels, ...eveLocalBuildModels];
      const pending = await Promise.all(proposals.map(async ({ id, chatId, name, updatedAt }): Promise<Entry | null> => {
        if (completed.has(id) || (await Promise.all(choices.map(choice => evePersonalBuildId(id, choice)))).some(key => completed.has(key))) return null;
        return { name, updatedAt, kind: '設計案', href: `/noah/engineering?${new URLSearchParams({ eveChat: chatId })}#eve-imported-${encodeURIComponent(id)}` };
      }));
      return pending.filter((entry): entry is Entry => entry !== null);
    })(),
  ]);
  const current = await get<{ ownerScope: string }>('/api/noah/eve-chat');
  if (current.ownerScope !== owner) throw Error('アカウントが変わりました。');
  return {
    entries: [drafts, designs].flatMap(result => result.status === 'fulfilled' ? result.value : []).sort((a, b) => b.updatedAt - a.updatedAt),
    partial: drafts.status === 'rejected' || designs.status === 'rejected',
  };
}

export default function NoahEveDevelopment() {
  const { t } = useNoahLocale();
  const details = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof loadDevelopment>> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const openFromLink = () => { if (window.location.hash === '#eve-development' && details.current) details.current.open = true; };
    openFromLink();
    window.addEventListener('hashchange', openFromLink);
    return () => window.removeEventListener('hashchange', openFromLink);
  }, []);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
    void loadDevelopment(signal).then(data => {
      if (!controller.signal.aborted) setResult(data);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape' || !details.current?.open || !details.current.contains(document.activeElement)) return;
      details.current.open = false;
      details.current.querySelector('summary')?.focus();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      controller.abort();
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);
  return <details ref={details} id="eve-development" className={styles.menu} onToggle={event => {
    setOpen(event.currentTarget.open);
    if (!event.currentTarget.open) { setResult(null); setFailed(false); }
  }}>
    <summary>{t('開発中のAgent')}<ChevronDown size={16} aria-hidden="true" /></summary>
    <div className={styles.panel}>
      {failed || result?.partial ? <output>{t('開発中のAgentの一部を読み込めませんでした。開き直して再試行できます。')}</output> : null}
      {!result && !failed && open && <output>{t('読み込み中…')}</output>}
      {result && !result.partial && result.entries.length === 0 && <p>{t('開発中のAgentはありません。')}</p>}
      {!!result?.entries.length && <ul>
        {result.entries.map(entry => <li key={entry.href}>
          <a href={entry.href}><strong>{entry.name}</strong><small>{t(entry.kind)}</small></a>
        </li>)}
      </ul>}
    </div>
  </details>;
}
