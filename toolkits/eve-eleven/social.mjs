/*
 * Eve 08 / 09: explicit same-origin bridges for Noah SNS and Eve Telegram.
 *
 * Constructing an adapter performs no I/O. There is no timer, polling loop,
 * webhook sender, cross-origin request, or direct X/Telegram API call here.
 * Mutating methods must be called from a visible user action:
 *
 *   x.createDraft({ id?, accountId, body, imageRefs?, localTime, timeZone })
 *   x.editDraft({ id, revision, accountId, body, imageRefs?, localTime, timeZone })
 *   x.schedule({ id, revision, snapshotSha256, confirm: true })
 *   x.cancel({ id, revision })
 *   telegram.begin(), telegram.confirm({ version, code }), telegram.revoke({ version })
 *
 * `schedule` only creates a server-side reservation. It never calls a tick
 * endpoint or tries to publish immediately. Telegram deep links are returned
 * as data; the caller decides whether to open them. Noah remains the authority
 * for sign-in, owner scope, consent, quota, approval, and provider readiness.
 */

const OWNER_SCOPE = 'X-Rock-Owner-Scope';
const POST_CONFIRMATION = 'noah-sns-post/1';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const OWNER_SCOPE_VALUE = /^owner-v1:[a-f0-9]{64}$/u;
const ACCOUNT_ID = /^[A-Za-z0-9_.:-]{1,120}$/u;
const IMAGE_REF = /^[A-Za-z0-9-]{1,64}$/u;
const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u;
const HEX_256 = /^[a-f0-9]{64}$/u;

export const help = {
  '08': '同一オリジンのNoah SNS APIで、Xの下書き・明示予約・取消・一覧を操作します。作成だけでは公開せず、schedule({confirm:true})を別に押します。',
  '09': '同一オリジンのEve Telegram連携APIで、状態確認・開始・6桁確認・解除を操作します。公開資料は渡された本文だけを整理し、自動収集しません。',
};

export const endpoints = {
  xAccounts: '/api/noah/sns/accounts',
  xPosts: '/api/noah/sns/posts',
  xConnect: '/api/noah/sns/x/connect',
  telegramLink: '/api/eve/telegram/link',
};

export class SocialAdapterError extends Error {
  constructor(message, { code = 'social_adapter_error', status = 0, path = null, payload = null } = {}) {
    super(message);
    this.name = 'SocialAdapterError';
    this.code = code;
    this.status = status;
    this.path = path;
    this.payload = payload;
  }
}

function fail(message, options) {
  throw new SocialAdapterError(message, options);
}

