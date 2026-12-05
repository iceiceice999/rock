/**
 * Noah の Agent の種類と利用の公開集計と、審査担当者向けの内訳。
 * 本人の問い「バックエンドでどの種類のエージェントが何個あってそれが何人に使われててみたいな情報ないの？」への答え。
 *
 * 公開の一覧（/api/noah/discover）と同じ一覧と、依頼の表（noah_asks・noah_connections）から、1 回で数える。
 * - 分野ごとの、出ている数・Noah からつなげる数・外のサイトへ飛ぶ数・使われた数・使った人数。
 * - 使った人は、審査者・アカウントの人・ブラウザだけの人に分ける。人の ID は返さない（数だけ）。
 * - 初めて成果が返った日ごとの数（検査の日に急に増えていないかを見るため）。
 * 通信も保存もしない関数だけ。本番のデータを集めるのは lib/noah-stats-server.ts。
 */
import type { DirectoryEntry } from './noah-agent-directory.ts';
import { NOAH_COLLECTION_LABELS, NOAH_COLLECTION_SOURCES } from './noah-collection.ts';
import { NOAH_PIN_TOPIC_LABELS, type NoahPinTopic } from './noah-pins.ts';

/** 系列とその本人の組。成果が返った依頼が 1 回以上ある組だけ（公開の「〇人が利用」と同じ決まり。lib/noah-intake-store.ts の USERS）。 */
export type NoahUsePair = { family: string; owner: string; firstAt: number; asks: number };
export type NoahOwnerKind = 'reviewer' | 'account' | 'browser';
export const NOAH_OWNER_KIND_LABELS: Record<NoahOwnerKind, string> = { reviewer: '審査者', account: 'アカウントの人', browser: 'ブラウザだけの人' };

/** 成果が返った依頼を、系列と本人の組ごとに 1 行で読む。 */
export const NOAH_USE_PAIRS_SQL = `SELECT c.family_key AS family, c.owner_id AS owner, MIN(a.finished_at) AS firstAt, COUNT(*) AS asks
  FROM noah_connections c JOIN noah_asks a ON a.connection_id = c.id AND a.owner_id = c.owner_id
  WHERE a.state = 'succeeded' GROUP BY c.family_key, c.owner_id`;

type Kinds = Record<NoahOwnerKind, number>;
export type NoahStatsTopicRow = { topic: NoahPinTopic; label: string; listed: number; connectable: number; external: number; used: number; people: number; kinds: Kinds };
export type NoahStatsReport = {
  generatedAt: number;
  listed: { total: number; connectable: number; discovered: number; both: number; marketplace: number };
  topics: NoahStatsTopicRow[];
  sources: { source: string; label: string; listed: number }[];
  usage: {
    agentsUsed: number; people: number; kinds: Kinds;
    agentsByPeople: { one: number; twoToFour: number; fiveOrMore: number };
    /** 初めて成果が返った日（日本時間）ごとの、系列と本人の組の数。直近 days 日。 */
    firstSuccessByDay: { day: string; pairs: number }[];
    top: { name: string; topic: NoahPinTopic; label: string; people: number; kinds: Kinds }[];
    /** 一覧に出ていない系列（取り下げ・隠した物など）で成果が返った組。 */
    unlisted: { agents: number; pairs: number };
  };
};

export type NoahPublicStatsReport = {
  generatedAt: number;
  listed: Pick<NoahStatsReport['listed'], 'total' | 'connectable'>;
  topics: Omit<NoahStatsTopicRow, 'kinds'>[];
  sources: NoahStatsReport['sources'];
  usage: Pick<NoahStatsReport['usage'], 'agentsUsed' | 'people'>;
};

const zero = (): Kinds => ({ reviewer: 0, account: 0, browser: 0 });
/** Noah からつなげる物（公開の一覧の「接続できる」と同じ決まり。lib/noah-agent-directory.ts の selectNoahDirectory）。 */
export const noahConnectable = (entry: DirectoryEntry) => entry.families.length > 0 || !!entry.firstParty || !!entry.cloudProfile;
const jstDay = (at: number) => new Date(at + 9 * 3_600_000).toISOString().slice(0, 10);

