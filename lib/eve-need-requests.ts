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
  if (Object.keys(input).some((key) => !new Set(['person', 'at', 'brief', 'sensitive', 'signature', 'frame', 'missing', 'keyVersion']).has(key))) return null;
  if ((input.keyVersion !== undefined && input.keyVersion !== 2) || typeof input.person !== 'string' || !/^[a-f0-9]{64}$/u.test(input.person) || !Number.isFinite(input.at)) return null;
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

const unreadable = () => new NoahAgentError('保存した頼みを読み取れません。少し待ってからもう一度お試しください。', 503);
function parseFile(text: string | null, legacyPerson?: string): RequestFile {
  if (text === null) return { schema: 'eve-need-requests/1', requests: [] };
  let value: { schema?: unknown; requests?: unknown } | null;
  try { value = JSON.parse(text) as typeof value; } catch { throw unreadable(); }
  if (value?.schema !== 'eve-need-requests/1' || !Array.isArray(value.requests)) throw unreadable();
  const requests: StoredRequest[] = [];
  for (const item of value.requests as unknown[]) {
    // 読み取り専用の共有ファイルは、本人の行だけを確認して、読める物を引き継ぐ。
    if (legacyPerson !== undefined && (!item || typeof item !== 'object' || !('person' in item) || item.person !== legacyPerson)) continue;
    const parsed = canonicalStored(item);
    if (parsed) requests.push(parsed);
    else if (legacyPerson === undefined) throw unreadable();
  }
  return { schema: 'eve-need-requests/1', requests };
}

const ageLimit = (at: number, now: number) => at <= now && now - at < EVE_NEED_REQUEST_LIMITS.days * 86_400_000;
/** 保存する時に残す物。時計が少し進んだ別の番が先に書いた頼みも残す（未来の時刻だからと捨てると、消えてしまう）。 */
const keepable = (at: number, now: number) => now - at < EVE_NEED_REQUEST_LIMITS.days * 86_400_000;
/** ぶつかった後に待つ、ばらばらの短い時間。同じ人の頼みが、そろってぶつかり続けないようにする。 */
const pause = (attempt: number) => new Promise<void>((done) => { setTimeout(done, Math.random() * 20 * 2 ** attempt); });
const originalKey = (request: StoredRequest) =>
  `${request.person}\u0000${request.signature.join(',')}\u0000${request.brief}\u0000${Math.floor(request.at / 86_400_000)}`;
/** 期限後に、本人が渡し直した内容が元の版と同じか照合する。古い鍵は、範囲や慎重さの欄を照合できない。 */
const canonicalKey = (request: EveNeedRequest, at: number) =>
  JSON.stringify([2, request.person, Math.floor(at / 86_400_000), request.signature, request.brief, request.sensitive,
    request.frame?.kind ?? null, request.frame?.stage ?? null, request.frame?.domain ?? null, request.frame?.period ?? null, request.frame?.bucket ?? null, request.missing ?? []]);
const requestKey = (request: StoredRequest) => canonicalKey(request, request.at);
export const eveNeedRenewalKey = (request: EveNeedRequest, day: string) => sha256Hex(canonicalKey(request, Date.parse(day)));
export const eveNeedRequestLive = (request: EveNeedRequest, now: number) => ageLimit(request.at, now);

export function eveNeedRequestView(requests: readonly StoredRequest[], now = Date.now()): Omit<EveNeedRequest, 'person'>[] {
  return requests.filter((request) => ageLimit(request.at, now)).sort((a, b) => b.at - a.at).slice(0, EVE_NEED_REQUEST_LIMITS.records).map(({ person: _person, ...request }) => request);
}

