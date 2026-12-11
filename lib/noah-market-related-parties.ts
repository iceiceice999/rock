/**
 * 名義売買の関係者判定（作業票 272 §6.1）。
 * 本人・決済・端末のサービスが確認した印だけを渡す。生の値は返さない。
 */
export type NoahMarketParty = {
  accountId: string | null;
  paymentFingerprints?: readonly string[];
  deviceIds?: readonly string[];
};

export type NoahMarketRelatedReason = 'account' | 'payment' | 'device';

export type NoahMarketPartyReader = (accountId: string) => Promise<NoahMarketParty>;

/** 現在の支払い方法を観測した行。過去の帳簿行は、その行の ID を使う。 */
export const NOAH_PARTY_CURRENT_LINE = '__current__';

const validMark = (value: string | null) => typeof value === 'string' && value.length > 0 && value.trim() === value;

/**
 * Stripe の fingerprint は決済会社の値そのものを保存しない。用途を分けた
 * opaque mark にしてから、関係者の比較器へ渡す。値が無い古い支払い方法は
 * 「同じでない」のではなく、支払い印が未知なので比較しない。
 */
export async function noahMarketPaymentMark(value: unknown): Promise<string | null> {
  if (typeof value !== 'string' || !validMark(value) || value.length > 255) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`noah-market-payment-v1:${value}`));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * 関係者の比較に使うサーバー側の印を読む。決済方法は保存された
 * domain-separated digest の履歴、端末は現在有効な登録済み credential の digest だけを読む。帳簿行の判定は、行作成時の snapshot を別に読む。
 * 旧い環境や試験台に列・表が無い間は、該当する印を未知として扱う。
 */
export function createNoahMarketPartyReader(db: D1Database, realm: string): NoahMarketPartyReader {
  const read = async (accountId: string): Promise<NoahMarketParty> => {
    const paymentFingerprints: string[] = [];
    const deviceIds: string[] = [];
    try {
      const rows = (await db.prepare("SELECT mark FROM noah_akira_party_marks WHERE realm=? AND owner_id=? AND kind='payment'")
        .bind(realm, accountId).all<{ mark: string }>()).results ?? [];
      for (const row of rows) if (/^[0-9a-f]{64}$/u.test(row.mark)) paymentFingerprints.push(row.mark);
    } catch {
      // The additive migration may not have reached an older test/edge database yet.
    }
    try {
      const rows = (await db.prepare('SELECT credential_sha256 FROM noah_runner_devices WHERE owner_id=? AND revoked_at IS NULL')
        .bind(accountId).all<{ credential_sha256: string }>()).results ?? [];
      for (const row of rows) if (/^[0-9a-f]{64}$/u.test(row.credential_sha256)) deviceIds.push(row.credential_sha256);
    } catch {
      // Device enrollment is optional; an absent table means device mark unknown.
    }
    return { accountId, paymentFingerprints, deviceIds };
  };
  return read;
}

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
