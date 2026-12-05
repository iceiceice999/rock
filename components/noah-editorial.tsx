'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Clipboard, X } from 'lucide-react';
import { useNoahLocale } from './noah-locale';
import {
  NOAH_EDITORIAL_CATEGORIES, noahArticleMinutes, noahArticlesInCategory, noahContestDateLabel,
  noahContestPhase, noahFeaturedArticle, noahPublishedArticles, noahText,
  type NoahArticle, type NoahContest, type NoahEditorialCategory,
} from '@/lib/noah-editorial';
import type { NoahContestEligibleAgent, NoahContestEntry, NoahPublicContestEntry } from '@/lib/noah-contests';
import styles from './noah-editorial.module.css';

const categoryName = (category: NoahEditorialCategory, locale: Parameters<typeof noahText>[1]) =>
  noahText(NOAH_EDITORIAL_CATEGORIES.find(item => item.id === category)!.label, locale);

function EditorialNav({ current }: { current: 'blog' | 'community' | 'contests' }) {
  const { locale } = useNoahLocale();
  const items = [
    { id: 'blog', href: '/noah/blog', ja: '公式Blog', en: 'Editorial Blog' },
    { id: 'community', href: '/noah/community/blogs', ja: 'Community Blogs', en: 'Community Blogs' },
    { id: 'contests', href: '/noah/contests', ja: 'Contests', en: 'Contests' },
  ] as const;
  return <nav className={styles.sectionNav} aria-label={locale === 'ja' ? '読み物と企画' : 'Editorial and contests'}>
    {items.map(item => <Link key={item.id} href={item.href} aria-current={current === item.id ? 'page' : undefined}>{locale === 'ja' ? item.ja : item.en}</Link>)}
  </nav>;
}

function ArticleCard({ article, community = false }: { article: NoahArticle; community?: boolean }) {
  const { locale } = useNoahLocale();
  return <article className={styles.articleCard} data-community-card={community || undefined}>
    <Link href={`/noah/blog/${article.slug}`}>
      <span className={styles.cardMedia}><Image unoptimized src={article.cover} alt="" fill sizes={community ? '(max-width: 600px) 358px, 274px' : '309px'}/></span>
      <h3>{noahText(article.title, locale)}</h3>
      <p>{noahText(article.summary, locale)}</p>
      <span className={styles.meta}><span>{article.author.name}</span><span>{noahArticleMinutes(article, locale === 'ja' ? 'ja' : 'en')} {locale === 'ja' ? '分' : 'min'}</span></span>
    </Link>
  </article>;
}

export function NoahBlogIndex({ creatorStoriesOnly = false }: { creatorStoriesOnly?: boolean }) {
  const { locale } = useNoahLocale();
  const featured = creatorStoriesOnly ? null : noahFeaturedArticle();
  return <main className={styles.page}>
    <EditorialNav current="blog"/>
    <header className={styles.blogHeroTitle}>
      <p>NOAH EDITORIAL</p>
      <h1>{creatorStoriesOnly ? (locale === 'ja' ? '作り手が、自分の言葉で話す場所' : 'Stories told by their makers') : (locale === 'ja' ? '見つけて、確かめて、最初の結果まで' : 'FROM DISCOVERY TO A FIRST RESULT')}</h1>
    </header>
    {featured && <article className={styles.featuredArticle}>
      <Link className={styles.featuredMedia} href={`/noah/blog/${featured.slug}`}><Image unoptimized src={featured.cover} alt="" fill priority sizes="(max-width: 600px) 358px, 760px"/></Link>
      <div className={styles.featuredCopy}>
        <span className={styles.categoryPill}>{categoryName(featured.category, locale)}</span>
        <h2>{noahText(featured.title, locale)}</h2>
        <p>{noahText(featured.summary, locale)}</p>
        <span className={styles.meta}><span>{noahArticleMinutes(featured, locale === 'ja' ? 'ja' : 'en')} {locale === 'ja' ? '分' : 'min'}</span><span>{featured.publishedAt}</span></span>
        <Link className={styles.readLink} href={`/noah/blog/${featured.slug}`}>{locale === 'ja' ? '記事を読む' : 'Read now'} <ArrowRight size={17}/></Link>
      </div>
    </article>}
    {(creatorStoriesOnly ? NOAH_EDITORIAL_CATEGORIES.filter(item => item.id === 'creatorstories') : NOAH_EDITORIAL_CATEGORIES).map(category => {
      const rows = noahArticlesInCategory(category.id).filter(article => article.slug !== featured?.slug);
      return <section className={styles.categorySection} key={category.id}>
        <header className={styles.categoryHead}><h2>{noahText(category.label, locale)}</h2>{category.id === 'creatorstories' && <Link href="/noah/community/blogs">Community Blogs</Link>}</header>
        {rows.length ? <div className={styles.articleRail}>{rows.map(article => <ArticleCard article={article} key={article.slug}/>)}</div> : <div className={styles.emptyCategory}>
          <p><strong>{locale === 'ja' ? '公開できる記事はまだありません。' : 'No publishable stories yet.'}</strong>{locale === 'ja' ? '作者名、対象Agent、掲載同意、素材と結果を確認した事例だけを掲載します。' : 'Stories appear only after the maker, Agent, consent, media, and result have been verified.'}</p>
          <Link className={styles.primaryLink} href="/noah/community/creators">{locale === 'ja' ? '作り手を見る' : 'Explore creators'}</Link>
        </div>}
      </section>;
    })}
  </main>;
}

