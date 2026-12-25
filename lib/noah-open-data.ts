/**
 * みんなの困りごとの表（W-noah-data-commons-3・7・10）。集めた記録を、だれの事か分からない形にまとめる、純粋な計算だけを置く。
 *
 * 決まり（docs/precedents/rulings/noah-data-commons.md の 4 章）:
 *  - 出すのは、公開に同意した記録だけ。同じ成果の型と同じ道に、違う人が NOAH_OPEN_MIN_PEOPLE 人以上いる行だけ。
 *  - 型と道は、今ある部品のカードにある物だけ。道の鍵には何でも書けるので、カードに無い物は出さない（連絡先を書き込まれても、外へ出ない）。
 *  - 困りごとの文・名前・連絡先・本人の印は、入力にも出力にも入れない。
 *  - 「こう使えます」の文は、数えた事実だけから作る。LLM は使わない。同じ表からは、いつも同じ文が出る。金額と約束を書かない。
 * ここは通信も保存もしない。設定 NOAH_OPEN_DATA の既定は閉。開けるのは本人（一度公開した表は、写した人の手元から消せない）。
 */
import { EVE_SHARED_BUILD_MIN_PEOPLE } from './eve-need-birth.ts';
import type { EveEvidenceKind } from './eve-agent-ecosystem.ts';
import { noahPartCapability, type NoahPartCard } from './noah-part-cards.ts';
import { noahPlainToolLabel } from './noah-pain-words.ts';

/** 設定 NOAH_OPEN_DATA。`on` の時だけ開く。ほかの値・空・未設定は閉（既定）。 */
export const noahOpenDataOn = (value: unknown): boolean => value === 'on';

/** 1 行に要る、違う人の数（候補）。 */
export const NOAH_OPEN_MIN_PEOPLE = EVE_SHARED_BUILD_MIN_PEOPLE;
/** 集計を置いておく時間（候補）。 */
export const NOAH_OPEN_CACHE_MS = 10 * 60_000;
/** 1 回に返す行の数（候補）。 */
export const NOAH_OPEN_PAGE_ROWS = 500;
/** 一度に出す「こう使えます」の数（候補）。 */
export const NOAH_DATA_USES_MAX = 3;
/** 公開への同意の文の版。文の意味を変えたら、版も変える。 */
export const NOAH_OPEN_CONSENT_VERSION = 'open-pain/1';
/** 表に添える条件。 */
export const NOAH_OPEN_TERMS = '開発に、無料で使えます。人を特定する使い方はしないでください。';

/** 集計の入力になる 1 件。person は人数を数えるためだけに使う。 */
export type NoahOpenRecord = { person: string; want: string; routeKey: string; accepted: boolean; at: number; openConsentVersion: string | null };
/** 型と道の組ごとの数。 */
export type NoahPainGroup = { want: string; routeKey: string; people: number; solvedPeople: number; runs: number; accepted: number; evidence: EveEvidenceKind; expectedMinor: number; firstAt: number; lastAt: number };
export type NoahOpenRoute = { key: string; name: string; people: number; solvedPeople: number; solved: number; notSolved: number };
export type NoahOpenRow = { want: string; name: string; people: number; routes: NoahOpenRoute[] };
export type NoahOpenTable = { rows: NoahOpenRow[]; from: string | null; to: string | null };

type CardIndex = { wants: Map<string, string>; routes: Map<string, string> };

const cardLabel = (card: NoahPartCard) => `${card.name.replace(/^mcp-registry:/u, '')}（${noahPlainToolLabel(card.tool)}）`;

/** カードから、出してよい型と道と、その名前を作る。 */
export function noahOpenCardIndex(cards: readonly NoahPartCard[]): CardIndex {
  const index: CardIndex = { wants: new Map(), routes: new Map() };
  for (const card of cards) {
    const capability = noahPartCapability(card);
    if (!capability) continue;
    index.wants.set(capability.produces, cardLabel(card));
    index.routes.set(`${card.server}#${card.tool}`, cardLabel(card));
  }
  return index;
}

/** 証拠の強い順。 */
const EVIDENCE: readonly EveEvidenceKind[] = ['external-record', 'machine-check', 'owner-accept'];

