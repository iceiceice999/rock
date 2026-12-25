import type { NoahSnsAdapter, NoahSnsEvent } from './noah-sns-core.ts';
import { noahMetaChallenge, verifyNoahMetaSignature } from './noah-sns-meta.ts';
import { providerBearer, providerJson, providerPostError, providerRecord, providerSendError, providerText, providerToken } from './noah-sns-provider-http.ts';
import { noahSnsOutbound } from './noah-sns-trust.ts';
import { threadsTextLength } from './noah-sns-text-weight.ts';
export { threadsTextLength } from './noah-sns-text-weight.ts';

const api = 'https://graph.threads.net';
const graph = `${api}/v1.0`;
const scopes = ['threads_basic', 'threads_content_publish', 'threads_read_replies', 'threads_manage_replies', 'threads_manage_mentions'];
const day = 24 * 60 * 60_000;
const id = (value: unknown) => typeof value === 'string' && /^\d{1,30}$/u.test(value) ? value : '';

/** Threads sends a signed topic object, not the Instagram entry/changes array. */
export function parseThreadsWebhook(body: unknown): NoahSnsEvent[] {
  const root = providerRecord(body);
  const changed = providerRecord(root?.values);
  const item = providerRecord(changed?.value);
  const field = changed?.field;
  if (field !== 'replies' && field !== 'mentions' || !item) return [];
  const reply = field === 'replies';
  const rootPost = providerRecord(item.root_post);
  const parent = providerRecord(item.replied_to);
  // target_id is a media ID for a reply and an app-scoped account ID for a mention.
  const accountId = reply ? id(rootPost?.owner_id) : id(root?.target_id);
  const postId = id(item.id);
  const postRef = reply ? id(rootPost?.id) : postId;
  const actor = providerText(item.username, 60).trim().toLowerCase();
  const occurredAt = Date.parse(providerText(item.timestamp, 50));
  if (!accountId || !postId || !postRef || !/^[a-z0-9_.]{1,60}$/u.test(actor) || !Number.isFinite(occurredAt)) return [];
  if (reply && !id(root?.target_id)) return [];
  const kind = reply ? 'reply' : 'mention';
  return [{
    provider: 'threads', accountId, kind, eventKey: `threads:${kind}:${postId}`,
    actorId: actor, actorName: actor, text: providerText(item.text), targetRef: postId,
    postRef, parentRef: id(parent?.id), shares: [], occurredAt,
    isSelf: id(item.owner_id) === accountId || actor === providerText(rootPost?.username, 60).toLowerCase(), isEcho: false,
  }];
}