export function NoahCommunityBlogs() {
  const { locale } = useNoahLocale();
  const articles = noahPublishedArticles();
  return <main className={styles.page}>
    <EditorialNav current="community"/>
    <header className={styles.communityIntro}><div><h1>COMMUNITY BLOGS</h1><p>{locale === 'ja' ? 'Noahの使い方、実装記録、公開できる作り手の事例を、一つの格子で巡ります。記事本文の正規URLは公式Blogと共通です。' : 'Browse Noah guides, implementation notes, and consented creator stories in a separate community grid. Articles keep one canonical URL.'}</p></div><Link className={styles.primaryLink} href="/noah/blog">{locale === 'ja' ? '編集部トップへ' : 'Editorial home'}</Link></header>
    <div className={styles.communityGrid}>{articles.map(article => <ArticleCard article={article} community key={article.slug}/>)}</div>
  </main>;
}

export function NoahBlogArticle({ article }: { article: NoahArticle }) {
  const { locale } = useNoahLocale();
  const [active, setActive] = useState(article.sections[0]?.id ?? '');
  const [copied, setCopied] = useState<string | null>(null);
  const [sticky, setSticky] = useState(true);
  useEffect(() => {
    const nodes = article.sections.map(section => document.getElementById(section.id)).filter(Boolean) as HTMLElement[];
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible?.target.id) setActive(visible.target.id);
    }, { rootMargin: '-15% 0px -68% 0px' });
    nodes.forEach(node => observer.observe(node));
    return () => observer.disconnect();
  }, [article]);
  async function copy(id: string, value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(id); window.setTimeout(() => setCopied(current => current === id ? null : current), 2000); }
    catch { setCopied(null); }
  }
  return <main className={styles.articlePage}>
    <nav className={styles.breadcrumbs} aria-label={locale === 'ja' ? 'パンくず' : 'Breadcrumb'}><Link href="/noah/blog">Blog</Link><span>/</span><span>{noahText(article.title, locale)}</span></nav>
    <header className={styles.articleHeader}>
      <span className={styles.categoryPill}>{categoryName(article.category, locale)}</span>
      <h1>{noahText(article.title, locale)}</h1>
      <p>{noahText(article.summary, locale)}</p>
      <span className={styles.meta}><span>{article.author.name} · {article.author.role}</span><span>{locale === 'ja' ? '公開' : 'Published'} {article.publishedAt}</span><span>{locale === 'ja' ? '更新' : 'Updated'} {article.updatedAt}</span><span>{noahArticleMinutes(article, locale === 'ja' ? 'ja' : 'en')} {locale === 'ja' ? '分' : 'min'}</span></span>
    </header>
    <span className={styles.articleCover}><Image unoptimized src={article.cover} alt="" fill priority sizes="900px"/></span>
    <div className={styles.articleLayout}>
      <article className={styles.articleBody}>
        {article.sections.map(section => <section id={section.id} key={section.id}>
          <h2>{noahText(section.title, locale)}</h2>
          {section.paragraphs.map((paragraph, index) => <p key={index}>{noahText(paragraph, locale)}</p>)}
          {section.steps && <ol>{section.steps.map((step, index) => <li key={index}>{noahText(step, locale)}</li>)}</ol>}
          {section.image && <figure className={styles.articleFigure}><span><Image unoptimized src={section.image} alt="" fill sizes="790px"/></span>{section.caption && <figcaption>{noahText(section.caption, locale)}</figcaption>}</figure>}
          {section.prompt && <div className={styles.promptBox}><pre>{noahText(section.prompt, locale)}</pre><div><button type="button" onClick={() => copy(section.id, noahText(section.prompt!, locale))}>{copied === section.id ? <><Check size={16}/> {locale === 'ja' ? 'コピーしました' : 'Copied'}</> : <><Clipboard size={16}/> {locale === 'ja' ? 'コピー' : 'Copy'}</>}</button></div></div>}
        </section>)}
        <footer className={styles.articleFooter}>
          <div><strong>{article.author.name}</strong><p>{locale === 'ja' ? '初出日と更新日を分け、操作や対応範囲が変わった時は同じ記事を改訂します。' : 'First publication and updates remain distinct; this article is revised when the flow or availability changes.'}</p></div>
          <div className={styles.articleFooterActions}><Link href="/noah/blog">← Blog</Link><Link href={article.guideHref}>{locale === 'ja' ? '関連ガイド' : 'Related guide'}</Link>{article.relatedAgent && <Link href={article.relatedAgent.href}>{article.relatedAgent.name}</Link>}</div>
        </footer>
      </article>
      <nav className={styles.toc} aria-label={locale === 'ja' ? '目次' : 'Contents'}><strong>{locale === 'ja' ? '目次' : 'Contents'}</strong>{article.sections.map(section => <a href={`#${section.id}`} key={section.id} data-active={active === section.id}>{noahText(section.title, locale)}</a>)}</nav>
    </div>
    {sticky && article.relatedAgent && <aside className={styles.stickyCta}><strong>{article.relatedAgent.name}</strong><Link href={article.relatedAgent.href}>{locale === 'ja' ? 'この記事のAgentを開く' : 'Open this Agent'}</Link><button type="button" aria-label={locale === 'ja' ? '案内を閉じる' : 'Close'} onClick={() => setSticky(false)}><X size={20}/></button></aside>}
  </main>;
}

