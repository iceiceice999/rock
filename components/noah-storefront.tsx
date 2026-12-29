'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  ArrowLeft, ArrowRight, Bot, Braces, CircleDollarSign, CircleHelp, Database, GraduationCap,
  Image as ImageIcon, Languages, LayoutGrid, ListTodo, Pause, Play, PlugZap, Search, Sparkles,
} from 'lucide-react';
import type { NoahAgentCard } from '@/lib/noah-agent-cards';
import { noahCardHref } from '@/lib/noah-project-view';
import { noahEsimMonthlyYenText } from '@/lib/noah-esim-price';
import { noahReadyDetailHref } from '@/lib/noah-ready-view';
import { NOAH_COMPANY_ROLE, NOAH_PROBLEM_FILTERS, NOAH_STORE_GUIDES, noahStoreFilterHref, type NoahProblemFilter } from '@/lib/noah-storefront';
import { useNoahLocale } from './noah-locale';
import { useEsimCancellationAvailable } from './use-esim-cancellation';
import { NoahPinMotion } from './noah-art-motion';
import NoahHomeCommunity from './noah-store-community-home';
import { NoahHomeBlog, NoahHomeContests } from './noah-store-editorial-home';
import { engineeringEveHref } from '@/lib/noah-engineering-eve';
import { NoahCardExamples } from './noah-featured-cards';
import guideStyle from './noah-store-guide.module.css';
import styles from './noah-storefront.module.css';

const LearnGuide = dynamic(() => import('./noah-learn-guide'));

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
  const { locale, t } = useNoahLocale();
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
  const workshop = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const openWorkshop = () => {
      if (window.location.hash !== '#eve-workshop' || !workshop.current) return;
      workshop.current.open = true;
      workshop.current.scrollIntoView?.({ block: 'nearest' });
    };
    openWorkshop();
    window.addEventListener('hashchange', openWorkshop);
    return () => window.removeEventListener('hashchange', openWorkshop);
  }, []);
  const guides = [
    ...NOAH_STORE_GUIDES,
    { id: 'ready-agent', title: '接続できるAgentを試す', summary: '今の環境で試せるAgentを選ぶ。',
      href: noahStoreFilterHref({ id: 'ready', title: '接続できる', summary: '', source: 'noah' }, new URLSearchParams(params)), video: null, captions: null },
  ];
  return <section className={styles.hero} aria-label={t('Noahの使い方')}>
    <div className={styles.railControls}>
      <button type="button" aria-label={t('前のガイド')} onClick={() => move(-1)}><ArrowLeft size={20}/></button>
      <button type="button" aria-label={t('次のガイド')} onClick={() => move(1)}><ArrowRight size={20}/></button>
    </div>
    <div className={styles.guideRail} ref={rail}>
      {guides.map((guide, index) => {
        const title = t(guide.title);
        return <article className={styles.guideCard} key={guide.id}>
          <div className={styles.guideMedia}>
            {guide.video ? <video ref={node => { if (node) videos.current.set(guide.id, node); else videos.current.delete(guide.id); }}
              poster={guide.video.replace(/\.mp4$/, '-cover.jpg')} muted playsInline loop preload={index === 0 ? 'metadata' : 'none'} aria-label={t('{title}の説明動画', { title })}
              onEnded={() => setPlaying(null)} onPause={() => setPlaying(value => value === guide.id ? null : value)}>
              <source src={guide.video} type="video/mp4"/>
              {guide.captions && <track kind="captions" src={guide.captions} srcLang="ja" label={t('日本語字幕')} default={locale === 'ja'}/>}
            </video> : guide.id === 'claude-mcp' ? <Image unoptimized className={styles.guidePoster} src="/noah/store-guides/claude-mcp-cover.jpg" fill sizes="(max-width: 600px) 84vw, 512px" alt=""/> : guide.id === 'ready-agent' && firstCard ? <CardPicture card={firstCard}/> : <span className={styles.guideFallback}><PlugZap aria-hidden="true"/></span>}
            {guide.video && <button className={styles.play} type="button" onClick={() => toggle(guide.id)}
              aria-label={t(playing === guide.id ? '{title}の動画を一時停止' : '{title}の動画を再生', { title })}>
              {playing === guide.id ? <Pause size={18} fill="currentColor"/> : <Play size={18} fill="currentColor"/>}
            </button>}
          </div>
          <h2>{title}</h2>
          <p className={styles.guideSummary} id={`guide-summary-${guide.id}`}>{t(guide.summary)}</p>
          <Link className={styles.guideCoverLink} href={guide.href}
            scroll={guide.id === 'agent-gif' || guide.id === 'claude-mcp' ? false : undefined}
            onClick={event => {
              if (guide.id !== 'eve-workshop' || !workshop.current || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              workshop.current.open = true;
              workshop.current.querySelector('summary')?.focus();
              workshop.current.scrollIntoView?.({ block: 'nearest' });
            }} aria-label={t('{title}を開く', { title })} aria-describedby={`guide-summary-${guide.id}`}/>
        </article>;
      })}
    </div>
    {params.guide && <LearnGuide guide={params.guide} />}
    <details ref={workshop} id="eve-workshop" className={styles.workshop}>
      <summary>{t('EveでAgentを作る')}</summary>
      <div className={guideStyle.guideBody}>
        <section><p className={guideStyle.kicker}>{t('入力する願い')}</p><h2>{t('会議メモから次の仕事を取り出したい')}</h2>
          <p>{t('誰が使うか、入力する会議メモ、終わりと判断する成果をEveに伝えます。このページを開いただけでは発注されません。')}</p></section>
        <div className={guideStyle.threeSteps}>
          <section><span>1</span><h3>{t('願いを伝える')}</h3><p>{t('担当者と期限を抽出し、不明な項目は「確認が必要」と残す、と指定します。')}</p></section>
          <section><span>2</span><h3>{t('Eveが下書きする')}</h3><p>{t('入力、返す成果、利用条件を持つAgentの設計案を返します。')}</p></section>
          <section><span>3</span><h3>{t('人が選ぶ')}</h3><p>{t('内容を編集・取消できます。「この設計で自分用Agentを作る」を押すまでは保存しません。')}</p></section>
        </div>
        <Link className={guideStyle.primary} href={engineeringEveHref('create', locale)}>{t('Eveで下書きを始める')}</Link>
      </div>
    </details>
    <Link className={styles.helpLink} href="/noah/learn?guide=help" scroll={false}><CircleHelp size={18} aria-hidden="true"/>{t('使い方・制限')}</Link>
  </section>;
}

