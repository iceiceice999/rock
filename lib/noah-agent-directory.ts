import { collectionUrl, NOAH_COLLECTION_SOURCES, NOAH_USE_CASE_LABELS, noahCollectionBlocked, noahCollectionCards, parseCollectionSnapshot, type NoahCollectionSource, type NoahCollectionUseCase } from './noah-collection.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import { noahPinShape, noahPinTopic } from './noah-pins.ts';
import type { NoahAgentCard, NoahAgentSource } from './noah-agent-cards.ts';
import type { NoahCloudProfile } from './noah-cloud-contract.ts';
import type { IntakeDb } from './noah-intake-db.ts';
import { noahSkillCardMatches, noahNamedSkill } from './noah-skill-fit.ts';
import { noahSearchTerms } from './noah-search-terms.ts';
import { noahSearchScore } from './noah-search-score.ts';
import { parseStoredNoahPin } from './noah-pin-storage.ts';
import type { NoahPin } from './noah-pin-scene.ts';
import { noahBundledSummaryJa } from './noah-summary-ja.ts';
import type { NoahInstantId } from './noah-wish-instant.ts';

type Family = { id: string; name: string; summary: string; summary_ja: string | null; external_key: string; repository: string | null; record_json: string; connect_json: string | null; first_seen_at?: number };
export type DirectoryEntry = { firstParty?: 'business-training' | 'wordpress-maintenance' | 'ec-production'; cloudProfile?: NoahCloudProfile; card: NoahAgentCard; families: string[]; observedAt: number; createdAt?: number; hot?: number;
  /** 載った時（「この 1 か月」の並び）。Noah の台帳で初めて見た時か、出所に書かれた出た時。どちらも分からない物は無し（確かめた時刻で代わりにしない）。 */
  listedAt?: number;
  /** 直近 30 日（候補）につないだ人の数（「ランキング」の並び）。一覧の入口が、集計の表から入れる（lib/noah-directory-rank.ts）。無い物は 0 人と同じ。 */
  people?: number;
  recommendationTags?: readonly string[]; executionIds?: readonly string[]; useCases?: NoahCollectionUseCase[]; collectionSources?: NoahCollectionSource[];
  /** Noah の小さな Agent（lib/noah-wish-cast-directory.ts）の印。 */
  instant?: NoahInstantId;
  /** 検索だけに使う言葉（漢字と言い換え。空白で区切る）。画面には出さない。 */
  searchWords?: string };