type ContestLive = { entries: NoahPublicContestEntry[]; results: NoahPublicContestEntry[]; stats: { entries: number; authors: number; winners: number; measuredAt: string }; own: NoahContestEntry[] | null; ownerScope: string | null; eligibleAgents: NoahContestEligibleAgent[] | null };

async function loadContestLive(slug: string, signal?: AbortSignal): Promise<ContestLive> {
  const response = await fetch(`/api/noah/contests/${slug}`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error('load');
  return response.json();
}

function ContestEntryForm({ contest }: { contest: NoahContest }) {
  const { locale } = useNoahLocale();
  const [live, setLive] = useState<ContestLive | null>(null), [selected, setSelected] = useState(''), [duration, setDuration] = useState('6');
  const [description, setDescription] = useState(''), [confirmed, setConfirmed] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const selectedAgent = useMemo(() => live?.eligibleAgents?.find(agent => agent.packageKey === selected) ?? null, [live, selected]);
  async function reload() {
    setLive(await loadContestLive(contest.slug));
  }
  useEffect(() => {
    const controller = new AbortController();
    void loadContestLive(contest.slug, controller.signal).then(next => {
      if (controller.signal.aborted) return;
      setLive(next);
      setSelected(current => current || next.eligibleAgents?.[0]?.packageKey || '');
    }).catch(() => {
      if (!controller.signal.aborted) setMessage(locale === 'ja' ? '応募できるAgentを読み込めませんでした。' : 'Could not load eligible Agents.');
    });
    return () => controller.abort();
  }, [contest.slug, locale]);
  async function submit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!live?.ownerScope || !selectedAgent || !confirmed) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`/api/noah/contests/${contest.slug}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': live.ownerScope }, body: JSON.stringify({
        packageKey: selectedAgent.packageKey, agentVersion: selectedAgent.version, manifestSha256: selectedAgent.manifestSha256,
        demoDurationSeconds: Number(duration), description, rulesVersion: contest.rulesVersion, idempotencyKey: operationId,
      }) });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error || 'submit');
      setMessage(locale === 'ja' ? '応募を受け付けました。審査前は公開されません。' : 'Entry received. It remains private before review.');
      setOperationId(crypto.randomUUID()); await reload();
    } catch (error) { setMessage(error instanceof Error && error.message !== 'submit' ? error.message : (locale === 'ja' ? '応募を保存できませんでした。入力を残したまま再試行してください。' : 'Could not save the entry. Your input remains here.')); }
    finally { setBusy(false); }
  }
  async function withdraw(entry: NoahContestEntry) {
    if (!live?.ownerScope || !window.confirm(locale === 'ja' ? 'この応募を取り下げますか？' : 'Withdraw this entry?')) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`/api/noah/contests/${contest.slug}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': live.ownerScope }, body: JSON.stringify({ entryId: entry.id, revision: entry.revision }) });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error || 'withdraw');
      setMessage(locale === 'ja' ? '応募を取り下げました。' : 'Entry withdrawn.'); await reload();
    } catch (error) { setMessage(error instanceof Error ? error.message : (locale === 'ja' ? '取り下げを確認できませんでした。' : 'Could not confirm withdrawal.')); }
    finally { setBusy(false); }
  }
  if (!live?.ownerScope) return <div className={styles.truthfulEmpty}><strong>{locale === 'ja' ? '本人の保存先を確認できません。' : 'Owner workspace unavailable.'}</strong>{locale === 'ja' ? 'Noahを読み直して保存先を確認してから応募してください。' : 'Reload Noah and confirm the saved workspace before entering.'}</div>;
  return <div className={styles.entryArea}>
    <h3>{locale === 'ja' ? '自分の公開Agentを応募する' : 'Enter your public Agent'}</h3>
    {live.eligibleAgents?.length ? <form className={styles.entryForm} onSubmit={submit}>
      <label>{locale === 'ja' ? 'Agent版' : 'Agent version'}<select value={selected} onChange={event => setSelected(event.currentTarget.value)} disabled={busy}>{live.eligibleAgents.map(agent => <option key={agent.packageKey} value={agent.packageKey}>{agent.name} · v{agent.version}</option>)}</select></label>
      <label>{locale === 'ja' ? 'デモの長さ（秒）' : 'Demo length (seconds)'}<input type="number" min="5" max="8" step="0.1" value={duration} onChange={event => setDuration(event.currentTarget.value)} required disabled={busy}/></label>
      <label>{locale === 'ja' ? 'デモの説明' : 'Demo description'}<textarea minLength={20} maxLength={600} value={description} onChange={event => setDescription(event.currentTarget.value)} placeholder={locale === 'ja' ? '何を入力し、何を操作し、何が返るかを書きます。' : 'Describe the input, action, and result.'} required disabled={busy}/></label>
      <label className={styles.checkLine}><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.currentTarget.checked)} required disabled={busy}/><span>{locale === 'ja' ? `規約 ${contest.rulesVersion}、動画の掲載権、対象Agent版を確認しました。` : `I confirmed rules ${contest.rulesVersion}, media rights, and the Agent version.`}</span></label>
      <button type="submit" disabled={busy || !selectedAgent || !confirmed}>{busy ? (locale === 'ja' ? '保存中…' : 'Saving…') : (locale === 'ja' ? '応募する' : 'Submit entry')}</button>
    </form> : <div className={styles.truthfulEmpty}><strong>{locale === 'ja' ? '応募できる公開版がありません。' : 'No eligible public version.'}</strong>{locale === 'ja' ? '本人所有・審査済み・公開中で、動画表紙のあるAgent版だけを選べます。' : 'Only an owned, verified, published Agent version with a video cover is eligible.'}</div>}
    {message && <output>{message}</output>}
    {live.own?.length ? <div className={styles.ownEntries}><h4>{locale === 'ja' ? '自分の応募' : 'Your entries'}</h4>{live.own.map(entry => <div key={entry.id}><span><strong>{entry.agentName}</strong> · v{entry.agentVersion} · {entry.state}</span>{!['withdrawn', 'winner', 'rejected'].includes(entry.state) && <button type="button" onClick={() => withdraw(entry)} disabled={busy}>{locale === 'ja' ? '取り下げ' : 'Withdraw'}</button>}</div>)}</div> : null}
  </div>;
}

