/**
 * Eve に「足りない道を作って」と本人が押した頼みの保存（task 176 §7,
 * task 177 §1）。個人の言葉は本人の行だけに残り、GET の応答から owner
 * と person hash は落とす。D1 には保存しない。
 */

import { eveNeedRequest, EveNeedRequestError, type EveNeedRequest } from './eve-need-birth.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { sha256Hex } from './noah-connect-requirements.ts';

export const EVE_NEED_REQUEST_KEY = 'eve/need-requests/v1.json';
export const EVE_NEED_REQUEST_LIMITS = Object.freeze({ days: 30, records: 5_000, bodyBytes: 2_048 });

type StoredRequest = EveNeedRequest;
type RequestFile = { schema: 'eve-need-requests/1'; requests: StoredRequest[] };

export type EveNeedRequestBucket = {
  get(key: string): Promise<{ etag: string; text(): Promise<string> } | null>;
  put(key: string, value: string, options: { onlyIf: { etagMatches: string } | { etagDoesNotMatch: string }; httpMetadata?: { contentType: string } }): Promise<unknown>;
};

export const eveNeedPerson = (owner: string) => sha256Hex(`eve-need-requests/1:${owner}`);

function canonicalStored(value: unknown): StoredRequest | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some((key) => !new Set(['person', 'at', 'brief', 'sensitive', 'signature', 'frame', 'missing']).has(key))) return null;
  if (typeof input.person !== 'string' || !/^[a-f0-9]{64}$/u.test(input.person) || !Number.isFinite(input.at)) return null;
  try {
    const parsed = eveNeedRequest({ signature: input.signature, brief: input.brief, sensitive: input.sensitive, ...(Object.hasOwn(input, 'frame') ? { frame: input.frame } : {}), ...(Object.hasOwn(input, 'missing') ? { missing: input.missing } : {}) });
    return { ...parsed, person: input.person, at: input.at as number };
  } catch {
    return null;
  }
}

function parseFile(text: string | null): RequestFile {
  if (!text) return { schema: 'eve-need-requests/1', requests: [] };
  try {
    const value = JSON.parse(text) as Partial<RequestFile>;
    return { schema: 'eve-need-requests/1', requests: value.schema === 'eve-need-requests/1' && Array.isArray(value.requests) ? value.requests.flatMap((item) => {
      const parsed = canonicalStored(item);
      return parsed ? [parsed] : [];
    }) : [] };
  } catch { return { schema: 'eve-need-requests/1', requests: [] }; }
}

const ageLimit = (at: number, now: number) => at <= now && now - at < EVE_NEED_REQUEST_LIMITS.days * 86_400_000;
const requestKey = (request: Pick<EveNeedRequest, 'person' | 'signature' | 'brief' | 'at'>) =>
  `${request.person}\u0000${request.signature.join(',')}\u0000${request.brief}\u0000${Math.floor(request.at / 86_400_000)}`;

export function eveNeedRequestView(requests: readonly StoredRequest[], now = Date.now()): Omit<EveNeedRequest, 'person'>[] {
  return requests.filter((request) => ageLimit(request.at, now)).sort((a, b) => b.at - a.at).slice(0, EVE_NEED_REQUEST_LIMITS.records).map(({ person: _person, ...request }) => request);
}

export function createEveNeedRequestStore(bucket: EveNeedRequestBucket, now: () => number = Date.now) {
  async function read() {
    const object = await bucket.get(EVE_NEED_REQUEST_KEY);
    return { etag: object?.etag ?? null, file: parseFile(object ? await object.text() : null) };
  }
  async function requestsFor(owner: string) {
    const person = await eveNeedPerson(owner);
    // The view deliberately has no person. Filtering is done before exposing it.
    const raw = (await read()).file.requests.filter((request) => request.person === person);
    return eveNeedRequestView(raw, now());
  }
  async function record(owner: string, value: unknown): Promise<boolean> {
    const parsed = eveNeedRequest(value);
    const person = await eveNeedPerson(owner);
    const at = now();
    const entry: StoredRequest = { ...parsed, person, at };
    const key = requestKey(entry);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { etag, file } = await read();
      const live = file.requests.filter((request) => ageLimit(request.at, at));
      if (live.some((request) => requestKey(request) === key)) return true;
      const next: RequestFile = { schema: 'eve-need-requests/1', requests: [entry, ...live].sort((a, b) => b.at - a.at).slice(0, EVE_NEED_REQUEST_LIMITS.records) };
      const saved = await bucket.put(EVE_NEED_REQUEST_KEY, JSON.stringify(next), {
        onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: '*' },
        httpMetadata: { contentType: 'application/json' },
      });
      if (saved) return true;
    }
    return false;
  }
  return { read, requestsFor, record };
}

const json = (value: unknown, status = 200) => Response.json(value, {
  status,
  headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' },
});

export function createEveNeedRequestsApi(deps: {
  authenticate: (request: Request) => Promise<string>;
  bucket?: EveNeedRequestBucket | null;
  now?: () => number;
}) {
  return async (request: Request) => {
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      if (!deps.bucket) return json({ error: 'Eve の頼みの保存先は、まだ使えません。' }, 503);
      let owner: string;
      try { owner = await deps.authenticate(request); } catch { return json({ error: 'Eve に頼むには、サインインしてください。' }, 401); }
      const url = new URL(request.url);
      const scope = await ownerScopeFor(owner);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== scope) return json({ error: 'アカウントが変わりました。再読込してください。' }, 409);
      const store = createEveNeedRequestStore(deps.bucket, deps.now);
      if (request.method === 'GET') return json({ requests: await store.requestsFor(owner), ownerScope: scope });
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: '同じNoahから操作してください。' }, 403);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで頼んでください。' }, 415);
      const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, EVE_NEED_REQUEST_LIMITS.bodyBytes)));
      if (!await store.record(owner, body)) return json({ error: '同時に頼まれたので、少し待ってからもう一度押してください。' }, 409);
      return json({ recorded: true, requests: await store.requestsFor(owner), ownerScope: scope });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof EveNeedRequestError) return json({ error: error.message }, 400);
      if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: '入力形式を確認してください。' }, 400);
      return json({ error: 'Eve の頼みを保存できません。少し待ってから再試行してください。' }, 503);
    }
  };
}
