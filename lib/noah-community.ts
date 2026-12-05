import type { NoahAgentCard } from './noah-agent-cards.ts';
import { noahPinShape, noahPinTopic } from './noah-pins.ts';
import { noahCardHref } from './noah-project-view.ts';
import type { ResearchSummary } from './noah-research-types.ts';

export const COWAGENT_ID = 'research-25a5f6ae5d1576507f83';
export const COWAGENT_DETAIL_HREF = `/noah/agents/${COWAGENT_ID}`;
export const COWAGENT_TUTORIAL = {
  video: '/noah/store-guides/cowagent.mp4',
  captions: '/noah/store-guides/cowagent.vtt',
  poster: '/noah/store-guides/cowagent.jpg',
} as const;

export const NOAH_COMMUNITY_NAV = [
  { id: 'community', label: 'Community', href: '/noah/community' },
  { id: 'feed', label: 'Feed', href: '/noah/community/feed' },
  { id: 'projects', label: 'Projects', href: '/noah/community/projects' },
  { id: 'shots', label: 'Shots', href: '/noah/community/shots' },
  { id: 'creators', label: 'Creators', href: '/noah/community/creators' },
  { id: 'contests', label: 'Contests', href: '/noah/contests' },
  { id: 'rooms', label: 'Rooms', href: '/noah/community/rooms' },
  { id: 'blogs', label: 'Blogs', href: '/noah/community/blogs' },
  { id: 'originals', label: 'Originals', href: '/noah/community/originals' },
] as const;

export type NoahCommunityNavId = (typeof NOAH_COMMUNITY_NAV)[number]['id'];

/** The checked public-catalog record used while the live list is loading. */
export const COWAGENT_COMMUNITY_CARD: NoahAgentCard = {
  id: COWAGENT_ID,
  feedbackId: COWAGENT_ID,
  name: 'zhayujie/CowAgent',
  provider: 'zhayujie',
  summary:
    'Open-source personal AI assistant and Agent Harness. Plans tasks, runs tools and skills, and uses memory and knowledge.',
  summaryJa:
    '仕事を計画し、道具やスキルを選んで進めるオープンソースのAgent Harnessです。',
  host: 'github.com',
  users: 0,
  oneTap: false,
  topic: 'research',
  shape: 1,
  savedIn: [],
  href: COWAGENT_DETAIL_HREF,
};

export function noahCommunityCard(entry: ResearchSummary): NoahAgentCard {
  return {
    id: entry.id,
    feedbackId: entry.id,
    name: entry.name,
    provider: entry.author,
    summary: entry.summary,
    host: null,
    users: 0,
    oneTap: false,
    topic: noahPinTopic(entry.name, `${entry.summary} ${entry.tags.join(' ')}`),
    shape: noahPinShape(entry.id),
    savedIn: [],
    href: `/noah/agents/${entry.id}`,
  };
}

export function noahCommunityCardHref(card: NoahAgentCard): string | null {
  const href = noahCardHref(card);
  return href && href.startsWith('/noah/') ? href : null;
}

/** A creator URL exists only when the record carries Noah's public UUID. */
export function noahCommunityAuthorHref(
  value: string | null | undefined,
): string | null {
  return value &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu.test(
      value,
    )
    ? `/noah/u/${value}`
    : null;
}
