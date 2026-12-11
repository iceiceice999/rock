/**
 * 名義売買の関係者判定（作業票 272 §6.1）。
 * 本人・決済・端末のサービスが確認した印だけを渡す。照会や保存は行わない。
 */
export type NoahMarketParty = {
  accountId: string | null;
  paymentFingerprints?: readonly string[];
  deviceIds?: readonly string[];
};

export type NoahMarketRelatedReason = 'account' | 'payment' | 'device';

const validMark = (value: string | null) => typeof value === 'string' && value.length > 0 && value.trim() === value;

/** 比較の種類を含める。同じ文字列でも、別の種類の印は一致として扱わない。 */
export function noahMarketPartyMarks(party: NoahMarketParty): ReadonlySet<string> {
  const marks = new Set<string>();
  if (validMark(party.accountId)) marks.add('account:' + party.accountId);
  for (const fingerprint of party.paymentFingerprints ?? []) {
    if (validMark(fingerprint)) marks.add('payment:' + fingerprint);
  }
  for (const device of party.deviceIds ?? []) {
    if (validMark(device)) marks.add('device:' + device);
  }
  return marks;
}

/** 判定理由は種類に限定し、一致した印の値は返さない。 */
export function noahMarketRelatedParties(seller: NoahMarketParty, buyer: NoahMarketParty): {
  related: boolean;
  reasons: readonly NoahMarketRelatedReason[];
} {
  const sellerMarks = noahMarketPartyMarks(seller), buyerMarks = noahMarketPartyMarks(buyer);
  const reasons = new Set<NoahMarketRelatedReason>();
  for (const mark of buyerMarks) {
    if (sellerMarks.has(mark)) reasons.add(mark.slice(0, mark.indexOf(':')) as NoahMarketRelatedReason);
  }
  return { related: reasons.size > 0, reasons: [...reasons] };
}
