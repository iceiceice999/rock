/** Mail forwarding/SMTP boundary for task 235.
 *
 * This file deliberately contains no mailbox reader.  Cloudflare Email
 * Routing supplies the raw message and envelope; `handleNoahInboundMail`
 * authenticates the first Cloudflare Authentication-Results line, emits a
 * short-lived event, and leaves duplicate handling to the SNS event store.
 */
import { sha256Hex } from './noah-connect-requirements.ts';
import type { NoahSnsAdapter, NoahSnsConfig, NoahSnsConnectContext, NoahSnsEvent, NoahSnsFetch, NoahSnsSendResult } from './noah-sns-core.ts';
import { noahSnsOutbound } from './noah-sns-trust.ts';

export const NOAH_MAIL_MAX_BYTES = 1_000_000;
export const MAIL_REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;
export const MAIL_REPLY_MAX_CHARS = 10_000;
export const MAIL_DM_MAX_BYTES = 10_000;
export const MAIL_GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const enc = new TextEncoder();
type RecordValue = Record<string, unknown>;

export type MailToken = { inboundToken: string; accessToken?: string; refreshToken?: string; emailAddress?: string; accessTokenExpiresAt?: number };
export type NoahMailRecipient = { accountId: string; ownerId?: string; emailAddress?: string };
export type NoahMailInboundDeps = {
  lookupRecipient?: (token: string) => Promise<NoahMailRecipient | null> | NoahMailRecipient | null;
  findAccount?: (token: string) => Promise<NoahMailRecipient | null> | NoahMailRecipient | null;
  domain?: string;
  now?: () => number;
  seen?: (eventKey: string) => Promise<boolean> | boolean;
  /** Cloudflare Workers may supply HTMLRewriter; tests and Node use the safe local reader. */
  htmlToText?: NoahMailHtmlToText;
};
export type NoahMailHtmlToText = (html: string) => string;
export type NoahMailInboundResult =
  | { status: 'ignored'; reason: 'too-large' | 'unknown-recipient' | 'invalid-message' | 'duplicate' }
  | { status: 'event'; event: NoahSnsEvent; account: NoahMailRecipient; autoReply: boolean; reason?: string };

const record = (value: unknown): RecordValue | null => value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : null;
const text = (value: unknown, max = 20_000) => typeof value === 'string' ? value.slice(0, max) : '';
const token = (value: unknown) => typeof value === 'string' && /^[A-Za-z0-9]{32}$/u.test(value) ? value : '';
const address = (value: unknown) => {
  const source = text(value, 320).trim(), match = /<\s*([^<>\s]+@[^<>\s]+)\s*>/u.exec(source);
  return (match?.[1] ?? source).toLowerCase().slice(0, 320);
};
const mailAddressPattern = /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/iu;
/** Read one RFC5322 From address without accepting a second address or a display-only value. */
const strictMailAddress = (value: unknown) => {
  const source = text(value, 320).trim();
  if (!source || /[\r\n,;]/u.test(source)) return '';
  const angle = /^(?:[^<>]*)<\s*([^<>\s]+)\s*>$/u.exec(source);
  if ((source.includes('<') || source.includes('>')) && !angle) return '';
  const candidate = (angle?.[1] ?? source).trim();
  return mailAddressPattern.test(candidate) ? candidate.toLowerCase() : '';
};
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** Parse unfolded headers, preserving each value and their original order. */
export function parseNoahMailHeaders(raw: string): Map<string, string[]> {
  const result = new Map<string, string[]>();
  let current = '';
  for (const line of raw.split(/\r?\n/u)) {
    if (/^[ \t]/u.test(line) && current) {
      const values = result.get(current) ?? [];
      values[values.length - 1] = `${values.at(-1) ?? ''} ${line.trim()}`;
      result.set(current, values);
      continue;
    }
    const match = /^([^:\s]+):[ \t]*(.*)$/u.exec(line);
    if (!match) { if (!line.trim()) break; current = ''; continue; }
    current = match[1].toLowerCase();
    const values = result.get(current) ?? [];
    values.push(match[2]); result.set(current, values);
  }
  return result;
}

