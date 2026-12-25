/**
 * 公開する表の純粋な関数（noah-data-commons の W-3・W-7・W-10）。
 *
 * 決まり:
 *  - 表に出すのは、公開に同意した記録で、型も道も今ある部品のカードにあり、同じ型・同じ道の違う人が 3 人（候補）以上の物だけ。
 *  - 人の印・困りごとの文は、どの返り値にも入れない（人数だけ）。
 *  - 「こう使えます」の文は、表の数だけから作る。LLM は使わない。同じ表からは、いつも同じ文が出る。
 * ここは通信も保存もしない。部品のカードのデータ（約 130KB）を読むので、画面ではサーバーの側で呼び、結果だけを渡す。
 */

import partCards from '../data/noah-part-cards.json' with { type: 'json' };
import openDatasets from '../data/eve-open-datasets.json' with { type: 'json' };
import { noahPartCapability, type NoahPartCard } from './noah-part-cards.ts';

/** 公開に同意した時の文の版。文の意味を変えたら、版も変える。 */
export const NOAH_OPEN_CONSENT_VERSION = 'noah-open-data/1';

/**
 * どれも候補の数。minPeople は lib/eve-need-birth.ts の EVE_SHARED_BUILD_MIN_PEOPLE と同じ数（試験で見張る）。
 * pageRows は 1 回に返す行、cacheMs は応答を置く時間、uses は「こう使えます」を 1 度に出す数。
 */
export const NOAH_OPEN_DATA_LIMITS = { minPeople: 3, pageRows: 500, cacheMs: 600_000, uses: 3 };

/** 表に付ける条件の文。 */
export const NOAH_OPEN_DATA_TERMS: string = 'この表は、開発に無料で使えます。人を特定する使い方はしないでください。';

export type NoahOpenRecord = { person: string; want: string; routeKey: string; accepted: boolean; openConsentVersion: string | null; at: number };
export type NoahOpenRoute = { routeKey: string; people: number; accepted: number; rejected: number };
/** people は、この行に出ている道を試した、違う人の数。出していない道の人は入れない。 */
export type NoahOpenRow = { want: string; people: number; routes: NoahOpenRoute[] };

const DEFAULT_CARDS = partCards.cards as readonly NoahPartCard[];

/** 並びを、動かす場所の言語の設定に左右されない形で決める。 */
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

type CardIndex = { wants: Map<string, string>; routes: Map<string, string> };
const indexes = new WeakMap<readonly NoahPartCard[], CardIndex>();

/**
 * 今あるカードから、出してよい型と道の鍵を引けるようにする（値はカードの名前）。
 * 道の鍵は、記録を送る画面（components/noah-pain-entrance.tsx の record()）が使う evePainCardKey と同じ「相手#道具」。
 * 記録できるのは、読み取りだけの道具（能力にできるカード）だけなので、ここでも同じ物に絞る。
 */
function cardIndex(cards: readonly NoahPartCard[]): CardIndex {
  const known = indexes.get(cards);
  if (known) return known;
  const index: CardIndex = { wants: new Map(), routes: new Map() };
  for (const card of cards) {
    const capability = noahPartCapability(card);
    if (!capability) continue;
    const name = card.name.replace(/^mcp-registry:/u, '').trim();
    index.wants.set(capability.produces, name);
    index.routes.set(`${card.server}#${card.tool}`, name);
  }
  indexes.set(cards, index);
  return index;
}

/**
 * 型も道も、今ある部品のカードにあるか。道の鍵は、丸ごと同じ物だけを通す（連絡先などの自由な文字列は、一部が合っていても通らない）。
 * 公開の表と、台帳の入口（knownOnly）が、同じこの判定を使う。
 */
export function noahOpenKnown(record: { want: string; routeKey: string }, cards: readonly NoahPartCard[] = DEFAULT_CARDS): boolean {
  const { wants, routes } = cardIndex(cards);
  return wants.has(record.want) && routes.has(record.routeKey);
}

/** 同じ人・同じ型・同じ道の 2 件のうち、a の方を数えるか。新しい方を数え、同じ時刻で答えが割れた時は「消えなかった」にする。 */
export const noahLaterAnswer = (a: { at: number; accepted: boolean }, b: { at: number; accepted: boolean }): boolean =>
  a.at > b.at || (a.at === b.at && !a.accepted);