export type DirectoryDependencies = { db: IntakeDb; bucket?: Pick<R2Bucket, 'get'>; listed: boolean; showGeneratedPins?: boolean | Promise<boolean>; now?: () => number };
// Exact project URLs only: a shared host or a similar name never establishes identity.
export function noahProjectUrl(value: unknown): string | null {
  try {
    const url = new URL(collectionUrl(value));
    if (url.hostname === 'github.com') url.pathname = url.pathname.replace(/\.git\/?$/, '').replace(/\/$/, '').toLowerCase();
    return url.href;
  } catch { return null; }
}
// Only deterministic identities are reused, never visibility, owner data, or connections.
const identities = new Map<string, string>();
export async function noahCardIdentity(url: string | null, familyId: string) {
  const key = url ?? `family:${familyId}`, known = identities.get(key);
  if (known) { identities.delete(key); identities.set(key, known); return known; }
  const id = `project-${await sha256Hex(key)}`;
  if (identities.size >= 4096) identities.delete(identities.keys().next().value!);
  identities.set(key, id);
  return id;
}
export function noahFamilyUrl(row: Pick<Family, 'repository' | 'record_json' | 'connect_json'>): string | null {
  try {
    const record = JSON.parse(row.record_json), connect = row.connect_json ? JSON.parse(row.connect_json) : null;
    return noahProjectUrl(record.repository?.url || row.repository || record.websiteUrl || connect?.target?.url);
  } catch { return null; }
}
export async function readNoahDirectory(deps: DirectoryDependencies, target?: { id: string; family: string | null }): Promise<DirectoryEntry[]> {
  const now = (deps.now ?? Date.now)();
  const [rows, snapshots, showGeneratedPins] = await Promise.all([
    deps.listed ? deps.db.prepare(`SELECT f.id,c.name,c.summary,c.summary_ja,c.external_key,c.repository,c.record_json,c.first_seen_at,k.connect_json
      FROM noah_intake_families f JOIN noah_intake_candidates c ON c.id=f.representative_id
      LEFT JOIN noah_intake_checks k ON k.candidate_id=f.representative_id
      WHERE f.listed=1 AND f.withdrawn_at IS NULL AND f.hidden_at IS NULL ORDER BY f.id`).all<Family>() : Promise.resolve({ results: [] as Family[] }),
    Promise.all(NOAH_COLLECTION_SOURCES.map(async source => {
      if (!deps.bucket) return null;
      const key = `noah/collection/v1/${source}.json`;
      const bucket = deps.bucket;
      // Retry the failed read only. Never replace an unavailable directory
      // with a partial list that changes the cursor or hides a project.
      const read = async () => {
        const object = await bucket.get(key);
        if (!object) return null;
        try { return await object.json(); }
        catch (error) {
          if (error instanceof SyntaxError) return null;
          throw error;
        }
      };
      const snapshot = await read().catch(read);
      if (!snapshot) return null;
      try { return parseCollectionSnapshot(snapshot, now); } catch { return null; }
    })),
    deps.showGeneratedPins,
  ]);
  const familyPins = new Map<string, NoahPin>();
  if (showGeneratedPins && deps.listed) {
    const column = await deps.db.prepare("SELECT name FROM pragma_table_info('noah_intake_candidates') WHERE name='pin_json'").first();
    if (column) {
      const pins = (await deps.db.prepare(`SELECT f.id,c.pin_json FROM noah_intake_families f
        JOIN noah_intake_candidates c ON c.id=f.representative_id
        WHERE f.listed=1 AND f.withdrawn_at IS NULL AND f.hidden_at IS NULL AND c.pin_json IS NOT NULL`).all<{ id: string; pin_json: string }>()).results;
      for (const row of pins) {
        const pin = parseStoredNoahPin(row.pin_json);
        if (pin) familyPins.set(row.id, pin);
      }
    }
  }
  const entries = new Map<string, DirectoryEntry>();
  const base = (id: string, name: string, summary: string, provider: string, url: string | null): NoahAgentCard => ({ id, name, summary, provider,
    host: url ? new URL(url).hostname : null, users: 0, oneTap: false, savedIn: [], topic: noahPinTopic(name, summary), shape: noahPinShape(id) });
  // Resolve identities concurrently, then preserve the database's stable family order.
  const families = await Promise.all(rows.results.map(async row => {
    const url = noahFamilyUrl(row);
    return { row, url, feedbackId: await noahCardIdentity(url, row.id) };
  }));
  const targetId = target?.family ? families.find(item => item.row.id === target.family)?.feedbackId : target?.id;
  if (target?.family && !targetId) return [];
  for (const { row, url, feedbackId } of families) {
    if (target && feedbackId !== targetId) continue;
    const existing = entries.get(feedbackId);
    if (existing) {
      existing.families.push(row.id);
      if (row.first_seen_at) existing.listedAt = Math.min(existing.listedAt ?? Infinity, row.first_seen_at);
      continue;
    }
    // 収集機が書いた日本語の 1 行（summary_ja）を先に、無ければ同梱の写し（説明が 1 字でも違えば使わない）。
    const summaryJa = row.summary_ja || noahBundledSummaryJa(row.id, row.summary);
    entries.set(feedbackId, { families: [row.id], observedAt: 0, ...(row.first_seen_at ? { listedAt: row.first_seen_at } : {}), card: { ...base(row.id, row.name, row.summary, row.external_key.split('/')[0], url), feedbackId,
      ...(summaryJa ? { summaryJa } : {}),
      ...(familyPins.has(row.id) ? { pin: familyPins.get(row.id) } : {}) } });
  }
  const listedIds = new Set(rows.results.map(row => row.id));
  const records = snapshots.flatMap(snapshot => snapshot?.items ?? [])
    .filter(item => item.expiresAt > now && !noahCollectionBlocked(item))
    .map(item => ({ ...item, url: noahProjectUrl(item.url) ?? item.url,
      run: item.run === 'phone' && !listedIds.has(item.familyId ?? '') ? undefined : item.run }));
  const urls = [...new Set(records.map(item => item.url))];
  const projectIds = new Map(await Promise.all(urls.map(async url => [url, await noahCardIdentity(url, '')] as const)));
  // A detail lookup must not build, score, and sort thousands of unrelated cards.
  const selected = target ? records.filter(item => projectIds.get(item.url) === targetId) : records;
  for (const item of noahCollectionCards(selected)) {
    const url = item.url;
    const feedbackId = projectIds.get(url)!;
    // 見つかった物の説明の日本語の 1 行（同梱の写し。説明が同じ時だけ）。
    const projectJa = noahBundledSummaryJa(feedbackId, item.summary);
    const entry: DirectoryEntry = entries.get(feedbackId) ?? { families: [], observedAt: item.observedAt,
      card: { ...base(feedbackId, item.name, item.summary, item.author, url), feedbackId, href: url, external: true, ...(projectJa ? { summaryJa: projectJa } : {}) } };
    // 写しが無い時は、収集機が紹介の束の項目に書いた 1 行（scripts/noah-collector-summary-ja.mjs。同じ説明の時に書いた物だけが来る）。見つかった物のカードだけ。
    if (entry.card.external && !entry.card.summaryJa && item.summaryJa) entry.card.summaryJa = item.summaryJa;
    const seen = new Set<string>();
    entry.card.sources = item.sources.filter((source: NoahAgentSource) => {
      if (seen.has(source.sourceUrl)) return false;
      seen.add(source.sourceUrl);
      return true;
    });
    if (item.useCases) entry.useCases = item.useCases;
    // Two sources can cite the same URL. Keep both searchable while displaying the link once.
    if (entry.card.sources.length < item.sources.length) entry.collectionSources = [...new Set(item.sources.map(s => s.source))];
    entry.card.run = item.run;
    if (showGeneratedPins && item.pin) entry.card.pin = item.pin;
    if (item.run === 'phone' && item.familyId && !entry.families.length) {
      entry.families.push(item.familyId);
      entry.card.id = item.familyId;
      entry.card.href = undefined;
      entry.card.external = false;
    }
    entry.observedAt = Math.max(...item.sources.map(source => source.observedAt));
    entry.createdAt = item.createdAt;
    // item.createdAt は、出た時が書いていない出所では「確かめた時の 7 日前」になり、いつまでも新しく見える。書いてある時刻だけを使う。
    const dated = item.sources.flatMap(source => source.createdAt ? [source.createdAt] : []);
    if (entry.listedAt === undefined && dated.length) entry.listedAt = Math.max(...dated);
    entry.hot = item.hot;
    entries.set(feedbackId, entry);
  }
  return [...entries.values()];
}
function sourceEntries(entries: DirectoryEntry[], source: string): DirectoryEntry[] {
  return entries.filter(entry => {
    const { card } = entry;
    if (source === 'noah') {
      // 小さな Agent は、登録なしですぐ使えるので「接続できる」に残す（仕様書 251 の 1.2）。
      if (!entry.families.length && !entry.firstParty && !entry.cloudProfile && !entry.instant) return false;
    } else if (source === 'discovered') {
      if (!card.sources?.length) return false;
    } else if (source && !card.sources?.some(s => s.source === source) && !entry.collectionSources?.some(s => s === source)) {
      return false;
    }
    return true;
  });
}

