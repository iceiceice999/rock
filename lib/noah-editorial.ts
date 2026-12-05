import articleData from '../data/noah-editorial/articles.json' with { type: 'json' };
import contestData from '../data/noah-editorial/contests.json' with { type: 'json' };
import type { NoahLocale } from './noah-i18n.ts';

export type NoahLocalizedText = { ja: string; en: string };
export type NoahEditorialCategory = 'guides' | 'editorial' | 'development' | 'comparisons' | 'updates' | 'creatorstories';
export type NoahArticleSection = {
  id: string;
  title: NoahLocalizedText;
  paragraphs: NoahLocalizedText[];
  steps?: NoahLocalizedText[];
  prompt?: NoahLocalizedText;
  image?: string;
  caption?: NoahLocalizedText;
};
export type NoahArticle = {
  slug: string;
  status: 'published' | 'draft' | 'withdrawn';
  featured: boolean;
  category: NoahEditorialCategory;
  title: NoahLocalizedText;
  summary: NoahLocalizedText;
  author: { name: string; role: string };
  publishedAt: string;
  updatedAt: string;
  cover: string;
  guideHref: string;
  relatedAgent: { id: string; name: string; href: string } | null;
  sections: NoahArticleSection[];
};

export type NoahContestStatus = 'planning' | 'scheduled' | 'open' | 'judging' | 'closed';
export type NoahContest = {
  id: string;
  slug: string;
  status: NoahContestStatus;
  title: NoahLocalizedText;
  summary: NoahLocalizedText;
  theme: NoahLocalizedText;
  organizer: string;
  timezone: string;
  openAt: string | null;
  closesAt: string | null;
  rulesVersion: string;
  rulesUpdatedAt: string;
  resultsPublishedAt: string | null;
  featured: boolean;
  cover: string;
  rules: NoahLocalizedText[];
  criteria: NoahLocalizedText[];
  awards: Array<{ id: string; label: NoahLocalizedText }>;
};

export const NOAH_EDITORIAL_CATEGORIES = [
  { id: 'guides', label: { ja: '使い方', en: 'Guides' } },
  { id: 'editorial', label: { ja: '編集部の特集', en: 'Editorials' } },
  { id: 'development', label: { ja: '開発ノート', en: 'Development notes' } },
  { id: 'comparisons', label: { ja: '比較', en: 'Comparisons' } },
  { id: 'updates', label: { ja: 'アップデート', en: 'Updates' } },
  { id: 'creatorstories', label: { ja: '作り手の事例', en: 'Creator stories' } },
] as const satisfies readonly { id: NoahEditorialCategory; label: NoahLocalizedText }[];

const articles = articleData.articles as NoahArticle[];
const contests = contestData.contests as NoahContest[];
const safeDate = /^\d{4}-\d{2}-\d{2}$/u;

/** Public projections never include future, draft, or withdrawn records. */
export function noahPublishedArticles(today = new Date().toISOString().slice(0, 10)): NoahArticle[] {
  return articles
    .filter(article => article.status === 'published' && safeDate.test(article.publishedAt) && article.publishedAt <= today)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug));
}

export function noahArticle(slug: string, today?: string): NoahArticle | null {
  return noahPublishedArticles(today).find(article => article.slug === slug) ?? null;
}

export function noahArticlesInCategory(category: NoahEditorialCategory, today?: string): NoahArticle[] {
  return noahPublishedArticles(today).filter(article => article.category === category);
}

export function noahFeaturedArticle(today?: string): NoahArticle | null {
  const published = noahPublishedArticles(today);
  return published.find(article => article.featured) ?? published[0] ?? null;
}

export function noahContests(): NoahContest[] {
  return [...contests];
}

export function noahContest(slug: string): NoahContest | null {
  return contests.find(contest => contest.slug === slug) ?? null;
}

export function noahText(value: NoahLocalizedText, locale: NoahLocale): string {
  return locale === 'ja' ? value.ja : value.en;
}

export function noahArticleMinutes(article: NoahArticle, locale: 'ja' | 'en' = 'ja'): number {
  const content = [article.title[locale], article.summary[locale], ...article.sections.flatMap(section => [
    section.title[locale], ...section.paragraphs.map(value => value[locale]), ...(section.steps ?? []).map(value => value[locale]), section.prompt?.[locale] ?? '',
  ])].join(' ');
  const units = locale === 'ja' ? Array.from(new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(content.replace(/\s/gu, ''))).length : content.trim().split(/\s+/u).length;
  return Math.max(2, Math.ceil(units / (locale === 'ja' ? 450 : 220)));
}

export function noahContestPhase(contest: NoahContest, now = Date.now()): NoahContestStatus {
  if (contest.status === 'planning') return 'planning';
  const opens = contest.openAt ? Date.parse(contest.openAt) : Number.NaN;
  const closes = contest.closesAt ? Date.parse(contest.closesAt) : Number.NaN;
  if (!Number.isFinite(opens) || !Number.isFinite(closes) || opens >= closes) return 'planning';
  if (now < opens) return 'scheduled';
  if (now < closes) return contest.status === 'open' ? 'open' : contest.status;
  if (contest.resultsPublishedAt && now >= Date.parse(contest.resultsPublishedAt)) return 'closed';
  return 'judging';
}

export function noahContestDateLabel(contest: NoahContest, locale: NoahLocale): string {
  if (!contest.openAt || !contest.closesAt) return locale === 'ja' ? '日程未定' : 'Dates to be confirmed';
  const format = new Intl.DateTimeFormat(locale === 'ja' ? 'ja-JP' : 'en', { dateStyle: 'medium', timeStyle: 'short', timeZone: contest.timezone });
  return `${format.format(new Date(contest.openAt))} – ${format.format(new Date(contest.closesAt))} (${contest.timezone})`;
}
