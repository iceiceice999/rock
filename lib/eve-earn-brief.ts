// 「300万円稼げるように設計して」を、端末の小さいモデルに任せきりにしない（2026-12-28 本人の依頼）。
// 担当の分け方と数は、ここの決まった式で作る。見込みの金額は出さない。出すのは、目標を単価で割った「要る件数」だけ。
import type { Design } from '../scripts/eve-mac-plan.ts';

const EARN = /稼(?:ぎ|げ|ぐ|い|ご)|儲(?:け|か)(?:たい|る|り)|(?:売り?上げ?|収益|収入)[^。\n]{0,12}(?:作りたい|上げたい|あげたい|出したい|欲しい|ほしい|増やしたい|目指)/u;
export const isEarnGoal = (text: string) => EARN.test(text.normalize('NFKC'));

const UNIT = { 億: 100_000_000, 万: 10_000, 千: 1_000 } as const;
/** 依頼に書いてある目標の金額（円）。書いていなければ null。推測しない。 */
export function earnTarget(text: string): number | null {
  const m = /(\d[\d,]*(?:\.\d+)?)\s*(億|万|千)?\s*(円)?/u;
  for (const part of text.normalize('NFKC').matchAll(new RegExp(m, 'gu'))) {
    const [, digits, unit, yen] = part;
    if (!unit && !yen) continue;
    // 「1万人」「3千件」は金額ではない。
    if (!yen && /^\s*(?:人|件|個|本|回|字|文字|フォロワー|時間|日|ドル)/u.test(text.normalize('NFKC').slice(part.index + part[0].length))) continue;
    const value = Math.round(Number(digits.replaceAll(',', '')) * (unit ? UNIT[unit as keyof typeof UNIT] : 1));
    if (Number.isSafeInteger(value) && value >= 1_000 && value <= 10_000_000_000) return value;
  }
  return null;
}

/** 単価の段（候補）。1 件いくらの仕事で行くかを、本人が選ぶための物。相場でも見込みでもない。 */
export const EARN_UNIT_YEN = [5_000, 30_000, 100_000, 300_000] as const;
export const earnCounts = (targetYen: number) => EARN_UNIT_YEN.map(unitYen => ({ unitYen, count: Math.ceil(targetYen / unitYen) }));

const yen = (n: number) => (n % 10_000 === 0 ? (n / 10_000).toLocaleString('ja-JP') + '万円' : n.toLocaleString('ja-JP') + '円');
export type EarnBrief = { targetYen: number | null; monthly: boolean; counts: { unitYen: number; count: number }[]; line: string };

export function earnBrief(goal: string): EarnBrief | null {
  if (!isEarnGoal(goal)) return null;
  const targetYen = earnTarget(goal);
  // 「12か月で合計」と「毎月」を区別する。期間の直後に月額の指定があれば残す。
  const cadence = goal.normalize('NFKC').replace(/[\d一二三四五六七八九十数]+\s*[かカケヶ箇個]\s*月間?/gu, '');
  const monthly = /毎月|月々|月収|月額|月商|月間|月あたり|月当たり|月に|月\s*\d/u.test(cadence);
  const counts = targetYen ? earnCounts(targetYen) : [];
  return {
    targetYen, monthly, counts,
    line: targetYen
      ? (monthly ? '月に' : '') + yen(targetYen) + 'に要る件数は、' + counts.map(c => '1件' + yen(c.unitYen) + 'なら' + c.count.toLocaleString('ja-JP') + '件').join('、') + '（手数料を引く前）。'
      : '目標の金額が書いていないので、要る件数は出していません。',
  };
}

// 仕事の条件は、2026-12-24 の決め（全部遠隔で終わり、AI が全部やれる仕事だけ）。登録・応募の送信・契約・入金は、文章の担当は行わない。
const LIMITS = '受けるのは、全部遠隔で終わり、AIが最後まで作れる仕事だけ。実績や資格を作らない。登録、応募の送信、契約、入金の確認は本人か、許可を受けた別の仕組みが行う。';

