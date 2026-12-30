/**
 * 名義の純収入を、帳簿の行から作る（codex/tasks/222 の 2.1。設計は docs/noah/agent-market.md の 3.2・3.5）。通信も保存もしない関数だけ。
 * 帳簿を読む関数は、まだ作らない（アキラ決済の帳簿の保存 task 211 が、まだ無いため）。読む関数ができたら、帳簿の動きを下の NoahTitleLine に直して渡す。
 *
 * 行の形（NoahTitleLine）を、こう決めた理由（task 222 に形が書いていないため。PR 本文にも書いた）:
 * - kind: 帳簿（lib/noah-akira.ts の akiraPaidMoves・akiraRefundMoves）で、名義の持ち主の口に入る動きは 'sale'（作者の分）、
 *   口から出る動きは 'refund_sale'（返金・不審請求で作者の分を戻す。額は creatorNetMinor ＋ feeShareMinor）の 2 つだけ。
 *   設計書の 3.2 の表の「持ち主の費用」（持ち主が払った、その Agent の手入れの利用料）は、帳簿では持ち主への請求の行なので、'upkeep' として受ける。
 * - amountYen: 動きの額（円。1 以上の整数）。向きは kind で決まる（'refund_sale' と 'upkeep' は引く）。
 * - at: 動いた時刻（入金になった時・返金した時）。月は日本時間で、この時刻から決める。
 * - payer: その行を払った人の本人の印。関係者かどうか・買い手の数・偏りに使う。見分けられない時は null。
 * - marks: 払った人の、ほかの印（同じ本人の印・同じ支払い方法の印・同じ端末の印）。関係者の決まりの 4（同じ人と見分けられる払い手）に使う。
 *   今の仕組みにある印だけを、読む側が入れる。無い印は作らない。
 * - verified: 払った人の本人の確認が済んでいるか。今の仕組みで読めない時は null（その時は、確認の決まりをあてない）。
 * - pending: 照合待ち（入金の途中など）。その月は並べない（0 円にしない）。
 * - cause: 'refund_sale' が、返金か、不審請求か（数を分けて数える）。
 */
import { akiraMonthOf, akiraMonthStart } from './noah-akira.ts';
import { noahValuation } from './noah-agent-worth.ts';

export type NoahTitleLine = {
  id: string;
  kind: 'sale' | 'refund_sale' | 'upkeep';
  amountYen: number;
  at: number;
  payer: string | null;
  marks?: readonly string[];
  verified: boolean | null;
  pending?: boolean;
  cause?: 'refund' | 'dispute';
};

export type NoahTitleMonth = {
  /** 'YYYY-MM'（日本時間）。 */
  month: string;
  /** 名義に入った額（sale の作者の分 − refund_sale の作者の分）。関係者と、本人の確認が無い払い手の分を外した後。 */
  titleYen: number;
  /** 外した、関係者からの入金（sale − refund_sale）。 */
  relatedYen: number;
  /** 持ち主が払った、その Agent の手入れの利用料。 */
  upkeepYen: number;
  /** 返金した行の数。 */
  refunds: number;
  /** 不審請求の数。 */
  disputes: number;
};
export type NoahTitleIncome = {
  /** 締まった月だけ。古い順。最初の入金の月から。 */
  months: NoahTitleMonth[];
  /** 照合待ちの行がある月（並べない）。 */
  pendingMonths: string[];
  /** 直近 12 か月の、関係者でない・本人の確認が済んだ（確認を読めない行も含む）買い手の数。 */
  buyers: number;
  /** 直近 12 か月の、一番大きい買い手の割合（titleYen に入れた行だけ）。買い手を見分けられない時・入金が無い時は null。 */
  topBuyerShare: number | null;
  /** 本人の確認が無い払い手の入金（数えていない額。直近 12 か月）。 */
  unverifiedYen: number;
};

const LIMIT = 99_999_999_999;
const nextMonth = (month: string) => {
  const [year, number] = month.split('-').map(Number);
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
};

