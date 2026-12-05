/**
 * 小さな道具の「売る設定」と「有料の鍵」（2026-12-04）。設計は docs/services/eve-small-tools.md の 9 章。
 *
 * - 鍵は、Stripe の定期課金（subscription）の ID に、サーバーだけが知る秘密で署名を付けた文字。DB を持たない。
 * - 確かめる時は、署名を見てから、Stripe にその定期課金が今も有効かを聞く。解約すれば、次の確かめで止まる。
 * - 売る設定がそろうまでは、売らない（selling: false）。値段や販売者の表示が欠けたまま、買うボタンを出さない。
 * - 本物の決済の鍵は、ここに書かない。実行環境の変数から読む（AGENTS.md §6）。
 */
import { stripeRequest, StripeTransportError } from '../shared/stripe.mjs';

export type NoahToolSalesEnv = {
  /** 買う時に開く Stripe の支払いリンク（https）。 */
  SMALL_TOOLS_CHECKOUT_URL?: string;
  /** 値段の表示。例: 「月 300 円（税込）」 「US$2 per month」。数字は本人が決める。 */
  SMALL_TOOLS_PRICE_JA?: string;
  SMALL_TOOLS_PRICE_EN?: string;
  /** Stripe の鍵（定期課金と支払いの読み取りだけを許した、制限つきの鍵）。 */
  SMALL_TOOLS_STRIPE_KEY?: string;
  /** 有料として認める Stripe の価格 ID（コンマ区切り）。どれか 1 つを払っていれば、全部の道具が有料になる。 */
  SMALL_TOOLS_STRIPE_PRICES?: string;
  /** 鍵に署名する秘密（32 文字以上）。 */
  SMALL_TOOLS_LICENSE_SECRET?: string;
  /** 販売者の表示。名前、問い合わせ先（https か mailto）、特定商取引法にもとづく表示の本文。 */
  SMALL_TOOLS_SELLER_NAME?: string;
  SMALL_TOOLS_SELLER_CONTACT_URL?: string;
  SMALL_TOOLS_SELLER_NOTICE?: string;
};

export type NoahToolSalesConfig =
  | { selling: false; missing: string[] }
  | {
    selling: true;
    priceLabel: { ja: string; en: string };
    license: { checkoutUrl: string; verifyUrl: string };
    seller: { name: string; contactUrl: string; notice: string };
  };

export const NOAH_TOOL_STRIPE_API_VERSION = '2026-08-26.dahlia';
const SUBSCRIPTION_ID = /^sub_[A-Za-z0-9]{8,64}$/u;
const SESSION_ID = /^cs_(?:test|live)_[A-Za-z0-9]{8,200}$/u;
const PRICE_ID = /^price_[A-Za-z0-9]{8,64}$/u;
const PRODUCT_ID = /^[a-z0-9][a-z0-9-]{0,63}$/u;
const KEY = /^NT1-([A-Za-z0-9]{8,64})-([0-9a-f]{32})$/u;
const ACTIVE = new Set(['active', 'trialing']);
const encoder = new TextEncoder();