/** 型の人数（同じ人が 2 つの道を試しても 1 人）と、型と道の組ごとの数を、記録から数える。人数が min に満たない組は落とす。 */
export function noahPainGroups(records: readonly (Pick<NoahOpenRecord, 'person' | 'want' | 'routeKey' | 'accepted' | 'at'> & { evidence?: EveEvidenceKind; expectedMinor?: number })[], min: number): { groups: NoahPainGroup[]; people: Map<string, number> } {
  const found = new Map<string, NoahPainGroup & { who: Set<string>; solvedWho: Set<string> }>();
  for (const { want, routeKey, person, accepted, at, evidence = 'owner-accept', expectedMinor = 0 } of records) {
    const key = `${want}\n${routeKey}`;
    let group = found.get(key);
    if (!group) found.set(key, group = { want, routeKey, people: 0, solvedPeople: 0, runs: 0, accepted: 0, evidence, expectedMinor, firstAt: at, lastAt: at, who: new Set(), solvedWho: new Set() });
    group.who.add(person);
    group.runs += 1;
    if (accepted) { group.accepted += 1; group.solvedWho.add(person); }
    if (EVIDENCE.indexOf(evidence) < EVIDENCE.indexOf(group.evidence)) group.evidence = evidence;
    group.expectedMinor = Math.min(group.expectedMinor, expectedMinor);
    group.firstAt = Math.min(group.firstAt, at);
    group.lastAt = Math.max(group.lastAt, at);
  }
  const everyone = new Map<string, Set<string>>();
  const groups: NoahPainGroup[] = [];
  for (const { who, solvedWho, ...group } of found.values()) {
    if (who.size < min) continue;
    groups.push({ ...group, people: who.size, solvedPeople: solvedWho.size });
    everyone.set(group.want, new Set([...(everyone.get(group.want) ?? []), ...who]));
  }
  return { groups, people: new Map([...everyone].map(([want, who]) => [want, who.size])) };
}

const day = (at: number) => new Date(at + 9 * 3_600_000).toISOString().slice(0, 10);
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** 数え終わった組を、公開する表にする。人数の線とカードの線は、ここでも必ず当てる。 */
export function noahOpenTableOf(input: { groups: readonly NoahPainGroup[]; people: ReadonlyMap<string, number> }, cards: readonly NoahPartCard[]): NoahOpenTable {
  const index = noahOpenCardIndex(cards);
  const rows = new Map<string, NoahOpenRow>();
  let from = Infinity, to = -Infinity;
  for (const group of input.groups) {
    const name = index.wants.get(group.want), routeName = index.routes.get(group.routeKey);
    if (name === undefined || routeName === undefined || group.people < NOAH_OPEN_MIN_PEOPLE) continue;
    const row = rows.get(group.want) ?? { want: group.want, name, people: input.people.get(group.want) ?? group.people, routes: [] };
    row.routes.push({ key: group.routeKey, name: routeName, people: group.people, solvedPeople: group.solvedPeople, solved: group.accepted, notSolved: group.runs - group.accepted });
    rows.set(group.want, row);
    from = Math.min(from, group.firstAt); to = Math.max(to, group.lastAt);
  }
  const rate = (route: NoahOpenRoute) => (route.solved + 1) / (route.solved + route.notSolved + 2);
  for (const row of rows.values()) row.routes.sort((a, b) => rate(b) - rate(a) || b.people - a.people || byText(a.key, b.key));
  return {
    rows: [...rows.values()].sort((a, b) => b.people - a.people || byText(a.want, b.want)),
    from: rows.size ? day(from) : null, to: rows.size ? day(to) : null,
  };
}

/** 記録から、公開する表を作る。同意の無い記録は、人数にも数えない。 */
export function noahOpenPainTable(records: readonly NoahOpenRecord[], cards: readonly NoahPartCard[]): NoahOpenTable {
  const index = noahOpenCardIndex(cards);
  return noahOpenTableOf(noahPainGroups(records.filter((row) => row.openConsentVersion !== null && index.wants.has(row.want) && index.routes.has(row.routeKey)), NOAH_OPEN_MIN_PEOPLE), cards);
}