function object(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${name} must be an object`, { code: 'invalid_input', status: 400 });
  return value;
}

function text(value, name, { max = 20_000, required = true } = {}) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    fail(`${name} is invalid`, { code: 'invalid_input', status: 400 });
  }
  return value;
}

function uuid(value, name, { generate = false, make = null } = {}) {
  if (value === undefined && generate) {
    const made = typeof make === 'function' ? make() : globalThis.crypto?.randomUUID?.();
    if (typeof made === 'string' && UUID.test(made)) return made;
    fail(`${name} could not be generated`, { code: 'uuid_unavailable', status: 500 });
  }
  if (typeof value !== 'string' || !UUID.test(value)) fail(`${name} is invalid`, { code: 'invalid_input', status: 400 });
  return value;
}

function revision(value) {
  if (!Number.isSafeInteger(value) || value < 1) fail('revision is invalid', { code: 'invalid_input', status: 400 });
  return value;
}

function scopeValue(value) {
  if (typeof value !== 'string' || !OWNER_SCOPE_VALUE.test(value)) {
    fail('owner scope is unavailable; refresh the signed-in page', { code: 'owner_scope_required', status: 401 });
  }
  return value;
}

function baseUrlOf(options) {
  if (typeof options.baseUrl === 'string' && options.baseUrl) return options.baseUrl;
  if (typeof globalThis.location?.origin === 'string' && globalThis.location.origin) return globalThis.location.origin;
  return '';
}

function sameOriginUrl(path, baseUrl, allowedOrigin = '') {
  if (typeof path !== 'string' || !path.startsWith('/')) fail('API path must be same-origin', { code: 'cross_origin_blocked', status: 400 });
  if (!baseUrl) return path;
  let base;
  let target;
  try {
    base = new URL(baseUrl);
    target = new URL(path, base);
  } catch {
    fail('API origin is invalid', { code: 'invalid_origin', status: 400 });
  }
  if (target.origin !== base.origin || (allowedOrigin && target.origin !== allowedOrigin)) {
    fail('cross-origin API calls are blocked', { code: 'cross_origin_blocked', status: 403, path });
  }
  return target.toString();
}

function clone(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

function fetcherOf(options) {
  const candidate = options.fetch ?? globalThis.fetch;
  if (typeof candidate !== 'function') fail('fetch is unavailable', { code: 'fetch_unavailable', status: 500 });
  return candidate.bind(globalThis);
}

function client(options = {}) {
  const fetchImpl = fetcherOf(options);
  const baseUrl = baseUrlOf(options);
  let allowedOrigin = '';
  try {
    allowedOrigin = new URL(options.origin || globalThis.location?.origin || '').origin;
  } catch {
    allowedOrigin = '';
  }

  async function request(path, { method = 'GET', body, scope } = {}) {
    const url = sameOriginUrl(path, baseUrl, allowedOrigin);
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (scope !== undefined) headers[OWNER_SCOPE] = scopeValue(scope);
    let response;
    try {
      response = await fetchImpl(url, {
        method,
        credentials: 'same-origin',
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      fail('same-origin request failed', { code: 'network_error', status: 0, path });
    }
    const status = Number(response?.status ?? 0);
    let payload = null;
    try {
      if (status !== 204 && typeof response?.json === 'function') payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response?.ok) {
      const error = payload && typeof payload.error === 'string' ? payload.error : 'same-origin request was rejected';
      fail(error, { code: payload?.code || 'http_error', status, path, payload });
    }
    return payload;
  }

  return {
    get(path) { return request(path); },
    post(path, body, scope) { return request(path, { method: 'POST', body, scope }); },
    url(path) { return sameOriginUrl(path, baseUrl, allowedOrigin); },
  };
}

async function scopeFrom(read, supplied) {
  if (supplied !== undefined) return scopeValue(supplied);
  const result = await read();
  return scopeValue(result?.ownerScope);
}

function postInput(input, { requireId = false } = {}) {
  const source = object(input, 'post');
  if ((source.provider ?? 'x') !== 'x') fail('provider must be x', { code: 'invalid_input', status: 400 });
  const accountId = text(source.accountId, 'accountId', { max: 120 });
  if (!ACCOUNT_ID.test(accountId)) fail('accountId is invalid', { code: 'invalid_input', status: 400 });
  const body = text(source.body, 'body', { max: 20_000 });
  const imageRefs = source.imageRefs ?? [];
  if (!Array.isArray(imageRefs) || !imageRefs.every((ref) => typeof ref === 'string' && IMAGE_REF.test(ref)) || new Set(imageRefs).size !== imageRefs.length) {
    fail('imageRefs is invalid', { code: 'invalid_input', status: 400 });
  }
  const localTime = text(source.localTime, 'localTime', { max: 16 });
  if (!LOCAL_TIME.test(localTime)) fail('localTime is invalid', { code: 'invalid_input', status: 400 });
  const timeZone = text(source.timeZone, 'timeZone', { max: 64 });
  const value = { provider: 'x', accountId, body, imageRefs: [...imageRefs], localTime, timeZone };
  if (requireId || source.id !== undefined) value.id = uuid(source.id, 'id');
  if (source.revision !== undefined) value.revision = revision(source.revision);
  return value;
}

function postId(input) {
  return uuid(object(input, 'input').id, 'id');
}

/**
 * Adapter for the existing Noah SNS routes. It does not call X directly. The
 * backend still checks sign-in, owner scope, X readiness, provider limits and
 * approval before accepting a write.
 */
export function createXAdapter(options = {}) {
  const api = client(options);
  const readAccounts = () => api.get(endpoints.xAccounts);
  const readPosts = () => api.get(endpoints.xPosts);
  const makeUuid = options.uuid;
  const scope = (supplied) => scopeFrom(readAccounts, supplied);

  return {
    async accounts() { return readAccounts(); },
    async posts() { return readPosts(); },
    /** Returns a same-origin URL. The caller decides whether to navigate. */
    connectUrl() { return api.url(endpoints.xConnect); },
    async createDraft(input, { ownerScope: suppliedScope } = {}) {
      const post = postInput(input);
      const id = uuid(post.id, 'id', { generate: true, make: makeUuid });
      delete post.id;
      return api.post(endpoints.xPosts, { action: 'create', id, post }, await scope(suppliedScope));
    },
    async editDraft(input, { ownerScope: suppliedScope } = {}) {
      const post = postInput(input, { requireId: true });
      const id = postId(post), currentRevision = revision(post.revision);
      delete post.id;
      delete post.revision;
      return api.post(endpoints.xPosts, { action: 'edit', id, revision: currentRevision, post }, await scope(suppliedScope));
    },
    async schedule(input, { ownerScope: suppliedScope } = {}) {
      const value = object(input, 'input');
      if (value.confirm !== true) fail('schedule requires an explicit confirm:true', { code: 'explicit_confirmation_required', status: 400 });
      const snapshotSha256 = text(value.snapshotSha256, 'snapshotSha256', { max: 64 });
      if (!HEX_256.test(snapshotSha256)) fail('snapshotSha256 is invalid', { code: 'invalid_input', status: 400 });
      return api.post(endpoints.xPosts, {
        action: 'schedule', id: postId(value), revision: revision(value.revision), snapshotSha256,
        confirmation: POST_CONFIRMATION,
      }, await scope(suppliedScope));
    },
    async cancel(input, { ownerScope: suppliedScope } = {}) {
      const value = object(input, 'input');
      return api.post(endpoints.xPosts, { action: 'cancel', id: postId(value), revision: revision(value.revision) }, await scope(suppliedScope));
    },
  };
}

/**
 * Adapter for Eve's existing Telegram link route. It only manages the
 * owner-confirmed link; Telegram webhook delivery remains server-side. The
 * returned deep-link URL is data for the caller to show/open explicitly.
 */
export function createTelegramAdapter(options = {}) {
  const api = client(options);
  const readStatus = () => api.get(endpoints.telegramLink);
  const scope = (supplied) => scopeFrom(readStatus, supplied);

  return {
    async status() { return readStatus(); },
    async begin({ ownerScope: suppliedScope } = {}) {
      return api.post(endpoints.telegramLink, { action: 'begin' }, await scope(suppliedScope));
    },
    async confirm(input, { ownerScope: suppliedScope } = {}) {
      const value = object(input, 'input');
      const version = uuid(value.version, 'version');
      const code = text(value.code, 'code', { max: 6 });
      if (!/^\d{6}$/u.test(code)) fail('code must be six digits', { code: 'invalid_input', status: 400 });
      return api.post(endpoints.telegramLink, { action: 'confirm', version, code }, await scope(suppliedScope));
    },
    async revoke(input, { ownerScope: suppliedScope } = {}) {
      const value = object(input, 'input');
      return api.post(endpoints.telegramLink, { action: 'revoke', version: uuid(value.version, 'version') }, await scope(suppliedScope));
    },
    unlink(input, options) { return this.revoke(input, options); },
    /**
     * 09's safe public-material boundary. It records only material supplied by
     * the caller; it never logs in, fetches a Telegram channel, or claims a URL
     * was read. `evidence.mjs` can consume the returned materials locally.
     */
    preparePublicMaterials(materials) { return prepareTelegramMaterials(materials); },
  };
}

export function prepareTelegramMaterials(materials) {
  if (!Array.isArray(materials)) fail('materials must be an array', { code: 'invalid_input', status: 400 });
  return {
    source: 'telegram-public-materials',
    access: 'provided-only',
    externalFetched: false,
    autoCollected: false,
    materials: clone(materials),
  };
}

export function createSocialAdapters(options = {}) {
  return { x: createXAdapter(options), telegram: createTelegramAdapter(options) };
}
