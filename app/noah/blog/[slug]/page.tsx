import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NoahBlogArticle } from '@/components/noah-editorial';
import { noahArticle, noahPublishedArticles } from '@/lib/noah-editorial';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
import { noahArticleJsonLd, noahJsonLdScript } from '@/lib/noah-structured-data';

type Context = { params: Promise<{ slug: string }> };
export function generateStaticParams() { return noahPublishedArticles().map(article => ({ slug: article.slug })); }
export async function generateMetadata({ params }: Context): Promise<Metadata> {
  const article = noahArticle((await params).slug);
  if (!article) return { title: '記事が見つかりません — Noah', robots: { index: false, follow: false } };
  const url = `${NOAH_PUBLIC_ORIGIN}/noah/blog/${article.slug}`;
  return { title: `${article.title.ja} — Noah Blog`, description: article.summary.ja, alternates: { canonical: url },
    openGraph: { type: 'article', title: article.title.ja, description: article.summary.ja, url, publishedTime: article.publishedAt, modifiedTime: article.updatedAt, images: [article.cover] } };
}
export default async function Page({ params }: Context) {
  const article = noahArticle((await params).slug);
  if (!article) notFound();
  const jsonLd = noahArticleJsonLd({
    headline: article.title.ja,
    description: article.summary.ja,
    url: `${NOAH_PUBLIC_ORIGIN}/noah/blog/${article.slug}`,
    datePublished: article.publishedAt,
    author: article.author.name,
    language: 'ja',
  });
  return <>
    <NoahBlogArticle article={article}/>
    {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: noahJsonLdScript(jsonLd) }}/>} 
  </>;
}
