/**
 * Eve に「足りない道を作って」と本人が押した頼みの保存（task 176 §7,
 * task 177 §1）。個人の言葉は本人の行だけに残り、GET の応答から owner
 * と person hash は落とす。D1 には保存しない。
 *
 * 置き場は、人ごとのファイル（eve/need-requests/v2/<本人の印>.json）。全員で 1 つだった古いファイル（v1.json）は、読むだけにして消さない。
 * 作る処理（lib/eve-need-builder.ts）が開いている時だけ、保存した頼みを作る列へ入れ、本人の分の様子を返す。
 */

import { EVE_NEED_BRIEF_CHARS, eveNeedRequest, EveNeedRequestError, type EveNeedRequest } from './eve-need-birth.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import { eveNeedBuildAnswer, type EveNeedBuildAction, type EveNeedBuildView } from './eve-need-offer.ts';

export const EVE_NEED_REQUEST_KEY = 'eve/need-requests/v1.json';
/** 人ごとの置き場。person は本人の印（eveNeedPerson）。 */
export const eveNeedRequestFile = (person: string) => `eve/need-requests/v2/${person}.json`;
/** personRecords（1 人のファイルに残す数）と attempts（ぶつかった時に書き直す回数）は候補。変えるのは本人。 */
export const EVE_NEED_REQUEST_LIMITS = Object.freeze({ days: 30, records: 5_000, personRecords: 300, bodyBytes: 2_048, attempts: 8 });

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
  // 文は、受け取った時に長さを見てから NFKC でそろえる。「㌔」などは、そろえると長くなるので、ここでは長さで捨てない（捨てると頼みが消える）。
  const brief = input.brief;
  if (typeof brief !== 'string') return null;
  try {
    const parsed = eveNeedRequest({ signature: input.signature, brief: brief.slice(0, EVE_NEED_BRIEF_CHARS), sensitive: input.sensitive, ...(Object.hasOwn(input, 'frame') ? { frame: input.frame } : {}), ...(Object.hasOwn(input, 'missing') ? { missing: input.missing } : {}) });
    return { ...parsed, brief, person: input.person, at: input.at as number };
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
/** 保存する時に残す物。時計が少し進んだ別の番が先に書いた頼みも残す（未来の時刻だからと捨てると、消えてしまう）。 */
const keepable = (at: number, now: number) => now - at < EVE_NEED_REQUEST_LIMITS.days * 86_400_000;
/** ぶつかった後に待つ、ばらばらの短い時間。同じ人の頼みが、そろってぶつかり続けないようにする。 */
const pause = (attempt: number) => new Promise<void>((done) => { setTimeout(done, Math.random() * 20 * 2 ** attempt); });
const requestKey = (request: Pick<EveNeedRequest, 'person' | 'signature' | 'brief' | 'at'>) =>
  `${request.person}\u0000${request.signature.join(',')}\u0000${request.brief}\u0000${Math.floor(request.at / 86_400_000)}`;

export function eveNeedRequestView(requests: readonly StoredRequest[], now = Date.now()): Omit<EveNeedRequest, 'person'>[] {
  return requests.filter((request) => ageLimit(request.at, now)).sort((a, b) => b.at - a.at).slice(0, EVE_NEED_REQUEST_LIMITS.records).map(({ person: _person, ...request }) => request);
}

export function createEveNeedRequestStore(bucket: EveNeedRequestBucket, now: () => number = Date.now) {
  async function read(file = EVE_NEED_REQUEST_KEY) {
    const object = await bucket.get(file);
    return { etag: object?.etag ?? null, file: parseFile(object ? await object.text() : null) };
  }
  /** 本人の頼み。人ごとのファイルと、古いファイルの本人の分を、重なりを除いて合わせる。 */
  async function own(person: string): Promise<StoredRequest[]> {
    const [mine, old] = await Promise.all([read(eveNeedRequestFile(person)), read()]);
    const seen = new Set<string>();
    return [...mine.file.requests, ...old.file.requests].filter((request) => {
      const key = requestKey(request);
      return request.person === person && !seen.has(key) && !!seen.add(key);
    });
  }
  async function requestsFor(owner: string) {
    // The view deliberately has no person. Filtering is done before exposing it.
    return eveNeedRequestView(await own(await eveNeedPerson(owner)), now());
  }
  /** 頼みを保存する。保存した（または、もうある）時は、その頼みと、指す鍵を返す。ぶつかり続けた時は null。 */
  async function record(owner: string, value: unknown): Promise<{ request: StoredRequest; key: string } | null> {
    const parsed = eveNeedRequest(value);
    const person = await eveNeedPerson(owner), file = eveNeedRequestFile(person);
    const at = now();
    const entry: StoredRequest = { ...parsed, person, at };
    const key = requestKey(entry);
    for (let attempt = 0; attempt < EVE_NEED_REQUEST_LIMITS.attempts; attempt += 1) {
      const { etag, file: current } = await read(file);
      const live = current.requests.filter((request) => request.person === person && keepable(request.at, at));
      const same = live.find((request) => requestKey(request) === key);
      if (same) return { request: same, key: await sha256Hex(key) };
      const next: RequestFile = { schema: 'eve-need-requests/1', requests: [entry, ...live].sort((a, b) => b.at - a.at).slice(0, EVE_NEED_REQUEST_LIMITS.personRecords) };
      const saved = await bucket.put(file, JSON.stringify(next), {
        onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: '*' },
        httpMetadata: { contentType: 'application/json' },
      });
      if (saved) return { request: entry, key: await sha256Hex(key) };
      if (attempt + 1 < EVE_NEED_REQUEST_LIMITS.attempts) await pause(attempt);
    }
    return null;
  }
  /** 作る番が、表の request_key から頼みを読む。人ごとのファイルだけを見る。 */
  async function keyed(owner: string): Promise<Map<string, StoredRequest>> {
    const person = await eveNeedPerson(owner);
    const requests = (await read(eveNeedRequestFile(person))).file.requests.filter((request) => request.person === person);
    return new Map(await Promise.all(requests.map(async (request) => [await sha256Hex(requestKey(request)), request] as const)));
  }
  return { read, requestsFor, record, keyed };
}