export function noahStatsReport({ entries, pairs, kindOf, now, days = 30, top = 10 }: {
  entries: readonly DirectoryEntry[]; pairs: readonly NoahUsePair[]; kindOf?: (owner: string) => NoahOwnerKind; now: number; days?: number; top?: number;
}): NoahStatsReport {
  const topics = new Map<NoahPinTopic, NoahStatsTopicRow & { owners: Set<string> }>();
  for (const id of Object.keys(NOAH_PIN_TOPIC_LABELS) as NoahPinTopic[]) {
    topics.set(id, { topic: id, label: NOAH_PIN_TOPIC_LABELS[id], listed: 0, connectable: 0, external: 0, used: 0, people: 0, kinds: zero(), owners: new Set() });
  }
  const listed = { total: entries.length, connectable: 0, discovered: 0, both: 0, marketplace: 0 };
  const byFamily = new Map<string, DirectoryEntry>();
  for (const entry of entries) {
    const row = topics.get(entry.card.topic) ?? topics.get('other')!;
    const connectable = noahConnectable(entry), discovered = !!entry.card.sources?.length;
    row.listed++;
    if (connectable) { row.connectable++; listed.connectable++; } else row.external++;
    if (discovered) listed.discovered++;
    if (connectable && discovered) listed.both++;
    if (entry.card.marketplace) listed.marketplace++;
    for (const family of entry.families) byFamily.set(family, entry);
  }
  const sources = NOAH_COLLECTION_SOURCES.map(source => ({ source, label: NOAH_COLLECTION_LABELS[source],
    listed: entries.filter(entry => entry.card.sources?.some(s => s.source === source) || entry.collectionSources?.includes(source)).length }))
    .filter(row => row.listed > 0).sort((a, b) => b.listed - a.listed);

  // 系列ごとと、Agent（一覧の 1 枚）ごとの本人。同じ Agent の別の系列は 1 枚にまとめる。
  const agentOwners = new Map<DirectoryEntry, Set<string>>(), everyone = new Set<string>(), unlistedFamilies = new Set<string>();
  let unlistedPairs = 0;
  const from = now - days * 86_400_000, perDay = new Map<string, number>();
  for (const pair of pairs) {
    if (pair.firstAt >= from) perDay.set(jstDay(pair.firstAt), (perDay.get(jstDay(pair.firstAt)) ?? 0) + 1);
    const entry = byFamily.get(pair.family);
    if (!entry) { unlistedFamilies.add(pair.family); unlistedPairs++; continue; }
    everyone.add(pair.owner);
    if (!agentOwners.has(entry)) agentOwners.set(entry, new Set());
    agentOwners.get(entry)!.add(pair.owner);
    (topics.get(entry.card.topic) ?? topics.get('other')!).owners.add(pair.owner);
  }
  const kindsOf = (owners: Iterable<string>) => {
    const kinds = zero();
    if (kindOf) for (const owner of owners) kinds[kindOf(owner)]++;
    return kinds;
  };
  const agentsByPeople = { one: 0, twoToFour: 0, fiveOrMore: 0 };
  for (const [entry, owners] of agentOwners) {
    (topics.get(entry.card.topic) ?? topics.get('other')!).used++;
    if (owners.size === 1) agentsByPeople.one++; else if (owners.size <= 4) agentsByPeople.twoToFour++; else agentsByPeople.fiveOrMore++;
  }
  const rows = [...topics.values()].map(({ owners, ...row }) => ({ ...row, people: owners.size, kinds: kindsOf(owners) }));
  const topRows = [...agentOwners].sort((a, b) => b[1].size - a[1].size || a[0].card.name.localeCompare(b[0].card.name)).slice(0, top)
    .map(([entry, owners]) => ({ name: entry.card.name, topic: entry.card.topic, label: NOAH_PIN_TOPIC_LABELS[entry.card.topic] ?? NOAH_PIN_TOPIC_LABELS.other, people: owners.size, kinds: kindsOf(owners) }));
  return {
    generatedAt: now,
    listed,
    // 出ている数の多い順。いろいろは最後（分からない物の数として見る）。
    topics: rows.sort((a, b) => Number(a.topic === 'other') - Number(b.topic === 'other') || b.listed - a.listed),
    sources,
    usage: {
      agentsUsed: agentOwners.size, people: everyone.size, kinds: kindsOf(everyone), agentsByPeople,
      firstSuccessByDay: [...perDay].sort((a, b) => a[0].localeCompare(b[0])).map(([day, count]) => ({ day, pairs: count })),
      top: topRows,
      unlisted: { agents: unlistedFamilies.size, pairs: unlistedPairs },
    },
  };
}

/** Public totals are limited to agents in the current public directory. */
export function noahPublicStatsReport(entries: readonly DirectoryEntry[], pairs: readonly NoahUsePair[], now: number): NoahPublicStatsReport {
  const { generatedAt, listed, topics, sources, usage } = noahStatsReport({ entries, pairs, now, days: 0, top: 0 });
  return {
    generatedAt,
    listed: { total: listed.total, connectable: listed.connectable },
    topics: topics.map(({ topic, label, listed, connectable, external, used, people }) => ({ topic, label, listed, connectable, external, used, people })),
    sources: sources.map(({ source, label, listed }) => ({ source, label, listed })),
    usage: { agentsUsed: usage.agentsUsed, people: usage.people },
  };
}

/**
 * 本人の種類を決める関数を作る。審査者は、ID（NOAH_REVIEWER_USER_IDS）と本人の印（NOAH_REVIEWER_OWNER_SCOPES）の両方から決める
 * （lib/noah-reviewer.ts と同じ。本番は印だけが入っている）。印は ownerScopeFor（lib/owner-intent.ts）で計算する。
 */
export async function noahOwnerKinds(owners: Iterable<string>, ids: string, scopes: string, scopeFor: (owner: string) => Promise<string>) {
  const reviewerIds = new Set(ids.split(',').map(value => value.trim()).filter(Boolean));
  const pinned = new Set(scopes.split(',').map(value => value.trim()).filter(value => /^owner-v1:[a-f0-9]{64}$/.test(value)));
  const reviewers = new Set<string>();
  for (const owner of new Set(owners)) {
    if (reviewerIds.has(owner) || (pinned.size > 0 && pinned.has(await scopeFor(owner)))) reviewers.add(owner);
  }
  return (owner: string): NoahOwnerKind => reviewers.has(owner) ? 'reviewer' : owner.startsWith('noah-browser:') ? 'browser' : 'account';
}
