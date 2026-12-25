/**
 * Eye の「運転」に出す、負の解決の効率の 7 つの数（W-eve-need-resolution-4。R-eve-need-resolution-03・-11・-12）。
 *
 * もとは表 eve_need_builds（drizzle/0111_eve_need_builds.sql）。読むだけ。数えるのは SQL の中で、人の印（owner_id など）は表の外に出さない。
 *  - 頼まれた負の数: 期間の中に作られた行の数。
 *  - 作らずに型で済んだ割合: 届けた物（offered・accepted・declined）のうち、via = 'type'。
 *  - 「使う」が押された割合: 届けた物のうち、accepted。
 *  - 30 日の間に同じ負がまた起きた割合: accepted のうち、その行の後 30 日の間に、同じ人・同じ負の新しい行がある物。
 *    受け取った時刻の列は無いので、行を作った時から数える（受け取る前は同じ負の行が増えないので、後の行は必ず受け取った後の物）。
 *  - 本人が押した回数: accepted の行の presses の平均。目当ての回数を超えた行の数も出す。
 *  - 頼んでから届くまでの時間: offered_at がある行の、offered_at - created_at の真ん中の値。型で済んだ物と作った物も分けて出す。
 *  - 24 時間を超えた頼みの数: 届いた行は offered_at まで、待っている行（queued・building・trial）は今まで、failed は終わった時（updated_at）までで見る。
 *    届いた時刻が無い offered・accepted・declined は、時間が分からないので入れない。
 * 数ごとに、分母の人が EYE_NEED_MIN_PEOPLE 人より少なければ「少ない」とだけ返す。
 * 種類ごとの所は、割合だけを返す。件数も返すと、全体から引き算して「少ない」種類の件数が分かるため。
 */
import { NOAH_PAIN_KIND_LABEL, NOAH_PAIN_KINDS, type NoahPainKind } from './noah-need-concepts.ts';

/** 別々の人がこれより少ない所は、数を出さない（候補）。 */
export const EYE_NEED_MIN_PEOPLE = 5;
/** 数える期間（候補）。30 日のうちにまた起きたかを見るので、30 日より長くする。 */
export const EYE_NEED_DAYS = 90;
/** 同じ負がまた起きたかを見る日数（作業の文のとおり）。 */
export const EYE_NEED_AGAIN_DAYS = 30;
/** 使い始めるまでに本人が押す回数の目当て（候補）。頼む・使うの 2 回。 */
export const EYE_NEED_PRESS_GOAL = 2;
/** 届くまでの時間の上限（候補）。これを超えた頼みを数える。 */
export const EYE_NEED_LATE_HOURS = 24;
const HOUR = 3_600_000, DAY = 24 * HOUR;

/** few: 人が少ない。none: 分母が 0。どちらも、数を持たない。 */
export type EyeNeedNumber = { state: 'ok'; value: number } | { state: 'few' } | { state: 'none' };
export type EyeNeedRates = { byType: EyeNeedNumber; used: EyeNeedNumber; again: EyeNeedNumber };
/** 本人の手間と時間。presses は回（小数 1 桁）、wait の 3 つは秒、overPresses と late は件。全体だけで、種類ごとには出さない。 */
export type EyeNeedEffort = {
  presses: EyeNeedNumber; overPresses: EyeNeedNumber;
  wait: EyeNeedNumber; waitType: EyeNeedNumber; waitBuilt: EyeNeedNumber;
  late: EyeNeedNumber;
};
export type EyeNeedKind = NoahPainKind | 'other';
export type EyeNeedReport =
  | { ready: false }
  | { ready: true; asked: EyeNeedNumber; rates: EyeNeedRates; effort: EyeNeedEffort; kinds: ({ kind: EyeNeedKind } & EyeNeedRates)[] };