/** 道の並び: 消えた人がいる道が先。次に、消えた見込み（台帳と同じ式）の高い順、人数の多い順、鍵の順。 */
const routeRate = (route: NoahOpenRoute) => (route.accepted + 1) / (route.people + 2);
const compareRoutes = (a: NoahOpenRoute, b: NoahOpenRoute) =>
  Number(b.accepted > 0) - Number(a.accepted > 0) || routeRate(b) - routeRate(a) || b.people - a.people || byText(a.routeKey, b.routeKey);

/**
 * 公開する表を作る。条件に合わない記録は、人数にも数えない。
 * 出してよい型と道は noahOpenKnown が決める。
 * 同じ人・同じ型・同じ道の記録は、一番新しい 1 件だけを見る。それに同意が無ければ、前に同意があっても、その人をその道に入れない。
 * 同じ時刻の物が 2 件ある時は、同意の無い方を先に採り、次に「消えなかった」を採る。
 * 行は人数の多い順。続きの印で分けて返すのは、呼ぶ側がする。
 */
export function noahOpenPainTable(records: readonly NoahOpenRecord[], options: { minPeople?: number; cards?: readonly NoahPartCard[] } = {}): NoahOpenRow[] {
  const cards = options.cards ?? DEFAULT_CARDS;
  const asked = options.minPeople;
  const minPeople = typeof asked === 'number' && Number.isSafeInteger(asked) && asked >= 1 ? asked : NOAH_OPEN_DATA_LIMITS.minPeople;

  // 型 → 道 → 人 → 新しい 1 件
  const table = new Map<string, Map<string, Map<string, NoahOpenRecord>>>();
  for (const record of records) {
    if (!record.person || !Number.isFinite(record.at) || !noahOpenKnown(record, cards)) continue;
    const routes = table.get(record.want) ?? new Map<string, Map<string, NoahOpenRecord>>();
    table.set(record.want, routes);
    const people = routes.get(record.routeKey) ?? new Map<string, NoahOpenRecord>();
    routes.set(record.routeKey, people);
    const before = people.get(record.person);
    const later = !before || (record.at === before.at && !record.openConsentVersion !== !before.openConsentVersion
      ? !record.openConsentVersion : noahLaterAnswer(record, before));
    if (later) people.set(record.person, record);
  }

  const rows: NoahOpenRow[] = [];
  for (const [want, routes] of table) {
    const persons = new Set<string>();
    const open: NoahOpenRoute[] = [];
    for (const [routeKey, latest] of routes) {
      const people = new Map([...latest].filter(([, record]) => record.openConsentVersion));
      if (people.size < minPeople) continue;
      let accepted = 0;
      for (const [person, record] of people) {
        persons.add(person);
        if (record.accepted) accepted += 1;
      }
      open.push({ routeKey, people: people.size, accepted, rejected: people.size - accepted });
    }
    if (open.length) rows.push({ want, people: persons.size, routes: open.sort(compareRoutes) });
  }
  return rows.sort((a, b) => b.people - a.people || byText(a.want, b.want));
}

/**
 * 「このデータは、こう使えます」の 1 文。
 * unsolved は消えた道がまだ無い型、solved は消えた道がある型、compare は道が 2 つ以上ある型。
 * routeKeys は、その文が言っている道（unsolved は行の全部の道、solved は 1 つ、compare は 2 つ）。
 */
export type NoahDataUse = { kind: 'unsolved' | 'solved' | 'compare'; want: string; routeKeys: string[]; text: string };

/** 行が 0 の時の文。 */
export const NOAH_DATA_USES_EMPTY = 'まだ計算できるだけの記録がありません';
/** カードから名前が引けない時の呼び名。英数字の印は出さない。 */
const UNKNOWN_NAME = '名前の分からない道具';

/**
 * 表から「こう使えます」の文を作る。数字は、表の人数（people）と、一番上の道の消えた人数（accepted）だけ。
 * 並びは unsolved・solved・compare の順。それぞれの中は、人数の多い順。
 * limit は出す数。1 つの Agent の分を選ぶ時は、Infinity を渡して全部の文を作ってから noahDataUsesForRoute で選ぶ。
 * 行が 0 の時は空を返すので、画面は NOAH_DATA_USES_EMPTY を出す。
 */
