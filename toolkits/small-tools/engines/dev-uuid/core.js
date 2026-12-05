/** UUID（版 4）を、端末の中の乱数で作る（決まった式）。 */
export const UUID_MAX = 1000;
export const UUID_FORMATS = ['lower', 'upper', 'lower-plain', 'upper-plain'];
const HEX = Array.from({ length: 256 }, (_, value) => value.toString(16).padStart(2, '0'));

/** 16 バイトの乱数から、UUID（版 4）の文字を作る。版（4）と種類（10xx）の印は、ここで入れる。 */
export function uuidFromBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 16) throw new Error('bytes');
  const copy = Uint8Array.from(bytes);
  copy[6] = (copy[6] & 0x0f) | 0x40;
  copy[8] = (copy[8] & 0x3f) | 0x80;
  const hex = Array.from(copy, (value) => HEX[value]).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** UUID を count 個作る。format は、小文字か大文字か、ハイフンを入れるか。random は、渡した入れ物を乱数で埋めて返す関数。 */
export function makeUuids(count, format = 'lower', random = (bytes) => globalThis.crypto.getRandomValues(bytes)) {
  const total = Number(count);
  if (!Number.isSafeInteger(total) || total < 1 || total > UUID_MAX) throw new Error('count');
  if (!UUID_FORMATS.includes(format)) throw new Error('format');
  return Array.from({ length: total }, () => {
    let id = uuidFromBytes(random(new Uint8Array(16)));
    if (format.endsWith('-plain')) id = id.replace(/-/gu, '');
    return format.startsWith('upper') ? id.toUpperCase() : id;
  });
}