const json = (value: unknown, status = 200) => Response.json(value, {
  status,
  headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' },
});

export type EveNeedBuilderDesk = {
  /** 待ち・進行中・差し出し中の行がある（今できた・もうある）時は true。同じ日にもう終わっていて、足せなかった時は false。 */
  enqueue(owner: string, saved: { request: EveNeedRequest; key: string }): Promise<boolean>;
  views(owner: string): Promise<EveNeedBuildView[]>;
  answer(owner: string, id: string, action: EveNeedBuildAction): Promise<boolean>;
};

export function createEveNeedRequestsApi(deps: {
  authenticate: (request: Request) => Promise<string>;
  bucket?: EveNeedRequestBucket | null;
  now?: () => number;
  /** 作る処理。設定 EVE_NEED_BUILDER が閉じている時は渡さない（返事の形も、今までと同じ）。 */
  builder?: EveNeedBuilderDesk | null;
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
      const builder = deps.builder;
      const present = async () => ({ requests: await store.requestsFor(owner), ownerScope: scope, ...(builder ? { builder: true, builds: await builder.views(owner) } : {}) });
      // 届いた物だけを読む画面（builds=1）には、作る処理が閉じている間、R2 を読まずに返す。
      if (request.method === 'GET' && !builder && url.searchParams.get('builds') === '1') return json({ ownerScope: scope, builder: false });
      if (request.method === 'GET') return json(await present());
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: '同じNoahから操作してください。' }, 403);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで頼んでください。' }, 415);
      const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, EVE_NEED_REQUEST_LIMITS.bodyBytes)));
      const answer = builder ? eveNeedBuildAnswer(body) : null;
      if (builder && answer) {
        if (!await builder.answer(owner, answer.id, answer.action)) return json({ error: 'もう答えた物か、見つからない物です。読み直してください。' }, 409);
        return json({ answered: true, ...await present() });
      }
      const saved = await store.record(owner, body);
      if (!saved) return json({ error: '同時に頼まれたので、少し待ってからもう一度押してください。' }, 409);
      const tomorrow = builder ? !await builder.enqueue(owner, saved) : false;
      return json({ recorded: true, ...(tomorrow ? { tomorrow: true } : {}), ...await present() });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof EveNeedRequestError) return json({ error: error.message }, 400);
      if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: '入力形式を確認してください。' }, 400);
      return json({ error: 'Eve の頼みを保存できません。少し待ってから再試行してください。' }, 503);
    }
  };
}
