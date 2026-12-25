/** LINE Official Account adapter (task 235).
 *
 * The channel secret and access token belong to the account owner and are
 * sealed by the SNS account cipher before this adapter is called.  Webhook
 * signatures are checked against the raw body, and this adapter only uses the
 * one-use reply endpoint; it never calls the push endpoint.
 */
import type {
  NoahSnsAdapter, NoahSnsAccountWithToken, NoahSnsConfig, NoahSnsEvent, NoahSnsFetch, NoahSnsSendResult,
} from './noah-sns-core.ts';
import { noahSnsOutbound } from './noah-sns-trust.ts';

export const LINE_REPLY_WINDOW_MS = 50_000;
export const LINE_REPLY_MAX_CHARS = 5_000;
export const LINE_DM_MAX_BYTES = 5_000;
const enc = new TextEncoder();
type RecordValue = Record<string, unknown>;
export type LineToken = { channelSecret: string; channelAccessToken: string };

const record = (value: unknown): RecordValue | null => value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : null;
const text = (value: unknown, max = 20_000) => typeof value === 'string' ? value.slice(0, max) : '';
const lineId = (value: unknown, max = 120) => typeof value === 'string' && /^[A-Za-z0-9_:-]{1,120}$/u.test(value) ? value.slice(0, max) : '';
const tokenOf = (value: unknown): LineToken | null => {
  const token = record(value), secret = text(token?.channelSecret, 500), access = text(token?.channelAccessToken, 2_000);
  return secret && access ? { channelSecret: secret, channelAccessToken: access } : null;
};
function constantTime(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function hmac(secret: string, body: Uint8Array) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const copy = body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer;
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, copy));
}

const eventTime = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

export function lineReady(_config: NoahSnsConfig) {
  // LINE is a user-owned connection. There is no operator-wide secret to wait
  // for; the connect form/API stores each owner's secret in the account cipher.
  return { ok: true as const };
}

export function lineWebhookAccountId(rawBody: Uint8Array): string | null {
  try {
    const body = record(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(rawBody)));
    const destination = lineId(body?.destination, 120);
    return destination || null;
  } catch { return null; }
}

function lineEvent(destination: string, raw: unknown): NoahSnsEvent | null {
  const item = record(raw), message = record(item?.message), source = record(item?.source);
  const webhookEventId = lineId(item?.webhookEventId, 200), replyToken = text(item?.replyToken, 1_000), userId = lineId(source?.userId, 120);
  if (item?.type !== 'message' || message?.type !== 'text' || !webhookEventId || !replyToken || !userId) return null;
  const messageId = lineId(message.id, 120), eventKey = `line:dm:${webhookEventId || messageId}`;
  return {
    provider: 'line', accountId: destination, kind: 'dm', eventKey, actorId: userId,
    actorName: text(source?.displayName, 120), text: text(message.text), targetRef: userId,
    postRef: '', parentRef: '', shares: [], occurredAt: eventTime(item?.timestamp) || Date.now(), isSelf: false, isEcho: false,
    replyToken,
  };
}

export function parseLineWebhook(body: unknown): NoahSnsEvent[] {
  try {
    const root = record(body), destination = lineId(root?.destination, 120);
    if (!destination || !Array.isArray(root?.events)) return [];
    return root.events.slice(0, 100).flatMap((item) => { const event = lineEvent(destination, item); return event ? [event] : []; });
  } catch { return []; }
}

async function jsonCall(fetcher: NoahSnsFetch, url: string, init: RequestInit) {
  const response = await fetcher(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
  let body: RecordValue | null = null;
  try { body = record(await response.json()); } catch { /* bot reply is often empty */ }
  return { response, body };
}

export const lineAdapter: NoahSnsAdapter = {
  provider: 'line', label: 'LINE',
  capabilities: { triggers: ['dm'], actions: ['dm'], replyMaxChars: LINE_REPLY_MAX_CHARS, dmMaxBytes: LINE_DM_MAX_BYTES, replyAllowsLinks: true, pricing: 'free', pollEveryMs: null },
  ready: lineReady,
  setupNote: () => 'LINE Developers で自分の公式アカウントを用意し、チャネルの秘密とアクセストークンを入力します。',
  webhookAccountId: lineWebhookAccountId,
  async verifySignature(rawBody, headers, _config, account?: NoahSnsAccountWithToken) {
    const token = tokenOf(account?.token), supplied = headers.get('x-line-signature')?.trim() ?? '';
    if (!token || !/^[A-Za-z0-9+/]{43}={0,2}$/u.test(supplied)) return false;
    let expected: Uint8Array;
    try { expected = await hmac(token.channelSecret, rawBody); } catch { return false; }
    let decoded: Uint8Array;
    try { decoded = Uint8Array.from(atob(supplied), (char) => char.charCodeAt(0)); } catch { return false; }
    return constantTime(expected, decoded);
  },
  parseWebhook: parseLineWebhook,
  canSend(action, event, now) {
    if (action !== 'dm' || event.kind !== 'dm' || !event.replyToken) return { ok: false, reason: 'reply-token' };
    return now - event.occurredAt <= LINE_REPLY_WINDOW_MS ? { ok: true } : { ok: false, reason: 'window' };
  },
  async send(input, deps): Promise<NoahSnsSendResult> {
    if (input.action !== 'dm') return { ok: false, status: 400, code: 'unsupported' };
    const token = tokenOf(input.account.token), replyToken = input.event.replyToken;
    if (!token || !replyToken) return { ok: false, status: 401, code: 'no-token' };
    const { response, body } = await jsonCall(noahSnsOutbound('sns.dm', deps), 'https://api.line.me/v2/bot/message/reply', {
      method: 'POST', headers: { Authorization: `Bearer ${token.channelAccessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ replyToken, messages: [{ type: 'text', text: input.text }] }),
    });
    if (response.ok) return { ok: true, externalId: `line-reply:${input.event.eventKey}` };
    return { ok: false, status: response.status, code: text(body?.message, 60) || `http-${response.status}` };
  },
  async manualConnect(input, _config, deps) {
    const value = record(input), channelSecret = text(value?.channelSecret, 500), channelAccessToken = text(value?.channelAccessToken, 2_000);
    if (!channelSecret || !channelAccessToken || channelSecret.length < 16) throw new Error('invalid-line-credentials');
    const { response, body } = await jsonCall(deps.fetch, 'https://api.line.me/v2/bot/info', { method: 'GET', headers: { Authorization: `Bearer ${channelAccessToken}` } });
    const userId = lineId(body?.userId, 120), displayName = text(body?.displayName, 120);
    if (!response.ok || !userId) throw new Error('line-bot-info');
    return { accountId: userId, username: displayName || `LINE ${userId}`, token: { channelSecret, channelAccessToken } satisfies LineToken, expiresAt: null, scopes: ['reply'] };
  },
};
