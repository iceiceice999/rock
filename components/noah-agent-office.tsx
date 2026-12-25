'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Monitor, Wifi } from 'lucide-react';
import type { NoahAskItem } from '@/lib/noah-ask-view';
import { agentCharacterId } from '@/lib/noah-companion';
import { noahAgentSlot } from '@/lib/noah-worn-character';
import { noahProjectHref } from '@/lib/noah-project-view';
import { NOAH_DISCOVER_HREF } from '@/lib/noah-page-routes';
import { noahMyHref } from '@/lib/noah-my-routes';
import { noahWorkHref, noahWorkState } from '@/lib/noah-work-view';
import { noahOfficePresence, noahOfficeWorks, NOAH_SPACE_PRESENCE_CHANNEL, NOAH_SPACE_PRESENCE_TTL } from '@/lib/noah-agent-office';
import NoahCompanionPortrait from './noah-companion-portrait';
import { useNoahLocale } from './noah-locale';
import { useNoahProjectShortcuts } from './noah-project-shortcuts';
import styles from './noah-agent-office.module.css';

function useOpenSpaceScreens(enabled: boolean) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (!enabled || typeof BroadcastChannel !== 'function') return;
    const screens = new Map<string, { id: string; seen: number }>();
    const channel = new BroadcastChannel(NOAH_SPACE_PRESENCE_CHANNEL);
    function update() {
      const now = Date.now();
      for (const [tab, entry] of screens) {
        if (now - entry.seen > NOAH_SPACE_PRESENCE_TTL) screens.delete(tab);
      }
      const next = new Set(Array.from(screens.values(), entry => entry.id));
      setOpen(previous => previous.size === next.size && [...next].every(id => previous.has(id)) ? previous : next);
    }
    function request() {
      if (!document.hidden) channel.postMessage('snapshot');
      update();
    }
    channel.onmessage = ({ data }) => {
      const presence = noahOfficePresence(data);
      if (!presence) return;
      if (presence.open) screens.set(presence.tab, { id: presence.id, seen: Date.now() });
      else screens.delete(presence.tab);
      update();
    };
    request();
    document.addEventListener('visibilitychange', request);
    const timer = window.setInterval(request, 15_000);
    return () => {
      document.removeEventListener('visibilitychange', request);
      window.clearInterval(timer);
      channel.close();
      setOpen(new Set());
    };
  }, [enabled]);
  return open;
}

type WorkRead = { scope: string; works: NoahAskItem[] | null };
function useOfficeWorks(scope: string | null, enabled: boolean) {
  const [result, setResult] = useState<WorkRead | null>(null);
  useEffect(() => {
    if (!scope || !enabled) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let loading = false;
    async function read() {
      if (controller.signal.aborted || document.hidden || loading || !scope) return;
      loading = true;
      window.clearTimeout(timer);
      try {
        const response = await fetch('/api/noah/ask', { cache: 'no-store', signal: controller.signal });
        const data = await response.json() as { ownerScope?: string; asks?: NoahAskItem[] };
        if (!response.ok || data.ownerScope !== scope || !Array.isArray(data.asks)) throw Error();
        if (!controller.signal.aborted) setResult({ scope, works: data.asks });
      } catch {
        if (!controller.signal.aborted) setResult({ scope, works: null });
      } finally {
        loading = false;
        if (!controller.signal.aborted) timer = window.setTimeout(read, 5000);
      }
    }
    void read();
    document.addEventListener('visibilitychange', read);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', read);
    };
  }, [scope, enabled]);
  return result?.scope === scope ? result : null;
}