function first(headers: Map<string, string[]>, name: string) { return headers.get(name.toLowerCase())?.[0] ?? ''; }
function firstRawHeader(raw: string, name: string) {
  // Authentication-Results is a field in the RFC 5322 header section. Do not
  // search the body or accept a later field added by the sender.
  const headerSection = raw.split(/\r?\n\r?\n/u, 1)[0] ?? '';
  const wanted = new RegExp(`^${escapeRegExp(name)}:[\\t ]*(.*)$`, 'iu');
  let value: string | null = null;
  for (const line of headerSection.split(/\r?\n/u)) {
    if (value !== null && /^[\t ]/u.test(line)) { value += ` ${line.trim()}`; continue; }
    if (value !== null) break;
    const match = wanted.exec(line);
    if (match) value = match[1];
  }
  return value ?? '';
}

function cloudflareDmarcPass(raw: string) {
  // Only the first raw Authentication-Results field is authoritative. A later
  // field can be supplied by the sender and must not upgrade an untrusted mail.
  const firstRaw = firstRawHeader(raw, 'Authentication-Results');
  // Fail closed on RFC 8601 comments. Otherwise a comment such as
  // `dmarc=(comment; dmarc=pass)` could be mistaken for a result clause.
  if (!firstRaw || /[()]/u.test(firstRaw)) return false;
  const separator = firstRaw.indexOf(';');
  if (separator < 0 || firstRaw.slice(0, separator).trim().toLowerCase() !== 'mx.cloudflare.net') return false;
  return firstRaw.slice(separator + 1).split(';').some((clause) => /^dmarc[\t ]*=[\t ]*pass(?:[\t ]|$)/iu.test(clause.trim()));
}

function skipHtmlTag(html: string, start: number) {
  let quote = '';
  for (let index = start + 1; index < html.length; index += 1) {
    const char = html[index];
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '>') return index + 1;
  }
  return html.length;
}

/**
 * Extract plain text without treating HTML as a regular-expression language.
 * In particular, this drops script/style bodies even for `<script >` and
 * `</script >`, and never returns tag attributes as message text.
 */
export const noahMailHtmlToText: NoahMailHtmlToText = (html) => {
  const lower = html.toLowerCase(), parts: string[] = [];
  let index = 0;
  while (index < html.length) {
    const open = html.indexOf('<', index);
    if (open < 0) { parts.push(html.slice(index)); break; }
    if (open > index) parts.push(html.slice(index, open));
    if (html.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open + 4);
      index = end < 0 ? html.length : end + 3;
      continue;
    }
    let cursor = open + 1;
    while (cursor < html.length && /[\t\n\f\r ]/u.test(html[cursor])) cursor += 1;
    const closing = html[cursor] === '/';
    if (closing) cursor += 1;
    const nameStart = cursor;
    while (cursor < html.length && /[A-Za-z0-9:-]/u.test(html[cursor])) cursor += 1;
    const name = lower.slice(nameStart, cursor);
    if (!name) { index = skipHtmlTag(html, open); continue; }
    if (!closing && (name === 'script' || name === 'style')) {
      const close = lower.indexOf(`</${name}`, cursor);
      index = close < 0 ? html.length : skipHtmlTag(html, close);
      continue;
    }
    index = skipHtmlTag(html, open);
  }
  return parts.join(' ').replace(/&nbsp;/giu, ' ').replace(/\s+/gu, ' ').trim();
};

function bodyText(raw: string, headers: Map<string, string[]>, htmlToText = noahMailHtmlToText): string {
  const separator = raw.search(/\r?\n\r?\n/u);
  if (separator < 0) return '';
  const body = raw.slice(separator).replace(/^\r?\n\r?\n/u, '');
  const contentType = first(headers, 'content-type');
  const boundary = /boundary\s*=\s*"?([^";\s]+)"?/iu.exec(contentType)?.[1];
  if (boundary) {
    for (const part of body.split(`--${boundary}`)) {
      const partHeaders = parseNoahMailHeaders(part);
      if (/^text\/plain(?:[;\s]|$)/iu.test(first(partHeaders, 'content-type'))) {
        const split = part.search(/\r?\n\r?\n/u);
        if (split >= 0) return part.slice(split).replace(/^\r?\n\r?\n/u, '').replace(/\r?\n--?\s*$/u, '').trim();
      }
    }
  }
  if (/text\/html/iu.test(contentType)) return htmlToText(body);
  return body.trim();
}

