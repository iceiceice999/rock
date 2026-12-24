// The order worker and the read-only reinvestment agent must agree on the
// original signed request bytes, seller, evidence and JPY settlement.
import { createHash, createPublicKey, randomUUID, verify } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const day = (ms = Date.now()) =>
  new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
export const digest = (value) => sha(JSON.stringify(value));
export const numeric = (s) =>
  typeof s === 'string' && /^[1-9]\d{0,19}$/.test(s);
const yen = (v) => Number.isSafeInteger(v) && v >= 0 && v < 100000000;
function check(valid, reason) {
  if (!valid) throw Error(reason);
}

export function privateDir(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = lstatSync(dir);
  check(
    st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077),
    '専用フォルダの所有者・権限を確認してください',
  );
  return dir;
}
export function save(path, bytes) {
  const tmp = path + '.' + randomUUID();
  writeFileSync(tmp, bytes, { flag: 'wx', mode: 0o600 });
  renameSync(tmp, path);
}
export function readInput(file) {
  if (!existsSync(file)) return null;
  const st = lstatSync(file);
  check(
    st.isFile() &&
      st.size <= (file.endsWith('/order.proof.json') ? 196608 : 65536) &&
      st.uid === process.getuid() &&
      !(st.mode & 0o022),
    '確認記録のサイズまたは権限が不正です',
  );
  return JSON.parse(readFileSync(file, 'utf8'));
}

// Pin four independent public keys. No signing key belongs on a production worker.
export const issuer = Object.freeze({
  apply: 'broker',
  order: 'market',
  review: 'jev',
  deliver: 'broker',
  accepted: 'market',
  paid: 'wallet',
});
export function trustFor(config) {
  check(numeric(config?.seller), '事業用の出品者IDが未設定です');
  check(
    ['own', 'company'].includes(config.route),
    '出品者と実行端末の関係が未確認です',
  );
  const keys = {};
  const pins = new Set();
  for (const name of new Set(Object.values(issuer))) {
    const pem = config[name];
    check(
      typeof pem === 'string' && pem.startsWith('-----BEGIN PUBLIC KEY-----'),
      '公開鍵が必要です',
    );
    const key = createPublicKey(pem);
    check(key.asymmetricKeyType === 'ed25519', '署名方式を確認してください');
    pins.add(key.export({ type: 'spki', format: 'pem' }));
    keys[name] = key;
  }
  check(pins.size === 4, '実行・取引・検収・入金の確認者を分離してください');
  return {
    seller: config.seller,
    route: config.route,
    keys,
    pin: digest([config.seller, config.route, ...pins]),
  };
}

export function orderRoot(base, route) {
  check(
    route === undefined || route === 'own' || route === 'company',
    '名義の区分を確認してください',
  );
  return join(base, route ? 'avokado-orders-' + route : 'avokado-orders');
}

export function orderRequest(r, trust, step, fields) {
  const { id, offer: o } = r;
  return {
    version: 1,
    site: 'coconala',
    seller: trust?.seller ?? null,
    route: trust?.route ?? null,
    device: r.device,
    id,
    step,
    terms: o.terms,
    agent: r.agent,
    quantity: o.quantity,
    price: o.price,
    due: o.due,
    ...fields,
  };
}

export function verifiedBody(proof, request, trust) {
  const { body, signature } = proof;
  check(
    body?.request === digest(request) &&
      typeof signature === 'string' &&
      verify(
        null,
        Buffer.from(JSON.stringify(body)),
        trust.keys[issuer[request.step]],
        Buffer.from(signature, 'base64'),
      ),
    '対象または署名の不一致',
  );
  return body;
}

export function validatePayment(p, r, now) {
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
      Number.isSafeInteger(p.postedAt) &&
      p.postedAt <= now &&
      p.postedAt >= r.acceptedAt,
    '着金・手数料・直接費が一致しません',
  );
}
