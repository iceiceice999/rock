import type { NoahSnsAdapter, NoahSnsConfig, NoahSnsEvent, NoahSnsFetch } from './noah-sns-core.ts';
import { noahSnsOutbound } from './noah-sns-trust.ts';
import { providerBearer, providerJson, providerRecord, providerSendError, providerText, providerToken } from './noah-sns-provider-http.ts';

const api = 'https://youtube.googleapis.com/youtube/v3';
const tokenEndpoint = 'https://oauth2.googleapis.com/token';
export const YOUTUBE_COMMENT_SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl';
export const YOUTUBE_COMMENT_BUDGET = { readUnits: 2000, sendUnits: 8000, readCost: 1, sendCost: 50, sendsPerAccount: 10 };
const id = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,120}$/u.test(v) ? v : '';
const day = 24 * 60 * 60_000;

export type YouTubeQuota = (input: { ownerId: string; accountId: string; operation: 'read' | 'send' | 'release' }) => Promise<boolean>;

export function parseYouTubeComments(data: unknown, channelId: string, since: number): NoahSnsEvent[] {
  const items = providerRecord(data)?.items;
  if (!Array.isArray(items)) return [];
  const events: NoahSnsEvent[] = [];
  for (const item of items) {
    const thread = providerRecord(providerRecord(item)?.snippet);
    const comment = providerRecord(thread?.topLevelComment);
    const snippet = providerRecord(comment?.snippet);
    const actorId = id(providerRecord(snippet?.authorChannelId)?.value);
    const commentId = id(comment?.id);
    const video = id(thread?.videoId);
    const occurredAt = Date.parse(providerText(snippet?.publishedAt, 50));
    // Community posts use a different, restricted API. Accept only owned video threads.
    if (!video || !commentId || !actorId || actorId === channelId || id(thread?.channelId) !== channelId ||
        !Number.isFinite(occurredAt) || occurredAt <= since) continue;
    events.push({
      provider: 'youtube', accountId: channelId, kind: 'comment', eventKey: `youtube:comment:${commentId}`,
      actorId, actorName: providerText(snippet?.authorDisplayName, 100), text: providerText(snippet?.textOriginal ?? snippet?.textDisplay),
      targetRef: commentId, postRef: video, parentRef: '', shares: [], occurredAt, isSelf: false, isEcho: false,
    });
  }
  return events;
}

const clientId = (config: NoahSnsConfig) => config.NOAH_YOUTUBE_CLIENT_ID ?? config.NOAH_GOOGLE_CLIENT_ID ?? '';
const clientSecret = (config: NoahSnsConfig) => config.NOAH_YOUTUBE_CLIENT_SECRET ?? config.NOAH_GOOGLE_CLIENT_SECRET ?? '';

function secondsFrom(body: Record<string, unknown> | null): number | null {
  const seconds = body?.expires_in;
  return typeof seconds === 'number' && Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 86_400 ? seconds : null;
}

export async function refreshYouTubeGrant(value: unknown, config: NoahSnsConfig, fetch: NoahSnsFetch, now: number) {
  const refreshToken = providerToken(value, 'refreshToken');
  if (!refreshToken || !clientId(config) || !clientSecret(config)) return null;
  const response = await providerJson(fetch, tokenEndpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ refresh_token: refreshToken, client_id: clientId(config), client_secret: clientSecret(config), grant_type: 'refresh_token' }),
  });
  const accessToken = providerToken(response.body, 'access_token');
  const expires = secondsFrom(response.body);
  if (!response.ok || !accessToken || expires === null) return null;
  const renewedScope = response.body?.scope;
  if (typeof renewedScope === 'string' && !renewedScope.split(/\s+/u).includes(YOUTUBE_COMMENT_SCOPE)) return null;
  return { token: { accessToken, refreshToken: providerToken(response.body, 'refresh_token') || refreshToken }, expiresAt: now + expires * 1000 };
}

function isProviderQuotaError(status: number, body: Record<string, unknown> | null): boolean {
  const failures = providerRecord(body?.error)?.errors;
  return status === 429 || (Array.isArray(failures) && failures.some(failure => {
    const reason = providerRecord(failure)?.reason;
    return reason === 'quotaExceeded' || reason === 'dailyLimitExceeded' || reason === 'rateLimitExceeded';
  }));
}