function senderName(value: string) {
  const match = /^\s*"?([^"<]+?)"?\s*<[^>]+>/u.exec(value);
  return (match?.[1] ?? '').trim().slice(0, 120);
}

function loopReason(headers: Map<string, string[]>, from: string, account: NoahMailRecipient) {
  const autoSubmitted = first(headers, 'auto-submitted').trim().toLowerCase();
  if (autoSubmitted && autoSubmitted !== 'no') return 'auto-submitted';
  if (/\b(?:bulk|list|junk)\b/iu.test(first(headers, 'precedence'))) return 'precedence';
  if (headers.has('list-id') || headers.has('list-unsubscribe')) return 'list';
  if (/(?:^|[+._-])(?:no[-_]?reply|donotreply|mailer-daemon|postmaster|bounce)(?:@|[+._-]|$)/iu.test(from)) return 'automated-sender';
  if (account.emailAddress && address(account.emailAddress) === from) return 'self';
  if (headers.has('x-noah-auto')) return 'noah-auto';
  return '';
}

export async function handleNoahInboundMail(rawBody: Uint8Array, envelope: { from: string; to: string }, deps: NoahMailInboundDeps): Promise<NoahMailInboundResult> {
  if (rawBody.byteLength > NOAH_MAIL_MAX_BYTES) return { status: 'ignored', reason: 'too-large' };
  const raw = new TextDecoder('utf-8', { fatal: false }).decode(rawBody), headers = parseNoahMailHeaders(raw);
  const domain = deps.domain?.trim().toLowerCase() ?? '';
  const to = address(envelope.to), pattern = domain ? new RegExp(`^in\\+([a-z0-9]{32})@${escapeRegExp(domain)}$`, 'iu') : /^in\+([a-z0-9]{32})@([^\s>]+)$/iu;
  const match = pattern.exec(to), inboundToken = token(match?.[1]);
  if (!match || !inboundToken) return { status: 'ignored', reason: 'unknown-recipient' };
  const lookup = deps.lookupRecipient ?? deps.findAccount;
  const account = lookup ? await lookup(inboundToken) : null;
  if (!account) return { status: 'ignored', reason: 'unknown-recipient' };
  const messageId = first(headers, 'message-id').trim().slice(0, 500);
  if (!messageId) return { status: 'ignored', reason: 'invalid-message' };
  const eventKey = `mail:mail:${await sha256Hex(messageId)}`;
  if (deps.seen && await deps.seen(eventKey)) return { status: 'ignored', reason: 'duplicate' };
  const envelopeFrom = address(envelope.from), fromValues = headers.get('from') ?? [], headerFrom = fromValues.length === 1 ? strictMailAddress(fromValues[0]) : '';
  if (!envelopeFrom.includes('@')) return { status: 'ignored', reason: 'invalid-message' };
  const from = headerFrom || envelopeFrom;
  const subject = first(headers, 'subject').replace(/[\r\n]+/gu, ' ').trim().slice(0, 500), body = bodyText(raw, headers, deps.htmlToText).slice(0, 2_000);
  const fromMismatch = !headerFrom || headerFrom !== envelopeFrom;
  const blocked = fromMismatch ? (headerFrom ? 'from-mismatch' : 'invalid-from') : !cloudflareDmarcPass(raw) ? 'unverified-sender' : loopReason(headers, headerFrom, account);
  const event: NoahSnsEvent = {
    provider: 'mail', accountId: account.accountId, kind: 'mail', eventKey, actorId: from,
    actorName: senderName(first(headers, 'from')), text: `${subject}${body ? `\n${body}` : ''}`.slice(0, 20_000),
    targetRef: messageId, postRef: '', parentRef: '', shares: [], occurredAt: deps.now?.() ?? Date.now(), isSelf: false, isEcho: false,
    mailSubject: subject, mailMessageId: messageId, mailAutoReplyAllowed: !blocked,
  };
  return { status: 'event', event, account, autoReply: !blocked, ...(blocked ? { reason: blocked } : {}) };
}