function Pricing() {
  const { t, locale } = useNoahLocale();
  const cancellation = useEsimCancellationAvailable();
  return <section data-eye-lock="price" className={styles.pricing} aria-labelledby="noah-esim-offer">
    <p className={styles.status}>{t('提供準備中')}</p>
    <h2 id="noah-esim-offer"><span>{t('継続利用のeSIM')}</span><strong>{t('月{yen}円', { yen: noahEsimMonthlyYenText(locale) })} <small>{t('（予定）')}</small></strong></h2>
    <p>{t('初回体験は無料。標準5件のAgent接続枠を検討中です。外部サービスの利用料は別途です。')}</p>
    {cancellation && <p>{t('いつでも解約できます')}</p>}
    <div className={styles.pricingActions}>
      <Link href="/noah/esim#conditions">{t('料金・接続条件を見る')}</Link>
      <Link href="/noah/guides/how-to-use-noah">{t('初回の使い方')}</Link>
      {cancellation && <Link href="/noah/esim#esim-cancel">{t('解約の手続きへ')}</Link>}
    </div>
  </section>;
}

function ProblemGrid({ params, onChoose }: { params: Record<string, string>; onChoose?: (filter: NoahProblemFilter) => void }) {
  const { t } = useNoahLocale();
  function select(event: MouseEvent<HTMLAnchorElement>, filter: NoahProblemFilter) {
    if (!onChoose || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onChoose(filter);
  }
  return <section className={styles.problems} aria-labelledby="noah-problem-title">
    <header className={styles.sectionHead}><h2 id="noah-problem-title"><Link href="/noah/pain">{t('困りごとから選ぶ')}</Link></h2></header>
    <div className={styles.problemGrid}>{NOAH_PROBLEM_FILTERS.map((filter, index) => {
      const Icon = problemIcons[index];
      return <Link key={filter.id} href={noahStoreFilterHref(filter, new URLSearchParams(params))}
        onClick={event => select(event, filter)}>
        <Icon size={22} strokeWidth={1.8} aria-hidden="true"/><strong>{t(filter.title)}</strong><span>{t(filter.summary)}</span>
      </Link>;
    })}</div>
    <NoahCardExamples />
  </section>;
}

function CompanyRole() {
  const { t } = useNoahLocale();
  return <p className={styles.companyRole} data-noah-company-role="">{t(NOAH_COMPANY_ROLE)}</p>;
}

function AgentShelf({ id, title, cards, portrait, params }: { id: string; title: string; cards: readonly NoahAgentCard[]; portrait?: boolean; params: Record<string, string> }) {
  const { t } = useNoahLocale();
  if (!cards.length) return null;
  return <section className={styles.agentShelf} data-portrait={portrait || undefined} aria-labelledby={`noah-${id}`}>
    <header className={styles.sectionHead}><h2 id={`noah-${id}`}>{t(title)}</h2><Link href="/noah#noah-collection">{t('すべて見る')}</Link></header>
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
  onChoose?: (filter: NoahProblemFilter) => void;
}) {
  const identities = new Set<string>();
  const unique = cards.filter(card => { const id = card.feedbackId ?? card.id; if (identities.has(id)) return false; identities.add(id); return true; });
  const trending = unique.slice(0, 4);
  const recommended = unique.slice(4, 7);
  return <div className={styles.storefront} data-noah-storefront>
    <GuideRail firstCard={unique[0]} params={params}/>
    <Pricing/>
    <ProblemGrid params={params} onChoose={onChoose}/>
    <AgentShelf id="trending" title="人気のAgent" cards={trending} portrait params={params}/>
    <AgentShelf id="recommended-for-you" title="あなたへのおすすめ" cards={recommended} params={params}/>
    <NoahHomeCommunity cards={unique}/>
    <NoahHomeBlog/>
    <NoahHomeContests/>
    <CompanyRole/>
  </div>;
}
