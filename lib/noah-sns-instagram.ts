/**
 * インスタのつなぎ役（task 231 の手順 5）。公式の口（Instagram API with Instagram Login）だけを使う。
 * 本体は SNS を知らないので、インスタの決まり（署名・知らせの形・時間の窓・口の URL）は、全部このファイルに閉じ込める。
 *
 * 公式の頁で確かめた事（2026-12-11 に読んだ。頁の写しの日付は 2026-10）:
 * - 版は IG_GRAPH_VERSION。読めた頁の最新は v26.0（Graph API の版の表、Send Messages・Comment Moderation の例）。
 * - 同意: https://www.instagram.com/oauth/authorize（client_id・redirect_uri・response_type=code・scope・state）。
 *   短いトークン: POST https://api.instagram.com/oauth/access_token。長いトークン（60 日）: GET https://graph.instagram.com/access_token?grant_type=ig_exchange_token。
 * - コメントへの返事: POST /<コメントの ID>/replies（message）。文の上限は頁に無いので 300 字にした。
 * - DM: POST /<アカウントの ID>/messages。文は UTF-8 で 1000 バイトまで。相手の最後の DM から 24 時間。Private Reply はコメントから 7 日。
 * - 知らせの例の time は 10 桁（秒）。DM の timestamp の桁は頁に無いので、10 桁は秒、13 桁はミリ秒として読む。
 * 他の人の画像や動画の場所（payload.url）は、読まない・取りに行かない・保存しない。
 */
import type { NoahSnsAdapter, NoahSnsConfig, NoahSnsEvent, NoahSnsFetch, NoahSnsSendResult, NoahSnsShare } from './noah-sns-core.ts';
import { noahMetaChallenge, verifyNoahMetaSignature } from './noah-sns-meta.ts';

import { providerJson, providerToken } from './noah-sns-provider-http.ts';
import { noahSnsOutbound } from './noah-sns-trust.ts';

const IG_REFRESH_ADVANCE_MS = 7 * 86_400_000;
const IG_REFRESH_MAX_SECONDS = 60 * 86_400;

export const IG_GRAPH_VERSION = 'v26.0';
export const IG_GRAPH = `https://graph.instagram.com/${IG_GRAPH_VERSION}`;
export const IG_SCOPES = ['instagram_business_basic', 'instagram_business_manage_comments', 'instagram_business_manage_messages'] as const;
export const IG_REPLY_MAX_CHARS = 300;
export const IG_DM_MAX_BYTES = 1000;
const DAY = 86_400_000;

export type InstagramToken = { accessToken: string };
const tokenOf = (token: unknown) => (token && typeof token === 'object' && typeof (token as InstagramToken).accessToken === 'string' ? (token as InstagramToken).accessToken : '');

/** 10 桁は秒、13 桁はミリ秒。ISO の文字列（+0000 の形も）も読む。読めなければ 0。 */
export function igTimeMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value < 1e11 ? Math.round(value * 1000) : Math.round(value);
  if (typeof value === 'string') {
    if (/^\d{10}$/u.test(value)) return Number(value) * 1000;
    if (/^\d{13}$/u.test(value)) return Number(value);
    const parsed = Date.parse(value.replace(/([+-]\d{2})(\d{2})$/u, '$1:$2'));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}
const id = (value: unknown) => (typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,120}$/u.test(value) ? value : typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : '');
const text = (value: unknown, max = 20_000) => (typeof value === 'string' ? value.slice(0, max) : '');
const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null);