function checkLine(line: NoahTitleLine) {
  if (!line || typeof line.id !== 'string' || !['sale', 'refund_sale', 'upkeep'].includes(line.kind)) throw new RangeError('noah_title_line_invalid');
  if (!Number.isSafeInteger(line.amountYen) || line.amountYen < 1 || line.amountYen > LIMIT) throw new RangeError('noah_title_amount_invalid');
  if (!Number.isSafeInteger(line.at) || line.at <= 0) throw new RangeError('noah_title_time_invalid');
}

/**
 * 通信しない。行の一覧から、月ごとの数を作る（task 222 の 2.1）。
 * related は、関係者の印の集まり（名義の持ち主・働く単位を作った人・進行中の売り買いの買い手と、その人と同じと見分けられる印）。
 * - 月の並べ方は task 203 の 3.1 と同じ: 日本時間。until を含む月とその後は並べない。最初の入金（sale）の月より前は並べない。
 *   入金の無い月は 0 円。照合待ちの行がある月は、並べず pendingMonths に入れる。
 * - 払い手が関係者なら、その行の作者の分を titleYen に入れず relatedYen に入れる（返金も同じ側から引く）。
 * - 本人の確認が無い払い手（verified が false）の分は、titleYen に入れず unverifiedYen に入れる。読めない（null）時は、あてない。
 * - topBuyerShare は、titleYen に入れた行だけで出す。
 */