const text = (value: unknown, max: number) => (typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : '');
const httpsUrl = (value: string) => /^https:\/\/[^\s"'<>]+$/u.test(value);

function prices(env: NoahToolSalesEnv): string[] {
  return text(env.SMALL_TOOLS_STRIPE_PRICES, 2000).split(',').map((item) => item.trim()).filter((item) => PRICE_ID.test(item));
}

/** 売る設定。全部そろった時だけ selling: true。missing は、足りない変数の名前（運営の確かめ用。利用者には出さない）。 */
export function noahToolSalesConfig(env: NoahToolSalesEnv, origin: string): NoahToolSalesConfig {
  const checkoutUrl = text(env.SMALL_TOOLS_CHECKOUT_URL, 500);
  const ja = text(env.SMALL_TOOLS_PRICE_JA, 60);
  const en = text(env.SMALL_TOOLS_PRICE_EN, 60);
  const name = text(env.SMALL_TOOLS_SELLER_NAME, 100);
  const contactUrl = text(env.SMALL_TOOLS_SELLER_CONTACT_URL, 300);
  const notice = text(env.SMALL_TOOLS_SELLER_NOTICE, 4000);
  const missing: string[] = [];
  if (!httpsUrl(checkoutUrl)) missing.push('SMALL_TOOLS_CHECKOUT_URL');
  if (!ja) missing.push('SMALL_TOOLS_PRICE_JA');
  if (!en) missing.push('SMALL_TOOLS_PRICE_EN');
  if (!text(env.SMALL_TOOLS_STRIPE_KEY, 300)) missing.push('SMALL_TOOLS_STRIPE_KEY');
  if (!prices(env).length) missing.push('SMALL_TOOLS_STRIPE_PRICES');
  if (text(env.SMALL_TOOLS_LICENSE_SECRET, 300).length < 32) missing.push('SMALL_TOOLS_LICENSE_SECRET');
  if (!name) missing.push('SMALL_TOOLS_SELLER_NAME');
  if (!httpsUrl(contactUrl) && !/^mailto:[^\s"'<>]+@[^\s"'<>]+$/u.test(contactUrl)) missing.push('SMALL_TOOLS_SELLER_CONTACT_URL');
  if (!notice) missing.push('SMALL_TOOLS_SELLER_NOTICE');
  if (missing.length) return { selling: false, missing };
  return {
    selling: true,
    priceLabel: { ja, en },
    license: { checkoutUrl, verifyUrl: `${origin.replace(/\/+$/u, '')}/api/tools/license` },
    seller: { name, contactUrl, notice },
  };
}

/** 利用者の画面へ返す設定。足りない変数の名前は返さない。 */
export function noahToolPublicConfig(env: NoahToolSalesEnv, origin: string) {
  const config = noahToolSalesConfig(env, origin);
  return config.selling ? config : { selling: false as const };
}

async function sign(subscriptionId: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(`noah-small-tools/1:${subscriptionId}`)));
  return Array.from(mac.slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function sameText(left: string, right: string): boolean {
  let difference = left.length ^ right.length;
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) difference |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  return difference === 0;
}

/** 定期課金の ID から鍵を作る。形は「NT1-<ID の後ろ>-<署名 32 桁>」。英数字とハイフンだけ。 */
export async function noahToolLicenseKey(subscriptionId: string, secret: string): Promise<string> {
  if (!SUBSCRIPTION_ID.test(subscriptionId) || secret.length < 32) throw new Error('鍵を作れません（定期課金の ID か、秘密の形が違います）。');
  return `NT1-${subscriptionId.slice(4)}-${await sign(subscriptionId, secret)}`;
}

/** 鍵の署名を確かめ、定期課金の ID を返す。違えば null。 */
export async function noahToolParseKey(key: string, secret: string): Promise<string | null> {
  const match = KEY.exec(String(key).trim());
  if (!match || secret.length < 32) return null;
  const subscriptionId = `sub_${match[1]}`;
  return sameText(await sign(subscriptionId, secret), match[2]) ? subscriptionId : null;
}

type StripeObject = Record<string, unknown>;
const object = (value: unknown): StripeObject | null => (value && typeof value === 'object' && !Array.isArray(value) ? (value as StripeObject) : null);

/** 定期課金が今も有効で、認めた価格を払っているか。until は、今の支払い期間の終わり（ミリ秒）。 */
function subscriptionState(subscription: StripeObject, allowed: readonly string[], now: number): { valid: boolean; until: number } {
  const items = (object(subscription.items)?.data as unknown[] | undefined) ?? [];
  const paidFor = items.some((item) => {
    const price = object(object(item)?.price);
    return typeof price?.id === 'string' && allowed.includes(price.id);
  });
  if (!ACTIVE.has(String(subscription.status)) || !paidFor) return { valid: false, until: 0 };
  const ends = [subscription.current_period_end, ...items.map((item) => object(item)?.current_period_end)]
    .filter((value): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0)
    .map((seconds) => seconds * 1000)
    .filter((end) => end > now);
  return { valid: true, until: ends.length ? Math.min(...ends) : now + 86_400_000 };
}

export type NoahToolLicenseReply = { status: number; body: { valid: boolean; until?: number; reason?: 'not-connected' | 'format' | 'invalid' | 'server' } };

/** 道具から届いた { product, key } を確かめる。署名の違う鍵は、Stripe に聞かずに断る。 */
export async function noahToolVerifyLicense(args: { product: unknown; key: unknown; env: NoahToolSalesEnv; fetchImpl?: typeof fetch; now?: number }): Promise<NoahToolLicenseReply> {
  const { env } = args;
  const now = args.now ?? Date.now();
  const secret = text(env.SMALL_TOOLS_LICENSE_SECRET, 300);
  const secretKey = text(env.SMALL_TOOLS_STRIPE_KEY, 300);
  const allowed = prices(env);
  if (secret.length < 32 || !secretKey || !allowed.length) return { status: 503, body: { valid: false, reason: 'not-connected' } };
  if (typeof args.product !== 'string' || !PRODUCT_ID.test(args.product) || typeof args.key !== 'string' || args.key.length > 128) return { status: 400, body: { valid: false, reason: 'format' } };
  const subscriptionId = await noahToolParseKey(args.key, secret);
  if (!subscriptionId) return { status: 200, body: { valid: false, reason: 'invalid' } };
  try {
    const subscription = await stripeRequest({ path: `/v1/subscriptions/${subscriptionId}`, method: 'GET', secretKey, apiVersion: NOAH_TOOL_STRIPE_API_VERSION, fetchImpl: args.fetchImpl });
    const state = subscriptionState(subscription, allowed, now);
    return state.valid ? { status: 200, body: { valid: true, until: state.until } } : { status: 200, body: { valid: false, reason: 'invalid' } };
  } catch (error) {
    // 無い定期課金（404）は「使えない鍵」。それ以外は、確かめ先の不調として返す（道具は、前に確かめた期限まで動く）。
    if (error instanceof StripeTransportError && error.status === 404) return { status: 200, body: { valid: false, reason: 'invalid' } };
    return { status: 503, body: { valid: false, reason: 'server' } };
  }
}

export type NoahToolClaimReply = { status: number; body: { key?: string; until?: number; reason?: 'not-connected' | 'format' | 'not-paid' | 'server' } };

/** 支払いが済んだ画面から、鍵を受け取る。session は、Stripe が支払った本人だけに渡す ID。 */
export async function noahToolClaimLicense(args: { sessionId: unknown; env: NoahToolSalesEnv; fetchImpl?: typeof fetch; now?: number }): Promise<NoahToolClaimReply> {
  const { env } = args;
  const now = args.now ?? Date.now();
  const secret = text(env.SMALL_TOOLS_LICENSE_SECRET, 300);
  const secretKey = text(env.SMALL_TOOLS_STRIPE_KEY, 300);
  const allowed = prices(env);
  if (secret.length < 32 || !secretKey || !allowed.length) return { status: 503, body: { reason: 'not-connected' } };
  if (typeof args.sessionId !== 'string' || !SESSION_ID.test(args.sessionId)) return { status: 400, body: { reason: 'format' } };
  const call = (path: string) => stripeRequest({ path, method: 'GET', secretKey, apiVersion: NOAH_TOOL_STRIPE_API_VERSION, fetchImpl: args.fetchImpl });
  try {
    const session = await call(`/v1/checkout/sessions/${args.sessionId}`);
    // 定期課金は、ID の文字で届く時と、中身ごと届く時がある。
    const expanded = object(session.subscription)?.id;
    const subscriptionId = typeof session.subscription === 'string' ? session.subscription : typeof expanded === 'string' ? expanded : '';
    if (session.status !== 'complete' || session.mode !== 'subscription' || !SUBSCRIPTION_ID.test(subscriptionId)) return { status: 200, body: { reason: 'not-paid' } };
    const state = subscriptionState(await call(`/v1/subscriptions/${subscriptionId}`), allowed, now);
    if (!state.valid) return { status: 200, body: { reason: 'not-paid' } };
    return { status: 200, body: { key: await noahToolLicenseKey(subscriptionId, secret), until: state.until } };
  } catch (error) {
    if (error instanceof StripeTransportError && error.status === 404) return { status: 200, body: { reason: 'not-paid' } };
    return { status: 503, body: { reason: 'server' } };
  }
}

/** ほかの出どころ（拡張機能の画面）から呼べるようにする決まった見出し。鍵とクッキーは受け取らない。 */
export const NOAH_TOOL_API_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
  'Cross-Origin-Resource-Policy': 'cross-origin',
});