/** 一覧の並べ方。hot: おすすめ順 / new: 出た順 / month: この 1 か月 / rank: ランキング（docs/precedents/rulings/noah-home.md の R-noah-home-06）。値段の順は作らない（R-noah-home-12）。 */
export const NOAH_DIRECTORY_ORDERS = ['hot', 'new', 'month', 'rank'] as const;
export type NoahDirectoryOrder = typeof NOAH_DIRECTORY_ORDERS[number];
const DAY_MS = 86_400_000;
/** 直近 30 日に載った物を、新しい順。同じ時刻は id の順。始まりは UTC の日の頭にそろえる（続きを読む間に、端のカードが抜けて並びが変わらないように）。 */
function directoryMonth(entries: DirectoryEntry[], now: number): DirectoryEntry[] {
  const from = Math.floor(now / DAY_MS) * DAY_MS - 30 * DAY_MS;
  return entries.filter(entry => entry.listedAt !== undefined && entry.listedAt >= from)
    .sort((a, b) => b.listedAt! - a.listedAt! || a.card.id.localeCompare(b.card.id));
}
/** つないだ人の数が多い順（ランキング）。同じ数は id の順（読み直しても、読む順が変わっても、並びは変わらない）。つないだ人がいない物は、その後ろに id の順。 */
function directoryRank(entries: DirectoryEntry[]): DirectoryEntry[] {
  return [...entries].sort((a, b) => (b.people ?? 0) - (a.people ?? 0) || a.card.id.localeCompare(b.card.id));
}
function stableDirectoryOrder(entries: DirectoryEntry[], source: string, order: NoahDirectoryOrder, now: number): DirectoryEntry[] {
  if (order === 'month') return directoryMonth(entries, now);
  if (order === 'rank') return directoryRank(entries);
  return [...entries].sort((a,b) => {
    const rank = source === 'noah' ? b.observedAt-a.observedAt : order === 'new'
      ? (b.createdAt ?? 0)-(a.createdAt ?? 0)
      : (b.hot ?? -Infinity)-(a.hot ?? -Infinity);
    return rank || a.card.id.localeCompare(b.card.id);
  });
}

