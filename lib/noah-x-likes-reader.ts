/** Read one owner-approved X like without retaining the post body. */
import { approvedDistributionUrl } from './noah-x-likes.ts';

const decoder = new TextDecoder('utf-8', { fatal: true });
const MAX_BYTES = 256 * 1024;
const TIMEOUT_MS = 8_000;

type Fetcher = typeof fetch;
type JsonRecord = Record<string, unknown>;

export type XLikeRead = {
  postId: string;
  authorId: string;
  protected: boolean;
  text: string;
  createdAt: string | null;
  urls: string[];
  sourceText: string;
};

export class XLikeReadError extends Error {
  readonly code: 'protected' | 'deleted' | 'invalid-response' | 'upstream-unavailable';
  constructor(code: XLikeReadError['code']) {
    super(code);
    this.code = code;
  }
}

const object = (value: unknown): JsonRecord | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;

const id = (value: unknown) =>
  typeof value === 'string' && /^\d{1,25}$/u.test(value) ? value : '';

async function boundedJson(response: Response): Promise<JsonRecord> {
  if (!response.body) throw new XLikeReadError('invalid-response');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > MAX_BYTES) throw new XLikeReadError('invalid-response');
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const joined = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const value = JSON.parse(decoder.decode(joined));
    const result = object(value);
    if (!result) throw new Error('shape');
    return result;
  } catch {
    throw new XLikeReadError('invalid-response');
  }
}

async function getJson(fetcher: Fetcher, url: string, token: string) {
  try {
    const response = await fetcher(url, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 404) throw new XLikeReadError('deleted');
    if (!response.ok) throw new XLikeReadError('upstream-unavailable');
    return await boundedJson(response);
  } catch (error) {
    if (error instanceof XLikeReadError) throw error;
    throw new XLikeReadError('upstream-unavailable');
  }
}

function postFrom(
  value: unknown,
  expectedId: string,
  users: Map<string, JsonRecord>,
): XLikeRead {
  const post = object(value);
  const postId = id(post?.id);
  const authorId = id(post?.author_id);
  const text = typeof post?.text === 'string' ? post.text.slice(0, 10000) : '';
  const user = users.get(authorId);
  if (!post || postId !== expectedId || !authorId || !text || !user)
    throw new XLikeReadError('deleted');
  if (user.protected === true) throw new XLikeReadError('protected');
  if (user.protected !== false) throw new XLikeReadError('invalid-response');
  const entities = object(post.entities);
  const rawUrls = Array.isArray(entities?.urls) ? entities.urls : [];
  const urls = rawUrls
    .map((item) => {
      const row = object(item);
      return typeof row?.expanded_url === 'string'
        ? approvedDistributionUrl(row.expanded_url)
        : null;
    })
    .filter((url): url is string => !!url)
    .slice(0, 8);
  const createdAt =
    typeof post.created_at === 'string' && Number.isFinite(Date.parse(post.created_at))
      ? new Date(post.created_at).toISOString()
      : null;
  return {
    postId,
    authorId,
    protected: false,
    text,
    createdAt,
    urls,
    sourceText: '',
  };
}

function usersFrom(value: unknown) {
  const users = new Map<string, JsonRecord>();
  const rows = Array.isArray(value) ? value : [];
  for (const row of rows) {
    const item = object(row);
    const itemId = id(item?.id);
    if (itemId) users.set(itemId, item!);
  }
  return users;
}

async function boundedText(response: Response) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > MAX_BYTES) throw new XLikeReadError('invalid-response');
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const joined = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return decoder.decode(joined).slice(0, MAX_BYTES);
  } catch {
    return '';
  }
}

async function readApprovedSource(fetcher: Fetcher, url: string) {
  try {
    const response = await fetcher(url, {
      headers: { Accept: 'text/html,text/plain;q=0.9' },
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return '';
    return await boundedText(response);
  } catch (error) {
    if (error instanceof XLikeReadError) throw error;
    return '';
  }
}

export async function readXLikedPost(input: {
  postId: string;
  token: string;
  includes?: { tweets?: unknown; users?: unknown };
  fetcher?: Fetcher;
}): Promise<XLikeRead> {
  const fetcher = input.fetcher ?? fetch;
  const users = usersFrom(input.includes?.users);
  let tweet: unknown = Array.isArray(input.includes?.tweets)
    ? input.includes?.tweets.find((item) => object(item)?.id === input.postId)
    : null;
  if (!tweet) {
    const url = new URL(`https://api.x.com/2/tweets/${input.postId}`);
    url.search = new URLSearchParams({
      expansions: 'referenced_tweets.id,author_id',
      'tweet.fields': 'entities,created_at,author_id',
      'user.fields': 'protected',
    }).toString();
    const body = await getJson(fetcher, url.href, input.token);
    tweet = body.data;
    const includes = object(body.includes);
    for (const [key, value] of usersFrom(includes?.users)) users.set(key, value);
  }
  const read = postFrom(tweet, input.postId, users);
  const source = read.urls[0];
  if (source) read.sourceText = await readApprovedSource(fetcher, source);
  return read;
}