/** 数えた後の 1 行。人の印は入らない。 */
export type EyeNeedCounts = {
  kind: string | null;
  asked: number; people: number;
  delivered: number; delivered_people: number; by_type: number;
  accepted: number; accepted_people: number; again: number;
};
/** 手間の 1 行と、届くまでの時間の行（scope は all・type・built）。人の印は入らない。 */
export type EyeNeedEffortCounts = {
  accepted: number; accepted_people: number; presses: number | null; over_presses: number;
  timed: number; timed_people: number; late: number;
};
export type EyeNeedWait = { scope: string; total: number; people: number; middle: number };

const guarded = (people: number, total: number, value: () => number): EyeNeedNumber =>
  !total ? { state: 'none' } : people < EYE_NEED_MIN_PEOPLE ? { state: 'few' } : { state: 'ok', value: value() };
const percent = (people: number, part: number, whole: number) => guarded(people, whole, () => Math.round((part / whole) * 100));
const ratesOf = (row: EyeNeedCounts): EyeNeedRates => ({
  byType: percent(row.delivered_people, row.by_type, row.delivered),
  used: percent(row.delivered_people, row.accepted, row.delivered),
  again: percent(row.accepted_people, row.again, row.accepted),
});

const NO_EFFORT: EyeNeedEffort = { presses: { state: 'none' }, overPresses: { state: 'none' }, wait: { state: 'none' }, waitType: { state: 'none' }, waitBuilt: { state: 'none' }, late: { state: 'none' } };
export function eyeNeedEffort(row: EyeNeedEffortCounts, waits: readonly EyeNeedWait[]): EyeNeedEffort {
  const wait = (scope: string): EyeNeedNumber => {
    const found = waits.find((item) => item.scope === scope);
    return found ? guarded(found.people, found.total, () => Math.round(found.middle / 1000)) : { state: 'none' };
  };
  return {
    presses: guarded(row.accepted_people, row.accepted, () => Math.round(((row.presses ?? 0) / row.accepted) * 10) / 10),
    overPresses: guarded(row.accepted_people, row.accepted, () => row.over_presses),
    wait: wait('all'), waitType: wait('type'), waitBuilt: wait('built'),
    late: guarded(row.timed_people, row.timed, () => row.late),
  };
}

/** 全体の 1 行と、種類ごとの行から、返してよい形だけを作る。 */
export function eyeNeedReport(total: EyeNeedCounts, kinds: readonly EyeNeedCounts[], effort: EyeNeedEffort): EyeNeedReport {
  const order: EyeNeedKind[] = [...NOAH_PAIN_KINDS, 'other'];
  return {
    ready: true,
    asked: guarded(total.people, total.asked, () => total.asked),
    rates: ratesOf(total),
    effort,
    kinds: order.flatMap((kind) => {
      const row = kinds.find((item) => item.kind === kind);
      return row ? [{ kind, ...ratesOf(row) }] : [];
    }),
  };
}

const COUNTS = `COUNT(*) AS asked, COUNT(DISTINCT owner_id) AS people,
  COUNT(CASE WHEN delivered THEN 1 END) AS delivered, COUNT(DISTINCT CASE WHEN delivered THEN owner_id END) AS delivered_people,
  COUNT(CASE WHEN delivered AND via = 'type' THEN 1 END) AS by_type,
  COUNT(CASE WHEN state = 'accepted' THEN 1 END) AS accepted, COUNT(DISTINCT CASE WHEN state = 'accepted' THEN owner_id END) AS accepted_people,
  COUNT(CASE WHEN again THEN 1 END) AS again`;