/** コメントの知らせ 1 件（value）を出来事にする。 */
function commentEvent(accountId: string, value: Record<string, unknown>, time: number): NoahSnsEvent | null {
  const commentId = id(value.id), from = record(value.from), media = record(value.media);
  const actorId = id(from?.id);
  if (!commentId || !actorId) return null;
  return {
    provider: 'instagram', accountId, kind: 'comment', eventKey: `instagram:comment:${commentId}`, actorId,
    actorName: text(from?.username, 60) || text(value.username, 60), text: text(value.text), targetRef: commentId,
    postRef: id(media?.id), parentRef: id(value.parent_id), shares: [], occurredAt: igTimeMs(value.timestamp) || time,
    isSelf: false, isEcho: false,
  };
}
const SHARE_TYPES = new Set(['ig_post', 'share', 'ig_reel', 'reel']);
/** DM 1 件（messaging の 1 つ）を出来事にする。 */
function messageEvent(accountId: string, item: Record<string, unknown>): NoahSnsEvent | null {
  const message = record(item.message), sender = record(item.sender), recipient = record(item.recipient);
  if (!message) return null; // 既読・反応などは扱わない
  const mid = id(message.mid), senderId = id(sender?.id);
  if (!mid || !senderId) return null;
  const isEcho = message.is_echo === true;
  const isSelf = item.is_self === true || message.is_self === true;
  const shares: NoahSnsShare[] = [];
  for (const raw of Array.isArray(message.attachments) ? message.attachments.slice(0, 10) : []) {
    const attachment = record(raw), payload = record(attachment?.payload);
    const type = typeof attachment?.type === 'string' ? attachment.type : '';
    if (!SHARE_TYPES.has(type) || !payload) continue;
    // payload.url（画像や動画の場所）は入れない。
    shares.push({ type, ref: id(payload.ig_post_media_id) || id(payload.reel_video_id) || id(payload.id), title: text(payload.title, 2000) });
  }
  return {
    provider: 'instagram', accountId, kind: 'dm', eventKey: `instagram:dm:${mid}`,
    actorId: isEcho ? id(recipient?.id) || senderId : senderId, actorName: '', text: text(message.text), targetRef: isEcho ? id(recipient?.id) : senderId,
    postRef: '', parentRef: '', shares, occurredAt: igTimeMs(item.timestamp), isSelf, isEcho,
  };
}
/** 知らせの本文を出来事にする。例外を投げない。形が違う物は捨てる。 */
export function parseInstagramWebhook(body: unknown): NoahSnsEvent[] {
  const out: NoahSnsEvent[] = [];
  try {
    const root = record(body);
    if (!root || root.object !== 'instagram' || !Array.isArray(root.entry)) return [];
    for (const rawEntry of root.entry.slice(0, 100)) {
      const entry = record(rawEntry);
      const accountId = id(entry?.id);
      if (!entry || !accountId) continue;
      const time = igTimeMs(entry.time);
      const changes = Array.isArray(entry.changes) ? entry.changes : entry.field !== undefined ? [{ field: entry.field, value: entry.value }] : [];
      for (const rawChange of changes.slice(0, 100)) {
        const change = record(rawChange), value = record(change?.value);
        if (change?.field === 'comments' && value) { const event = commentEvent(accountId, value, time); if (event) out.push(event); }
      }
      if (Array.isArray(entry.messaging)) for (const item of entry.messaging.slice(0, 100)) {
        const value = record(item);
        const event = value ? messageEvent(accountId, value) : null;
        if (event) out.push(event);
      }
    }
  } catch { return out; }
  return out;
}

async function call(fetcher: NoahSnsFetch, url: string, init: RequestInit): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const response = await fetcher(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
  let body: Record<string, unknown> | null = null;
  try { body = record(await response.json()); } catch { body = null; }
  return { status: response.status, body };
}
const errorCode = (status: number, body: Record<string, unknown> | null) => {
  const code = record(body?.error)?.code;
  return typeof code === 'number' || typeof code === 'string' ? `ig-${String(code).slice(0, 20)}` : `http-${status}`;
};
const bearer = (token: string) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });

export function instagramReady(config: NoahSnsConfig) {
  return config.NOAH_IG_APP_ID && config.NOAH_IG_APP_SECRET && config.NOAH_IG_VERIFY_TOKEN ? { ok: true as const } : { ok: false as const, reason: 'setup-required' as const };
}

