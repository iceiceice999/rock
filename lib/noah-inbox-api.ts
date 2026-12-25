import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { NOAH_INBOX_IMAGE_MAX_BYTES, NOAH_INBOX_REQUEST_MAX_BYTES, noahInboxKey, noahInboxKeyHash, noahInboxImageOk, noahInboxRequestItemId, parseNoahInboxInput, type NoahInboxSource, type NoahInboxState } from './noah-inbox.ts';
import { createNoahInboxStore, NoahInboxUnavailable, type NoahInboxStore } from './noah-inbox-store.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';

export type NoahInboxBucket = Pick<R2Bucket, 'get' | 'put' | 'delete'>;
export type NoahInboxApiDeps = {
  authenticate: (request: Request) => Promise<string>;
  store: NoahInboxStore;
  bucket?: NoahInboxBucket | null;
  now?: () => number;
  waitUntil?: (work: Promise<unknown>) => void;
  readImage?: (bytes: Uint8Array, type: string) => Promise<string | null | undefined>;
};

const JSON_LIMIT = 16 * 1024;
const headers = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers });
const text = (value: FormDataEntryValue | null) => typeof value === 'string' ? value : '';
const sourceOf = (value: unknown, fallback: NoahInboxSource): NoahInboxSource => {
  if (value === 'paste' || value === 'share' || value === 'shortcut' || (typeof value === 'string' && value.startsWith('sns:'))) return value as NoahInboxSource;
  return fallback;
};
const stateOf = (value: unknown): NoahInboxState => {
  if (value === 'new' || value === 'kept' || value === 'done') return value;
  throw new NoahAgentError('状態を確認してください。');
};

function failure(error: unknown) {
  if (error instanceof NoahInboxUnavailable) return json({ error: error.message, code: 'setup-required' }, 503);
  if (error instanceof NoahAgentError) return json({ error: error.message, ...('code' in error && typeof (error as { code?: unknown }).code === 'string' ? { code: (error as { code: string }).code } : {}) }, error.status);
  if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: '入力の形を確認してください。' }, 400);
  if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインしてください。', code: 'signin' }, 401);
  if (error instanceof Error && error.message === 'ORIGIN') return json({ error: '同じNoahから操作してください。' }, 403);
  return json({ error: '受け取り箱を確認できません。少し待ってから、もう一度お試しください。' }, 503);
}

async function ownerOf(deps: NoahInboxApiDeps, request: Request): Promise<string> {
  try { return await deps.authenticate(request); } catch { throw new Error('UNAUTHORIZED'); }
}

async function writeOwner(deps: NoahInboxApiDeps, request: Request): Promise<{ owner: string; ownerScope: string }> {
  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) throw new Error('ORIGIN');
  const owner = await ownerOf(deps, request), ownerScope = await ownerScopeFor(owner);
  if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) throw new NoahAgentError('アカウントが変わりました。読み直してください。', 409);
  return { owner, ownerScope };
}

async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, JSON_LIMIT)));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new NoahAgentError('入力の形を確認してください。');
  return value as Record<string, unknown>;
}

function imageBytes(value: FormDataEntryValue | null): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (typeof File === 'undefined' || !(value instanceof File) || value.size === 0) return Promise.resolve(null);
  if (value.size > NOAH_INBOX_IMAGE_MAX_BYTES) return Promise.reject(new NoahAgentError('JPEG・PNG・WebP・HEIC の 8MB 以下の写真を選んでください。', 413));
  return value.arrayBuffer().then((arrayBuffer) => {
    const bytes = new Uint8Array(arrayBuffer), type = value.type.toLowerCase();
    if (!noahInboxImageOk({ type, bytes })) throw new NoahAgentError('JPEG・PNG・WebP・HEIC の 8MB 以下の写真を選んでください。');
    return { bytes, type };
  });
}

async function formBody(request: Request): Promise<FormData> {
  const declared = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > NOAH_INBOX_REQUEST_MAX_BYTES) throw new NoahAgentError('共有内容が大きすぎます。写真は8MB以下にしてください。', 413);
  let bytes: Uint8Array;
  try { bytes = await boundedNoahBody(request, NOAH_INBOX_REQUEST_MAX_BYTES); }
  catch (error) { if (error instanceof NoahAgentError && error.status === 413) throw new NoahAgentError('共有内容が大きすぎます。写真は8MB以下にしてください。', 413); throw error; }
  try { return await new Response(bytes.buffer as ArrayBuffer, { headers: { 'Content-Type': request.headers.get('content-type') ?? '' } }).formData(); }
  catch { throw new NoahAgentError('写真つきフォームの形を確認してください。'); }
}

async function putImage(deps: NoahInboxApiDeps, owner: string, id: string, image: { bytes: Uint8Array; type: string } | null): Promise<string | null> {
  if (!image) return null;
  if (!deps.bucket) throw new NoahInboxUnavailable();
  const ownerHash = await noahInboxKeyHash(`owner:${owner}`), key = `noah-private/inbox/v1/${ownerHash}/${id}`;
  await deps.bucket.put(key, image.bytes, { httpMetadata: { contentType: image.type, cacheControl: 'private, no-store' } });
  return key;
}

