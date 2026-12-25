// Registering a computer from a phone (docs/noah/compute-pool-next-20261206.md, 2.4).
// The computer makes the device id and the token. Only the token's SHA-256 leaves it, inside
// the QR link: /noah/shared-compute?pair=<device id>.<token hash>. The signed-in phone shows
// the same four digits as the computer and enrolls the hash after the person agrees.

export type PoolPair = { deviceId: string; tokenHash: string; code: string };

const DEVICE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const TOKEN_HASH = /^[0-9a-f]{64}$/;

export const isPoolTokenHash = (value: unknown): value is string =>
  typeof value === 'string' && TOKEN_HASH.test(value);

/** The four digits both screens show: the first 8 hex digits of the hash, modulo 10000. */
export function poolPairCode(tokenHash: string) {
  return String(parseInt(tokenHash.slice(0, 8), 16) % 10_000).padStart(4, '0');
}

/** Reads `pair` from a page's query string. Any other shape is ignored. */
export function readPoolPair(search: string): PoolPair | null {
  const values = new URLSearchParams(search).getAll('pair');
  if (values.length !== 1) return null;
  const parts = values[0].split('.');
  if (parts.length !== 2) return null;
  const [deviceId, tokenHash] = parts;
  if (!DEVICE_ID.test(deviceId) || !isPoolTokenHash(tokenHash)) return null;
  return { deviceId, tokenHash, code: poolPairCode(tokenHash) };
}