/** 画面の言葉の表で訳せるように、文の型（text）と数（values）を分けて返す。 */
export type NoahDataUse = { kind: 'unsolved' | 'solved' | 'compare'; want: string; routes: string[]; text: string; values: Record<string, string | number> };
export const NOAH_DATA_USE_TEXT = {
  solved: '「{name}」の困りごとは、{people} 人のうち {solved} 人が、この道で消えました。',
  unsolved: '「{name}」で {people} 人が困っていますが、消えた道がまだありません。作ると使われるかもしれません。',
  compare: '「{first}」と「{second}」は、同じ困りごとで試されています。比べられます。',
  none: 'まだ計算できるだけの記録がありません。',
} as const;

/** 文の型に数を入れる（日本語の文）。 */
export const noahDataUseLine = (use: Pick<NoahDataUse, 'text' | 'values'>) => use.text.replace(/\{(\w+)\}/gu, (whole, key: string) => String(use.values[key] ?? whole));

/**
 * 「このデータは、こう使えます」を計算する。並びは、消えた道が無い型（人数の多い順）→ 消えた道がある型 → 道が 2 つ以上ある型。
 * 名前は、英数字の印ではなく、カードの名前を使う。カードに無い型は、文にしない。
 */
export function noahDataUses(rows: readonly NoahOpenRow[], cards: readonly NoahPartCard[], max = NOAH_DATA_USES_MAX): NoahDataUse[] {
  const index = noahOpenCardIndex(cards);
  const known = rows.filter((row) => index.wants.has(row.want)).sort((a, b) => b.people - a.people || byText(a.want, b.want));
  const unsolved: NoahDataUse[] = [], solved: NoahDataUse[] = [], compare: NoahDataUse[] = [];
  for (const row of known) {
    const routes = row.routes.filter((route) => index.routes.has(route.key));
    const name = index.wants.get(row.want)!;
    const best = routes.find((route) => route.solvedPeople > 0);
    if (best) solved.push({ kind: 'solved', want: row.want, routes: [best.key], text: NOAH_DATA_USE_TEXT.solved, values: { name: index.routes.get(best.key)!, people: best.people, solved: best.solvedPeople } });
    else if (routes.length) unsolved.push({ kind: 'unsolved', want: row.want, routes: routes.map((route) => route.key), text: NOAH_DATA_USE_TEXT.unsolved, values: { name, people: row.people } });
    if (routes.length > 1) compare.push({ kind: 'compare', want: row.want, routes: routes.slice(0, 2).map((route) => route.key), text: NOAH_DATA_USE_TEXT.compare, values: { first: index.routes.get(routes[0].key)!, second: index.routes.get(routes[1].key)! } });
  }
  return [...unsolved, ...solved, ...compare].slice(0, max);
}

/** Agent を作るのに足りないデータへの案内の 1 件。ファイルは預からない。 */
export type NoahOpenDataset = { name: string; url: string; holder: string; license: string; checkedAt: string; for: string[] };

/** 案内の一覧を読む。https でない物・利用の条件や確かめた日が無い物は落とす。 */
export function noahOpenDatasets(value: unknown): NoahOpenDataset[] {
  const items = (value as { datasets?: unknown } | null)?.datasets;
  if (!Array.isArray(items)) return [];
  const text = (field: unknown, max: number): field is string => typeof field === 'string' && field.trim().length > 0 && field.length <= max;
  return items.filter((item): item is NoahOpenDataset => {
    if (!item || typeof item !== 'object') return false;
    const { name, url, holder, license, checkedAt, for: uses } = item as Record<string, unknown>;
    if (!text(name, 120) || !text(url, 500) || !text(holder, 120) || !text(license, 300)) return false;
    if (typeof checkedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(checkedAt) || !Number.isFinite(Date.parse(checkedAt))) return false;
    if (!Array.isArray(uses) || !uses.length || uses.some((use) => !text(use, 80))) return false;
    try { const parsed = new URL(url); return parsed.protocol === 'https:' && !parsed.username && !parsed.password; } catch { return false; }
  });
}
