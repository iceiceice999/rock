import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NoahContestDetail } from '@/components/noah-editorial';
import { noahContest, noahContests } from '@/lib/noah-editorial';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';

const tabs = ['general', 'rules', 'submissions', 'winners'] as const;
type Tab = typeof tabs[number];
type Context = { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string | string[] }> };
export function generateStaticParams() { return noahContests().map(contest => ({ slug: contest.slug })); }
export async function generateMetadata({ params }: Pick<Context, 'params'>): Promise<Metadata> {
  const contest = noahContest((await params).slug);
  if (!contest) return { title: '企画が見つかりません — Noah', robots: { index: false, follow: false } };
  const url = `${NOAH_PUBLIC_ORIGIN}/noah/contests/${contest.slug}`;
  return { title: `${contest.title.ja} — Noah Contests`, description: contest.summary.ja, alternates: { canonical: url }, openGraph: { title: contest.title.ja, description: contest.summary.ja, url, images: [contest.cover] } };
}
export default async function Page({ params, searchParams }: Context) {
  const contest = noahContest((await params).slug);
  if (!contest) notFound();
  const requested = (await searchParams).tab;
  const tab: Tab = typeof requested === 'string' && tabs.includes(requested as Tab) ? requested as Tab : 'general';
  return <NoahContestDetail contest={contest} tab={tab}/>;
}
