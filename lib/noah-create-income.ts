/**
 * 「仕事を作る」の着金の照合（W-noah-job-create-2 の 6、R-noah-job-create-07）。芯は lib/noah-create.ts。
 *
 * 紹介の報酬の会社の記録（NoahCreateReward）と、本人の口座の着金（NoahCreateReceipt）を照らす。読むだけ。お金を動かす口は、ここにも芯にも無い。
 * - 着金だと言えるのは、確かめた人のいる payout（会社の払い出し）と bank（銀行の着金）だけ。決まりは lib/noah-first-earning.ts と同じ。
 *   同じ会社・同じ振込の番号の payout と bank は、同じお金なので 1 つに数える。
 * - 照合済み = 同じ会社・同じ振込の番号の、確定した報酬が有り、その合計が着金の額と同じ。
 *   手数料などで額が違う物は、数えずに理由を残す（仮の決め。会社ごとの手数料の決まりは、読めていない）。
 * - 1 つの着金を付ける投稿は、多くて 1 つ。いくつもの投稿の報酬がまとまった着金は、額は数えるが、どの投稿にも付けない。
 */

/** 照合の記録。kind と、確かめた人の決まりは、最初の入金の証拠（lib/noah-first-earning.ts の NoahEarningEvidence）と同じ。 */
export type NoahCreateReceipt = {
  id: string; kind: 'order' | 'payout' | 'bank'; amountYen: number | null; verifiedBy: string | null; voided: boolean;
  /** 払った会社と、その会社の振込の番号。どちらかが無い着金は、照合できない。 */
  venue?: string | null; reference?: string | null;
};
/** 報酬の会社の記録 1 行。見込み（pending）は、額が有っても数えない。 */
export type NoahCreateReward = {
  id: string; venue: string;
  /** この報酬が、まとめて振り込まれた時の番号。まだ振り込まれていなければ null。 */
  reference: string | null;
  /** 報酬が出た投稿。会社の記録から分からなければ null。 */
  postId: string | null;
  amountYen: number; state: 'pending' | 'confirmed' | 'cancelled';
};
/** receipts は、照合済みの着金だけ。postId は、その着金を付ける投稿（分からない・まとまっている時は null）。 */
export type NoahCreateReconciled<T extends NoahCreateReceipt = NoahCreateReceipt> = {
  receipts: readonly (T & { postId: string | null })[];
  unmatched: readonly { id: string; reason: 'no-reference' | 'no-reward' | 'amount' }[];
};

const yen = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;
export const noahCreatePaid = (item: NoahCreateReceipt): item is NoahCreateReceipt & { amountYen: number } => item.kind !== 'order' && !item.voided && !!item.verifiedBy && yen(item.amountYen);

/** 画面の収入・計画の直し・「切れた」の判定（lib/noah-create-renew.ts）は、全部ここの結果を読む。postIds は、この仕事の投稿。ほかの仕事の投稿の番号には付けない。どちらかの記録が読めない時は null。 */
export function noahCreateReconcile<T extends NoahCreateReceipt>(input: { rewards: readonly NoahCreateReward[] | null; receipts: readonly T[] | null; postIds: readonly string[] }): NoahCreateReconciled<T> | null {
  if (!input.rewards || !input.receipts) return null;
  const posts = new Set(input.postIds), key = (venue: string, reference: string) => JSON.stringify([venue, reference]);
  const groups = new Map<string, Map<string, NoahCreateReward>>();
  for (const reward of input.rewards) {
    if (reward.state !== 'confirmed' || !reward.reference || !yen(reward.amountYen)) continue;
    const id = key(reward.venue, reward.reference), group = groups.get(id) ?? new Map<string, NoahCreateReward>();
    // 同じ行を 2 回読んでも、1 つ。
    groups.set(id, group.set(reward.id, reward));
  }
  const receipts: (T & { postId: string | null })[] = [], unmatched: { id: string; reason: 'no-reference' | 'no-reward' | 'amount' }[] = [];
  const ids = new Set<string>(), used = new Set<string>();
  // 銀行の着金を先に見る。同じ振込の payout は、その後では数えない。
  for (const item of input.receipts.filter((item) => noahCreatePaid(item)).sort((a, b) => Number(b.kind === 'bank') - Number(a.kind === 'bank'))) {
    if (ids.has(item.id)) continue;
    ids.add(item.id);
    if (!item.venue || !item.reference) { unmatched.push({ id: item.id, reason: 'no-reference' }); continue; }
    const id = key(item.venue, item.reference), group = [...groups.get(id)?.values() ?? []];
    if (used.has(id)) continue;
    if (!group.length) { unmatched.push({ id: item.id, reason: 'no-reward' }); continue; }
    if (group.reduce((sum, reward) => sum + reward.amountYen, 0) !== item.amountYen) { unmatched.push({ id: item.id, reason: 'amount' }); continue; }
    used.add(id);
    const from = [...new Set(group.map((reward) => reward.postId))], only = from.length === 1 ? from[0] : null;
    receipts.push({ ...item, postId: only !== null && posts.has(only) ? only : null });
  }
  return { receipts, unmatched };
}

/** 照合済みの着金だけを数える。読めない時は known: false で、額は 0（まだ分からない）。見込みは数えない。 */
export function noahCreateIncome(receipts: readonly NoahCreateReceipt[] | null): { known: boolean; yen: number; count: number } {
  if (!receipts) return { known: false, yen: 0, count: 0 };
  const paid = new Map(receipts.filter(noahCreatePaid).map((item) => [item.id, item.amountYen]));
  return { known: true, yen: [...paid.values()].reduce((sum, amount) => sum + amount, 0), count: paid.size };
}