export const instagramAdapter: NoahSnsAdapter = {
  provider: 'instagram',
  label: 'Instagram',
  capabilities: { triggers: ['comment', 'dm'], actions: ['reply', 'dm'], replyMaxChars: IG_REPLY_MAX_CHARS, dmMaxBytes: IG_DM_MAX_BYTES, replyAllowsLinks: false, pricing: 'free', pollEveryMs: 5 * 60_000 },
  ready: instagramReady,
  setupNote(config) {
    if (!instagramReady(config).ok) return 'Meta のアプリの鍵を、運営が入れるのを待っています。';
    return config.NOAH_IG_REVIEWED === '1' ? null : '審査の前。自分のアカウントでだけ試せます。';
  },
  refreshInAdvanceMs: IG_REFRESH_ADVANCE_MS,
  async refreshToken(value, _config, fetch, now) {
    const access = providerToken(value);
    if (!access) return null;
    const url = new URL('https://graph.instagram.com/refresh_access_token');
    url.searchParams.set('grant_type', 'ig_refresh_token');
    url.searchParams.set('access_token', access);
    const result = await providerJson(fetch, url.href, { method: 'GET', signal: AbortSignal.timeout(8_000) });
    const nextAccess = providerToken(result.body, 'access_token');
    const lifetime = result.body?.expires_in;
    if (result.status !== 200 || !nextAccess || typeof lifetime !== 'number' || !Number.isSafeInteger(lifetime) ||
        lifetime <= IG_REFRESH_ADVANCE_MS / 1000 || lifetime > IG_REFRESH_MAX_SECONDS) return null;
    return { token: { accessToken: nextAccess }, expiresAt: now + lifetime * 1_000 };
  },
  verifyChallenge: (url, config) => noahMetaChallenge(url, config.NOAH_IG_VERIFY_TOKEN),
  verifySignature: (rawBody, headers, config) => verifyNoahMetaSignature(rawBody, headers, config.NOAH_IG_APP_SECRET),
  parseWebhook: parseInstagramWebhook,
  canSend(action, event, now) {
    const age = now - event.occurredAt;
    if (action === 'reply') return event.kind === 'comment' ? { ok: true } : { ok: false, reason: 'reply-needs-comment' };
    if (event.kind === 'comment') return age <= 7 * DAY ? { ok: true } : { ok: false, reason: 'private-reply-window' };
    if (event.kind === 'dm') return age <= DAY ? { ok: true } : { ok: false, reason: 'messaging-window' };
    return { ok: false, reason: 'unsupported' };
  },
  async send(input, deps): Promise<NoahSnsSendResult> {
    const token = tokenOf(input.account.token);
    if (!token) return { ok: false, status: 401, code: 'no-token' };
    const target = id(input.event.targetRef), accountId = id(input.account.accountId);
    if (!target || !accountId) return { ok: false, status: 400, code: 'target' };
    let result: { status: number; body: Record<string, unknown> | null };
    if (input.action === 'reply') {
      if (input.event.kind !== 'comment') return { ok: false, status: 400, code: 'reply-needs-comment' };
      result = await call(noahSnsOutbound('sns.reply', deps), `${IG_GRAPH}/${encodeURIComponent(target)}/replies`, { method: 'POST', headers: bearer(token), body: JSON.stringify({ message: input.text }) });
      const externalId = id(result.body?.id);
      return result.status >= 200 && result.status < 300 && externalId ? { ok: true, externalId } : { ok: false, status: result.status, code: errorCode(result.status, result.body) };
    }
    const recipient = input.event.kind === 'comment' ? { comment_id: target } : { id: target };
    result = await call(noahSnsOutbound('sns.dm', deps), `${IG_GRAPH}/${encodeURIComponent(accountId)}/messages`, { method: 'POST', headers: bearer(token), body: JSON.stringify({ recipient, message: { text: input.text } }) });
    const externalId = id(result.body?.message_id);
    return result.status >= 200 && result.status < 300 && externalId ? { ok: true, externalId } : { ok: false, status: result.status, code: errorCode(result.status, result.body) };
  },
  /** 審査の前は知らせが届かないので、新しい順に投稿 5 件のコメントを読みに行く。 */
  async poll(account, deps, since) {
    const token = tokenOf(account.token), accountId = id(account.accountId);
    if (!token || !accountId) return [];
    const media = await call(deps.fetch, `${IG_GRAPH}/${encodeURIComponent(accountId)}/media?fields=id,timestamp&limit=5`, { method: 'GET', headers: { Authorization: `Bearer ${token}` } });
    if (media.status < 200 || media.status >= 300) throw new Error(errorCode(media.status, media.body));
    const events: NoahSnsEvent[] = [];
    for (const rawMedia of (Array.isArray(media.body?.data) ? media.body.data : []).slice(0, 5)) {
      const mediaId = id(record(rawMedia)?.id);
      if (!mediaId) continue;
      const comments = await call(deps.fetch, `${IG_GRAPH}/${encodeURIComponent(mediaId)}/comments?fields=id,text,timestamp,from,username,parent_id&limit=50`, { method: 'GET', headers: { Authorization: `Bearer ${token}` } });
      if (comments.status < 200 || comments.status >= 300) continue;
      for (const raw of (Array.isArray(comments.body?.data) ? comments.body.data : []).slice(0, 50)) {
        const value = record(raw);
        if (!value) continue;
        const from = record(value.from) ?? (value.username ? { id: '', username: value.username } : null);
        const event = commentEvent(accountId, { ...value, from, media: { id: mediaId } }, 0);
        if (event && event.occurredAt >= since - 60_000) events.push(event);
      }
    }
    return events;
  },
  connectUrl(state, config, redirectUri) {
    const url = new URL('https://www.instagram.com/oauth/authorize');
    url.searchParams.set('client_id', config.NOAH_IG_APP_ID ?? '');
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', IG_SCOPES.join(','));
    url.searchParams.set('state', state);
    return url.href;
  },
  async finishConnect(code, config, deps, redirectUri) {
    if (!config.NOAH_IG_APP_ID || !config.NOAH_IG_APP_SECRET) throw new Error('setup-required');
    const form = new URLSearchParams({ client_id: config.NOAH_IG_APP_ID, client_secret: config.NOAH_IG_APP_SECRET, grant_type: 'authorization_code', redirect_uri: redirectUri, code });
    const short = await call(deps.fetch, 'https://api.instagram.com/oauth/access_token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() });
    const first = record(Array.isArray(short.body?.data) ? short.body.data[0] : short.body);
    const shortToken = typeof first?.access_token === 'string' ? first.access_token : '';
    if (short.status !== 200 || !shortToken) throw new Error(errorCode(short.status, short.body));
    const permissions = typeof first?.permissions === 'string' ? first.permissions.split(',') : Array.isArray(first?.permissions) ? first.permissions.filter((p): p is string => typeof p === 'string') : [];
    const longUrl = new URL('https://graph.instagram.com/access_token');
    longUrl.searchParams.set('grant_type', 'ig_exchange_token');
    longUrl.searchParams.set('client_secret', config.NOAH_IG_APP_SECRET);
    longUrl.searchParams.set('access_token', shortToken);
    const long = await call(deps.fetch, longUrl.href, { method: 'GET' });
    const accessToken = typeof long.body?.access_token === 'string' ? long.body.access_token : '';
    if (long.status !== 200 || !accessToken) throw new Error(errorCode(long.status, long.body));
    const expiresIn = typeof long.body?.expires_in === 'number' ? long.body.expires_in : null;
    const me = await call(deps.fetch, `${IG_GRAPH}/me?fields=user_id,username`, { method: 'GET', headers: { Authorization: `Bearer ${accessToken}` } });
    const accountId = id(me.body?.user_id) || id(first?.user_id);
    if (me.status !== 200 || !accountId) throw new Error(errorCode(me.status, me.body));
    return { accountId, username: text(me.body?.username, 60), token: { accessToken } satisfies InstagramToken, expiresAt: expiresIn ? Date.now() + expiresIn * 1000 : null, scopes: permissions.map((p) => p.trim()).filter(Boolean).slice(0, 20) };
  },
  /** つないだ後、アカウントの知らせ（コメント・DM）を有効にする。失敗しても接続は残す（返り値が error_code）。 */
  async afterConnect(account, _config, deps) {
    const token = tokenOf(account.token);
    if (!token) return 'no-token';
    try {
      const result = await call(deps.fetch, `${IG_GRAPH}/me/subscribed_apps?subscribed_fields=comments,messages`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      return result.status >= 200 && result.status < 300 && result.body?.success !== false ? null : `subscribe-${errorCode(result.status, result.body)}`.slice(0, 60);
    } catch { return 'subscribe-network'; }
  },
};
