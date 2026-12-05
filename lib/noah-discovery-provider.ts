import { noahSha256 } from './noah-agent-upload.ts';
import { looksLikeNoahSecret } from './noah-connect-requirements.ts';
import { canonicalOperationValue } from './noah-operation-contract.mjs';
export type DiscoveryProvider = 'github' | 'huggingface';
export type DiscoveryMetadata = {
  provider: DiscoveryProvider;
  externalId: string;
  repository: string;
  url: string;
  name: string;
  summary: string;
  authorId: string;
  author: string;
  tags: string[];
  license: string | null;
  commit: string | null;
  language: string | null;
  sdk: string | null;
  metrics?: { stars?: number; likes?: number };
};
export type DiscoveryKnown = {
  id: string;
  external_id: string;
  repository: string;
};
export class DiscoveryFailure extends Error {
  code:
    | 'rate_limited'
    | 'unavailable'
    | 'invalid_response'
    | 'capacity'
    | 'lease_lost';
  retryAt?: number;
  /** どの段（search・detail・ref）で、何が起きたか（HTTP の状態の数・timeout・network・本文の途中の切断と、決まった形のエラー名）。URL・本文・鍵・例外の文は入れない。 */
  detail?: string;
  constructor(code: DiscoveryFailure['code'], retryAt?: number, detail?: string) {
    super(code);
    this.code = code;
    this.retryAt = retryAt;
    this.detail = detail;
  }
}
/**
 * 1 件の詳細で、その候補が今は公開の物として無いと分かる応答。名前の変更・移転（3xx。手動の redirect なので追わない）・
 * 法的な理由で見せない（451）。検索の一覧（1 件目の要求）では、今までどおり unavailable にする。
 */
const DETAIL_GONE = [301, 302, 303, 307, 308, 404, 410, 451];
/** 既定のブランチの参照で、固定する commit が無いと分かる応答。空のリポジトリ（409）は候補にしない。 */
const REF_EMPTY = [409];
const REF_NONE = [301, 302, 303, 307, 308, 404, 410, 451];
/** 1 件だけを飛ばしてよい失敗: 1 件の詳細・参照が、HTTP の状態（5xx など）で落ちた時。通信の切断・時間切れは源の失敗のまま。 */
const ONE_CANDIDATE = /^(?:detail|ref):\d{3}$/;
/**
 * 失敗の記録に足す、決まった形の短い名前だけ（ECONNRESET・UND_ERR_CONNECT_TIMEOUT・collector_address_blocked・
 * ERR_SQLITE_ERROR と SQLite の番号など）。例外の文（URL・本文が入りうる）は入れず、形に合わない物は何も足さない。
 */
export function discoveryErrorCode(e: unknown) {
  const field = (value: unknown, key: string) =>
      value && typeof value === 'object'
        ? (value as Record<string, unknown>)[key]
        : undefined,
    pick = (value: unknown, pattern: RegExp) =>
      typeof value === 'string' &&
      pattern.test(value) &&
      !looksLikeNoahSecret(value)
        ? value
        : '',
    cause = field(e, 'cause'),
    constant = /^[A-Z][A-Z0-9_]{1,39}$/,
    name = /^(?!(?:Type)?Error$)[A-Za-z]{2,40}$/,
    code =
      pick(field(cause, 'code'), constant) ||
      pick(field(e, 'code'), constant) ||
      pick(field(cause, 'message'), /^[a-z][a-z_]{2,39}$/) ||
      pick(field(cause, 'name'), name) ||
      pick(field(e, 'name'), name),
    sqlite = field(e, 'errcode');
  return `${code ? `:${code}` : ''}${Number.isSafeInteger(sqlite) ? `:${String(sqlite)}` : ''}`;
}
export const discoverySources = [
  {
    id: 'github' as const,
    label: 'GitHub · ai-agentタグ',
    url: 'https://api.github.com/search/repositories?q=topic%3Aai-agent%20fork%3Afalse%20archived%3Afalse&sort=updated&order=desc&per_page=10',
  },
  {
    id: 'huggingface' as const,
    label: 'Hugging Face · AgentのSpace',
    url: 'https://huggingface.co/api/spaces?search=agent&sort=lastModified&direction=-1&limit=10&full=true',
  },
];
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown, limit: number) =>
  typeof value === 'string'
    ? Array.from(value)
        .filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127)
        .join('')
        .trim()
        .slice(0, limit)
    : '';
