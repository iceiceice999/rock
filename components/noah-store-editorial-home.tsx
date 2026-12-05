'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, CalendarDays } from 'lucide-react';
import { noahArticleMinutes, noahContests, noahFeaturedArticle, noahPublishedArticles, noahContestDateLabel, noahText } from '@/lib/noah-editorial';
import { useNoahLocale } from './noah-locale';
import styles from './noah-editorial.module.css';

export function NoahHomeBlog() {
  const { locale, t } = useNoahLocale();
  const articleLocale = locale === 'ja' ? 'ja' : 'en';
  const featured = noahFeaturedArticle();
  if (!featured) return null;
  const latest = noahPublishedArticles().filter(article => article.slug !== featured.slug).slice(0, 4);
  return <section className={styles.homeSection} aria-labelledby="noah-home-blog-title">
    <header className={styles.homeHead}>
      <h2 id="noah-home-blog-title">{t('ブログで学ぶ')}</h2>
      <Link href="/noah/blog">{t('すべて見る')}</Link>
    </header>
    <div className={styles.homeBlogGrid}>
      <Link className={styles.homeFeature} href={`/noah/blog/${featured.slug}`}>
        <span className={styles.homeFeatureImage}><Image unoptimized src={featured.cover} alt="" fill sizes="(max-width: 600px) 358px, 760px"/></span>
        <span className={styles.homeFeatureShade}/>
        <span className={styles.homeFeatureCopy}>
          <strong><bdi lang={articleLocale}>{noahText(featured.title, locale)}</bdi></strong>
          <small>{t('{count}分', { count: noahArticleMinutes(featured, articleLocale) })} · {featured.publishedAt.replaceAll('-', '.')}</small>
        </span>
      </Link>
      <div className={styles.latestPosts}>
        <h3>{t('最新の記事')}</h3>
        {latest.map(article => <Link href={`/noah/blog/${article.slug}`} key={article.slug}>
          <span><Image unoptimized src={article.cover} alt="" fill sizes="180px"/></span>
          <span><strong><bdi lang={articleLocale}>{noahText(article.title, locale)}</bdi></strong><small>{t('{count}分', { count: noahArticleMinutes(article, articleLocale) })}</small></span>
        </Link>)}
      </div>
    </div>
  </section>;
}

export function NoahHomeContests() {
  const { locale, t } = useNoahLocale();
  const contest = noahContests().find(item => item.featured) ?? noahContests()[0];
  if (!contest) return null;
  return <section className={styles.homeSection} aria-labelledby="noah-home-contests-title">
    <header className={styles.homeHead}>
      <h2 id="noah-home-contests-title">{t('コンテスト')}</h2>
      <Link href="/noah/contests">{t('すべて見る')}</Link>
    </header>
    <div className={styles.homeContestGrid}>
      <article className={styles.contestLead}>
        <Image unoptimized src={contest.cover} alt="" fill sizes="(max-width: 600px) 358px, 760px"/>
        <span className={styles.contestLeadShade}/>
        <div>
          <p>{t('作品募集の企画')}</p>
          <h3><bdi lang={locale === 'ja' ? 'ja' : 'en'}>{noahText(contest.title, locale)}</bdi></h3>
          <span>{t('主催条件・日程・審査担当・特典は未確定です。')}</span>
          <Link href={`/noah/contests/${contest.slug}?tab=rules`}>{t('準備中の規約を読む')} <ArrowRight size={18}/></Link>
        </div>
      </article>
      <article className={styles.contestSide}>
        <div className={styles.contestMark} aria-hidden="true"><span>5</span><i>–</i><span>8</span><small>{t('秒')}</small></div>
        <div>
          <p className={styles.planningDot}>{t('準備中 · 応募受付前')}</p>
          <h3><bdi lang={locale === 'ja' ? 'ja' : 'en'}>{noahText(contest.theme, locale)}</bdi></h3>
          <p><CalendarDays size={17}/>{contest.openAt && contest.closesAt ? noahContestDateLabel(contest, locale) : t('日程未定')}</p>
          <Link href={`/noah/contests/${contest.slug}?tab=general`}>{t('企画の状態を見る')}</Link>
        </div>
      </article>
    </div>
  </section>;
}