function ContestLivePanel({ contest, view }: { contest: NoahContest; view: 'submissions' | 'winners' }) {
  const { locale } = useNoahLocale();
  const [data, setData] = useState<ContestLive | null>(null), [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/noah/contests/${contest.slug}`, { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('load'); setData(await response.json() as ContestLive);
    }).catch(reason => { if (reason?.name !== 'AbortError') setError(true); });
    return () => controller.abort();
  }, [contest.slug]);
  if (error) return <div className={styles.truthfulEmpty}><strong>{locale === 'ja' ? '記録を読み込めませんでした。' : 'Could not load records.'}</strong>{locale === 'ja' ? '公開済みの内容を残したまま、ページを読み直してください。' : 'Reload the page; no existing records have been changed.'}</div>;
  if (!data) return <output>{locale === 'ja' ? '記録を読み込んでいます…' : 'Loading records…'}</output>;
  const rows = view === 'winners' ? data.results : data.entries;
  return <>
    {rows.length ? <div className={styles.liveList}>{rows.map(entry => <article className={styles.submissionCard} key={entry.id}>
      <span><Image src={entry.coverUrl} alt="" fill unoptimized sizes="220px"/></span><div>{entry.awardId && <span className={styles.statusBadge}>{entry.awardId}</span>}<h3><Link href={entry.agentHref}>{entry.agentName}</Link></h3><p>{entry.description}</p><span className={styles.meta}>{entry.agentAuthor} · v{entry.agentVersion} · {entry.demoDurationSeconds}s</span></div>
    </article>)}</div> : <div className={styles.truthfulEmpty}><strong>{view === 'winners' ? (locale === 'ja' ? '公表済みの結果はありません。' : 'No published results.') : (locale === 'ja' ? '公開された応募はありません。' : 'No public submissions.')}</strong>{locale === 'ja' ? '審査前の応募、取下げ、未公表の結果はここには表示しません。' : 'Pre-review entries, withdrawals, and unpublished results are never shown here.'}</div>}
    <div className={styles.statGrid}><div><strong>{data.stats.entries}</strong><span>{locale === 'ja' ? '公開応募' : 'public entries'}</span></div><div><strong>{data.stats.authors}</strong><span>{locale === 'ja' ? '公開作者' : 'public authors'}</span></div><div><strong>{data.stats.winners}</strong><span>{locale === 'ja' ? '公表結果' : 'published awards'}</span></div></div>
  </>;
}

export function NoahContestsHub({ contests }: { contests: NoahContest[] }) {
  const { locale } = useNoahLocale();
  const featured = contests.find(contest => contest.featured) ?? contests[0];
  if (!featured) return null;
  return <main className={styles.page}><EditorialNav current="contests"/><header className={styles.contestHubIntro}><h1>CONTESTS</h1><p>{locale === 'ja' ? '実在する主催、期間、規約、審査状態から企画を表示します。未確定の賞、締切、応募数、受賞者は作りません。' : 'Contests are shown from real organizer, dates, rules, and judging records. Unconfirmed prizes, deadlines, entry counts, and winners are never invented.'}</p></header>
    <article className={styles.contestHubCard}><Link className={styles.contestHubMedia} href={`/noah/contests/${featured.slug}`}><Image unoptimized src={featured.cover} alt="" fill priority sizes="752px"/></Link><div className={styles.contestHubCopy}><span className={styles.statusBadge}>{locale === 'ja' ? '準備中 · 受付前' : 'Planning · Not open'}</span><h2>{noahText(featured.title, locale)}</h2><p>{noahText(featured.summary, locale)}</p><span className={styles.meta}>{noahContestDateLabel(featured, locale)} · {featured.timezone}</span><Link className={styles.readLink} href={`/noah/contests/${featured.slug}?tab=rules`}>{locale === 'ja' ? '規約案を読む' : 'Read draft rules'} <ArrowRight size={17}/></Link></div></article>
    <h2 className={styles.weeklyHeading}>{locale === 'ja' ? '企画一覧' : 'Challenges'}</h2>
    {contests.map(contest => <article className={styles.contestRow} key={contest.slug}><span><Image unoptimized src={contest.cover} alt="" fill sizes="120px"/></span><div><strong>{noahText(contest.title, locale)}</strong><small>{noahText(contest.theme, locale)}</small></div><div><strong>{noahContestDateLabel(contest, locale)}</strong><small>{locale === 'ja' ? '公開応募数はAPIの確定記録だけを表示' : 'Counts include published records only'}</small></div><Link href={`/noah/contests/${contest.slug}`}>{locale === 'ja' ? '詳細を見る' : 'View details'}</Link></article>)}
  </main>;
}

export function NoahContestDetail({ contest, tab }: { contest: NoahContest; tab: 'general' | 'rules' | 'submissions' | 'winners' }) {
  const { locale } = useNoahLocale();
  const phase = noahContestPhase(contest), tabs = ['general', 'rules', 'submissions', 'winners'] as const;
  const labels = { general: 'General', rules: 'Rules', submissions: 'Submissions', winners: 'Winners' };
  return <main className={styles.page}>
    <EditorialNav current="contests"/>
    <nav className={styles.breadcrumbs}><Link href="/noah/contests">Contests</Link><span>/</span><span>{noahText(contest.title, locale)}</span></nav>
    <header className={styles.contestDetailHead}><Image unoptimized src={contest.cover} alt="" fill priority sizes="1152px"/><div><span className={styles.statusBadge}>{phase === 'planning' ? (locale === 'ja' ? '準備中 · 応募受付前' : 'Planning · Not open') : phase}</span><h1>{noahText(contest.title, locale)}</h1><p>{noahText(contest.summary, locale)}</p></div></header>
    <nav className={styles.contestTabs} aria-label={locale === 'ja' ? '企画の内容' : 'Contest sections'}>{tabs.map(item => <Link key={item} href={`/noah/contests/${contest.slug}?tab=${item}`} aria-current={tab === item ? 'page' : undefined}>{labels[item]}</Link>)}</nav>
    <section className={styles.contestPanel}>
      {tab === 'general' && <><h2>{noahText(contest.theme, locale)}</h2><p>{noahText(contest.summary, locale)}</p><dl className={styles.facts}><div><dt>{locale === 'ja' ? '主催' : 'Organizer'}</dt><dd>{contest.organizer}</dd></div><div><dt>{locale === 'ja' ? '状態' : 'Status'}</dt><dd>{phase === 'open' ? (locale === 'ja' ? '応募受付中' : 'Open for entries') : (locale === 'ja' ? '企画案・受付前' : 'Proposal · Not accepting entries')}</dd></div><div><dt>{locale === 'ja' ? '期間' : 'Dates'}</dt><dd>{noahContestDateLabel(contest, locale)}</dd></div><div><dt>{locale === 'ja' ? 'タイムゾーン' : 'Time zone'}</dt><dd>{contest.timezone}</dd></div></dl>{phase === 'open' ? <ContestEntryForm contest={contest}/> : <div className={styles.truthfulEmpty}><strong>{locale === 'ja' ? '応募フォームはまだ開いていません。' : 'The entry form is not open.'}</strong>{locale === 'ja' ? '主催条件、期間、審査担当、掲載条件、特典を確定したレコードがないためです。' : 'There is no authorized record with confirmed dates, reviewers, publication terms, and benefits.'}</div>}</>}
      {tab === 'rules' && <><h2>{locale === 'ja' ? '規約案' : 'Draft rules'} <small>v{contest.rulesVersion}</small></h2><p>{locale === 'ja' ? `更新 ${contest.rulesUpdatedAt}。これは受付用の確定規約ではありません。` : `Updated ${contest.rulesUpdatedAt}. This is not a final entry agreement.`}</p><ol className={styles.rulesList}>{contest.rules.map((rule, index) => <li key={index}>{noahText(rule, locale)}</li>)}</ol><h3>{locale === 'ja' ? '審査基準案' : 'Proposed criteria'}</h3><ul className={styles.rulesList}>{contest.criteria.map((criterion, index) => <li key={index}>{noahText(criterion, locale)}</li>)}</ul><p>{locale === 'ja' ? '賞・賞金・掲載特典は未設定です。実送金は別の運営業務として扱います。' : 'No prize, cash award, or publication benefit is set. Any real payment would be a separate operations process.'}</p></>}
      {tab === 'submissions' && <><h2>{locale === 'ja' ? '公開応募' : 'Public submissions'}</h2><ContestLivePanel contest={contest} view="submissions"/></>}
      {tab === 'winners' && <><h2>{locale === 'ja' ? '結果' : 'Results'}</h2><ContestLivePanel contest={contest} view="winners"/></>}
    </section>
  </main>;
}