/** Search and rank the directory without applying the recommendation ranking. */
export function searchNoahDirectory(entries: DirectoryEntry[], source: string, query: string, order: NoahDirectoryOrder = 'hot', now = Date.now()):
  { entries: DirectoryEntry[]; near: boolean } {
  const filtered = sourceEntries(entries, source);
  const groups = noahSearchTerms(query).filter(group => group.length);
  if (!groups.length) return { entries: stableDirectoryOrder(filtered, source, order, now), near: false };
  const baseline = stableDirectoryOrder(filtered, source, order, now);
  const baselineOrder = new Map(baseline.map((entry, index) => [entry.card.id, index]));
  const scored = baseline.map(entry => {
    const labels = entry.useCases?.map(category => NOAH_USE_CASE_LABELS[category]).join(' ') ?? '';
    const fields = {
      name: entry.card.name,
      tags: entry.searchWords ?? '',
      summaryJa: entry.card.summaryJa ?? '',
      summary: entry.card.summary,
      other: `${entry.card.provider} ${labels}`,
    };
    return { entry, score: noahSearchScore(groups, fields, query), index: baselineOrder.get(entry.card.id) ?? Number.MAX_SAFE_INTEGER };
  });
  // 「ランキング」で探した時は、合った物を、つないだ人の数が多い順にする（同じ数の中は、今と同じく合い方の順。カードの順位が、上から小さい順に並ぶ）。
  type Scored = typeof scored[number];
  const byPeople: (a: Scored, b: Scored) => number = order === 'rank' ? (a, b) => (b.entry.people ?? 0) - (a.entry.people ?? 0) : () => 0;
  const complete = scored.filter(item => item.score.matched === groups.length).sort((a, b) => byPeople(a, b) || b.score.score - a.score.score || a.index - b.index || a.entry.card.id.localeCompare(b.entry.card.id));
  if (complete.length) return { entries: complete.map(item => item.entry), near: false };
  // 近い物は、今と同じ 60 件を合い方で選んでから、人数の順に並べ直す（選ぶ物は、並べ方で変えない）。
  const partial = scored.filter(item => item.score.matched > 0)
    .sort((a, b) => b.score.matched - a.score.matched || b.score.score - a.score.score || a.index - b.index || a.entry.card.id.localeCompare(b.entry.card.id))
    .slice(0, 60).sort(byPeople);
  // Keep literal/partial matches and all the existing listing filters. A
  // fallback is always labelled "near" and never creates an executable card.
  if (!partial.length) {
    const fit = noahNamedSkill(query);
    if (fit) {
      const related = baseline.filter(entry => noahSkillCardMatches(fit, entry.card, entry.searchWords));
      return { entries: related.slice(0, 60), near: related.length > 0 };
    }
  }
  return { entries: partial.map(item => item.entry), near: partial.length > 0 };
}

/** Backwards-compatible array-only selector used by existing callers/tests. */
export function selectNoahDirectory(entries: DirectoryEntry[], source: string, query: string, order: NoahDirectoryOrder = 'hot', now = Date.now()) {
  return searchNoahDirectory(entries, source, query, order, now).entries;
}