async function createItem(deps: NoahInboxApiDeps, owner: string, input: { url?: unknown; title?: unknown; text?: unknown; source: NoahInboxSource; image?: { bytes: Uint8Array; type: string } | null; imageText?: string; requestItemId?: string | null }) {
  const parsed = parseNoahInboxInput({ url: input.url, title: input.title, text: input.text, hasImage: Boolean(input.image) });
  const attemptId = crypto.randomUUID(), id = input.requestItemId ?? attemptId;
  // 写真の置き場所は送るたびに変える。同時に届いた 2 件目を片付ける時に、先に入った写真を消さないため。
  const imageKey = await putImage(deps, owner, attemptId, input.image ?? null);
  try {
    const value = { ...parsed, source: input.source, imageKey, imageType: input.image?.type ?? '', imageText: typeof input.imageText === 'string' ? input.imageText.slice(0, 2_000) : '', id };
    const { item, created } = input.requestItemId ? await deps.store.createOnce(owner, value) : { item: await deps.store.create(owner, value), created: true };
    if (!created) {
      if (imageKey) await deps.bucket?.delete(imageKey).catch(() => undefined);
      return item;
    }
    if (input.image && deps.readImage && imageKey) {
      const work = deps.readImage(input.image.bytes, input.image.type).then((imageText) => imageText ? deps.store.update(owner, item.id, item.revision, { imageText }) : undefined).catch(() => undefined);
      if (deps.waitUntil) deps.waitUntil(work); else await work;
    }
    return item;
  } catch (error) {
    if (imageKey) await deps.bucket?.delete(imageKey).catch(() => undefined);
    throw error;
  }
}