const repository = (value: unknown) =>
  typeof value === 'string' &&
  /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}\/[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(
    value,
  )
    ? value
    : null;
const sha = (value: unknown) =>
  typeof value === 'string' && /^[a-f0-9]{40}$/.test(value) ? value : null;
const tags = (values: unknown) =>
  Array.isArray(values)
    ? [
        ...new Set(
          values
            .map((x) => text(x, 80).normalize('NFKC').toLowerCase())
            .filter(Boolean),
        ),
      ]
        .sort()
        .slice(0, 20)
    : [];
export const discoveryDigest = (value: unknown) =>
  noahSha256(new TextEncoder().encode(canonicalOperationValue(value)));
export async function discoveryIdentity(
  provider: DiscoveryProvider,
  externalId: string,
) {
  return (
    'discovery-' + (await discoveryDigest([provider, externalId])).slice(0, 24)
  );
}
export function normalizeDiscovery(
  provider: DiscoveryProvider,
  value: unknown,
  commit: unknown = null,
): DiscoveryMetadata | null {
  const v = object(value),
    repo = repository(provider === 'github' ? v.full_name : v.id);
  if (
    !repo ||
    v.private !== false ||
    v.gated ||
    v.disabled ||
    v.archived ||
    (provider === 'github' && v.fork)
  )
    return null;
  const owner = repo.split('/')[0];
  let externalId: string;
  if (provider === 'github') {
    if (!Number.isSafeInteger(v.id) || Number(v.id) <= 0) return null;
    externalId = String(v.id);
  } else {
    if (typeof v._id !== 'string' || !/^[a-f0-9]{24}$/.test(v._id)) return null;
    externalId = v._id;
  }
  const card = object(v.cardData),
    license = text(
      provider === 'github' ? object(v.license).spdx_id : card.license,
      100,
    );
  return {
    provider,
    externalId,
    repository: repo,
    url: `https://${provider === 'github' ? 'github.com/' : 'huggingface.co/spaces/'}${repo}`,
    name:
      text(provider === 'github' ? v.name : card.title, 160) ||
      repo.split('/')[1],
    summary: text(
      provider === 'github' ? v.description : card.short_description,
      1000,
    ),
    authorId: `${provider}:${owner.toLowerCase()}`,
    author: owner,
    tags: tags(provider === 'github' ? v.topics : v.tags),
    license:
      !license || ['NOASSERTION', 'other'].includes(license) ? null : license,
    commit: sha(provider === 'github' ? commit : v.sha),
    language: text(v.language, 80) || null,
    sdk: provider === 'huggingface' ? text(v.sdk, 80) || null : null,
    ...(provider === 'github' && Number.isSafeInteger(v.stargazers_count) && Number(v.stargazers_count) >= 0 ? { metrics: { stars: Number(v.stargazers_count) } } : {}),
    ...(provider === 'huggingface' && Number.isSafeInteger(v.likes) && Number(v.likes) >= 0 ? { metrics: { likes: Number(v.likes) } } : {}),
  };
}
async function boundedJson(response: Response) {
  if (Number(response.headers.get('content-length')) > 1048576) {
    await response.body?.cancel();
    throw new DiscoveryFailure('invalid_response');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new DiscoveryFailure('invalid_response');
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.length;
    if (size > 1048576) {
      await reader.cancel();
      throw new DiscoveryFailure('invalid_response');
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.length;
  }
  try {
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes),
    ) as unknown;
  } catch {
    throw new DiscoveryFailure('invalid_response');
  }
}
export async function collectDiscoverySource(input: {
  provider: DiscoveryProvider;
  etag: string | null;
  known: DiscoveryKnown[];
  fetcher?: typeof fetch;
  now?: () => number;
  onCandidate: (value: DiscoveryMetadata) => Promise<void>;
  onWithdrawn: (id: string) => Promise<void>;
}) {
  const source = discoverySources.find((s) => s.id === input.provider);
  if (!source) throw new DiscoveryFailure('invalid_response');
  const now = input.now ?? Date.now,
    signal = AbortSignal.timeout(20000),
    fetcher = input.fetcher ?? fetch;
  let calls = 0,
    observed = 0,
    withdrawn = 0;
  async function request(url: string, etag?: string | null, step: 'search' | 'detail' | 'ref' = 'search', pass: readonly number[] = []) {
    if (++calls > 32) throw new DiscoveryFailure('invalid_response');
    let response: Response;
    try {
      response = await fetcher(url, {
        redirect: 'manual',
        signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Noah-Public-Discovery/1',
          ...(input.provider === 'github'
            ? { 'X-GitHub-Api-Version': '2026-03-10' }
            : {}),
          ...(etag ? { 'If-None-Match': etag } : {}),
        },
      });
    } catch (e) {
      throw new DiscoveryFailure(
        'unavailable',
        undefined,
        signal.aborted
          ? `${step}:timeout`
          : `${step}:network${discoveryErrorCode(e)}`,
      );
    }
    if ([403, 429].includes(response.status)) {
      const retry = response.headers.get('retry-after'),
        seconds =
          retry && /^\d+$/.test(retry)
            ? Number(retry) * 1000
            : retry
              ? Date.parse(retry) - now()
              : 0,
        reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
      const retryAt = Math.min(
        now() + 86400000,
        Math.max(
          now() + 60000,
          now() + (Number.isFinite(seconds) ? seconds : 0),
          Number.isFinite(reset) ? reset : 0,
        ),
      );
      await response.body?.cancel();
      throw new DiscoveryFailure('rate_limited', retryAt, `${step}:${response.status}`);
    }
    if ([304, 404, 410, ...pass].includes(response.status)) {
      await response.body?.cancel();
      return { status: response.status, data: null, etag: null };
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new DiscoveryFailure('unavailable', undefined, `${step}:${response.status}`);
    }
    const tag = response.headers.get('etag');
    let data: unknown;
    try {
      data = await boundedJson(response);
    } catch (e) {
      if (e instanceof DiscoveryFailure) throw e;
      // 本文の途中で切れた（時間切れ・接続の切断）。前は保存の側で、段の分からない unavailable になっていた。
      throw new DiscoveryFailure(
        'unavailable',
        undefined,
        signal.aborted
          ? `${step}:body-timeout`
          : `${step}:body-network${discoveryErrorCode(e)}`,
      );
    }
    return {
      status: response.status,
      data,
      etag: tag && tag.length <= 200 && !/[\r\n]/.test(tag) ? tag : null,
    };
  }
  const listing = await request(source.url, input.etag);
  if ([404, 410].includes(listing.status))
    throw new DiscoveryFailure('unavailable', undefined, `search:${listing.status}`);
  const values =
    listing.status === 304
      ? []
      : input.provider === 'github'
        ? object(listing.data).items
        : listing.data;
  if (
    !Array.isArray(values) ||
    values.length > 10 ||
    (input.provider === 'github' &&
      listing.status !== 304 &&
      object(listing.data).incomplete_results === true)
  )
    throw new DiscoveryFailure('invalid_response');
  const entries = new Map<
    string,
    { repo: string; value?: Record<string, unknown>; known?: DiscoveryKnown }
  >();
  for (const raw of values) {
    const v = object(raw),
      repo = repository(input.provider === 'github' ? v.full_name : v.id);
    if (!repo) continue;
    const id = input.provider === 'github' ? String(v.id) : String(v._id);
    if (entries.has(id)) continue;
    entries.set(id, { repo, value: v });
  }
  for (const old of input.known.slice(0, 3)) {
    if (!repository(old.repository)) continue;
    const exists = entries.get(old.external_id);
    if (exists) exists.known = old;
    else entries.set(old.external_id, { repo: old.repository, known: old });
  }
  /** 1 件を確かめて、候補として保存したか（observed）、取り下げたか（withdrawn）を返す。 */
  async function check(expectedId: string, entry: { repo: string }) {
    const withdraw = async () => {
      await input.onWithdrawn(
        await discoveryIdentity(input.provider, expectedId),
      );
      return 'withdrawn' as const;
    };
    // Search results may lag visibility changes. Confirm the individual resource
    // before treating it as a currently public candidate.
    const url =
      input.provider === 'github'
        ? `https://api.github.com/repos/${entry.repo}`
        : `https://huggingface.co/api/spaces/${entry.repo}`;
    // 1 件の名前の変更・移転・法的な非表示で、源全体を止めない（その候補だけを外す）。
    const detail = await request(url, null, 'detail', DETAIL_GONE);
    if (DETAIL_GONE.includes(detail.status)) return withdraw();
    const value = object(detail.data);
    const actualId =
      input.provider === 'github' ? String(value.id) : String(value._id);
    if (actualId !== expectedId) return withdraw();
    let commit: unknown = null;
    if (
      input.provider === 'github' &&
      value.private === false &&
      !value.archived &&
      !value.disabled &&
      !value.fork
    ) {
      const branch = value.default_branch;
      if (
        typeof branch === 'string' &&
        branch.length <= 100 &&
        /^[a-zA-Z0-9_./-]+$/.test(branch) &&
        !branch.includes('..')
      ) {
        const ref = await request(
          `https://api.github.com/repos/${entry.repo}/git/ref/heads/${branch.split('/').map(encodeURIComponent).join('/')}`,
          null,
          'ref',
          [...REF_EMPTY, ...REF_NONE],
        );
        // 空のリポジトリ（中身が無い）は候補にしない。
        if (REF_EMPTY.includes(ref.status)) return withdraw();
        commit = object(object(ref.data).object).sha;
      }
    }
    const metadata = normalizeDiscovery(input.provider, value, commit);
    if (!metadata) return withdraw();
    await input.onCandidate(metadata);
    return 'observed' as const;
  }
  // 1 件の詳細・参照が HTTP の状態（5xx など）で落ちた時は、その 1 件だけを飛ばして残りを続ける（取り下げず、前の版を残す）。
  // 確認が古い順の既知の候補は同じ物が毎回先頭に来るので、1 件で源全体を止めると止まり続ける。全部が落ちた時だけ源の失敗にする。
  const skipped: string[] = [];
  let listingSkipped = false;
  for (const [expectedId, entry] of entries) {
    try {
      if ((await check(expectedId, entry)) === 'withdrawn') withdrawn++;
      else observed++;
    } catch (e) {
      if (
        !(e instanceof DiscoveryFailure) ||
        e.code !== 'unavailable' ||
        !ONE_CANDIDATE.test(e.detail ?? '')
      )
        throw e;
      skipped.push(String(e.detail));
      if (entry.value) listingSkipped = true;
    }
  }
  if (skipped.length && !observed && !withdrawn)
    throw new DiscoveryFailure('unavailable', undefined, skipped[0]);
  return {
    // 飛ばした中に検索の一覧の物があれば、ETag を残さない（次の回に一覧を取り直して、もう一度確かめる）。
    etag: listingSkipped
      ? null
      : listing.status === 304
        ? input.etag
        : listing.etag,
    observed,
    withdrawn,
    calls,
    skipped,
  };
}
