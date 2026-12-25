/**
 * Slack adapter for task 235.
 *
 * Slack's raw request signature is checked before JSON is parsed.  The adapter
 * never reads a Slack message URL and uses the bot's official name in replies;
 * a user's display name is not treated as an authenticated identity.
 */
import type {
  NoahSnsAccountWithToken, NoahSnsAdapter, NoahSnsConfig, NoahSnsEvent, NoahSnsFetch, NoahSnsSendResult,
} from './noah-sns-core.ts';
import { noahSnsOutbound } from './noah-sns-trust.ts';

export const SLACK_MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
export const SLACK_REPLY_MAX_CHARS = 40_000;
export const SLACK_DM_MAX_BYTES = 40_000;
const enc = new TextEncoder();

type RecordValue = Record<string, unknown>;
export type SlackToken = { accessToken: string; teamId?: string; botUserId?: string; installerUserId?: string; /** old sealed rows; treated as installerUserId */ userId?: string };

const record = (value: unknown): RecordValue | null => value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : null;
const text = (value: unknown, max = 20_000) => typeof value === 'string' ? value.slice(0, max) : '';
const slackId = (value: unknown, max = 120) => typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,120}$/u.test(value) ? value.slice(0, max) : '';
const timestampMs = (value: unknown) => typeof value === 'string' && /^\d{1,20}(?:\.\d+)?$/u.test(value) ? Number(value) * 1000 : 0;
const tokenOf = (value: unknown): SlackToken | null => {
  const token = record(value);
  const accessToken = typeof token?.accessToken === 'string' ? token.accessToken : typeof token?.access_token === 'string' ? token.access_token : '';
  return accessToken ? {
    accessToken,
    teamId: text(token?.teamId, 40) || undefined,
    botUserId: text(token?.botUserId, 80) || undefined,
    installerUserId: text(token?.installerUserId, 80) || undefined,
    userId: text(token?.userId, 80) || undefined,
  } : null;
};
const scopeList = (value: unknown) => {
  const values = (Array.isArray(value) ? value : [value]).flatMap((item) => typeof item === 'string' ? item.split(/[\s,]+/u) : []);
  return values.filter((scope): scope is string => typeof scope === 'string' && /^[a-z][a-z0-9:_.-]{0,120}$/iu.test(scope)).slice(0, 30);
};
function constantTimeHex(a: string, b: string) {
  if (!/^[a-f0-9]+$/iu.test(a) || !/^[a-f0-9]+$/iu.test(b) || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacHex(secret: string, value: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, enc.encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function jsonCall(fetcher: NoahSnsFetch, url: string, init: RequestInit) {
  const response = await fetcher(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
  let body: RecordValue | null = null;
  try { body = record(await response.json()); } catch { /* opaque failure */ }
  return { response, body };
}

export function slackReady(config: NoahSnsConfig) {
  return config.NOAH_SLACK_CLIENT_ID && config.NOAH_SLACK_CLIENT_SECRET && config.NOAH_SLACK_SIGNING_SECRET
    ? { ok: true as const }
    : { ok: false as const, reason: 'setup-required' as const };
}

function slackEvent(root: RecordValue, account?: NoahSnsAccountWithToken): NoahSnsEvent | null {
  if (root.type !== 'event_callback') return null;
  const event = record(root.event), eventId = slackId(root.event_id, 240), teamId = slackId(root.team_id ?? event?.team_id, 80);
  if (!event || !eventId || !teamId) return null;
  const eventType = text(event.type, 40);
  if (event.bot_id || event.subtype || !event.user || !['message', 'app_mention'].includes(eventType)) return null;
  const authorizations = Array.isArray(root.authorizations) ? root.authorizations : [];
  const authorization = record(authorizations[0]);
  const botUserId = slackId(authorization?.user_id, 80);
  if (!botUserId) return null;
  const token = tokenOf(account?.token), tokenTeamId = slackId(token?.teamId, 80), tokenBotUserId = slackId(token?.botUserId, 80), installerUserId = slackId(token?.installerUserId ?? token?.userId, 80);
  const actorId = slackId(event.user, 80);
  // Events identify the bot in authorizations[].user_id, while OAuth names the
  // installing human in authed_user.id.  Reject either identity as self.
  if (!actorId || actorId === botUserId || (installerUserId && actorId === installerUserId)) return null;
  const channel = slackId(event.channel, 80), ts = text(event.ts, 80), threadTs = text(event.thread_ts, 80) || ts;
  if (!channel || !/^\d{1,20}\.\d{1,10}$/u.test(ts) || !/^\d{1,20}\.\d{1,10}$/u.test(threadTs)) return null;
  // One post that names the bot is delivered twice (app_mention and message), under two event_ids and in either order.
  // Both deliveries must become the same event, so the kind comes from the post and not from the delivery.
  const direct = event.channel_type === 'im' || channel.startsWith('D');
  const mentioned = eventType === 'app_mention' || (typeof event.text === 'string' && (event.text.includes(`<@${botUserId}>`) || event.text.includes(`<@${botUserId}|`)));
  const kind = direct ? 'dm' : mentioned ? 'mention' : 'message';
  const accountId = `${teamId}:${botUserId}`;
  if (account && (account.accountId !== accountId || tokenTeamId !== teamId || tokenBotUserId !== botUserId)) return null;
  return {
    provider: 'slack', accountId, kind,
    eventKey: `slack:post:${accountId}:${channel}:${ts}`, actorId,
    actorName: text(event.username, 120) || text(record(event.user_profile)?.display_name, 120),
    text: text(event.text), targetRef: `${channel}:${threadTs}`, postRef: channel,
    parentRef: text(event.thread_ts, 80), shares: [], occurredAt: timestampMs(ts) || Date.now(), isSelf: false, isEcho: false,
  };
}

export function parseSlackWebhook(body: unknown, account?: NoahSnsAccountWithToken): NoahSnsEvent[] {
  try {
    const root = record(body);
    const event = root ? slackEvent(root, account) : null;
    return event ? [event] : [];
  } catch { return []; }
}

export function slackWebhookAccountId(rawBody: Uint8Array): string | null {
  try {
    const root = record(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(rawBody)));
    if (!root || root.type !== 'event_callback') return null;
    const teamId = slackId(root.team_id, 80), authorization = record(Array.isArray(root.authorizations) ? root.authorizations[0] : null);
    const botUserId = slackId(authorization?.user_id, 80);
    return teamId && botUserId ? `${teamId}:${botUserId}` : null;
  } catch { return null; }
}

export function slackChallenge(body: unknown): string | null {
  const root = record(body), challenge = text(root?.challenge, 200);
  return root?.type === 'url_verification' && /^[A-Za-z0-9_-]{1,200}$/u.test(challenge) ? challenge : null;
}

const responseError = (status: number, body: RecordValue | null) => {
  const error = text(body?.error, 40);
  return error ? `slack-${error}` : `http-${status}`;
};

export const slackAdapter: NoahSnsAdapter = {
  provider: 'slack', label: 'Slack',
  capabilities: { triggers: ['dm', 'mention', 'message'], actions: ['dm'], replyMaxChars: SLACK_REPLY_MAX_CHARS, dmMaxBytes: SLACK_DM_MAX_BYTES, replyAllowsLinks: true, pricing: 'free', pollEveryMs: null },
  ready: slackReady,
  setupNote(config) {
    return slackReady(config).ok ? '管理者の許可が必要なワークスペースがあります。返信は Slack アプリの名前で行います。' : 'Slack アプリの鍵と署名用の秘密を待っています。管理者の許可が必要な事があります。';
  },
  webhookAccountId: slackWebhookAccountId,
  challengeBody: slackChallenge,
  async verifySignature(rawBody, headers, config) {
    const secret = config.NOAH_SLACK_SIGNING_SECRET, timestamp = headers.get('x-slack-request-timestamp') ?? '', supplied = headers.get('x-slack-signature') ?? '';
    const seconds = Number(timestamp);
    if (!secret || !/^\d{1,20}$/u.test(timestamp) || !Number.isSafeInteger(seconds) || Math.abs(Date.now() - seconds * 1000) > SLACK_MAX_CLOCK_SKEW_MS) return false;
    const match = /^v0=([a-f0-9]{64})$/iu.exec(supplied.trim());
    if (!match) return false;
    const body = new TextDecoder().decode(rawBody);
    return constantTimeHex(await hmacHex(secret, `v0:${timestamp}:${body}`), match[1].toLowerCase());
  },
  parseWebhook: parseSlackWebhook,
  canSend(action, event) {
    if (action !== 'dm' || !['dm', 'mention', 'message'].includes(event.kind)) return { ok: false, reason: 'unsupported' };
    return /^\w[^:]{0,79}:\d{1,20}\.\d{1,10}$/u.test(event.targetRef) ? { ok: true } : { ok: false, reason: 'target' };
  },
  async send(input, deps): Promise<NoahSnsSendResult> {
    if (input.action !== 'dm') return { ok: false, status: 400, code: 'unsupported' };
    const token = tokenOf(input.account.token);
    if (!token) return { ok: false, status: 401, code: 'no-token' };
    const split = input.event.targetRef.indexOf(':'), channel = split > 0 ? input.event.targetRef.slice(0, split) : '', threadTs = split > 0 ? input.event.targetRef.slice(split + 1) : '';
    if (!channel || !/^\d{1,20}\.\d{1,10}$/u.test(threadTs)) return { ok: false, status: 400, code: 'target' };
    const { response, body } = await jsonCall(noahSnsOutbound('sns.dm', deps), 'https://slack.com/api/chat.postMessage', {
      method: 'POST', headers: { Authorization: `Bearer ${token.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel, text: input.text, thread_ts: threadTs, reply_broadcast: false }),
    });
    const message = record(body?.message), externalId = text(body?.ts, 120) || text(message?.ts, 120);
    return response.ok && body?.ok !== false && externalId ? { ok: true, externalId } : { ok: false, status: response.status, code: responseError(response.status, body) };
  },
  connectUrl(state, config, redirectUri) {
    const url = new URL('https://slack.com/oauth/v2/authorize');
    url.searchParams.set('client_id', config.NOAH_SLACK_CLIENT_ID ?? '');
    url.searchParams.set('scope', 'chat:write,app_mentions:read,im:history,channels:history,groups:history');
    url.searchParams.set('redirect_uri', redirectUri); url.searchParams.set('state', state);
    return url.href;
  },
  async finishConnect(code, config, deps, redirectUri) {
    if (!config.NOAH_SLACK_CLIENT_ID || !config.NOAH_SLACK_CLIENT_SECRET) throw new Error('setup-required');
    const form = new URLSearchParams({ client_id: config.NOAH_SLACK_CLIENT_ID, client_secret: config.NOAH_SLACK_CLIENT_SECRET, code, redirect_uri: redirectUri });
    const { response, body } = await jsonCall(deps.fetch, 'https://slack.com/api/oauth.v2.access', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() });
    const team = record(body?.team), authed = record(body?.authed_user), accessToken = text(body?.access_token, 500), teamId = slackId(team?.id, 80), botUserId = slackId(body?.bot_user_id, 80), installerUserId = slackId(authed?.id, 80);
    if (!response.ok || body?.ok === false || !accessToken || !teamId || !botUserId || !installerUserId) throw new Error(responseError(response.status, body));
    return { accountId: `${teamId}:${botUserId}`, username: text(team?.name, 120) || `Slack ${botUserId}`, token: { accessToken, teamId, botUserId, installerUserId } satisfies SlackToken, expiresAt: null, scopes: scopeList(body?.scope) };
  },
};