export function createNoahInboxApi(deps: NoahInboxApiDeps) {
  const now = deps.now ?? Date.now;

  async function list(request: Request): Promise<Response> {
    const owner = await ownerOf(deps, request), url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (id) return json({ item: await deps.store.detail(owner, id), ownerScope: await ownerScopeFor(owner) });
    const result = await deps.store.list(owner, url.searchParams.get('cursor'), Math.min(50, Math.max(1, Number(url.searchParams.get('limit') ?? 50) || 50)));
    return json({ ...result, ownerScope: await ownerScopeFor(owner), available: await deps.store.available() });
  }

  async function write(request: Request): Promise<Response> {
    const { owner, ownerScope } = await writeOwner(deps, request);
    const contentType = request.headers.get('content-type') ?? '';
    if (contentType.startsWith('multipart/form-data')) {
      const form = await formBody(request);
      const item = await createItem(deps, owner, { url: text(form.get('url')), title: text(form.get('title')), text: text(form.get('text')), source: sourceOf(text(form.get('source')), 'share'), image: await imageBytes(form.get('image')), imageText: text(form.get('imageText')) });
      return json({ item, ownerScope });
    }
    if (!contentType.startsWith('application/json')) return json({ error: 'JSON または写真つきのフォームで送ってください。' }, 415);
    const input = await jsonBody(request), action = typeof input.action === 'string' ? input.action : '';
    if (!action || action === 'create') {
      const item = await createItem(deps, owner, { url: input.url, title: input.title, text: input.text, source: sourceOf(input.source, 'paste'), imageText: input.imageText as string | undefined });
      return json({ item, ownerScope });
    }
    if (typeof input.id !== 'string' || typeof input.revision !== 'number' || !Number.isSafeInteger(input.revision)) throw new NoahAgentError('受け取った物の版を確認してください。');
    if (action === 'delete') {
      // Claim the exact current revision in D1 first. The pending flag blocks
      // edits and keeps the key available when R2 needs a retry.
      const claimed = await deps.store.claimRemove(owner, input.id, input.revision);
      if (claimed.imageKey) {
        if (!deps.bucket) throw new NoahInboxUnavailable();
        await deps.bucket.delete(claimed.imageKey);
      }
      await deps.store.finalizeRemove(owner, input.id, input.revision);
      return json({ ok: true, ownerScope });
    }
    if (action === 'edit' || action === 'state') {
      const patch: { title?: string; note?: string; state?: NoahInboxState } = {};
      if (action === 'edit') {
        if (input.title !== undefined && typeof input.title !== 'string') throw new NoahAgentError('題を確認してください。');
        if (input.note !== undefined && typeof input.note !== 'string') throw new NoahAgentError('メモを確認してください。');
        if (input.title !== undefined) patch.title = input.title;
        if (input.note !== undefined) patch.note = input.note;
      }
      if (input.state !== undefined) patch.state = stateOf(input.state);
      return json({ item: await deps.store.update(owner, input.id, input.revision, patch), ownerScope });
    }
    throw new NoahAgentError('操作を確認してください。');
  }

  async function keys(request: Request): Promise<Response> {
    if (request.method === 'GET') {
      const owner = await ownerOf(deps, request);
      const rows = await deps.store.listKeys(owner);
      return json({ keys: rows.map(({ keyHash: _keyHash, ownerId: _ownerId, ...row }) => row), ownerScope: await ownerScopeFor(owner) });
    }
    if (request.method !== 'POST') return json({ error: '対応しない操作です。' }, 405);
    const { owner, ownerScope } = await writeOwner(deps, request);
    const input = await jsonBody(request);
    if (input.action === 'revoke') {
      const keyRef = typeof input.keyRef === 'string' ? input.keyRef : '';
      if (!keyRef || !await deps.store.revokeKey(owner, keyRef)) throw new NoahAgentError('鍵が見つかりません。', 404);
      return json({ ok: true, ownerScope });
    }
    if (input.action !== 'create' && input.action !== '') throw new NoahAgentError('鍵の操作を確認してください。');
    const key = noahInboxKey(), hash = await noahInboxKeyHash(key), keyRef = crypto.randomUUID();
    await deps.store.createKey(owner, hash, typeof input.label === 'string' ? input.label : '', keyRef);
    return json({ key, keyRef, ownerScope });
  }

  async function shortcut(request: Request): Promise<Response> {
    const respond = (data: unknown, status = 200) => json(data, status);
    try {
      if (request.method !== 'POST') return respond({ ok: false, error: 'POST だけ使えます。' }, 405);
      if (request.headers.has('origin')) return respond({ ok: false, error: 'ブラウザーからは使えません。' }, 403);
      const authorization = request.headers.get('authorization') ?? '';
      const match = /^Bearer (nsk_[A-Za-z0-9_-]{32})$/u.exec(authorization);
      if (!match) return respond({ ok: false, error: '鍵を確認してください。' }, 401);
      const hash = await noahInboxKeyHash(match[1]), authorized = await (deps.store.consumeKey ? deps.store.consumeKey(hash, now()) : deps.store.authorizeKey(hash));
      if (authorized === 'rate-limited') return respond({ ok: false, error: '送信回数が上限に達しました。' }, 429);
      if (!authorized) return respond({ ok: false, error: '鍵を確認してください。' }, 401);
      // 端末が付けた番号。電波が切れて送り直した時、もう入っている物は読み直さずに成功を返す。
      const requestId = request.headers.get('idempotency-key');
      const requestItemId = requestId === null ? null : await noahInboxRequestItemId(authorized.ownerId, requestId);
      const existing = requestItemId ? await deps.store.detail(authorized.ownerId, requestItemId) : null;
      if (existing) return respond({ ok: true, title: existing.title });
      const contentType = request.headers.get('content-type') ?? '';
      let item;
      if (contentType.startsWith('multipart/form-data')) {
        const form = await formBody(request);
        item = await createItem(deps, authorized.ownerId, { url: text(form.get('url')), title: text(form.get('title')), text: text(form.get('text')), source: 'shortcut', image: await imageBytes(form.get('image')), imageText: text(form.get('imageText')), requestItemId });
      } else if (contentType.startsWith('application/json')) {
        const input = await jsonBody(request);
        item = await createItem(deps, authorized.ownerId, { url: input.url, title: input.title, text: input.text, source: 'shortcut', imageText: input.imageText as string | undefined, requestItemId });
      } else return respond({ ok: false, error: 'JSON または写真つきフォームで送ってください。' }, 415);
      return respond({ ok: true, title: item.title });
    } catch (error) {
      const response = failure(error);
      const status = (response as Response).status;
      const body = await (response as Response).json().catch(() => ({ error: '送れませんでした。' }));
      return respond({ ok: false, error: (body as { error?: string }).error ?? '送れませんでした。' }, status);
    }
  }

  async function image(request: Request, id: string): Promise<Response> {
    try {
      if (request.method !== 'GET') return json({ error: '対応しない操作です。' }, 405);
      const owner = await ownerOf(deps, request), stored = await deps.store.image(owner, id);
      if (!stored || !deps.bucket) return json({ error: stored ? '写真は準備中です。' : '見つかりません。' }, stored ? 503 : 404);
      const object = await deps.bucket.get(stored.key);
      if (!object) return json({ error: '見つかりません。' }, 404);
      return new Response(await object.arrayBuffer(), { headers: { ...headers, 'Content-Type': stored.type } });
    } catch (error) { return failure(error); }
  }

  return {
    async handle(request: Request) { try { return request.method === 'GET' ? await list(request) : request.method === 'POST' ? await write(request) : json({ error: '対応しない操作です。' }, 405); } catch (error) { return failure(error); } },
    async keys(request: Request) {
      try { return await keys(request); } catch (error) { return failure(error); }
    },
    shortcut,
    image,
  };
}

export function noahInboxApi(deps: Omit<NoahInboxApiDeps, 'store'> & { db: D1Database | null | undefined }) {
  return createNoahInboxApi({ ...deps, store: createNoahInboxStore({ db: deps.db, now: deps.now }) });
}
