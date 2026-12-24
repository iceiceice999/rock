// Server provisioned destinations only. A listing, a browser and an Agent can
// never supply an endpoint or an issuer key. No signing key lives here.
import { boundedNoahBody } from './noah-bounded-body.ts';
import { readOwnerScope } from './owner-intent.ts';

const enc = new TextEncoder();
export async function tradeHash(value: unknown) {
  const bytes = await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}
const issuer = {
  next: 'market', permission: 'market', order: 'market', accepted: 'market',
  apply: 'broker', deliver: 'broker', review: 'jev', paid: 'wallet',
  send: 'market', receipt: 'market',
} as const;
type Action = keyof typeof issuer;
type Issuer = typeof issuer[Action];
type Fields = Record<string, unknown>;
type Provider = { origin: string; token: string; key: string };
type Config = { seller: string; ownerScope: string; providers: Record<Issuer, Provider> };
export type TradeGateway = {
  pin: string;
  ownerScope: string;
  ask(action: Action, fields: Fields): Promise<Fields>;
};
function bytes(s: string) {
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}
export async function tradeGateway(secret?: string, fetcher: typeof fetch = fetch): Promise<TradeGateway | null> {
  if (!secret) return null;
  const { seller, ownerScope, providers } = JSON.parse(secret) as Config;
  if (!readOwnerScope(ownerScope) || typeof seller !== 'string' || !/^[1-9]\d{0,19}$/.test(seller))
    throw Error('接続名義');
  const pins = new Set<string>();
  const services = new Set<string>();
  const tokens = new Set<string>();
  const keys = {} as Record<Issuer, CryptoKey>;
  for (const name of ['market', 'broker', 'jev', 'wallet'] as const) {
    const { origin, token, key } = providers[name];
    const url = new URL(origin);
    if (url.origin !== origin || url.protocol !== 'https:' || !/\.[a-z]{2,}$/.test(url.hostname) ||
        typeof token !== 'string' || !/^[!-~]{20,2048}$/.test(token) || typeof key !== 'string')
      throw Error('接続先');
    const raw = bytes(key);
    keys[name] = await crypto.subtle.importKey('raw', raw, 'Ed25519', false, ['verify']);
    pins.add(btoa(String.fromCharCode(...raw)));
    services.add(origin);
    tokens.add(token);
  }
  if (Math.min(services.size, tokens.size, pins.size) !== 4) throw Error('独立した接続が必要');
  const context = { version: 'eve-cloud-orders/1', site: 'coconala', route: 'cloud', seller, ownerScope };
  const pin = await tradeHash([context, ...services, ...pins]);
  return {
    pin, ownerScope,
    async ask(action, fields) {
      const role = issuer[action];
      const { origin, token } = providers[role];
      const request = { ...context, pin, action, nonce: crypto.randomUUID(), fields };
      const headers = new Headers({ 'content-type': 'application/json', authorization: 'Bearer ' + token });
      if (action === 'send') {
        if (typeof fields.id !== 'string' || !/^[a-f0-9]{64}$/.test(fields.id)) throw Error('送信番号');
        headers.set('Idempotency-Key', fields.id);
      }
      const response = await fetcher(origin + '/v1/eve-orders/' + action, {
        method: 'POST', body: JSON.stringify(request), headers,
        credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000),
      });
      if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('application/json'))
        throw Error('照会を保留');
      const raw = await boundedNoahBody(new Request(origin, { method: 'POST', body: response.body, duplex: 'half' } as RequestInit), 32768);
      const { body, signature } = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
      if (typeof signature !== 'string' || body?.request !== await tradeHash(request) ||
          !await crypto.subtle.verify('Ed25519', keys[role], bytes(signature), enc.encode(JSON.stringify(body))))
        throw Error('照合できない記録');
      return { ...body, proof: { request, body, signature } } as Fields;
    },
  };
}
