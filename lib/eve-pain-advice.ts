/**
 * Eve が作る前に、負の台帳を 1 回引く（W-noah-data-commons-5。R-noah-data-commons-03・R-noah-data-commons-11）。
 *
 * 困りごとが消えた道がもうある時だけ、「この道で消えた人が N 人います。先に試しますか」を出すための材料を返す。
 *  - 知らせが出るのは、公開に同意した人が 3 人（候補）以上の型だけ。人数と同意の条件はサーバー（lib/noah-pain-ledger.ts）が効かせ、足りない時は build を返す。
 *    ここでは数え直さない。build が返ったら、何も出さずに作る流れへ進む。
 *  - 欲しい成果の型（want）は、部品のカードの produces。台帳に記録する時（components/noah-pain-entrance.tsx）と同じ決め方なので、同じ困りごとなら同じ型になる。
 *    1 つに決まらない相談（合うカードが無い・どれか聞かないと決まらない）では null を返し、台帳を引かない。
 *  - 外へ送るのは型だけ。相談の文は送らない。
 *  - 引けない時・遅い時・形が違う時は、何も出さない。データのために、開発を止めない。例外も投げない。
 * 部品のカードを読み込むので、画面からは要る時だけ読む（components/eve-pain-advice.tsx の dynamic import）。
 */

import partCards from '../data/noah-part-cards.json' with { type: 'json' };
import { evePainCardKey, evePainPlan } from './eve-pain-intake.ts';
import { noahPartCapability, type NoahPartCard } from './noah-part-cards.ts';
import { noahReadyDetailHref } from './noah-ready-view.ts';

/** 台帳の返事を待つ長さ（候補。変えるのは本人）。 */
export const EVE_PAIN_ADVICE_MS = 2_000;
const WANT = /^[a-z][a-z0-9-]{0,47}$/u;
const CARDS = partCards.cards as readonly NoahPartCard[];

export type EvePainAdvice = { show: true; people: number; routeKey: string } | { show: false };
/** 画面に出す物。name は人が読める名前で、分からない時は null（英数字の鍵は出さない）。 */
export type EvePainRouteView = { people: number; name: string | null; href: string };

/** 通信のうち、使う所だけ（試験では作り物を渡す）。 */
type EvePainFetch = (url: string, init: { cache: 'no-store'; signal: AbortSignal }) => Promise<Pick<Response, 'ok' | 'json'>>;

const HIDE: EvePainAdvice = { show: false };
const count = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

/** 台帳の返事を、「出す／出さない」に直す。 */
export function evePainAdviceFrom(want: string, body: unknown): EvePainAdvice {
  const value = body as { want?: unknown; action?: unknown; people?: unknown; solvedPeople?: unknown; route?: { key?: unknown; accepted?: unknown } | null } | null;
  if (!value || typeof value !== 'object' || value.want !== want || value.action !== 'reuse') return HIDE;
  const { people, solvedPeople, route } = value;
  if (!count(people) || !route || typeof route.key !== 'string' || !route.key || !count(route.accepted)) return HIDE;
  // people は「消えなかった」と答えた人も数え、route.accepted は記録の件数（同じ人が別の日に押すと増える）。
  // 「消えた人」と言えるのは、違う人を数えた solvedPeople だけ。無い時は、知らせを出さない。
  if (!count(solvedPeople)) return HIDE;
  return { show: true, people: solvedPeople, routeKey: route.key };
}

/** 台帳を 1 回だけ引く。やり直しはしない。timeoutMs を過ぎたら、返事を待たずに「出さない」を返す。 */
export async function evePainAdvice(want: string, { fetch: get, timeoutMs = EVE_PAIN_ADVICE_MS }: { fetch: EvePainFetch; timeoutMs?: number }): Promise<EvePainAdvice> {
  if (!WANT.test(want)) return HIDE;
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<EvePainAdvice>((resolve) => { timer = setTimeout(() => { resolve(HIDE); stop.abort(); }, timeoutMs); });
  const asked = (async () => {
    const response = await get('/api/noah/pain-ledger?' + new URLSearchParams({ want }), { cache: 'no-store', signal: stop.signal });
    return response.ok ? evePainAdviceFrom(want, await response.json()) : HIDE;
  })().catch(() => HIDE);
  try { return await Promise.race([asked, late]); } finally { clearTimeout(timer); }
}

/** 相談の文（先の物から順に見る）から、欲しい成果の型を決める。決まらなければ null。 */
export function evePainWant(texts: readonly string[], locale: string, cards: readonly NoahPartCard[] = CARDS): string | null {
  for (const text of texts) {
    const { chosen } = evePainPlan(text, cards, locale === 'ja' ? { region: 'jp', language: 'ja' } : {});
    const capability = chosen && noahPartCapability(chosen);
    if (capability) return capability.produces;
  }
  return null;
}

/** 道の鍵から、名前と行き先を決める。カードがあれば、その道具の画面。無ければ、今ある「困りごとから選ぶ」。 */
export function evePainRouteView(advice: EvePainAdvice, cards: readonly NoahPartCard[] = CARDS): EvePainRouteView | null {
  if (!advice.show) return null;
  const card = cards.find((item) => evePainCardKey(item) === advice.routeKey);
  return {
    people: advice.people,
    name: card ? card.name.replace(/^mcp-registry:/u, '') : null,
    href: card ? noahReadyDetailHref(card.server, { tool: card.tool }) : '/noah/pain',
  };
}