export const threadsAdapter: NoahSnsAdapter = {
  provider: 'threads',
  label: 'Threads',
  capabilities: { triggers: ['reply', 'mention'], actions: ['reply'], replyMaxChars: 500, replyWeight: 'threads', dmMaxBytes: 0, replyAllowsLinks: true, pricing: 'free', pollEveryMs: null },
  ready(config) {
    if (!config.NOAH_THREADS_APP_ID || !config.NOAH_THREADS_APP_SECRET || !config.NOAH_THREADS_VERIFY_TOKEN) {
      return { ok: false, reason: 'setup-required' };
    }
    return config.NOAH_THREADS_REVIEWED === '1' ? { ok: true } : { ok: false, reason: 'review-pending' };
  },
  setupNote(config) {
    return config.NOAH_THREADS_REVIEWED === '1' ? null : 'Meta の審査と会社の確認の後、知らせを受け取れます。';
  },
  verifyChallenge: (url, config) => noahMetaChallenge(url, config.NOAH_THREADS_VERIFY_TOKEN),
  verifySignature: (body, headers, config) => verifyNoahMetaSignature(body, headers, config.NOAH_THREADS_APP_SECRET),
  parseWebhook: parseThreadsWebhook,
  canSend(action, event, now) {
    const age = now - event.occurredAt;
    return action === 'reply' && (event.kind === 'reply' || event.kind === 'mention') && age >= 0 && age < day
      ? { ok: true } : { ok: false, reason: 'window' };
  },
  async send({ action, account, event, text }, deps) {
    const access = providerToken(account.token);
    if (!access) return providerSendError(401, 'no-token');
    if (action !== 'reply' || event.accountId !== account.accountId || !id(event.targetRef) ||
        event.isSelf || event.actorId === account.username.toLowerCase() ||
        !text.trim() || threadsTextLength(text) > 500) return providerSendError(422, 'unsupported');
    const headers = new Headers(providerBearer(access));
    headers.set('Content-Type', 'application/x-www-form-urlencoded');
    const made = await providerJson(noahSnsOutbound('sns.reply', deps), `${graph}/me/threads`, {
      method: 'POST', headers,
      body: new URLSearchParams({ media_type: 'TEXT', text, reply_to_id: event.targetRef }),
    });
    const container = id(made.body?.id);
    if (!made.ok || !container) return providerSendError(made.ok ? 502 : made.status, 'threads-container');
    // Once publication is attempted, return one outcome. A missing response is not grounds to retry.
    const posted = await providerJson(noahSnsOutbound('sns.reply', deps), `${graph}/${account.accountId}/threads_publish`, {
      method: 'POST', headers, body: new URLSearchParams({ creation_id: container }),
    });
    const externalId = id(posted.body?.id);
    return posted.ok && externalId
      ? { ok: true, externalId } : providerSendError(posted.ok ? 502 : posted.status, 'threads-publish');
  },
  // 入れ物を作ってから公開する。口の形は codex/tasks/236-noah-sns-adapters-review.md の Threads の節に記録がある。
  // 要る権限の名前は、公式の文書で確かめた記録がまだ無いので、準備中のまま。確かめたら checkedOn に日付を入れる。画像の口も未確認なので、文だけ。
  post: {
    checkedOn: null, maxChars: 500, weight: 'threads', maxImages: 0, scope: 'threads_content_publish',
    async send({ account, text }, deps) {
      const access = providerToken(account.token);
      if (!access) return providerPostError(401, 'no-token');
      const headers = new Headers(providerBearer(access));
      headers.set('Content-Type', 'application/x-www-form-urlencoded');
      const made = await providerJson(noahSnsOutbound('sns.post', deps), `${graph}/${account.accountId}/threads`, {
        method: 'POST', headers, body: new URLSearchParams({ media_type: 'TEXT', text }), signal: AbortSignal.timeout(15_000),
      });
      const container = id(made.body?.id);
      // 公開の前に止まった物は、必ず「出ていない」。
      if (!made.ok || !container) return { ok: false, status: made.ok ? 502 : made.status, code: made.status === 429 ? 'rate-limited' : 'threads-container', delivered: 'no' };
      const posted = await providerJson(noahSnsOutbound('sns.post', deps), `${graph}/${account.accountId}/threads_publish`, {
        method: 'POST', headers, body: new URLSearchParams({ creation_id: container }), signal: AbortSignal.timeout(15_000),
      });
      const externalId = id(posted.body?.id);
      return posted.ok && externalId ? { ok: true, externalId } : providerPostError(posted.ok ? 502 : posted.status, 'threads-publish');
    },
  },
  connectUrl(state, config, redirectUri) {
    const url = new URL('https://threads.net/oauth/authorize');
    url.search = new URLSearchParams({
      client_id: config.NOAH_THREADS_APP_ID ?? '', redirect_uri: redirectUri,
      scope: scopes.join(','), response_type: 'code', state,
    }).toString();
    return url.href;
  },
  async finishConnect(code, config, { fetch }, redirectUri) {
    const form = new URLSearchParams({ client_id: config.NOAH_THREADS_APP_ID ?? '',
      client_secret: config.NOAH_THREADS_APP_SECRET ?? '', code, redirect_uri: redirectUri, grant_type: 'authorization_code' });
    const short = await providerJson(fetch, `${api}/oauth/access_token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form,
    });
    const shortToken = providerToken(short.body, 'access_token');
    if (!short.ok || !shortToken) throw Error('threads-connect');
    const exchange = new URL(`${api}/access_token`);
    exchange.search = new URLSearchParams({ grant_type: 'th_exchange_token',
      client_secret: config.NOAH_THREADS_APP_SECRET ?? '', access_token: shortToken }).toString();
    const long = await providerJson(fetch, exchange.href);
    const accessToken = providerToken(long.body, 'access_token');
    const lifetime = long.body?.expires_in;
    if (!long.ok || !accessToken || typeof lifetime !== 'number' || lifetime <= 0 || !Number.isSafeInteger(lifetime)) throw Error('threads-token');
    const me = await providerJson(fetch, `${graph}/me?fields=id,username`, { headers: providerBearer(accessToken) });
    const accountId = id(me.body?.id);
    const username = providerText(me.body?.username, 60);
    if (!me.ok || !accountId || !username) throw Error('threads-profile');
    return { accountId, username, token: { accessToken }, expiresAt: Date.now() + lifetime * 1000, scopes: [...scopes] };
  },
};