export function noahTitleIncome(lines: readonly NoahTitleLine[], related: ReadonlySet<string>, until: number): NoahTitleIncome {
  lines.forEach(checkLine);
  const closed = (month: string) => akiraMonthStart(nextMonth(month)) <= until;
  const sales = lines.filter((line) => line.kind === 'sale').map((line) => line.at);
  const result: NoahTitleIncome = { months: [], pendingMonths: [], buyers: 0, topBuyerShare: null, unverifiedYen: 0 };
  if (!sales.length) return result;
  const isRelated = (line: NoahTitleLine) => (line.payer !== null && related.has(line.payer)) || (line.marks ?? []).some((mark) => related.has(mark));
  const byMonth = new Map<string, NoahTitleLine[]>();
  for (const line of lines) {
    const month = akiraMonthOf(line.at);
    byMonth.set(month, [...(byMonth.get(month) ?? []), line]);
  }
  const listed: { month: string; lines: NoahTitleLine[] }[] = [];
  for (let month = akiraMonthOf(Math.min(...sales)); closed(month); month = nextMonth(month)) {
    const inMonth = byMonth.get(month) ?? [];
    if (inMonth.some((line) => line.pending)) {
      result.pendingMonths.push(month);
      continue;
    }
    const row: NoahTitleMonth = { month, titleYen: 0, relatedYen: 0, upkeepYen: 0, refunds: 0, disputes: 0 };
    for (const line of inMonth) {
      if (line.kind === 'upkeep') {
        row.upkeepYen += line.amountYen;
        continue;
      }
      const signed = line.kind === 'sale' ? line.amountYen : -line.amountYen;
      if (line.kind === 'refund_sale') {
        if (line.cause === 'dispute') row.disputes += 1;
        else row.refunds += 1;
      }
      if (isRelated(line)) row.relatedYen += signed;
      else if (line.verified === false) continue; // 数えない（直近 12 か月の分は、下で unverifiedYen に足す）。
      else row.titleYen += signed;
    }
    result.months.push(row);
    listed.push({ month, lines: inMonth });
  }
  // 直近 12 か月（最後の締まった月から、さかのぼって 12 か月。並べた月の行だけ）。
  const previous = (month: string) => {
    const [year, number] = month.split('-').map(Number);
    return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`;
  };
  let first = previous(akiraMonthOf(until));
  for (let i = 0; i < 11; i += 1) first = previous(first);
  const recent = listed.filter((entry) => entry.month >= first).flatMap((entry) => entry.lines).filter((line) => line.kind !== 'upkeep' && !isRelated(line));
  const signed = (line: NoahTitleLine) => (line.kind === 'sale' ? line.amountYen : -line.amountYen);
  result.unverifiedYen = recent.filter((line) => line.verified === false).reduce((total, line) => total + signed(line), 0);
  const counted = recent.filter((line) => line.verified !== false);
  result.buyers = new Set(counted.filter((line) => line.kind === 'sale' && line.payer !== null).map((line) => line.payer)).size;
  const total = counted.reduce((sum, line) => sum + signed(line), 0);
  if (counted.length && total > 0 && counted.every((line) => line.payer !== null)) {
    const per = new Map<string, number>();
    for (const line of counted) per.set(line.payer!, (per.get(line.payer!) ?? 0) + signed(line));
    result.topBuyerShare = Math.max(...per.values()) / total;
  }
  return result;
}

/**
 * 評価額への、つなぎ方（task 222 の 2.1 の最後の決まり）。通信しない。
 * 返すのは、売れる条件（中の数が 300 万円以上か）と、紙に出す「続いた月数」に要る 2 つだけ。
 * 中の数（midYen）は、売れる条件の判定の中だけで使う。紙・一覧・一般の入口の返事には入れない（質問表の Q48 の答えの後のため）。
 * 持ち主の手間の記録が無い時は null を渡す（0 を渡さない）。
 */
export function noahTitleValue(income: NoahTitleIncome, ownerMinutesPerMonth: number | null): { midYen: number | null; tenureMonths: number } {
  if (!income.months.length) return { midYen: null, tenureMonths: 0 };
  const excludedRelatedYen = income.months.slice(-12).reduce((total, month) => total + month.relatedYen, 0);
  const valuation = noahValuation({
    monthlyNetYen: income.months.map((month) => month.titleYen - month.upkeepYen),
    topBuyerShare: income.topBuyerShare,
    ownerMinutesPerMonth,
    excludedRelatedYen,
  });
  return { midYen: valuation.ok ? valuation.midYen : null, tenureMonths: valuation.tenureMonths };
}

/** 一般の画面に出す、試算の評価額（作業票 274 の 1.3）。数は、必ず下・中・上の 3 つを一緒に持つ。 */
export type NoahPublicWorth = {
  /** short = 記録が 3 か月より短い。none = 入金が費用を上回っていない。ok = 出せる。 */
  state: 'short' | 'none' | 'ok';
  lowYen?: number; midYen?: number; highYen?: number;
  /** 締まった月の数・今の月の半分以上を続けた月数・一番大きい買い手の割合（%。分からない時は null）。 */
  months: number; tenureMonths: number; topBuyerPercent: number | null;
  /** 新しい 12 か月まで（古い順）。netYen = 名義に入った額 − 持ち主が払った手入れの利用料。関係者の入金は、先に外してある。 */
  record: { month: string; netYen: number }[];
};
/** 数を出し始める月数（本人の決定。作業票 274 の 1.3）。 */
export const NOAH_PUBLIC_WORTH_MONTHS = 3;

/**
 * 利回り・元を取る月数・月の見込みは、返さない（まだ決まっていない）。式の根拠の文（notes）には利回りが入るので、それも渡さず、数だけを渡す。
 * 親の実績からの見込みは使わない（この Agent の、確かめた記録だけ）。
 */
export function noahPublicWorth(income: NoahTitleIncome): NoahPublicWorth {
  const net = income.months.map((month) => month.titleYen - month.upkeepYen);
  const value = noahValuation({
    monthlyNetYen: net, topBuyerShare: income.topBuyerShare, ownerMinutesPerMonth: null,
    excludedRelatedYen: income.months.slice(-12).reduce((total, month) => total + month.relatedYen, 0),
  });
  const base = {
    months: net.length, tenureMonths: value.tenureMonths, topBuyerPercent: income.topBuyerShare === null ? null : Math.round(income.topBuyerShare * 100),
    record: income.months.slice(-12).map((month) => ({ month: month.month, netYen: month.titleYen - month.upkeepYen })),
  };
  if (net.length < NOAH_PUBLIC_WORTH_MONTHS) return { state: 'short', ...base };
  return value.ok ? { state: 'ok', lowYen: value.lowYen, midYen: value.midYen, highYen: value.highYen, ...base } : { state: 'none', ...base };
}
