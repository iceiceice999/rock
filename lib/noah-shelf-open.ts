/**
 * 棚を開ける前の確かめ（task 126 の 3.4。2026-12-04）。決まった計算だけ（通信も保存もしない）。
 *
 * 置くカード（最初の 17 枚 `data/noah-shelf-first-cards.json` と、Eve が組んだ下書き `data/noah-shelf-eve-packages.json`）を、
 * 本番の公開の一覧（GET /api/noah/intake）の今の事実で見て、運営が「動かして確かめた」にできるか（工程の Agent が全部一覧にある）を出し、
 * 受入（task 126 の 4 章: 棚 3 段にそれぞれ 3 個以上・そのうち 2 工程以上が 3 個以上）に届くかを数える。
 * 棚を開ける（切り替え NOAH_SHELF_PUBLIC と NOAH_SHELF_CHAINS）のは、本人に見せて答えをもらった後。ここでは開けない。
 * 手順は docs/noah/spec-110-shelf.md の 22 章。
 */
import { NOAH_SHELVES, type NoahPackage, type NoahShelfId } from './noah-shelf.ts';

/** 受入の数（task 126 の 4 章）。 */
export const NOAH_SHELF_OPEN_ACCEPTANCE = { perShelf: 3, multiStep: 3 } as const;

/** 本番の公開の一覧の 1 件（載っている系列だけが返る。section は、人が動かして成果が返った ran か、まだの new）。 */
export type NoahOpenListing = { id: string; section?: string };
export type NoahOpenCard = {
  id: string; shelf: NoahShelfId; title: string; source: 'first' | 'eve';
  /** 相手のサーバーの工程の数。 */
  remotes: number;
  /** 工程の Agent ごとの今の事実。listed: 一覧にある。ran: 人が動かして成果が返った事がある。 */
  agents: { familyId: string; listed: boolean; ran: boolean }[];
  /** 次の候補の Agent のうち、一覧にある数と、書いてある数。 */
  alternates: { listed: number; total: number };
  /** ready: 工程の Agent が全部一覧にある（運営が置いて、1 回動かして確かめられる）。missing: 一覧に無い Agent がある（置いても棚に出ない）。 */
  state: 'ready' | 'missing';
};
export type NoahOpenReport = {
  cards: NoahOpenCard[];
  shelves: { id: NoahShelfId; name: string; ready: number; multi: number }[];
  acceptance: { eachShelf: boolean; multiStep: boolean; multiReady: number };
};

/** カードごとの今の事実と、棚ごとの数。同じ ID のカードは、先に渡した方（最初の 17 枚）を使う。 */
export function noahShelfOpenReport(cards: { first: readonly NoahPackage[]; eve: readonly NoahPackage[] }, listing: readonly NoahOpenListing[]): NoahOpenReport {
  const facts = new Map(listing.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const out: NoahOpenCard[] = [];
  for (const [source, list] of [['first', cards.first], ['eve', cards.eve]] as const) {
    for (const pkg of list) {
      if (seen.has(pkg.id)) continue;
      seen.add(pkg.id);
      const remotes = pkg.steps.flatMap((step) => (step.ref.kind === 'family' ? [step] : []));
      const agents = remotes.map((step) => {
        const familyId = step.ref.kind === 'family' ? step.ref.familyId : '', fact = facts.get(familyId);
        return { familyId, listed: !!fact, ran: fact?.section === 'ran' };
      });
      const alternates = remotes.flatMap((step) => step.alternates ?? []);
      out.push({
        id: pkg.id, shelf: pkg.shelf, title: pkg.title, source, remotes: remotes.length, agents,
        alternates: { listed: alternates.filter((item) => facts.has(item.familyId)).length, total: alternates.length },
        state: agents.length > 0 && agents.every((agent) => agent.listed) ? 'ready' : 'missing',
      });
    }
  }
  const ready = out.filter((card) => card.state === 'ready');
  const shelves = NOAH_SHELVES.map((shelf) => {
    const mine = ready.filter((card) => card.shelf === shelf.id);
    return { id: shelf.id, name: shelf.name, ready: mine.length, multi: mine.filter((card) => card.remotes >= 2).length };
  });
  const multiReady = ready.filter((card) => card.remotes >= 2).length;
  return {
    cards: out, shelves,
    acceptance: { eachShelf: shelves.every((shelf) => shelf.ready >= NOAH_SHELF_OPEN_ACCEPTANCE.perShelf), multiStep: multiReady >= NOAH_SHELF_OPEN_ACCEPTANCE.multiStep, multiReady },
  };
}