export function createEveNeedRequestStore(bucket: EveNeedRequestBucket, now: () => number = Date.now) {
  async function read(file = EVE_NEED_REQUEST_KEY, legacyPerson?: string) {
    const object = await bucket.get(file);
    return { etag: object?.etag ?? null, file: parseFile(object ? await object.text() : null, legacyPerson) };
  }
  /** 本人の頼み。人ごとのファイルと、古いファイルの本人の分を、重なりを除いて合わせる。 */
  async function own(person: string): Promise<StoredRequest[]> {
    const [mine, old] = await Promise.all([
      read(eveNeedRequestFile(person)),
      read(EVE_NEED_REQUEST_KEY, person).catch(() => null),
    ]);
    const seen = new Set<string>();
    return [...mine.file.requests, ...(old?.file.requests ?? [])].filter((request) => {
      const key = canonicalKey(request, request.at);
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
      if (current.requests.some((request) => request.person !== person)) throw unreadable();
      const live = current.requests.filter((request) => keepable(request.at, at));
      const same = live.find((request) => requestKey(request) === key);
      if (same) return { request: same, key: await sha256Hex(key) };
      // 作成設定を閉じている間も、過去に作られた参照が残る。期限内の本文を件数制限で押し出さない。
      if (live.length >= EVE_NEED_REQUEST_LIMITS.personRecords) {
        throw new NoahAgentError('保存できる頼みがいっぱいです。保存期限を過ぎてから、もう一度頼んでください。', 409);
      }
      const next: RequestFile = { schema: 'eve-need-requests/1', requests: [entry, ...live].sort((a, b) => b.at - a.at) };
      const saved = await bucket.put(file, JSON.stringify(next), {
        onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: '*' },
        httpMetadata: { contentType: 'application/json' },
      });
      if (saved) return { request: entry, key: await sha256Hex(key) };
      if (attempt + 1 < EVE_NEED_REQUEST_LIMITS.attempts) await pause(attempt);
    }
    return null;
  }
  /** 新旧の鍵で本人の本文を引く。古い鍵で条件が違う二つの行を区別できない場合は、どちらもその鍵に結ばない。 */
  async function keyed(owner: string, includeFuture = false): Promise<Map<string, StoredRequest>> {
    const person = await eveNeedPerson(owner);
    const { file } = await read(eveNeedRequestFile(person));
    const at = now();
    const requests = file.requests.filter((request) => request.person === person && (includeFuture ? keepable(request.at, at) : ageLimit(request.at, at)));
    const current = new Map<string, StoredRequest>();
    const aliases = new Map<string, string | null>();
    for (const request of requests) {
      const key = requestKey(request), old = originalKey(request);
      if (!current.has(key)) current.set(key, request);
      if (!aliases.has(old)) aliases.set(old, key);
      else if (aliases.get(old) !== key) aliases.set(old, null);
    }
    const entries = [
      ...current,
      ...Array.from(aliases, ([old, key]) => [old, key === null ? undefined : current.get(key)] as const),
    ];
    const hashed = await Promise.all(entries.map(async ([key, request]) => [await sha256Hex(key), request] as const));
    return new Map(hashed.filter((entry): entry is readonly [string, StoredRequest] => !!entry[1]));
  }
  return { read, requestsFor, record, keyed };
}

const json = (value: unknown, status = 200) => Response.json(value, {
  status,
  headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' },
});

export type EveNeedBuildCursor = { rank: number; createdAt: number; id: string };
const buildCursor = (build: EveNeedBuildView) => `${Number(build.state === 'failed' || build.state === 'accepted')}.${build.createdAt}.${build.id}`;
function readBuildCursor(value: string): EveNeedBuildCursor {
  // 以前の形式は ID のみで、発行時の並びを取り戻せない。
  if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value)) throw new NoahAgentError('頼みの一覧が変わりました。はじめから読み直してください。', 409);
  const match = /^([01])\.([0-9]{1,16})\.([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/u.exec(value);
  if (!match || !Number.isSafeInteger(Number(match[2]))) throw new NoahAgentError('次に読む位置を確認してください。', 400);
  return { rank: Number(match[1]), createdAt: Number(match[2]), id: match[3] };
}

export type EveNeedBuilderDesk = {
  /** 待ち・進行中・差し出し中の行がある（今できた・もうある）時は true。同じ日にもう終わっていて、足せなかった時は false。 */
  enqueue(owner: string, saved: { request: EveNeedRequest; key: string }): Promise<boolean>;
  views(owner: string, page?: { after?: EveNeedBuildCursor; limit: number }): Promise<EveNeedBuildView[]>;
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
      const present = async () => {
        const requests = await store.requestsFor(owner);
        if (!builder) return { requests, ownerScope: scope };
        const after = request.method === 'GET' ? url.searchParams.get('after') ?? undefined : undefined;
        const page = await builder.views(owner, { after: after ? readBuildCursor(after) : undefined, limit: 21 });
        const builds = page.slice(0, 20);
        return { requests, ownerScope: scope, builder: true, builds, ...(page.length > builds.length ? { nextBuild: buildCursor(builds.at(-1)!) } : {}) };
      };
      // 届いた物だけを読む画面（builds=1）には、作る処理が閉じている間、R2 を読まずに返す。
      if (request.method === 'GET' && !builder && url.searchParams.get('builds') === '1') return json({ ownerScope: scope, builder: false });
      if (request.method === 'GET') return json(await present());
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: '同じNoahから操作してください。' }, 403);
      // 相談からの工程作成は、作る処理が開いている時だけ受け取る。従来の保存専用の頼みは維持する。
      if (!builder && url.searchParams.get('requireBuilder') === '1') return json({ builder: false, error: '現在は自動作成を利用できません。' }, 503);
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
