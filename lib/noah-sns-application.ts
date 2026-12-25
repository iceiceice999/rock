/**
 * SNS の申請の束（docs/noah/sns-setup.md の「申請の束」）が、どこまで埋まったか（W-eve-sns-extension-8）。
 * 中身の正本は文書。ここは、運営の画面 eye が読む印だけを持つ。文書と食い違うと tests/noah-sns-setup-doc.test.mjs が落ちる。
 * 申請は送らない。送るのは本人で、会社の画面で行う。
 */
export const SNS_APPLICATION_ITEMS = ['権限ごとの使い道', '録画の台本', 'プライバシーの説明', 'データの消し方', '試し用の手順'] as const;
/** そろえる期限（候補）。 */
export const SNS_APPLICATION_DUE = '2026-12-31';
export const SNS_APPLICATION_HREF = 'https://github.com/iceiceice999/rock/blob/main/docs/noah/sns-setup.md#申請の束';

/** 項目 1 つ。checked は公式の文書で確かめた日。blank は本人が入れる欄が空。unwritten は動く物がまだ無く、出せる中身を書けない。 */
export type SnsApplicationItem = { checked: string | null; blank?: boolean; unwritten?: boolean };
export type SnsApplicationBundle = {
  /** SNS_APPLICATION_ITEMS と同じ順。 */
  companies: { name: string; items: SnsApplicationItem[] }[];
  /** 会社によらず、提出の前に足りない物。片付いたら、文書の「提出の前に足りない物」と一緒に消す。 */
  before: string[];
};

const item = (extra: Partial<SnsApplicationItem> = {}): SnsApplicationItem => ({ checked: null, ...extra });
const written = () => [item(), item(), item(), item(), item({ blank: true })];
export const SNS_APPLICATION_BUNDLE: SnsApplicationBundle = {
  companies: [
    { name: 'Meta（Instagram・Threads）', items: written() },
    { name: 'X', items: written() },
    { name: 'Google（YouTube・Gmail）', items: written() },
    { name: 'LINE', items: written() },
    { name: 'Slack', items: written() },
    { name: 'TikTok', items: [item({ unwritten: true }), item({ unwritten: true }), item({ unwritten: true }), item({ unwritten: true }), item({ unwritten: true, blank: true })] },
  ],
  before: ['プライバシーとデータの削除の URL', '審査の前に録画を撮る方法（Threads・X・YouTube）', '記録を消す操作'],
};

/** 足りない物を数える。1 つでも足りない間は、押す所（action）を出さない。そろった時だけ 1 つ出す。 */
export function snsApplicationStatus(bundle: SnsApplicationBundle = SNS_APPLICATION_BUNDLE) {
  const groups = bundle.companies.map(({ name, items }) => ({
    name,
    missing: SNS_APPLICATION_ITEMS.filter((_, index) => {
      const one = items[index];
      return !one?.checked || one.blank || one.unwritten;
    }) as string[],
  }));
  groups.push({ name: '全部の会社', missing: [...bundle.before] });
  const all = bundle.companies.flatMap(({ items }) => items);
  const missing = groups.reduce((sum, group) => sum + group.missing.length, 0);
  return {
    missing,
    groups: groups.filter((group) => group.missing.length > 0),
    reasons: ([
      ['公式の文書で確かめていない', all.filter((one) => !one.checked).length],
      ['本人が入れる欄が空', all.filter((one) => one.blank).length],
      ['動く物が無く、まだ書けない', all.filter((one) => one.unwritten).length],
    ] as [string, number][]).filter(([, count]) => count > 0),
    due: SNS_APPLICATION_DUE,
    action: missing === 0 && all.length > 0 ? { label: 'そろった束を見て、申請を送信する', href: SNS_APPLICATION_HREF } : null,
  };
}
