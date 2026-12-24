// Use the same bank record and fee reconciliation on a device and in the cloud.
function yen(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v < 100000000;
}
function check(valid: boolean, reason: string) {
  if (!valid) throw Error(reason);
}
type Receipt = Record<string, unknown>;
type Accepted = { offer: { price: number }; acceptedAt: number };
export function validatePayment(p: Receipt, r: Accepted, now: number) {
  const o = r.offer;
  check(
    p.status === 'bank_posted' &&
      p.currency === 'JPY' &&
      typeof p.deposit === 'string' &&
      /^[A-Za-z0-9_-]{1,100}$/.test(p.deposit) &&
      p.gross === o.price &&
      yen(p.fee) &&
      yen(p.bank) &&
      p.bank > 0 &&
      p.bank + p.fee === p.gross &&
      p.costFinal === true &&
      yen(p.direct) &&
      typeof p.postedAt === 'number' && Number.isSafeInteger(p.postedAt) &&
      p.postedAt <= now &&
      p.postedAt >= r.acceptedAt,
    '着金・手数料・直接費が一致しません',
  );
}