export function earnDesign(goal: string): Design | null {
  const brief = earnBrief(goal);
  if (!brief) return null;
  return {
    name: '稼ぐ仕事を作って回すAgent',
    summary: '売る物を3つに絞り、募集の見分け方、応募文、見本の納品物、出品の文を作る。本人が押した時に始める。' + brief.line,
    input: '本人の目標と、使える時間。得意な事や売り場の希望があれば、目的に書き足す。無ければ、文章・調べ物の資料・小さな道具で始める。',
    role: '売る物を決める → 募集を見分ける表 → 応募文と見本を作る → 出品の文 → 毎週の数字と、やめる条件',
    outcome: '売る物の表、募集の合否の表、応募文3つ、そのまま見せられる見本1つ、出品の文、毎週の数え方を、本人のこのMacの画面に返す',
    acceptance: '単価と要る件数が書いてある。実績を作っていない。AIだけで作れない仕事を入れていない。14日または10件で見直す条件がある。稼げる約束をしていない。',
  };
}

type TeamAgent = { role: string; goal: string; needs: 'request' | 'previous' | 'all'; expect: string; keyword: string; quote: boolean; work: string };
/** 稼ぐ依頼の担当。scripts/eve-team-design.mjs の writeTeam にそのまま渡す。 */
export function earnTeam(goal: string): { agents: TeamAgent[] } | null {
  if (!earnBrief(goal)) return null;
  const agent = (role: string, work: string, needs: TeamAgent['needs'], text: string, expect: string, keyword = ''): TeamAgent =>
    ({ role, work, needs, goal: text, expect, keyword, quote: false });
  // 必ず入れる語は、入っていないと使えない物だけにする。1 人が落ちると、後ろの担当も止まる（2026-12-28 の本物の試し）。
  return { agents: [
    agent('売る物を決める係', 'write', 'request',
      '売る物を3つ決めて、表にする。列は、名前、買う人と困り事、渡す物、1件の値段、作るのにかかる時間。文章、調べ物の資料、表計算、小さなWebの道具のように、AIが最後まで作れて全部遠隔で終わる物だけ選ぶ。依頼に件数の計算があれば、どの値段で行くかを1つ選び、理由を1文で書く。',
      '3つとも、渡す物と値段がある。AIだけで作れない物が入っていない。', '値段'),
    agent('見本を作る係', 'code', 'previous',
      '一番売りやすい物を1つ選び、お客さんに見せる見本を1つ、最後まで作る。文章の仕事なら完成した本文、道具なら1つのHTMLファイルで動く全文を書く。題材は架空と分かるようにし、「見本」と書く。途中を省略しない。',
      '見本が最後まであり、「見本」と書いてある。', '見本'),
    agent('募集を見分ける係', 'write', 'all',
      '売る物に合う募集かどうかを、募集文だけで決める表を作る。応募する条件を5つ、応募しない条件を7つ書く。応募しない条件には、現地や電話の対応がある、本人確認や口座の貸し借りを求める、先にお金を払わせる、試験や課題の代わり、値段が安すぎる、を入れる。',
      '募集文を読むだけで、はい・いいえを決められる。'),
    agent('応募文の係', 'write', 'all',
      '売る物3つそれぞれに、応募文を1つずつ書く。各250文字くらい。1文目で相手の困り事を言い、渡す物、日数、値段、最初に確かめたい質問1つを書く。相手の募集文から写す所は［　］にする。無い実績、件数、資格を書かない。',
      '応募文が3つあり、そのまま直して使える。作った実績がない。'),
    agent('出品の文の係', 'write', 'all',
      'ココナラのような売り場に出す文を1つ書く。題名30文字以内、冒頭の3行、渡す物、進め方、値段と追加の料金、できない事、よくある質問3つ。AIを使って作る事を正直に書く。稼げる、必ず、最安の言葉を使わない。',
      '題名から質問まで全部あり、AIを使う事が書いてある。', 'AI'),
    agent('毎週の数字の係', 'write', 'all',
      '毎週見る数字を表にする。応募した数、返事の数、契約の数、入金、かかった時間とお金。目標の件数から逆算して、今週と来週にする事を3つずつ書く。やめる条件は、14日または応募10件で返事が0の時とし、その時に変える物を順番に書く。応募の数や契約の割合は、まだ分からないので「実績を入れて直す」と書く。',
      '数字の表、今週する事、やめる条件がある。見込みの収入を書いていない。'),
  ] };
}
/** 担当全員が読む 1 行の目標。本人の言葉を先に置き、計算と条件を足す。 */
export function earnTeamGoal(goal: string): string | null {
  const brief = earnBrief(goal);
  return brief ? goal.trim().replace(/\s+/gu, ' ').slice(0, 700) + ' 【計算】' + brief.line + ' 【条件】' + LIMITS : null;
}
