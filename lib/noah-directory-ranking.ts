import { NOAH_USE_CASE_LABELS } from './noah-collection.ts';
import { noahFeedPreferences, noahRecommendationContext, noahRecommendationSettings } from './noah-recommendations.ts';
import { normalizeRecommendationTag } from './noah-recommendation-policy.ts';
import { noahSearchMatcher, noahSearchTerms } from './noah-search-terms.ts';
import type { DirectoryEntry } from './noah-agent-directory.ts';
import { noahComposePins, NOAH_PIN_RANK, NOAH_PIN_TOPIC_LABELS, type NoahPinCandidate, type NoahPinSources } from './noah-pins.ts';
import type { IntakeDb } from './noah-intake-db.ts';

function directoryTags(entry: DirectoryEntry) {
  const { topic } = entry.card;
  return [
    ...(topic !== 'other' ? [topic, NOAH_PIN_TOPIC_LABELS[topic]] : []),
    ...(entry.useCases ?? []).flatMap(useCase => [useCase, NOAH_USE_CASE_LABELS[useCase]]),
    ...(entry.recommendationTags ?? []),
  ];
}

export async function noahDirectoryRecommendationScores(db: IntakeDb, owner: string, now: number, visible: DirectoryEntry[], selected: DirectoryEntry[]) {
  const preferences = await noahFeedPreferences(db, owner);
  if (!preferences.some(p => p.kind === 'personalize' && p.subject === 'enabled')) return undefined;
  const settings = await noahRecommendationSettings(db, owner);
  const byExecutionId = new Map<string, DirectoryEntry>();
  if (settings.historyEnabled) for (const entry of visible) {
    for (const id of [entry.card.id, entry.card.feedbackId, ...entry.families, ...(entry.executionIds ?? [])]) {
      if (id) byExecutionId.set(id, entry);
    }
  }
  const context = await noahRecommendationContext(db, owner, now, settings, preferences, id => {
    const entry = byExecutionId.get(id);
    return entry ? directoryTags(entry) : [];
  }, true);
  const matchers = context.interests.flatMap(tag => {
    const groups = noahSearchTerms(tag);
    return groups.some(group => group.length) ? [noahSearchMatcher(groups)] : [];
  });
  const historyTags = new Set(context.historyTags);
  const interests = new Set(context.interests);
  const scores = new Map<DirectoryEntry, number>();
  for (const entry of selected) {
    const tags = directoryTags(entry).map(normalizeRecommendationTag);
    const text = matchers.length ? `${entry.card.name} ${entry.card.summary} ${entry.card.summaryJa ?? ''}`.toLowerCase() : '';
    const interest = tags.some(tag => interests.has(tag)) || matchers.some(matches => matches(text));
    const history = tags.some(tag => historyTags.has(tag));
    const score = (interest ? 20 : 0) + (history ? 10 : 0);
    if (score) scores.set(entry, score);
  }
  return scores;
}

async function readRankingFacts(entries: DirectoryEntry[], db: IntakeDb) {
  type Fact = { id: string; votes: number; hot: number; level: number; ran: number; fresh: number };
  const facts = new Map<string, Fact>();
  const ids = [...new Set(entries.flatMap(entry => entry.families))];
  // Bind the IDs as data. One D1 round trip covers up to 8,192 families
  // without a placeholder per ID or a query for every 80 cards.
  const statements = [];
  const chunk = 512;
  for (let offset = 0; offset < ids.length; offset += chunk) {
    const part = ids.slice(offset, offset + chunk);
    statements.push(db.prepare(`SELECT f.id, COALESCE(s.votes,0) AS votes, COALESCE(s.hot,0) AS hot,
      f.level, COALESCE(f.l2_at,0) AS ran, COALESCE(k.l1_at,f.updated_at) + f.one_tap * ${NOAH_PIN_RANK.freshOneTapMs} AS fresh
      FROM noah_intake_families f LEFT JOIN noah_pin_stats s ON s.family_id=f.id
      LEFT JOIN noah_intake_checks k ON k.candidate_id=f.representative_id
      WHERE f.id IN (SELECT value FROM json_each(?)) AND f.listed=1 AND f.withdrawn_at IS NULL AND f.hidden_at IS NULL`).bind(JSON.stringify(part)));
  }
  for (let offset = 0; offset < statements.length; offset += 16) {
    const group = statements.slice(offset, offset + 16);
    const batches = group.length === 1 ? [await group[0].all<Fact>()] : await db.batch<Fact>(group);
    for (const rows of batches) for (const row of rows.results) facts.set(row.id, row);
  }
  return facts;
}

/** Public facts do not depend on the two private recommendation reads. */
export async function rankNoahDirectory(
  entries: DirectoryEntry[], db: IntakeDb,
  boardPicksForOwner: string[] | Promise<string[]>,
  scoresForOwner?: ReadonlyMap<DirectoryEntry, number> | Promise<ReadonlyMap<DirectoryEntry, number> | undefined>,
) {
  const [facts, personal, scores] = await Promise.all([readRankingFacts(entries, db), boardPicksForOwner, scoresForOwner]);
  const key = (entry: DirectoryEntry) => entry.card.feedbackId ?? entry.card.id;
  const candidate = (entry: DirectoryEntry): NoahPinCandidate => ({id:key(entry),provider:entry.card.provider,topic:entry.card.topic});
  const byId = new Map(entries.map(entry => [key(entry), entry]));
  const family = new Map(entries.flatMap(entry => entry.families.map(id => [id, entry] as const)));
  const ranked = entries.map(entry => {
    const rows = entry.families.flatMap(id => facts.has(id) ? [facts.get(id)!] : []);
    const popular = rows.filter(row => row.votes > 0).sort((a,b) => b.hot-a.hot)[0];
    const ran = rows.filter(row => row.level === 2).sort((a,b) => b.ran-a.ran)[0];
    return {entry, pool:popular ? 'popular' : ran ? 'ran' : 'fresh', score:popular?.hot ?? ran?.ran ?? Math.max(entry.createdAt ?? entry.observedAt, ...rows.map(row => row.fresh))};
  }).sort((a,b) => b.score-a.score || key(a.entry).localeCompare(key(b.entry)));
  const of = (pool: string) => ranked.filter(row => row.pool===pool).map(row => candidate(row.entry));
  const boardPicks = personal.flatMap(id => family.has(id) ? [key(family.get(id)!)] : []);
  const tagPicks = scores?.size ? ranked.filter(({entry}) => scores.has(entry))
    .sort((a,b) => scores.get(b.entry)! - scores.get(a.entry)!).map(({entry}) => key(entry)) : [];
  // Keep the first board pick and leave room for tag matches in the personal slots.
  const personalIds = [...new Set([...boardPicks.slice(0, 1), ...tagPicks, ...boardPicks.slice(1)])];
  const sources: NoahPinSources = {
    personal: personalIds.map(id => candidate(byId.get(id)!)),
    popular:of('popular'), ran:of('ran'), fresh:of('fresh'),
  };
  return noahComposePins(sources, entries.length, new Set(), 20).map(item => byId.get(item.id)!);
}
