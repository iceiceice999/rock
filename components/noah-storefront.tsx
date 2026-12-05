'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRef, useState, type MouseEvent } from 'react';
import {
  ArrowLeft, ArrowRight, Bot, Braces, CircleDollarSign, CircleHelp, Database, GraduationCap,
  Image as ImageIcon, Languages, LayoutGrid, ListTodo, Pause, Play, PlugZap, Search, Sparkles,
} from 'lucide-react';
import type { NoahAgentCard } from '@/lib/noah-agent-cards';
import { noahCardHref } from '@/lib/noah-project-view';
import { noahReadyDetailHref } from '@/lib/noah-ready-view';
import { NOAH_PROBLEM_FILTERS, NOAH_STORE_GUIDES, noahStoreFilterHref, type NoahProblemFilter } from '@/lib/noah-storefront';
import { NoahPinMotion } from './noah-art-motion';
import NoahHomeCommunity from './noah-store-community-home';
import { NoahHomeBlog, NoahHomeContests } from './noah-store-editorial-home';
import styles from './noah-storefront.module.css';

const problemIcons = [LayoutGrid, PlugZap, Sparkles, CircleDollarSign, Braces, Search, ListTodo,
  GraduationCap, CircleHelp, Database, ImageIcon, Languages, Bot, CircleHelp] as const;

function cardHref(card: NoahAgentCard, params: Record<string, string>) {
  return noahCardHref(card, params) ?? noahReadyDetailHref(card.id);
}

function CardPicture({ card, tone = 0 }: { card: NoahAgentCard; tone?: number }) {
  return <NoahPinMotion id={card.id} name={card.name} summary={card.summary}
    cover={card.marketplace?.cover}
    diagram={card.pin ? { scene: card.pin.scene, tone } : undefined}
    video={card.pinVideo} />;
}

function GuideRail({ firstCard, params }: { firstCard?: NoahAgentCard; params: Record<string, string> }) {
  const rail = useRef<HTMLDivElement>(null);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const [playing, setPlaying] = useState<string | null>(null);
  const move = (direction: -1 | 1) => rail.current?.scrollBy({ left: direction * 532, behavior: 'smooth' });
  function toggle(id: string) {
    const target = videos.current.get(id);
    if (!target) return;
    for (const [key, video] of videos.current) if (key !== id) { video.pause(); if (playing === key) setPlaying(null); }
    if (target.paused) { void target.play().then(() => setPlaying(id)).catch(() => setPlaying(null)); }
    else { target.pause(); setPlaying(null); }
  }
  const guides = [
    ...NOAH_STORE_GUIDES,
    { id: 'ready-agent', title: '接続できるAgentを試す', summary: '今の環境で試せるAgentを選ぶ。',
      href: noahStoreFilterHref({ id: 'ready', title: 'Ready to connect', summary: '', source: 'noah' }, new URLSearchParams(params)), video: null, captions: null },
  ];
  return <section className={styles.hero} aria-label="Noahの使い方">
    <div className={styles.railControls}>
      <button type="button" aria-label="前のガイド" onClick={() => move(-1)}><ArrowLeft size={20}/></button>
      <button type="button" aria-label="次のガイド" onClick={() => move(1)}><ArrowRight size={20}/></button>
    </div>
    <div className={styles.guideRail} ref={rail}>
      {guides.map((guide, index) => <article className={styles.guideCard} key={guide.id}>
        <div className={styles.guideMedia}>
          {guide.video ? <video ref={node => { if (node) videos.current.set(guide.id, node); else videos.current.delete(guide.id); }}
            poster={guide.video.replace(/\.mp4$/, '-cover.jpg')} muted playsInline loop preload={index === 0 ? 'metadata' : 'none'} aria-label={`${guide.title}の説明動画`}
            onEnded={() => setPlaying(null)} onPause={() => setPlaying(value => value === guide.id ? null : value)}>
            <source src={guide.video} type="video/mp4"/>
            {guide.captions && <track kind="captions" src={guide.captions} srcLang="ja" label="日本語" default/>}
          </video> : guide.id === 'claude-mcp' ? <Image unoptimized className={styles.guidePoster} src="/noah/store-guides/claude-mcp-cover.jpg" fill sizes="(max-width: 600px) 84vw, 512px" alt=""/> : guide.id === 'ready-agent' && firstCard ? <CardPicture card={firstCard}/> : <span className={styles.guideFallback}><PlugZap aria-hidden="true"/></span>}
          {guide.video && <button className={styles.play} type="button" onClick={() => toggle(guide.id)}
            aria-label={`${guide.title}の動画を${playing === guide.id ? '一時停止' : '再生'}`}>
            {playing === guide.id ? <Pause size={18} fill="currentColor"/> : <Play size={18} fill="currentColor"/>}
          </button>}
        </div>
        <h2>{guide.title}</h2>
        <p className={styles.guideSummary} id={`guide-summary-${guide.id}`}>{guide.summary}</p>
        <Link className={styles.guideCoverLink} href={guide.href} aria-label={`${guide.title}を開く`} aria-describedby={`guide-summary-${guide.id}`}/>
      </article>)}
    </div>
  </section>;
}

