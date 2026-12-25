/**
 * Eye の「運転」に出す、負の解決の効率の 4 つの数（W-eve-need-resolution-4。R-eve-need-resolution-03）。
 *
 * もとは表 eve_need_builds（drizzle/0103_eve_need_builds.sql）。読むだけ。数えるのは SQL の中で、人の印（owner_id など）は表の外に出さない。
 *  - 頼まれた負の数: 期間の中に作られた行の数。
 *  - 作らずに型で済んだ割合: 届けた物（offered・accepted・declined）のうち、via = 'type'。
 *  - 「使う」が押された割合: 届けた物のうち、accepted。
 *  - 30 日の間に同じ負がまた起きた割合: accepted のうち、その行の後 30 日の間に、同じ人・同じ負の新しい行がある物。
 *    受け取った時刻の列は無いので、行を作った時から数える（受け取る前は同じ負の行が増えないので、後の行は必ず受け取った後の物）。
 * 割合ごとに、分母の人が EYE_NEED_MIN_PEOPLE 人より少なければ「少ない」とだけ返す。
 * 種類ごとの所は、割合だけを返す。件数も返すと、全体から引き算して「少ない」種類の件数が分かるため。
 */
import { NOAH_PAIN_KIND_LABEL, NOAH_PAIN_KINDS, type NoahPainKind } from './noah-need-concepts.ts';

/** 別々の人がこれより少ない所は、数を出さない（候補）。 */
export const EYE_NEED_MIN_PEOPLE = 5;
/** 数える期間（候補）。30 日のうちにまた起きたかを見るので、30 日より長くする。 */
export const EYE_NEED_DAYS = 90;
/** 同じ負がまた起きたかを見る日数（作業の文のとおり）。 */
export const EYE_NEED_AGAIN_DAYS = 30;
const DAY = 86_400_000;

/** few: 人が少ない。none: 分母が 0。どちらも、数を持たない。 */
export type EyeNeedNumber = { state: 'ok'; value: number } | { state: 'few' } | { state: 'none' };
export type EyeNeedRates = { byType: EyeNeedNumber; used: EyeNeedNumber; again: EyeNeedNumber };
export type EyeNeedKind = NoahPainKind | 'other';
export type EyeNeedReport =
  | { ready: false }
  | { ready: true; asked: EyeNeedNumber; rates: EyeNeedRates; kinds: ({ kind: EyeNeedKind } & EyeNeedRates)[] };

/** 数えた後の 1 行。人の印は入らない。 */
export type EyeNeedCounts = {
  kind: string | null;
  asked: number; people: number;
  delivered: number; delivered_people: number; by_type: number;
  accepted: number; accepted_people: number; again: number;
};

const guarded = (people: number, total: number, value: () => number): EyeNeedNumber =>
  !total ? { state: 'none' } : people < EYE_NEED_MIN_PEOPLE ? { state: 'few' } : { state: 'ok', value: value() };
const percent = (people: number, part: number, whole: number) => guarded(people, whole, () => Math.round((part / whole) * 100));
const ratesOf = (row: EyeNeedCounts): EyeNeedRates => ({
  byType: percent(row.delivered_people, row.by_type, row.delivered),
  used: percent(row.delivered_people, row.accepted, row.delivered),
  again: percent(row.accepted_people, row.again, row.accepted),
});

/** 全体の 1 行と、種類ごとの行から、返してよい形だけを作る。 */
export function eyeNeedReport(total: EyeNeedCounts, kinds: readonly EyeNeedCounts[]): EyeNeedReport {
  const order: EyeNeedKind[] = [...NOAH_PAIN_KINDS, 'other'];
  return {
    ready: true,
    asked: guarded(total.people, total.asked, () => total.asked),
    rates: ratesOf(total),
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

const missing = (error: unknown) => error instanceof Error && /no such table: (?:main\.)?eve_need_builds\b/u.test(error.message);

/** D1 から読む。表がまだ無い DB では { ready: false }。 */
export async function readEyeNeed(db: D1Database, now: number): Promise<EyeNeedReport> {
  try {
    const { results } = await db.prepare(SQL).bind(...NOAH_PAIN_KINDS, EYE_NEED_AGAIN_DAYS * DAY, now - EYE_NEED_DAYS * DAY, now).all<EyeNeedCounts>();
    const total = results.find((row) => row.kind === null);
    return total ? eyeNeedReport(total, results) : { ready: false };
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

/** 「運転」の並びに出す文。report が null なら、読めなかった時。 */
export function eyeNeedText(report: EyeNeedReport | null): { main: string; kinds: { label: string; text: string }[]; note: string } {
  if (!report) return { main: '負の解決の数を取得できません。', kinds: [], note: '' };
  if (!report.ready) return { main: '負の解決の数は、まだ数えられません。', kinds: [], note: '' };
  return {
    main: [`負の解決（直近${EYE_NEED_DAYS}日・候補）`, '頼まれた負　' + shown(report.asked, '件'), ...rateLines(report.rates)].join('\n'),
    kinds: report.kinds.map(({ kind, ...rates }) => ({ label: kind === 'other' ? '種類が読めない負' : NOAH_PAIN_KIND_LABEL[kind], text: rateLines(rates).join('\n') })),
    note: `${EYE_NEED_MIN_PEOPLE}人より少ない所は「少ない」とだけ出します。期間と人数の線は候補です。受け取って${EYE_NEED_AGAIN_DAYS}日たっていない物も分母に入るので、「また起きた」は後から増える事があります。`,
  };
}
