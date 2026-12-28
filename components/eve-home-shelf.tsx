'use client';
/**
 * Eve のチャットの下に置く、小さな飾り棚（作業票 418。2026-12-29 本人の話「エージェントのタイムラインをサブにして、サブなのにめっちゃデザインかわいい、骨董みたいな」）。
 * 上から、本人に届いた成果 → その場で動く小さな Agent → つなげば使える Agent。主役はチャットなので、相談が始まったら親（noah-engineering.tsx）が隠す。
 * 読むだけの部品。押すまで、依頼も接続もしない。
 */
import Link from 'next/link';
import { Bookmark, Bot, Activity } from 'lucide-react';
import { NOAH_DISCOVER_HREF } from '@/lib/noah-page-routes';
import { noahOwnerManagementHref, legacyWorkManagementHref } from '@/lib/noah-management-routes';
import { useEffect, useState } from 'react';
import { NOAH_TEMPER_VIEW, type NoahCharacter, type NoahMotion } from '@/lib/noah-character';
import type { NoahAskItem } from '@/lib/noah-ask-view';
import { eveArrived, type EveArrived, type EveShelfAgent } from '@/lib/eve-home';
import { NOAH_WISH_CAST, noahCastCharacter } from '@/lib/noah-wish-cast';
import type { NoahInstantId } from '@/lib/noah-wish-instant';
import { noahSpeciesCharacterOf } from '@/lib/noah-species';
import NoahCharacterTile from './noah-character';
import { useNoahLocale } from './noah-locale';
import styles from './eve-home-shelf.module.css';

/** 1 段目。登録なしで、押したその場で答えが出る物だけ（ホームの先頭の 6 個と同じ）。 */
const INSTANT: readonly NoahInstantId[] = ['menu', 'split', 'cards', 'list', 'pack', 'pick'];

function Piece({ href, name, does, character, motion, delay }: { href: string; name: string; does: string; character: NoahCharacter; motion?: NoahMotion; delay: number }) {
  return <li><Link href={href} prefetch={false} className={styles.piece}>
    <NoahCharacterTile character={character} motion={motion} delay={delay} />
    <strong>{name}</strong>
    {does && <span>{does}</span>}
  </Link></li>;
}

export default function EveHomeShelf({ agents = [] }: { agents?: readonly EveShelfAgent[] }) {
  const { t, locale } = useNoahLocale();
  const [arrived, setArrived] = useState<EveArrived[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    // 成果は本人の物なので、共有の端末に残さない。画面を離れたら消し、戻ったら読み直す。
    async function read() {
      try {
        const response = await fetch('/api/noah/ask', { cache: 'no-store', signal: controller.signal });
        const data = response.ok ? await response.json() as { asks?: NoahAskItem[]; ownerScope?: string } : null;
        if (!controller.signal.aborted) setArrived(data?.ownerScope && Array.isArray(data.asks) ? eveArrived(data.asks) : []);
      } catch { if (!controller.signal.aborted) setArrived([]); }
    }
    const hide = () => setArrived([]);
    const show = (event: PageTransitionEvent) => { if (event.persisted) void read(); };
    window.addEventListener('pagehide', hide); window.addEventListener('pageshow', show);
    void read();
    return () => { controller.abort(); window.removeEventListener('pagehide', hide); window.removeEventListener('pageshow', show); };
  }, []);
  return <div className={styles.cabinet} data-eve-home-shelf>
    <section aria-labelledby="eve-arrived">
      <header className={styles.head}><h2 id="eve-arrived">{t('届いた物')}</h2><Link href="/noah/saved?tab=results" prefetch={false}>{t('すべて見る')}</Link></header>
      {arrived.length ? <ul className={styles.arrived}>{arrived.map(item => <li key={item.id}>
        <Link href={item.href} prefetch={false}><strong>{item.name}</strong>{item.text && <span>{item.text}</span>}</Link>
      </li>)}</ul> : <p className={styles.empty}>{t('頼んだ成果は、ここに届きます。')}</p>}
    </section>
    <section aria-labelledby="eve-shelf">
      <header className={styles.head}><h2 id="eve-shelf">{t('Agentの棚')}</h2><Link href={NOAH_DISCOVER_HREF} prefetch={false}>{t('NoahでAgentを探す')}</Link></header>
      <nav className={styles.noahLinks} aria-label="Noah">
        <Link href={noahOwnerManagementHref('agents')} prefetch={false}><Bot size={18} aria-hidden="true" />{t('自分のAgent')}</Link>
        <Link href={noahOwnerManagementHref('saved', { tab: 'boards' })} prefetch={false}><Bookmark size={18} aria-hidden="true" />{t('保存したもの')}</Link>
        <Link href={legacyWorkManagementHref({ view: 'activity' })} prefetch={false}><Activity size={18} aria-hidden="true" />{t('実行中')}</Link>
      </nav>
      {locale === 'ja' && <ul className={styles.board}>{INSTANT.map((id, index) => <Piece key={id} href={`/noah?helper=${id}`} name={NOAH_WISH_CAST[id].name} does={NOAH_WISH_CAST[id].does}
        character={noahCastCharacter(id)} motion={NOAH_TEMPER_VIEW[NOAH_WISH_CAST[id].temper].motion} delay={index * 400} />)}</ul>}
      {agents.length > 0 && <ul className={styles.board}>{agents.map((agent, index) => <Piece key={agent.id} href={agent.href} name={agent.name}
        does={locale === 'ja' ? agent.summaryJa : ''} character={noahSpeciesCharacterOf(agent.id, agent.topic)} delay={index * 400} />)}</ul>}
    </section>
  </div>;
}
