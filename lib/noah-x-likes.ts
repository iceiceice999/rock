/**
 * The X likes boundary.  This module deliberately contains no database or
 * network access: webhook bytes, activity events, and routing decisions are
 * checked here before a caller is allowed to persist or execute anything.
 */
import { projectUrl } from '../scripts/noah-collector-feeds.mjs';

const encoder = new TextEncoder();

export const X_LIKES_CONSENT = 'x-account-read-v2';
export const X_LIKES_TAG = 'noah-x-likes-v1';

/** Candidate limits are intentionally centralized so a future owner decision
 * cannot leave webhook and backfill paths with different ceilings. */
export const likeLimits = Object.freeze({
  dailyJobs: 20,
  backfillDaily: 3,
  backfillBatch: 10,
  silenceMs: 60 * 60 * 1000,
  maxEventAgeMs: 7 * 24 * 60 * 60 * 1000,
});

export const INSTRUCTION_WORDS = Object.freeze([
  '手順',
  'やり方',
  '使い方',
  'プロンプト',
  'how to',
  'step',
  'workflow',
  'guide',
]);

export type XLikeEvent = {
  eventId: string;
  likingUserId: string;
  likedTweetId: string;
  likedTweetAuthorId: string;
  likedAt: number;
  tag: string;
  filterUserId: string;
};

export type LikeRoute = 'ingest' | 'work' | 'wish';

const id = (value: unknown) =>
  typeof value === 'string' && /^\d{1,25}$/u.test(value) ? value : '';
const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

function asBytes(value: string | Uint8Array): Uint8Array {
  return typeof value === 'string' ? encoder.encode(value) : value;
}

function base64(bytes: Uint8Array) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 8192)
    out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(out);
}

function decodedBase64(value: string) {
  if (!/^[A-Za-z0-9+/]+={0,2}$/u.test(value) || value.length % 4 === 1)
    return null;
  try {
    return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Constant-time comparison for the already-decoded MAC bytes. */
function equalBytes(left: Uint8Array, right: Uint8Array) {
  const length = Math.max(left.length, right.length);
  let different = left.length ^ right.length;
  for (let i = 0; i < length; i += 1)
    different |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return different === 0;
}

async function hmac(secret: string, value: Uint8Array) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const bytes = value.buffer.slice(
    value.byteOffset,
    value.byteOffset + value.byteLength,
  ) as ArrayBuffer;
  return new Uint8Array(await crypto.subtle.sign({ name: 'HMAC' }, key, bytes));
}

/** Verify X's OAuth2 webhook signature against the raw request bytes. */
export async function verifyXWebhookSignature(
  secret: string,
  rawBody: string | Uint8Array,
  header: string | null | undefined,
) {
  if (!secret || typeof header !== 'string') return false;
  const match = /^sha256=([A-Za-z0-9+/]+={0,2})$/u.exec(header.trim());
  if (!match) return false;
  const provided = decodedBase64(match[1]);
  if (!provided || provided.length !== 32) return false;
  return equalBytes(provided, await hmac(secret, asBytes(rawBody)));
}

/** Value used as X's CRC response_token. */
export async function xCrcResponse(secret: string, crcToken: string) {
  if (!secret || !/^[A-Za-z0-9_-]{1,200}$/u.test(crcToken))
    throw new Error('invalid-crc');
  return `sha256=${base64(await hmac(secret, encoder.encode(crcToken)))}`;
}

function eventTime(value: unknown) {
  const text =
    typeof value === 'number' && Number.isSafeInteger(value)
      ? String(value)
      : typeof value === 'string'
        ? value
        : '';
  if (!/^\d{10,16}$/u.test(text)) return 0;
  const at = Number(text);
  return Number.isSafeInteger(at) && at > 0 ? at : 0;
}

/** Parse only an outbound like.create activity. Missing like time is fatal: a
 * post's created_at is never a substitute for when the owner liked it. */
export function parseLikeEvent(value: unknown): XLikeEvent | null {
  const outer = record(value);
  const data = record(outer?.data);
  if (!data || data.event_type !== 'like.create') return null;
  const filter = record(data.filter);
  if (filter?.direction !== 'outbound') return null;
  const filterUserId = id(filter.user_id);
  const payload = record(data.payload);
  const likingUserId = id(payload?.liking_user_id);
  const likedTweetId = id(payload?.liked_tweet_id);
  const likedTweetAuthorId = id(payload?.liked_tweet_author_id);
  const eventId = id(payload?.id);
  const tag = typeof data.tag === 'string' ? data.tag.trim() : '';
  const likedAt = eventTime(payload?.timestamp_ms);
  if (
    !filterUserId ||
    !likingUserId ||
    likingUserId !== filterUserId ||
    !likedTweetId ||
    !likedTweetAuthorId ||
    !eventId ||
    !tag ||
    tag.length > 120 ||
    !likedAt
  )
    return null;
  return {
    eventId,
    likingUserId,
    likedTweetId,
    likedTweetAuthorId,
    likedAt,
    tag,
    filterUserId,
  };
}

const approvedHosts = new Set([
  'github.com',
  'www.github.com',
  'huggingface.co',
  'www.huggingface.co',
  'npmjs.com',
  'www.npmjs.com',
  'pypi.org',
  'www.pypi.org',
  'registry.modelcontextprotocol.io',
]);

/** projectUrl is the shared canonicalizer.  The extra host check ensures a
 * random HTTPS link in a post cannot become a distribution command/source. */
export function approvedDistributionUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const canonical = projectUrl(value);
  if (!canonical) return null;
  try {
    const url = new URL(canonical);
    return approvedHosts.has(url.hostname.toLowerCase()) ? canonical : null;
  } catch {
    return null;
  }
}

function instructionText(text: string) {
  const normalized = text.normalize('NFKC').toLocaleLowerCase('en-US');
  return INSTRUCTION_WORDS.some((word) =>
    normalized.includes(word.toLocaleLowerCase('en-US')),
  );
}

/**
 * `quoted` is an availability fact supplied by the caller after checking the
 * owner's connected agent/free-cloud directory.  It is never inferred from
 * untrusted post text.  Unknown availability intentionally falls through to
 * Eve's wish path.
 */
export function routeLikedPost(input: {
  text: string;
  urls?: readonly unknown[];
  quoted?: boolean;
}): { route: LikeRoute; reason: string } {
  const text = typeof input.text === 'string' ? input.text.slice(0, 10000) : '';
  const urls = Array.isArray(input.urls) ? input.urls : [];
  if (urls.map(approvedDistributionUrl).find(Boolean))
    return { route: 'ingest', reason: 'approved-distribution-link' };
  if (instructionText(text) && input.quoted === true)
    return { route: 'work', reason: 'reproducible-instruction-with-free-agent' };
  if (instructionText(text))
    return { route: 'wish', reason: 'instruction-agent-availability-unverified' };
  return { route: 'wish', reason: 'no-approved-distribution-or-reproducible-instruction' };
}

export function isEventAfterConsent(
  likedAt: number,
  consentedAt: number,
  now = Date.now(),
) {
  return (
    Number.isSafeInteger(likedAt) &&
    Number.isSafeInteger(consentedAt) &&
    likedAt >= consentedAt &&
    likedAt <= now + 120_000 &&
    now - likedAt <= likeLimits.maxEventAgeMs
  );
}

export function dailyLikeDay(at: number) {
  return new Date(at).toISOString().slice(0, 10);
}

