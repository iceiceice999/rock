/**
 * 名義を売りに出せるかの判定と、同じ物を出さない約束の見張り（codex/tasks/222 の 2.2・2.9。設計は docs/noah/agent-market.md の 5.2・5.3）。
 * 通信も保存もしない関数だけ。呼ぶ所（task 217 の title.offer・売り場）は、まだ作らない（task 217 と帳簿の保存が要るため）。
 * 数（12 か月・10 人）は、候補。変えるのは本人。評価額の下限は無い（2026-12-11 の本人の決定。作業票 274 の 1.1）。「value」の条件は、並びを変えないために残し、いつも通る。
 * 「value」の文には、額を書かない。評価額の数を一般の画面に出すのは、質問表の Q48 の答えの後のため（持ち主にも、数は出さない）。
 */
import type { NoahGenome } from './noah-genome.ts';

export const NOAH_TITLE_RULES = { months: 12, buyers: 10, minValueYen: 0 } as const; // 月数と人数は候補。評価額の下限は、本人の決定（2026-12-11）で無くした

export type NoahTitleCheckKey = 'inside' | 'months' | 'buyers' | 'verified' | 'clean' | 'value' | 'people' | 'company';
export type NoahTitleCheck = { key: NoahTitleCheckKey; ok: boolean; text: string };

export type NoahTitleEligibleInput = {
  /** 入金が、全部 Noah の帳簿（アキラ決済）を通っている。外の入金の証憑（work_jobs の noahRevenue.receipts）がある Agent は偽。 */
  inside: boolean;
  /** 名義に入った額の記録の、締まった月の数。 */
  months: number;
  /** 直近 12 か月の、関係者でない買い手の数（lib/noah-title-income.ts の buyers）。 */
  buyers: number;
  /** 記録の検査（noahGenomeVerify）に通っている。 */
  genomeVerified: boolean;
  /** 棚に載っている。 */
  onShelf: boolean;
  /** 進行中の不審請求の数と、止められた売り買いの数。 */
  openDisputes: number;
  frozenTrades: number;
  /** 試算の評価額（中の数）。出せない時は null。 */
  valueMidYen: number | null;
  /**
   * 売り手が、本人の確認を済ませている（買い手の確認は、同意の時に見る）。
   * null は「本人の確認の仕組みが無く、読めない」。その時は、この条件をあてない（作業票 222 の 2.1 と同じ扱い。2026-12-11 の引き継ぎ書の手順 4）。
   */
  sellerVerified: boolean | null;
  /** 会社が回す Agent（定期便の元）。 */
  companyRun: boolean;
};

const count = (value: number) => (Number.isSafeInteger(value) && value >= 0 ? value : 0);

/** 売りに出せるか。8 つの条件を、設計書の 5.2 の表の順に返す。届いていない時は、あとどれだけ足りないかを文で書く。 */
export function noahTitleEligible(input: NoahTitleEligibleInput, rules: { months: number; buyers: number; minValueYen: number } = NOAH_TITLE_RULES): { ok: boolean; checks: NoahTitleCheck[] } {
  const months = count(input.months), buyers = count(input.buyers);
  const disputes = count(input.openDisputes), frozen = count(input.frozenTrades);
  // 下限が 0 の時は、試算が出せない Agent も、売る人が値段を決めて出せる。
  const valueOk = rules.minValueYen <= 0 || input.valueMidYen !== null && Number.isFinite(input.valueMidYen) && input.valueMidYen >= rules.minValueYen;
  const checks: NoahTitleCheck[] = [
    { key: 'inside', ok: input.inside === true, text: input.inside === true ? '入金は、全部 Noah の帳簿を通っています。' : 'この Agent は、Noah の外のアカウントで入金を受けています。今は、売りに出せません。' },
    { key: 'months', ok: months >= rules.months, text: months >= rules.months ? `記録は ${rules.months} か月以上あります（今 ${months} か月）。` : `記録が、あと ${rules.months - months} か月要ります（今 ${months} か月）。` },
    { key: 'buyers', ok: buyers >= rules.buyers, text: buyers >= rules.buyers ? `買い手は ${rules.buyers} 人以上います（今 ${buyers} 人）。` : `買い手が、あと ${rules.buyers - buyers} 人要ります（今 ${buyers} 人）。` },
    {
      key: 'verified', ok: input.genomeVerified === true && input.onShelf === true,
      text: input.genomeVerified !== true ? '記録の検査に通っていません。' : input.onShelf !== true ? '棚に載っていません。' : '記録の検査に通り、棚に載っています。',
    },
    {
      key: 'clean', ok: disputes === 0 && frozen === 0,
      text: disputes > 0 ? '確かめ中の請求があります。' : frozen > 0 ? '止められた売り買いがあります。' : '確かめ中の請求と、止められた売り買いはありません。',
    },
    { key: 'value', ok: valueOk, text: rules.minValueYen <= 0 ? '値段は、売る人が決めます。' : valueOk ? '試算の評価額は、届いています。' : '試算の評価額が、まだ届いていません。' },
    {
      key: 'people', ok: input.sellerVerified !== false,
      text: input.sellerVerified === true ? '本人の確認が済んでいます。' : input.sellerVerified === null ? '本人の確認の仕組みは、まだありません。今は、この条件を見ていません。' : '本人の確認を、済ませてください。',
    },
    { key: 'company', ok: input.companyRun !== true, text: input.companyRun === true ? '会社が運営する Agent は、売りに出せません。' : '会社が運営する Agent ではありません。' },
  ];
  return { ok: checks.every((check) => check.ok), checks };
}

/**
 * 2 つの記録の、働く単位の重なり（0〜1。task 222 の 2.9）。小さい方の単位の数で割る。
 * 単位は、働いている単位（active）の「名前と、持ち込んだ個体」の組で見分ける（lib/noah-genome.ts の遺伝子。単位の中身の hash は、記録に無い）。
 * どちらかに単位が無い時は 0。載せる時に止める所は作らない（約束の書き方が、まだ決まっていない。質問表の Q56）。
 */
export function noahUnitOverlap(a: NoahGenome, b: NoahGenome): number {
  const id = (gene: { key: string; origin: string }) => JSON.stringify([gene.key, gene.origin]);
  const left = new Set(a.active.map(id)), right = new Set(b.active.map(id));
  const smaller = Math.min(left.size, right.size);
  if (!smaller) return 0;
  let shared = 0;
  for (const unit of left) if (right.has(unit)) shared += 1;
  return shared / smaller;
}