// 型の鍵の頭が種類（lib/eve-need-types.ts の eveNeedTypeKey）。一覧に無い物は、値を出さずに other にまとめる。
const SQL = `WITH needs AS (
  SELECT owner_id, state, via, state IN ('offered', 'accepted', 'declined') AS delivered,
    CASE WHEN substr(type_key, 1, instr(type_key, '.') - 1) IN (${NOAH_PAIN_KINDS.map(() => '?').join(', ')})
      THEN substr(type_key, 1, instr(type_key, '.') - 1) ELSE 'other' END AS kind,
    state = 'accepted' AND EXISTS (SELECT 1 FROM eve_need_builds AS later
      WHERE later.owner_id = build.owner_id AND later.signature_hash = build.signature_hash
        AND later.created_at > build.created_at AND later.created_at <= build.created_at + ?) AS again
  FROM eve_need_builds AS build WHERE created_at > ? AND created_at <= ?
)
SELECT NULL AS kind, ${COUNTS} FROM needs
UNION ALL SELECT kind, ${COUNTS} FROM needs GROUP BY kind`;

// 本人の手間（使い始めた行）と、時間が分かる行のうち、上限を超えた物。ちょうど上限の物は、超えた数に入れない。
const EFFORT_SQL = `WITH needs AS (
  SELECT owner_id, state, presses,
    COALESCE(offered_at, CASE WHEN state IN ('queued', 'building', 'trial') THEN ? WHEN state = 'failed' THEN updated_at END) - created_at AS spent
  FROM eve_need_builds WHERE created_at > ? AND created_at <= ?
)
SELECT COUNT(CASE WHEN state = 'accepted' THEN 1 END) AS accepted, COUNT(DISTINCT CASE WHEN state = 'accepted' THEN owner_id END) AS accepted_people,
  SUM(CASE WHEN state = 'accepted' THEN presses END) AS presses, COUNT(CASE WHEN state = 'accepted' AND presses > ? THEN 1 END) AS over_presses,
  COUNT(spent) AS timed, COUNT(DISTINCT CASE WHEN spent IS NOT NULL THEN owner_id END) AS timed_people, COUNT(CASE WHEN spent > ? THEN 1 END) AS late
FROM needs`;
// 真ん中の値は、短い順に並べた真ん中の 1 行。件数が偶数の時は、真ん中の 2 行の平均。
const WAIT_SQL = `WITH waits AS (
  SELECT owner_id, via, offered_at - created_at AS wait FROM eve_need_builds WHERE offered_at IS NOT NULL AND created_at > ? AND created_at <= ?
), scoped AS (
  SELECT 'all' AS scope, owner_id, wait FROM waits UNION ALL SELECT via, owner_id, wait FROM waits WHERE via IS NOT NULL
), ranked AS (
  SELECT scope, owner_id, wait, ROW_NUMBER() OVER (PARTITION BY scope ORDER BY wait) AS place, COUNT(*) OVER (PARTITION BY scope) AS total FROM scoped
)
SELECT scope, COUNT(*) AS total, COUNT(DISTINCT owner_id) AS people, AVG(CASE WHEN place IN ((total + 1) / 2, (total + 2) / 2) THEN wait END) AS middle
FROM ranked GROUP BY scope`;

const missingColumn = (error: unknown) => error instanceof Error && /no such column: (?:\w+\.)?(?:offered_at|presses)\b/u.test(error.message);
/** 列がまだ無い DB では、足した 3 つだけを「まだ数えられません」にする。前からある 4 つは出る。 */
async function readEffort(db: D1Database, from: number, now: number): Promise<EyeNeedEffort> {
  try {
    const [row, waits] = await Promise.all([
      db.prepare(EFFORT_SQL).bind(now, from, now, EYE_NEED_PRESS_GOAL, EYE_NEED_LATE_HOURS * HOUR).first<EyeNeedEffortCounts>(),
      db.prepare(WAIT_SQL).bind(from, now).all<EyeNeedWait>(),
    ]);
    return row ? eyeNeedEffort(row, waits.results) : NO_EFFORT;
  } catch (error) {
    if (missingColumn(error)) return NO_EFFORT;
    throw error;
  }
}

const missing = (error: unknown) => error instanceof Error && /no such table: (?:main\.)?eve_need_builds\b/u.test(error.message);