export function createYouTubeAdapter(quota?: YouTubeQuota): NoahSnsAdapter {
  return {
    provider: 'youtube',
    label: 'YouTube',
    capabilities: { triggers: ['comment'], actions: ['reply'], replyMaxChars: 10000, dmMaxBytes: 0, replyAllowsLinks: true, pricing: 'free', pollEveryMs: 15 * 60_000 },
    ready(config) {
      if (!clientId(config) || !clientSecret(config) || !quota) return { ok: false, reason: 'setup-required' };
      return config.NOAH_YOUTUBE_REVIEWED === '1' ? { ok: true } : { ok: false, reason: 'review-pending' };
    },
    setupNote: config => config.NOAH_YOUTUBE_REVIEWED === '1' ? null : 'Google の同意画面を確認した後に使えます。返信は 1 日 10 件までです。',
    verifySignature: async () => false,
    parseWebhook: () => [],
    refreshToken: refreshYouTubeGrant,
    canSend(action, event, now) {
      const age = now - event.occurredAt;
      return action === 'reply' && event.kind === 'comment' && !event.isSelf && age >= 0 && age < day
        ? { ok: true } : { ok: false, reason: 'window' };
    },
    async send({ action, account, event, text }, deps) {
      const token = providerToken(account.token);
      if (!token) return providerSendError(401, 'no-token');
      const length = Array.from(text.trim()).length;
      if (action !== 'reply' || event.accountId !== account.accountId || !id(event.targetRef) ||
          event.kind !== 'comment' || event.actorId === account.accountId || !id(event.postRef) ||
          length === 0 || length > 10000) return providerSendError(422, 'unsupported');
      if (!quota || !await quota({ ownerId: account.ownerId, accountId: account.accountId, operation: 'send' })) {
        return providerSendError(429, 'quota');
      }
      const response = await providerJson(noahSnsOutbound('sns.reply', deps), `${api}/comments?part=snippet`, {
        method: 'POST', headers: providerBearer(token),
        body: JSON.stringify({ snippet: { textOriginal: text, parentId: event.targetRef } }),
      });
      // 本人の任せ方が通信の前に止めた時は、取った枠を返す。
      if (deps.held?.()) await quota({ ownerId: account.ownerId, accountId: account.accountId, operation: 'release' });
      if (!response.ok && isProviderQuotaError(response.status, response.body)) return providerSendError(429, 'quota');
      const externalId = id(response.body?.id);
      return response.ok && externalId
        ? { ok: true, externalId } : providerSendError(response.ok ? 502 : response.status, 'youtube-reply');
    },
    async poll(account, { fetch }, since) {
      const token = providerToken(account.token);
      if (!token || !id(account.accountId) || !quota) return [];
      const url = new URL(`${api}/commentThreads`);
      url.search = new URLSearchParams({ part: 'snippet', allThreadsRelatedToChannelId: account.accountId,
        order: 'time', textFormat: 'plainText', maxResults: '100' }).toString();
      const events = new Map<string, NoahSnsEvent>();
      const seenPages = new Set<string>();
      for (let page = 0; page < 3; page += 1) {
        if (!await quota({ ownerId: account.ownerId, accountId: account.accountId, operation: 'read' })) break;
        const response = await providerJson(fetch, url.href, { headers: providerBearer(token) });
        if (!response.ok) {
          if (isProviderQuotaError(response.status, response.body)) break;
          throw Error('youtube-poll');
        }
        for (const event of parseYouTubeComments(response.body, account.accountId, since)) events.set(event.eventKey, event);
        const next = providerText(response.body?.nextPageToken, 512);
        if (!next || seenPages.has(next)) break;
        seenPages.add(next);
        url.searchParams.set('pageToken', next);
      }
      return [...events.values()];
    },
    connectUrl(state, config, redirectUri) {
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({ client_id: clientId(config), redirect_uri: redirectUri,
        response_type: 'code', scope: YOUTUBE_COMMENT_SCOPE, state, access_type: 'offline', prompt: 'consent' }).toString();
      return url.href;
    },
    async finishConnect(code, config, { fetch }, redirectUri) {
      const response = await providerJson(fetch, tokenEndpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code, client_id: clientId(config), client_secret: clientSecret(config), redirect_uri: redirectUri, grant_type: 'authorization_code' }),
      });
      const accessToken = providerToken(response.body, 'access_token');
      const refreshToken = providerToken(response.body, 'refresh_token');
      const scopes = providerText(response.body?.scope, 1000).split(/\s+/u);
      const expires = secondsFrom(response.body);
      if (!response.ok || !accessToken || !refreshToken || expires === null || !scopes.includes(YOUTUBE_COMMENT_SCOPE)) throw Error('youtube-token');
      const me = await providerJson(fetch, `${api}/channels?part=id%2Csnippet&mine=true`, { headers: providerBearer(accessToken) });
      const entries = me.body?.items;
      const account = Array.isArray(entries) && entries.length === 1 ? providerRecord(entries[0]) : null;
      const accountId = id(account?.id);
      const snippet = providerRecord(account?.snippet);
      if (!me.ok || !accountId) throw Error('youtube-channel');
      return { accountId, username: providerText(snippet?.title, 60), token: { accessToken, refreshToken },
        expiresAt: Date.now() + expires * 1000, scopes: [YOUTUBE_COMMENT_SCOPE] };
    },
  };
}