const tokenOf = (value: unknown): MailToken | null => {
  const item = record(value), inboundToken = token(item?.inboundToken), accessToken = text(item?.accessToken, 2_000), refreshToken = text(item?.refreshToken, 2_000);
  const accessTokenExpiresAt = typeof item?.accessTokenExpiresAt === 'number' && Number.isFinite(item.accessTokenExpiresAt) ? item.accessTokenExpiresAt : undefined;
  return inboundToken ? { inboundToken, accessToken: accessToken || undefined, refreshToken: refreshToken || undefined, emailAddress: text(item?.emailAddress, 320) || undefined, accessTokenExpiresAt } : null;
};
const mailReady = (config: NoahSnsConfig) => config.NOAH_MAIL_INBOUND_DOMAIN && /^[a-z0-9.-]+\.[a-z]{2,}$/iu.test(config.NOAH_MAIL_INBOUND_DOMAIN) ? { ok: true as const } : { ok: false as const, reason: 'setup-required' as const };
const safeHeader = (value: string) => value.replace(/[\r\n]+/gu, ' ').trim().slice(0, 500);
const base64Url = (value: string) => {
  const bytes = enc.encode(value), chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x8000) chunks.push(String.fromCharCode(...bytes.slice(i, i + 0x8000)));
  return btoa(chunks.join('')).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
};
const expiresAtFrom = (value: unknown, now: number) => {
  const seconds = typeof value === 'number' && Number.isFinite(value) ? Math.max(60, Math.floor(value)) : 3_600;
  return now + seconds * 1_000;
};
const scopeList = (value: unknown) => text(value, 2_000).split(/\s+/u).filter(Boolean).slice(0, 20);
const gmailTokenResponse = async (fetcher: NoahSnsFetch, body: URLSearchParams) => {
  const response = await fetcher('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });
  let data: RecordValue | null = null;
  try { data = record(await response.json()); } catch { /* opaque failure */ }
  return { response, data };
};
export async function mailInboundAccountId(inboundToken: string) { return `mail:${await sha256Hex(inboundToken)}`; }

export const mailAdapter: NoahSnsAdapter = {
  provider: 'mail', label: 'メール',
  capabilities: { triggers: ['mail'], actions: ['reply'], replyMaxChars: MAIL_REPLY_MAX_CHARS, dmMaxBytes: MAIL_DM_MAX_BYTES, replyAllowsLinks: false, pricing: 'free', pollEveryMs: null },
  ready: mailReady,
  setupNote(config) {
    if (!mailReady(config).ok) return '受け取り用のドメインを待っています。Gmail は読み取り権限を使わず、送信だけを本人が同意します。';
    return config.NOAH_GOOGLE_CLIENT_ID && config.NOAH_GOOGLE_CLIENT_SECRET
      ? '転送先は用意できます。Gmail の送信同意が無い間は受け取り箱への保存だけです。'
      : '転送先は用意できます。Gmail の送信同意用の鍵を待っています。鍵が無い間は受け取り箱への保存だけです。';
  },
  verifySignature: async () => false,
  parseWebhook: () => [],
  canSend(action, event, now) {
    if (action !== 'reply' || event.kind !== 'mail' || event.mailAutoReplyAllowed === false) return { ok: false, reason: event.mailAutoReplyAllowed === false ? 'unverified-sender' : 'unsupported' };
    return now - event.occurredAt <= MAIL_REPLY_WINDOW_MS ? { ok: true } : { ok: false, reason: 'window' };
  },
  async send(input, deps): Promise<NoahSnsSendResult> {
    if (input.action !== 'reply') return { ok: false, status: 400, code: 'unsupported' };
    const token = tokenOf(input.account.token), to = input.event.actorId;
    if (!token?.accessToken || !/^[^\s@]+@[^\s@]+$/u.test(to) || !input.event.targetRef) return { ok: false, status: 401, code: 'gmail-not-connected' };
    const subject = safeHeader(`Re: ${input.event.mailSubject || 'メール'}`), messageId = safeHeader(input.event.mailMessageId || input.event.targetRef);
    const mime = [
      `To: ${to}`, `Subject: ${subject}`, `In-Reply-To: ${messageId}`, `References: ${messageId}`,
      'Auto-Submitted: auto-replied', 'X-Noah-Auto: 1', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: 8bit', '', input.text,
    ].join('\r\n');
    const response = await noahSnsOutbound('sns.reply', deps)('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST', headers: { Authorization: `Bearer ${token.accessToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw: base64Url(mime) }),
    });
    let body: RecordValue | null = null;
    try { body = record(await response.json()); } catch { /* empty response */ }
    const externalId = text(body?.id, 200);
    return response.ok && externalId ? { ok: true, externalId } : { ok: false, status: response.status, code: `gmail-http-${response.status}` };
  },
  connectUrl(state, config, redirectUri) {
    if (!config.NOAH_GOOGLE_CLIENT_ID || !config.NOAH_GOOGLE_CLIENT_SECRET) return '';
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', config.NOAH_GOOGLE_CLIENT_ID);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent');
    url.searchParams.set('scope', MAIL_GMAIL_SEND_SCOPE);
    url.searchParams.set('state', state);
    return url.href;
  },
  async finishConnect(code, config, deps, redirectUri, context?: NoahSnsConnectContext) {
    if (!config.NOAH_GOOGLE_CLIENT_ID || !config.NOAH_GOOGLE_CLIENT_SECRET || !context?.accountId) throw new Error('gmail-setup-required');
    const existing = tokenOf(context.existingToken);
    if (!existing) throw new Error('mail-inbound-account-required');
    const form = new URLSearchParams({ client_id: config.NOAH_GOOGLE_CLIENT_ID, client_secret: config.NOAH_GOOGLE_CLIENT_SECRET, code, redirect_uri: redirectUri, grant_type: 'authorization_code' });
    const { response, data } = await gmailTokenResponse(deps.fetch, form);
    const accessToken = text(data?.access_token, 2_000), refreshToken = text(data?.refresh_token, 2_000), scopes = scopeList(data?.scope);
    if (!response.ok || !accessToken || !refreshToken || !scopes.includes(MAIL_GMAIL_SEND_SCOPE) || scopes.some((scope) => /gmail\.(?:readonly|modify|metadata|compose)/iu.test(scope))) throw new Error('gmail-scope');
    const expiresAt = expiresAtFrom(data?.expires_in, Date.now());
    return {
      accountId: context.accountId, username: context.username || 'Gmail（送信のみ）',
      token: { ...existing, accessToken, refreshToken, accessTokenExpiresAt: expiresAt } satisfies MailToken,
      expiresAt, scopes: [MAIL_GMAIL_SEND_SCOPE],
    };
  },
  async refreshToken(value, config, fetcher, now) {
    const current = tokenOf(value);
    if (!current?.refreshToken || !config.NOAH_GOOGLE_CLIENT_ID || !config.NOAH_GOOGLE_CLIENT_SECRET) return null;
    const form = new URLSearchParams({ client_id: config.NOAH_GOOGLE_CLIENT_ID, client_secret: config.NOAH_GOOGLE_CLIENT_SECRET, refresh_token: current.refreshToken, grant_type: 'refresh_token' });
    const { response, data } = await gmailTokenResponse(fetcher, form);
    const accessToken = text(data?.access_token, 2_000), scopes = scopeList(data?.scope);
    if (!response.ok || !accessToken || (scopes.length > 0 && (!scopes.includes(MAIL_GMAIL_SEND_SCOPE) || scopes.some((scope) => /gmail\.(?:readonly|modify|metadata|compose)/iu.test(scope))))) return null;
    const expiresAt = expiresAtFrom(data?.expires_in, now);
    return { token: { ...current, accessToken, accessTokenExpiresAt: expiresAt } satisfies MailToken, expiresAt };
  },
  async manualConnect(input, config) {
    const domain = config.NOAH_MAIL_INBOUND_DOMAIN?.trim().toLowerCase() ?? '';
    if (!mailReady(config).ok) throw new Error('mail-domain-required');
    const emailAddress = strictMailAddress(record(input)?.emailAddress);
    if (!emailAddress) throw new Error('mail-reply-address-required');
    const random = crypto.getRandomValues(new Uint8Array(24));
    const source = btoa(String.fromCharCode(...random)).replace(/[^A-Za-z0-9]/gu, '').slice(0, 32).padEnd(32, '0');
    const accountId = await mailInboundAccountId(source);
    return { accountId, username: `in+${source}@${domain}`, token: { inboundToken: source, emailAddress } satisfies MailToken, expiresAt: null, scopes: ['inbound-forward'] };
  },
};
