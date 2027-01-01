export type EveMarketOffer = { pay: string; cost: string; rate: string; eligible: boolean };

// 同じ通貨の報酬・費用と、1通貨単位あたりの円。小数6桁までを整数で扱う。
function amount(raw: string): bigint | null {
  const value = raw.normalize('NFKC').trim();
  if (!/^(?:\d{1,12}|\d{1,3}(?:,\d{3}){1,3})(?:\.\d{1,6})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.replace(/,/g, '').split('.');
  return BigInt(whole + fraction.padEnd(6, '0'));
}

/** 未入力、利用条件が未確認、不正な値なら推測しない。端数は最後に円単位で四捨五入。 */
export function eveMarketYen(offer: EveMarketOffer): number | null {
  if (!offer.eligible) return null;
  const pay = amount(offer.pay);
  const cost = amount(offer.cost);
  const rate = amount(offer.rate);
  if (pay === null || cost === null || rate === null || rate === BigInt(0)) return null;
  const net = (pay - cost) * rate;
  const half = BigInt('500000000000');
  const yen = Number((net + (net < BigInt(0) ? -half : half)) / BigInt('1000000000000'));
  return Math.abs(yen) <= Number.MAX_SAFE_INTEGER / 2 ? yen : null;
}