/** D1 から読む。表がまだ無い DB では { ready: false }。 */
export async function readEyeNeed(db: D1Database, now: number): Promise<EyeNeedReport> {
  try {
    const from = now - EYE_NEED_DAYS * DAY;
    const { results } = await db.prepare(SQL).bind(...NOAH_PAIN_KINDS, EYE_NEED_AGAIN_DAYS * DAY, from, now).all<EyeNeedCounts>();
    const total = results.find((row) => row.kind === null);
    return total ? eyeNeedReport(total, results, await readEffort(db, from, now)) : { ready: false };
  } catch (error) {
    if (missing(error)) return { ready: false };
    throw error;
  }
}

/** GET /api/noah/eye?need=1。運営者だけ（「運転」と同じ確かめ）。運営者と分かるまで、表に触らない。 */
export async function eyeNeedResponse(request: Request, deps: {
  db: D1Database | undefined;
  account: (request: Request) => Promise<string | null>;
  operator: (owner: string) => Promise<boolean>;
  now?: () => number;
}): Promise<Response> {
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' } });
  try {
    const owner = await deps.account(request);
    if (!owner) return json({ error: 'account' }, 401);
    if (!(await deps.operator(owner))) return json({ error: 'forbidden' }, 403);
    return json(deps.db ? await readEyeNeed(deps.db, (deps.now ?? Date.now)()) : { ready: false });
  } catch {
    return json({ error: 'unavailable' }, 503);
  }
}

// ---------------------------------------------------------------- 画面の文
const shown = (number: EyeNeedNumber, unit: string) =>
  number.state === 'ok' ? number.value + unit : number.state === 'few' ? '少ない' : 'まだ数えられません';
const rateLines = (rates: EyeNeedRates) => [
  '作らずに型で済んだ　' + shown(rates.byType, '%'),
  '「使う」が押された　' + shown(rates.used, '%'),
  `${EYE_NEED_AGAIN_DAYS}日の間に同じ負がまた起きた　` + shown(rates.again, '%'),
];
/** 1 分より短い時は秒、それより長い時は分。 */
const shownTime = (number: EyeNeedNumber) =>
  number.state === 'ok' && number.value >= 60 ? Math.round(number.value / 60) + '分' : shown(number, '秒');
const effortLines = (effort: EyeNeedEffort) => [
  '使い始めるまでに本人が押した　' + shown(effort.presses, '回'),
  `押した回数が${EYE_NEED_PRESS_GOAL}回を超えた　` + shown(effort.overPresses, '件'),
  '頼んでから届くまで（真ん中の値）　' + shownTime(effort.wait),
  '型で済んだ物が届くまで　' + shownTime(effort.waitType),
  '作った物が届くまで　' + shownTime(effort.waitBuilt),
  `${EYE_NEED_LATE_HOURS}時間を超えた頼み　` + shown(effort.late, '件'),
];

/** 「運転」の並びに出す文。report が null なら、読めなかった時。 */
export function eyeNeedText(report: EyeNeedReport | null): { main: string; kinds: { label: string; text: string }[]; note: string } {
  if (!report) return { main: '負の解決の数を取得できません。', kinds: [], note: '' };
  if (!report.ready) return { main: '負の解決の数は、まだ数えられません。', kinds: [], note: '' };
  return {
    main: [`負の解決（直近${EYE_NEED_DAYS}日・候補）`, '頼まれた負　' + shown(report.asked, '件'), ...rateLines(report.rates), ...effortLines(report.effort)].join('\n'),
    kinds: report.kinds.map(({ kind, ...rates }) => ({ label: kind === 'other' ? '種類が読めない負' : NOAH_PAIN_KIND_LABEL[kind], text: rateLines(rates).join('\n') })),
    note: `${EYE_NEED_MIN_PEOPLE}人より少ない所は「少ない」とだけ出します。期間・人数・回数・時間の線は候補です。受け取って${EYE_NEED_AGAIN_DAYS}日たっていない物も分母に入るので、「また起きた」は後から増える事があります。`,
  };
}
