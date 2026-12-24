/**
 * 売り買いを開けられるかの物差し（作業票 297。設計: docs/noah/memo-20261214-design.md の 4.2）。通信しない。読むだけ。
 * 本人（2026-12-14 の音声メモ）:「もっといいエージェントできてから。第2フェーズだね」を、数にする。
 * 「いい Agent」は 5 つの条件を全部満たす Agent。「いい Agent」が 100 体（候補）に届いたら open が真。物差しは切り替えを自分では開けない。開けるのは本人。
 * 今ある表から測れない条件は null。null の条件がある Agent は、いいかどうかを決めない（数を作らない）。
 */
import { POINT_MARKET_MIN_PEOPLE } from './noah-point-market.ts';

/** 条件の数（全部、候補。変えるのは本人）。 */
export const NOAH_MARKET_READINESS = {
  /** つないだ人（POINT_MARKET_MIN_PEOPLE と同じ）。 */
  people: POINT_MARKET_MIN_PEOPLE,
  /** 直近 30 日に完了した仕事。 */
  jobs30d: 30,
  /** 頼んだ仕事のうち、成果が届いた割合。 */
  delivered: 0.8,
  /** 掲載からの日数。 */
  listedDays: 30,
  /** コメント。 */
  comments: 5,
  /** 「いい Agent」が何体で「開けられます」か。 */
  target: 100,
} as const;

export type NoahReadinessCriterion = 'people' | 'jobs30d' | 'delivered' | 'listedDays' | 'comments';
export const NOAH_READINESS_CRITERIA: readonly NoahReadinessCriterion[] = ['people', 'jobs30d', 'delivered', 'listedDays', 'comments'];

/** 1 体の Agent の、測った値。測れない値は null。delivered は 0〜1（終わった仕事が 0 件の時は null）。 */
export type NoahReadinessFacts = { people: number | null; jobs30d: number | null; delivered: number | null; listedDays: number | null; comments: number | null };

/** 1 体が「いい Agent」か。どれか 1 つが足りなければ false。足りない物が無く、測れない物があれば null。 */
export function noahAgentReady(facts: NoahReadinessFacts, limits = NOAH_MARKET_READINESS): boolean | null {
  const checks = [
    facts.people === null ? null : facts.people >= limits.people,
    facts.jobs30d === null ? null : facts.jobs30d >= limits.jobs30d,
    facts.delivered === null ? null : facts.delivered >= limits.delivered,
    facts.listedDays === null ? null : facts.listedDays >= limits.listedDays,
    facts.comments === null ? null : facts.comments >= limits.comments,
  ];
  if (checks.includes(false)) return false;
  return checks.includes(null) ? null : true;
}

export type NoahMarketReadiness = {
  /** 「いい Agent」の数。測れない条件が 1 つでもある時は null（画面は「測れません」）。 */
  ready: number | null;
  target: number;
  /** 「いい Agent」が target に届いたか。ready が null の時は null。 */
  open: boolean | null;
  /** 全部の Agent で測れなかった条件。 */
  unmeasured: NoahReadinessCriterion[];
  /** 見た掲載中の Agent の数。 */
  agents: number;
};

/**
 * 掲載中の Agent の全部から、物差しの答えを作る。unmeasured は、その条件をどの Agent でも測れなかった時（今ある表に無い時）に入る。
 * 測れない条件が 1 つでもある時は ready を null にする（どの Agent も「いい」と言えないので、0 と書かない）。
 */
export function noahMarketReadiness(agents: readonly NoahReadinessFacts[], limits = NOAH_MARKET_READINESS, known?: readonly NoahReadinessCriterion[]): NoahMarketReadiness {
  // known: 表が読めて測れる条件（呼ぶ側が知っている時）。無い時は、どの Agent でも値が無い条件を測れないと見る。
  const unmeasured = NOAH_READINESS_CRITERIA.filter((key) => known ? !known.includes(key) : agents.every((facts) => facts[key] === null));
  if (unmeasured.length > 0) return { ready: null, target: limits.target, open: null, unmeasured, agents: agents.length };
  // 測れた条件だけで足りないと分かる Agent は false。値が欠けた Agent（null）は、いいと数えない。
  const ready = agents.filter((facts) => noahAgentReady(facts, limits) === true).length;
  return { ready, target: limits.target, open: ready >= limits.target, unmeasured: [], agents: agents.length };
}

/** 表から読んだ行（lib/noah-stats-server.ts が読む。読めなかった表は null）。 */
export type NoahReadinessRows = {
  /** 掲載中の系列の ID。 */
  listed: readonly string[];
  /** 系列ごとの、つないだ人（noah_connections の connected_at がある本人の数）。 */
  people: ReadonlyMap<string, number> | null;
  /** 系列ごとの、直近 30 日に終わった依頼（ok: 成果が届いた数、done: 終わった数）。 */
  asks30d: ReadonlyMap<string, { ok: number; done: number }> | null;
  /** 系列ごとのコメントの数（口コミの ID から系列へ直した物）。 */
  comments: ReadonlyMap<string, number> | null;
  /** 系列ごとの、掲載からの日数。今ある表に掲載の日が無いので、今は null。 */
  listedDays: ReadonlyMap<string, number> | null;
};

/** 行から、1 体ずつの値を作る。表が読めた時は、行の無い系列を 0 と数える（その表に記録が無い事は、0 件の事実）。 */
export function noahReadinessFacts(rows: NoahReadinessRows): NoahReadinessFacts[] {
  return rows.listed.map((id) => {
    const asks = rows.asks30d ? rows.asks30d.get(id) ?? { ok: 0, done: 0 } : null;
    return {
      people: rows.people ? rows.people.get(id) ?? 0 : null,
      jobs30d: asks ? asks.ok : null,
      delivered: asks && asks.done > 0 ? asks.ok / asks.done : null,
      listedDays: rows.listedDays ? rows.listedDays.get(id) ?? null : null,
      comments: rows.comments ? rows.comments.get(id) ?? 0 : null,
    };
  });
}

/** 表の行から、物差しの答えまで（lib/noah-stats-server.ts が使う）。読めなかった表の条件は、測れない条件になる。 */
export function noahMarketReadinessFromRows(rows: NoahReadinessRows, limits = NOAH_MARKET_READINESS): NoahMarketReadiness {
  const known: NoahReadinessCriterion[] = [];
  if (rows.people) known.push('people');
  if (rows.asks30d) known.push('jobs30d', 'delivered');
  if (rows.listedDays) known.push('listedDays');
  if (rows.comments) known.push('comments');
  return noahMarketReadiness(noahReadinessFacts(rows), limits, known);
}