function Pricing() {
  return <section className={styles.pricing} aria-labelledby="noah-esim-offer">
    <p className={styles.status}>提供準備中</p>
    <h2 id="noah-esim-offer"><span>継続利用のeSIM</span><strong>月800円 <small>（予定）</small></strong></h2>
    <p>初回体験は無料。標準5件のAgent接続枠を検討中です。外部サービスの利用料は別途です。</p>
    <div className={styles.pricingActions}>
      <Link href="/noah/esim#conditions">料金・接続条件を見る</Link>
      <Link href="/noah/guides/how-to-use-noah">初回の使い方</Link>
    </div>
  </section>;
}

function ProblemGrid({ params, onChoose }: { params: Record<string, string>; onChoose: (filter: NoahProblemFilter) => void }) {
  function select(event: MouseEvent<HTMLAnchorElement>, filter: NoahProblemFilter) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onChoose(filter);
  }
  return <section className={styles.problems} aria-labelledby="noah-problem-title">
    <header className={styles.sectionHead}><h2 id="noah-problem-title"><Link href="/noah/pain">Start from a problem</Link></h2></header>
    <div className={styles.problemGrid}>{NOAH_PROBLEM_FILTERS.map((filter, index) => {
      const Icon = problemIcons[index];
      return <Link key={filter.id} href={noahStoreFilterHref(filter, new URLSearchParams(params))}
        onClick={event => select(event, filter)}>
        <Icon size={22} strokeWidth={1.8} aria-hidden="true"/><strong>{filter.title}</strong><span>{filter.summary}</span>
      </Link>;
    })}</div>
  </section>;
}

function AgentShelf({ title, cards, portrait, params }: { title: string; cards: readonly NoahAgentCard[]; portrait?: boolean; params: Record<string, string> }) {
  if (!cards.length) return null;
  return <section className={styles.agentShelf} data-portrait={portrait || undefined} aria-labelledby={`noah-${title.toLowerCase().replaceAll(' ', '-')}`}>
    <header className={styles.sectionHead}><h2 id={`noah-${title.toLowerCase().replaceAll(' ', '-')}`}>{title}</h2><Link href="/noah#noah-collection">すべて見る</Link></header>
    <div className={styles.agentRow}>{cards.map((card, index) => <article key={card.feedbackId ?? card.id}>
      <Link href={cardHref(card, params)}>
        <span className={styles.agentMedia}><CardPicture card={card} tone={index}/></span>
        <strong>{card.pinVideo ? card.name : card.pin?.title ?? card.name}</strong>
        {card.provider && <small>{card.provider}</small>}
      </Link>
    </article>)}</div>
  </section>;
}

export default function NoahStorefront({ cards, params, onChoose }: {
  cards: readonly NoahAgentCard[];
  params: Record<string, string>;
  onChoose: (filter: NoahProblemFilter) => void;
}) {
  const identities = new Set<string>();
  const unique = cards.filter(card => { const id = card.feedbackId ?? card.id; if (identities.has(id)) return false; identities.add(id); return true; });
  const trending = unique.slice(0, 4);
  const recommended = unique.slice(4, 7);
  return <div className={styles.storefront} data-noah-storefront>
    <GuideRail firstCard={unique[0]} params={params}/>
    <Pricing/>
    <ProblemGrid params={params} onChoose={onChoose}/>
    <AgentShelf title="TRENDING" cards={trending} portrait params={params}/>
    <AgentShelf title="RECOMMENDED FOR YOU" cards={recommended} params={params}/>
    <NoahHomeCommunity cards={unique}/>
    <NoahHomeBlog/>
    <NoahHomeContests/>
  </div>;
}
