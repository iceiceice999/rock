/** Mail forwarding/SMTP boundary for task 235.
 *
 * This file deliberately contains no mailbox reader.  Cloudflare Email
 * Routing supplies the raw message and envelope; `handleNoahInboundMail`
 * authenticates the first Cloudflare Authentication-Results line, emits a
 * short-lived event, and leaves duplicate handling to the SNS event store.
 */
import { sha256Hex } from './noah-connect-requirements.ts';
import type { NoahSnsAdapter, NoahSnsConfig, NoahSnsEvent, NoahSnsSendResult } from './noah-sns-core.ts';

export const NOAH_MAIL_MAX_BYTES = 1_000_000;
export const MAIL_REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;
export const MAIL_REPLY_MAX_CHARS = 10_000;
export const MAIL_DM_MAX_BYTES = 10_000;
const enc = new TextEncoder();
type RecordValue = Record<string, unknown>;

export type MailToken = { inboundToken: string; accessToken?: string; emailAddress?: string };
export type NoahMailRecipient = { accountId: string; ownerId?: string; emailAddress?: string };
export type NoahMailInboundDeps = {
  lookupRecipient?: (token: string) => Promise<NoahMailRecipient | null> | NoahMailRecipient | null;
  findAccount?: (token: string) => Promise<NoahMailRecipient | null> | NoahMailRecipient | null;
  domain?: string;
  now?: () => number;
  seen?: (eventKey: string) => Promise<boolean> | boolean;
};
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

function bodyText(raw: string, headers: Map<string, string[]>): string {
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
  if (/text\/html/iu.test(contentType)) return body.replace(/<style[\s\S]*?<\/style>/giu, ' ').replace(/<script[\s\S]*?<\/script>/giu, ' ').replace(/<[^>]+>/gu, ' ').replace(/&nbsp;/giu, ' ').replace(/\s+/gu, ' ').trim();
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
  const from = address(envelope.from);
  if (!from.includes('@')) return { status: 'ignored', reason: 'invalid-message' };
  const subject = first(headers, 'subject').replace(/[\r\n]+/gu, ' ').trim().slice(0, 500), body = bodyText(raw, headers).slice(0, 2_000);
  const blocked = !cloudflareDmarcPass(raw) ? 'unverified-sender' : loopReason(headers, from, account);
  const event: NoahSnsEvent = {
    provider: 'mail', accountId: account.accountId, kind: 'mail', eventKey, actorId: from,
    actorName: senderName(first(headers, 'from')), text: `${subject}${body ? `\n${body}` : ''}`.slice(0, 20_000),
    targetRef: messageId, postRef: '', parentRef: '', shares: [], occurredAt: deps.now?.() ?? Date.now(), isSelf: false, isEcho: false,
    mailSubject: subject, mailMessageId: messageId, mailAutoReplyAllowed: !blocked,
  };
  return { status: 'event', event, account, autoReply: !blocked, ...(blocked ? { reason: blocked } : {}) };
}

const tokenOf = (value: unknown): MailToken | null => {
  const item = record(value), inboundToken = token(item?.inboundToken), accessToken = text(item?.accessToken, 2_000);
  return inboundToken ? { inboundToken, accessToken: accessToken || undefined, emailAddress: text(item?.emailAddress, 320) || undefined } : null;
};
const mailReady = (config: NoahSnsConfig) => config.NOAH_MAIL_INBOUND_DOMAIN && /^[a-z0-9.-]+\.[a-z]{2,}$/iu.test(config.NOAH_MAIL_INBOUND_DOMAIN) ? { ok: true as const } : { ok: false as const, reason: 'setup-required' as const };
const safeHeader = (value: string) => value.replace(/[\r\n]+/gu, ' ').trim().slice(0, 500);
const base64Url = (value: string) => {
  const bytes = enc.encode(value), chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x8000) chunks.push(String.fromCharCode(...bytes.slice(i, i + 0x8000)));
  return btoa(chunks.join('')).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
};
export async function mailInboundAccountId(inboundToken: string) { return `mail:${await sha256Hex(inboundToken)}`; }

export const mailAdapter: NoahSnsAdapter = {
  provider: 'mail', label: 'メール',
  capabilities: { triggers: ['mail'], actions: ['reply'], replyMaxChars: MAIL_REPLY_MAX_CHARS, dmMaxBytes: MAIL_DM_MAX_BYTES, replyAllowsLinks: false, pricing: 'free', pollEveryMs: null },
  ready: mailReady,
  setupNote(config) {
    return mailReady(config).ok ? '転送先は用意できます。Gmail の送信同意が無い間は受け取り箱への保存だけです。' : '受け取り用のドメインを待っています。Gmail は読み取り権限を使わず、送信だけを本人が同意します。';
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
    const response = await deps.fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST', headers: { Authorization: `Bearer ${token.accessToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw: base64Url(mime) }),
    });
    let body: RecordValue | null = null;
    try { body = record(await response.json()); } catch { /* empty response */ }
    const externalId = text(body?.id, 200);
    return response.ok && externalId ? { ok: true, externalId } : { ok: false, status: response.status, code: `gmail-http-${response.status}` };
  },
  async manualConnect(_input, config) {
    const domain = config.NOAH_MAIL_INBOUND_DOMAIN?.trim().toLowerCase() ?? '';
    if (!mailReady(config).ok) throw new Error('mail-domain-required');
    const random = crypto.getRandomValues(new Uint8Array(24));
    const source = btoa(String.fromCharCode(...random)).replace(/[^A-Za-z0-9]/gu, '').slice(0, 32).padEnd(32, '0');
    const accountId = await mailInboundAccountId(source);
    return { accountId, username: `in+${source}@${domain}`, token: { inboundToken: source } satisfies MailToken, expiresAt: null, scopes: ['inbound-forward'] };
  },
};
