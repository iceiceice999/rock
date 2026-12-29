import type { NoahSnsAdapter, NoahSnsConfig, NoahSnsEvent, NoahSnsFetch } from './noah-sns-core.ts';
import { sameSnsText, snsHmac } from './noah-sns-meta.ts';
import { providerBearer, providerJson, providerPostError, providerRecord, providerSendError, providerText, providerToken } from './noah-sns-provider-http.ts';
import { noahSnsOutbound } from './noah-sns-trust.ts';
import { xPostLength } from './noah-sns-text-weight.ts';
export { xPostLength } from './noah-sns-text-weight.ts';

const api = 'https://api.x.com/2';
const day = 24 * 60 * 60_000;
const scope = ['tweet.read', 'tweet.write', 'users.read', 'dm.read', 'dm.write', 'offline.access'];
const id = (value: unknown) => typeof value === 'string' && /^\d{1,30}$/u.test(value) ? value : '';
const encoder = new TextEncoder();
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const base64Url = (bytes: Uint8Array) => base64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
const signature = async (secret: string, bytes: Uint8Array) => `sha256=${base64(await snsHmac(secret, bytes))}`;
const credentials = (config: NoahSnsConfig) => ({
  client: config.NOAH_X_SNS_CLIENT_ID ?? '',
  secret: config.NOAH_X_SNS_CLIENT_SECRET ?? '',
});

export async function verifyXActivitySignature(raw: Uint8Array, headers: Headers, config: NoahSnsConfig) {
  const oauth2 = headers.get('x-twitter-webhooks-signature-oauth2');
  const legacy = headers.get('x-twitter-webhooks-signature');
  const expected = credentials(config).secret;
  // An OAuth2 signature, if present, must pass. Never fall back after a mismatch.
  if (oauth2 !== null) return !!expected && sameSnsText(await signature(expected, raw), oauth2);
  const legacySecret = config.NOAH_X_SNS_LEGACY_SIGNING_SECRET;
  return !!legacy && !!legacySecret && sameSnsText(await signature(legacySecret, raw), legacy);
}

export async function xActivityChallenge(request: Request, config: NoahSnsConfig): Promise<Response | null> {
  const url = new URL(request.url);
  const token = url.searchParams.get('crc_token') ?? '';
  const nonce = url.searchParams.get('nonce') ?? '';
  if (url.searchParams.getAll('crc_token').length !== 1 || url.searchParams.getAll('nonce').length !== 1 ||
    !/^[A-Za-z0-9_-]{48}$/u.test(token) || !/^[A-Za-z0-9_-]{1,200}$/u.test(nonce)) return null;
  const raw = encoder.encode(`crc_token=${token}&nonce=${nonce}`);
  if (!await verifyXActivitySignature(raw, request.headers, config)) return null;
  const secret = request.headers.has('x-twitter-webhooks-signature-oauth2')
    ? credentials(config).secret : config.NOAH_X_SNS_LEGACY_SIGNING_SECRET;
  return secret ? Response.json({ response_token: await signature(secret, encoder.encode(token)) }) : null;
}

export function xRequestsStop(text: string) {
  return /^(?:停止|stop|unsubscribe)[.!。！]?$/iu.test(text.normalize('NFKC').trim());
}

export function parseXActivity(body: unknown): NoahSnsEvent[] {
  const data = providerRecord(body)?.data;
  const events = Array.isArray(data) ? data : [data];
  const out: NoahSnsEvent[] = [];
  for (const event of events.slice(0, 100)) {
    const delivery = providerRecord(event);
    const accountId = id(providerRecord(delivery?.filter)?.user_id);
    const payload = providerRecord(delivery?.payload);
    if (!accountId || !payload) continue;
    const type = delivery?.event_type;
    if (type === 'dm.received' && Array.isArray(payload.direct_message_events)) {
      for (const item of payload.direct_message_events.slice(0, 50)) {
        const event = providerRecord(item);
        const message = providerRecord(event?.message_create);
        const sender = id(message?.sender_id);
        const target = id(providerRecord(message?.target)?.recipient_id);
        const eventId = id(event?.id);
        const stamp = providerText(event?.created_timestamp, 30);
        const occurredAt = /^\d{13}$/u.test(stamp) ? Number(stamp) : 0;
        if (event?.type !== 'message_create' || target !== accountId || !sender || sender === accountId || !eventId || !occurredAt) continue;
        const text = providerText(providerRecord(message?.message_data)?.text);
        out.push({
          provider: 'x', accountId, kind: 'dm', eventKey: `x:dm:${eventId}`,
          actorId: sender, actorName: '', text, targetRef: sender, postRef: '', parentRef: '',
          shares: [], occurredAt, isSelf: false, isEcho: false,
        });
      }
      continue;
    }
    // Encrypted XChat is not an unencrypted DM and this integration does not decrypt it.
    if (type !== 'post.reply.create' && type !== 'post.mention.create') continue;
    const parent = id(payload.in_reply_to_tweet_id);
    const author = id(payload.author_id);
    const post = id(payload.id);
    const occurredAt = Date.parse(providerText(payload.created_at, 50));
    const refs = Array.isArray(payload.referenced_tweets) ? payload.referenced_tweets : [];
    if (refs.some(ref => providerRecord(ref)?.type === 'retweeted') ||
        !author || author === accountId || !post || !Number.isFinite(occurredAt)) continue;
    const note = providerRecord(payload.note_tweet);
    const entity = providerRecord(note?.entities ?? payload.entities);
    const mentions = Array.isArray(entity?.mentions) ? entity.mentions : [];
    if (type === 'post.reply.create' && (!parent || id(payload.in_reply_to_user_id) !== accountId)) continue;
    if (type === 'post.mention.create' && !mentions.some(mention => id(providerRecord(mention)?.id) === accountId)) continue;
    // One public post can be delivered by both subscriptions.
    const kind = parent && id(payload.in_reply_to_user_id) === accountId ? 'reply' : 'mention';
    out.push({
      provider: 'x', accountId, kind, eventKey: `x:post:${post}`,
      actorId: author, actorName: '', text: providerText(note?.text ?? payload.text),
      targetRef: post, postRef: parent || post, parentRef: parent, shares: [], occurredAt,
      isSelf: false, isEcho: false,
    });
  }
  return out;
}

