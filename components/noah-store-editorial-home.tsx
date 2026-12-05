import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, CalendarDays } from 'lucide-react';
import { noahArticleMinutes, noahContests, noahFeaturedArticle, noahPublishedArticles, noahContestDateLabel } from '@/lib/noah-editorial';
import styles from './noah-editorial.module.css';

export function NoahHomeBlog() {
  const featured = noahFeaturedArticle();
  if (!featured) return null;
  const latest = noahPublishedArticles().filter(article => article.slug !== featured.slug).slice(0, 4);
  return <section className={styles.homeSection} aria-labelledby="noah-home-blog-title">
    <header className={styles.homeHead}>
      <h2 id="noah-home-blog-title">LEARN FROM OUR BLOG</h2>
      <Link href="/noah/blog">すべて見る</Link>
    </header>
    <div className={styles.homeBlogGrid}>
      <Link className={styles.homeFeature} href={`/noah/blog/${featured.slug}`}>
        <span className={styles.homeFeatureImage}><Image unoptimized src={featured.cover} alt="" fill sizes="(max-width: 600px) 358px, 760px"/></span>
        <span className={styles.homeFeatureShade}/>
        <span className={styles.homeFeatureCopy}>
          <strong>{featured.title.ja}</strong>
          <small>{noahArticleMinutes(featured)}分 · {featured.publishedAt.replaceAll('-', '.')}</small>
        </span>
      </Link>
      <div className={styles.latestPosts}>
        <h3>Latest posts</h3>
        {latest.map(article => <Link href={`/noah/blog/${article.slug}`} key={article.slug}>
          <span><Image unoptimized src={article.cover} alt="" fill sizes="180px"/></span>
          <span><strong>{article.title.ja}</strong><small>{noahArticleMinutes(article)}分</small></span>
        </Link>)}
      </div>
    </div>
  </section>;
}

export function NoahHomeContests() {
  const contest = noahContests().find(item => item.featured) ?? noahContests()[0];
  if (!contest) return null;
  return <section className={styles.homeSection} aria-labelledby="noah-home-contests-title">
    <header className={styles.homeHead}>
      <h2 id="noah-home-contests-title">CONTESTS</h2>
      <Link href="/noah/contests">すべて見る</Link>
    </header>
    <div className={styles.homeContestGrid}>
      <article className={styles.contestLead}>
        <Image unoptimized src={contest.cover} alt="" fill sizes="(max-width: 600px) 358px, 760px"/>
        <span className={styles.contestLeadShade}/>
        <div>
          <p>PROPOSED SHOWCASE</p>
          <h3>{contest.title.ja}</h3>
          <span>主催条件・日程・審査担当・特典は未確定です。</span>
          <Link href={`/noah/contests/${contest.slug}?tab=rules`}>準備中の規約を読む <ArrowRight size={18}/></Link>
        </div>
      </article>
      <article className={styles.contestSide}>
        <div className={styles.contestMark} aria-hidden="true"><span>5</span><i>–</i><span>8</span><small>SEC</small></div>
        <div>
          <p className={styles.planningDot}>準備中 · 応募受付前</p>
          <h3>{contest.theme.ja}</h3>
          <p><CalendarDays size={17}/>{noahContestDateLabel(contest, 'ja')}</p>
          <Link href={`/noah/contests/${contest.slug}?tab=general`}>企画の状態を見る</Link>
        </div>
      </article>
    </div>
  </section>;
}