export default function NoahAgentOffice({ ownerScope }: { ownerScope: string | null }) {
  const { t } = useNoahLocale();
  const office = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash === '#noah-agent-office') office.current?.scrollIntoView({ block: 'start' });
  }, []);
  const agents = useNoahProjectShortcuts();
  const open = useOpenSpaceScreens(agents.length > 0);
  const record = useOfficeWorks(ownerScope, agents.length > 0);
  const works = noahOfficeWorks(record?.works ?? []);
  const seats = agents.map(agent => {
    const work = works.get(agent.id);
    const working = work?.state === 'running' && work.finishedAt === undefined && !work.stopRequested;
    const external = open.has(agent.id);
    return { agent, work, working, external };
  });
  const seatsPerTable = 6;
  const tables = Array.from({ length: Math.ceil(seats.length / seatsPerTable) }, (_, index) =>
    seats.slice(index * seatsPerTable, (index + 1) * seatsPerTable));
  const workingCount = seats.filter(seat => seat.working).length;
  const externalCount = seats.filter(seat => seat.external).length;
  return <section className={styles.office} ref={office} id="noah-agent-office" aria-labelledby="noah-agent-office-title">
    <header className={styles.header}>
      <div>
        <h2 id="noah-agent-office-title">{t('Agentの仕事場')}</h2>
        <p>{t('このブラウザに追加したAgent')}</p>
      </div>
      {agents.length > 0 && <div className={styles.metrics}>
        {record?.works && <span>{t('作業中 {count}件', { count: workingCount })}</span>}
        {externalCount > 0 && <span>{t('提供元の画面 {count}件', { count: externalCount })}</span>}
      </div>}
    </header>
    {agents.length > 0 ? <>
      <div className={styles.room}>
        {tables.map(table => <div className={styles.tableGroup} key={table[0].agent.id}>
          <ul className={styles.table} aria-label={t('円卓')} data-noah-round-table="">
            {table.map(({ agent, work, working, external }, index) => {
              const waiting = work?.finishedAt === undefined && work?.state === 'queued';
              const stage = working ? 'working' : waiting ? 'queued' : external ? 'external' : work?.state === 'succeeded' && !work.delivery ? 'done' : 'idle';
              const status = working ? '作業中' : stage === 'external' ? '提供元の画面を表示中' :
                work ? noahWorkState(work) : record?.works ? '待機中' : record ? '仕事の状態を取得できませんでした。' : '状態を確認中';
              const start = table.length === 1 ? Math.PI / 2 : table.length === 2 ? Math.PI : -Math.PI / 2;
              const angle = start + (2 * Math.PI * index) / table.length;
              const position = {
                '--seat-x': `${50 + 34 * Math.cos(angle)}%`,
                '--seat-y': `${50 + 31 * Math.sin(angle)}%`,
              } as CSSProperties;
              return <li key={agent.id} className={styles.station} data-office-status={stage} style={position}>
                <Link className={styles.stationMain} href={noahProjectHref(agent.id)}>
                  <span className={styles.character} aria-hidden="true">
                    <NoahCompanionPortrait characterId={agentCharacterId(agent.id)} slot={noahAgentSlot(agent.id)} size={58}
                      mood={working ? 'working' : stage === 'done' ? 'ready' : 'idle'} />
                    <Monitor className={styles.monitor} size={19} strokeWidth={1.6} />
                  </span>
                  <strong>{agent.name}</strong>
                </Link>
                <output className={styles.state}>
                  {external && stage !== 'external' && <><Wifi size={13} aria-hidden="true" /><span className={styles.srOnly}>{t('提供元の画面を表示中')} </span></>}
                  {t(status)}
                </output>
              </li>;
            })}
          </ul>
          {table.some(seat => seat.work) && <ul className={styles.workLinks}>
            {table.map(({ agent, work }) => work && <li key={agent.id}>
              <Link className={styles.textLink} href={noahWorkHref(work.id)}>
                <span>{agent.name}</span>{t('仕事の詳細')}<ArrowUpRight aria-hidden="true" size={14} />
              </Link>
            </li>)}
          </ul>}
        </div>)}
      </div>
      {record && !record.works && <p className={styles.error} role="alert">{t('仕事の状態を取得できませんでした。')}</p>}
      <Link className={styles.textLink} href={noahMyHref('saved', 'boards') + '#noah-added-agents'}>{t('追加したAgentを管理')}<ArrowUpRight aria-hidden="true" size={14} /></Link>
    </> : <div className={styles.empty}>
      <p>{t('Agentを追加すると、ここに席ができます。')}</p>
      <Link className={styles.textLink} href={NOAH_DISCOVER_HREF}>{t('NoahでAgentを探す')}<ArrowUpRight aria-hidden="true" size={14} /></Link>
    </div>}
  </section>;
}