export function noahDataUses(rows: readonly NoahOpenRow[], cards: readonly NoahPartCard[] = DEFAULT_CARDS, limit: number = NOAH_OPEN_DATA_LIMITS.uses): NoahDataUse[] {
  const { wants, routes: routeNames } = cardIndex(cards);
  const label = (name: string | undefined) => `「${name || UNKNOWN_NAME}」`;
  const unsolved: NoahDataUse[] = [];
  const solved: NoahDataUse[] = [];
  const compare: NoahDataUse[] = [];
  for (const row of [...rows].sort((a, b) => b.people - a.people || byText(a.want, b.want))) {
    const routes = [...row.routes].sort(compareRoutes);
    const best = routes[0];
    if (!best) continue;
    const want = label(wants.get(row.want));
    if (best.accepted > 0) {
      const route = label(routeNames.get(best.routeKey));
      solved.push({ kind: 'solved', want: row.want, routeKeys: [best.routeKey],
        text: `${want}の困りごと: この困りごとは、${row.people} 人のうち ${best.accepted} 人が、この道${route === want ? '' : `（${route}）`}で消えました。` });
    } else {
      unsolved.push({ kind: 'unsolved', want: row.want, routeKeys: routes.map((route) => route.routeKey),
        text: `${want}の困りごと: ${row.people} 人が困っていますが、消えた道がまだありません。作ると使われるかもしれません。` });
    }
    if (routes.length >= 2) {
      const pair = routes.slice(0, 2).map((route) => route.routeKey);
      compare.push({ kind: 'compare', want: row.want, routeKeys: pair,
        text: `${pair.map((key) => label(routeNames.get(key))).join('と')}は、同じ困りごとで試されています。比べられます。` });
    }
  }
  return [...unsolved, ...solved, ...compare].slice(0, Math.max(0, limit));
}

/** 1 つの Agent の道に当たる文だけを、同じ並びのまま選ぶ。 */
export function noahDataUsesForRoute(uses: readonly NoahDataUse[], routeKey: string): NoahDataUse[] {
  return uses.filter((use) => use.routeKeys.includes(routeKey)).slice(0, NOAH_OPEN_DATA_LIMITS.uses);
}

/** 公開されているデータへの案内 1 件。checkedAt は運営が確かめた日（YYYY-MM-DD）、for は何に使うか。 */
export type NoahOpenDataset = { name: string; url: string; holder: string; license: string; checkedAt: string; for: string };

const DATASET_KEYS = ['name', 'url', 'holder', 'license', 'checkedAt', 'for'] as const;

function isHttps(value: string): boolean {
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}
function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/** データの案内を読む。空の項目がある物・https でない物・確かめた日が正しくない物は落とす。6 つのほかの項目は返さない。 */
export function noahOpenDatasets(raw: unknown = openDatasets): NoahOpenDataset[] {
  const list = raw && typeof raw === 'object' ? (raw as { datasets?: unknown }).datasets : null;
  if (!Array.isArray(list)) return [];
  const datasets: NoahOpenDataset[] = [];
  for (const item of list as unknown[]) {
    if (!item || typeof item !== 'object') continue;
    const source = item as Record<string, unknown>;
    const read = (key: (typeof DATASET_KEYS)[number]) => { const value = source[key]; return typeof value === 'string' ? value.trim() : ''; };
    const dataset: NoahOpenDataset = { name: read('name'), url: read('url'), holder: read('holder'), license: read('license'), checkedAt: read('checkedAt'), for: read('for') };
    if (DATASET_KEYS.some((key) => !dataset[key]) || !isHttps(dataset.url) || !isDay(dataset.checkedAt)) continue;
    datasets.push(dataset);
  }
  return datasets;
}

/** 型と道の印を、カードの名前に直す。引けない時は決まった呼び名（画面に英数字の印を出さないため）。 */
export const noahOpenWantName = (want: string, cards: readonly NoahPartCard[] = DEFAULT_CARDS): string => cardIndex(cards).wants.get(want) || UNKNOWN_NAME;
export const noahOpenRouteName = (routeKey: string, cards: readonly NoahPartCard[] = DEFAULT_CARDS): string => cardIndex(cards).routes.get(routeKey) || UNKNOWN_NAME;