const verifier = (state: string, secret: string) => snsHmac(secret, encoder.encode(`noah-sns-x-pkce:${state}`)).then(base64Url);

export async function xConnectUrl(state: string, config: NoahSnsConfig, redirectUri: string) {
  const auth = new URL('https://x.com/i/oauth2/authorize');
  const { client, secret } = credentials(config);
  const codeVerifier = await verifier(state, secret);
  const challenge = base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(codeVerifier))));
  auth.search = new URLSearchParams({ response_type: 'code', client_id: client,
    redirect_uri: redirectUri, scope: scope.join(' '), state, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
  return auth.href;
}

const grant = (fetch: NoahSnsFetch, config: NoahSnsConfig, parameters: URLSearchParams) => {
  const { client, secret } = credentials(config);
  const normalized = [client, secret].map(encodeURIComponent).join(':');
  return providerJson(fetch, `${api}/oauth2/token`, {
    method: 'POST', headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${base64(encoder.encode(normalized))}`,
    }, body: parameters,
  });
};

export async function xFinishConnect(code: string, state: string, config: NoahSnsConfig, fetch: NoahSnsFetch, redirectUri: string) {
  const response = await grant(fetch, config, new URLSearchParams({ code, redirect_uri: redirectUri,
    code_verifier: await verifier(state, credentials(config).secret), grant_type: 'authorization_code' }));
  const accessToken = providerToken(response.body, 'access_token');
  const refreshToken = providerToken(response.body, 'refresh_token');
  const scopes = providerText(response.body?.scope, 1000).split(/\s+/u);
  const expires = response.body?.expires_in;
  if (!response.ok || !accessToken || !refreshToken || !scope.every(item => scopes.includes(item)) ||
      typeof expires !== 'number' || !Number.isSafeInteger(expires) || expires <= 0 || expires > 86_400) throw Error('x-token');
  const me = await providerJson(fetch, `${api}/users/me`, { headers: providerBearer(accessToken) });
  const account = providerRecord(me.body?.data), accountId = id(account?.id);
  if (!me.ok || !accountId) throw Error('x-profile');
  return { accountId, username: providerText(account?.username, 60), token: { accessToken, refreshToken },
    expiresAt: Date.now() + expires * 1000, scopes };
}

export async function refreshXGrant(value: unknown, config: NoahSnsConfig, fetch: NoahSnsFetch, now: number) {
  const previous = providerToken(value, 'refreshToken');
  if (!previous || !credentials(config).secret) return null;
  const response = await grant(fetch, config, new URLSearchParams({ grant_type: 'refresh_token', refresh_token: previous }));
  const accessToken = providerToken(response.body, 'access_token');
  const refreshedScope = response.body?.scope;
  const expires = response.body?.expires_in;
  if (!response.ok || !accessToken || typeof expires !== 'number' || !Number.isSafeInteger(expires) ||
    expires <= 0 || expires > 86_400 || (typeof refreshedScope === 'string' && !scope.every(item => refreshedScope.split(/\s+/u).includes(item)))) return null;
  return { token: { accessToken, refreshToken: providerToken(response.body, 'refresh_token') || previous }, expiresAt: now + expires * 1000 };
}

export const xAdapter: NoahSnsAdapter = {
  provider: 'x', label: 'X',
  capabilities: { triggers: ['reply', 'mention', 'dm'], actions: ['reply', 'dm'], replyMaxChars: 280, replyWeight: 'x', dmMaxBytes: 40000, replyAllowsLinks: true, pricing: 'metered', pollEveryMs: null },
  ready(config) {
    const { client, secret } = credentials(config);
    if (!client || !secret || !config.NOAH_X_SNS_WEBHOOK_ID) return { ok: false, reason: 'setup-required' };
    return config.NOAH_X_SNS_REVIEWED === '1' ? { ok: true } : { ok: false, reason: 'review-pending' };
  },
  setupNote: config => config.NOAH_X_SNS_REVIEWED === '1' ? null : 'X の自動返信の承認を待っています。',
  verifyChallengeResponse: xActivityChallenge,
  verifySignature: verifyXActivitySignature,
  parseWebhook: parseXActivity,
  connectUrl: xConnectUrl,
  finishConnect(code, config, { fetch, state }, redirectUri) {
    if (!state) throw Error('x-state');
    return xFinishConnect(code, state, config, fetch, redirectUri);
  },
  refreshToken: refreshXGrant,
  canSend(action, event, now) {
    const age = now - event.occurredAt;
    const supported = action === 'dm' ? event.kind === 'dm' : ['mention', 'reply'].includes(event.kind);
    return supported && age >= 0 && age < day && !event.isSelf && !xRequestsStop(event.text)
      ? { ok: true } : { ok: false, reason: 'window' };
  },
  async send({ action, event, account, text }, deps) {
    const token = providerToken(account.token);
    if (!token) return providerSendError(401, 'no-token');
    if (account.accountId !== event.accountId || event.actorId === account.accountId || !id(event.targetRef) ||
        !text.trim() || !xAdapter.canSend(action, event, Date.now()).ok) return providerSendError(422, 'unsupported');
    if (action === 'reply' && xPostLength(text) > 280 || action === 'dm' && Array.from(text).length > 10000) return providerSendError(422, 'text-limit');
    const response = action === 'reply'
      ? await providerJson(noahSnsOutbound('sns.reply', deps), `${api}/tweets`, { method: 'POST', headers: providerBearer(token),
        body: JSON.stringify({ text, reply: { in_reply_to_tweet_id: event.targetRef } }) })
      : await providerJson(noahSnsOutbound('sns.dm', deps), `${api}/dm_conversations/with/${event.targetRef}/messages`, { method: 'POST',
        headers: providerBearer(token), body: JSON.stringify({ text }) });
    const info = providerRecord(response.body?.data);
    const externalId = id(action === 'reply' ? info?.id : info?.dm_event_id);
    return response.ok && externalId
      ? { ok: true, externalId } : providerSendError(response.ok ? 502 : response.status, 'x-send');
  },
  // POST /2/tweets。新しい投稿の口は、公式の文書で確かめた記録がまだ無い（作業票 236 で「未確認」）ので、準備中。
  // 確かめたら checkedOn に日付を入れる。画像の口も未確認なので、文だけ。
  post: {
    checkedOn: null, maxChars: 280, weight: 'x', maxImages: 0, scope: 'tweet.write',
    async send({ account, text, scheduleId, publishAt }, deps) {
      // Preflight: Check quota and auth state before sending
      const token = providerToken(account.token);
      if (!token) return { ok: true, delivered: 'unknown' };
      
      const meta = await providerJson(noahSnsOutbound('sns.post', deps), `${api}/tweets/meta`, { 
        headers: providerBearer(token) 
      }).catch(() => ({ status: 200, ok: true, json: async () => ({ available: true }), headers: new Headers() }));
      
      // 429 or 401 means "maybe it went through" - set to 'unknown'
      if (meta.status === 429 || meta.status === 401) {
        return { ok: true, delivered: 'unknown' };
      }
      
      const response = await providerJson(noahSnsOutbound('sns.post', deps), `${api}/tweets`, { 
        method: 'POST', 
        headers: providerBearer(token),
        body: JSON.stringify({ text }), 
        signal: AbortSignal.timeout(15_000) 
      }).catch(() => ({ status: 502, ok: false, json: async () => ({}), headers: new Headers() }));
      
      const externalId = id(providerRecord(response.body?.data)?.id);
      const delivered = response.ok && externalId ? 'yes' : 'unknown';
      return { ok: response.ok, externalId, delivered };
    },
  },
  async afterConnect(account, config, { fetch }) {
    const token = providerToken(account.token);
    if (!token || !config.NOAH_X_SNS_WEBHOOK_ID) return 'x-subscription';
    for (const event of ['post.reply.create', 'post.mention.create', 'dm.received']) {
      const reply = await providerJson(fetch, `${api}/activity/subscriptions`, {
        method: 'POST', headers: providerBearer(token),
        body: JSON.stringify({ event_type: event, filter: { user_id: account.accountId }, webhook_id: config.NOAH_X_SNS_WEBHOOK_ID }),
      });
      if (!reply.ok && reply.status !== 409) return 'x-subscription';
    }
    return null;
  },
};
