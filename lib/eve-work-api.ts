import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import {
  ownerScopeFor,
  OWNER_SCOPE_HEADER,
  OWNER_CHANGED_MESSAGE,
} from './owner-intent.ts';
import { noahCloudId } from './noah-cloud-contract.ts';
import {
  compareRows,
  verifyComparison,
  validateRows,
  type Row,
  type Page,
  type ComparisonResult,
} from './eve-work-compare.ts';
import { readPublicPage, validBrowserEndpoint } from './eve-work-reader.ts';
import {
  advance,
  remaining,
  reserve,
  recentWork,
  resultFile,
  workView,
  type Store,
  type Stored,
} from './eve-work-store.ts';
import { boundedText } from '../services/noah-registration-browser/protocol.mjs';

type Options = {
  db: Store;
  authenticate: (request: Request) => Promise<string>;
  authorize: (
    owner: string,
    target: string,
    action: string,
    digest: string,
    confirmed: boolean,
  ) => Promise<void>;
  waitUntil: (promise: Promise<unknown>) => void;
  secret?: string;
  browserUrl?: string;
  browserKey?: string;
  computeUrl?: string;
  computeKey?: string;
  closed?: boolean;
};
const enc = new TextEncoder();
const planLifetime = 10 * 60_000;
const operation = 'eve-monthly-comparison';
const bad = (reason: string, status = 400): never => {
  throw new NoahAgentError(reason, status);
};
const reply = (body: object, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      Vary: 'Cookie, Authorization',
    },
  });
const missing = () => bad('この仕事を開けませんでした。', 404);

async function digest(o: Options, owner: string, id: string, rows: Row[]) {
  if (!o.secret)
    throw new NoahAgentError('クラウドの設定を確認できません。', 503);
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(o.secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const data = JSON.stringify([
    'eve.cloud-work/1',
    owner,
    id,
    rows,
    o.browserUrl || '',
    o.computeUrl || '',
  ]);
  const signature = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return Array.from(new Uint8Array(signature), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

function validComputeEndpoint(url?: string, key?: string) {
  return !!url && /^https:\/\/eve-work-compute\.[a-z0-9-]+\.workers\.dev\/?$/.test(url) && !!key && key.length >= 32;
}

async function compute(
  o: Options,
  rows: Row[],
  pages: Page[],
  deadline: number,
): Promise<ComparisonResult> {
  if (!o.computeUrl && !o.computeKey) return compareRows(rows, pages);
  if (!o.computeUrl || !validComputeEndpoint(o.computeUrl, o.computeKey))
    throw Error('compute configuration');
  const response = await fetch(new URL('/compare', o.computeUrl).href, {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(
      Math.max(1, Math.min(9000, deadline - Date.now())),
    ),
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + o.computeKey,
    },
    body: JSON.stringify({ rows, pages }),
  });
  if (response.status !== 200 || response.redirected) {
    await response.body?.cancel();
    throw Error('compute');
  }
  return JSON.parse(
    await boundedText(response, 128 * 1024),
  ) as ComparisonResult;
}

async function finishStop(o: Options, owner: string, id: string) {
  const [current] = await recentWork(o.db, owner, id);
  if (current?.eveCloudWork.state === 'stopping')
    await advance(o.db, owner, current, { state: 'stopped' });
}

// No agent-supplied executable or credentials enter a page. CAS on every
// transition prevents a late result from overwriting an accepted stop.
async function run(o: Options, owner: string, queued: Stored) {
  const { rows, planDigest, deadline } = queued.eveCloudWork;
  let job = await advance(o.db, owner, queued, { state: 'running' });
  if (!job) return finishStop(o, owner, queued.id);
  try {
    const check = async () => {
      if (Date.now() >= deadline) throw Error('deadline');
      await o.authorize(owner, operation, 'run', planDigest, true);
      const [latest] = await recentWork(o.db, owner, queued.id);
      if (
        latest?.revision !== job?.revision ||
        latest?.eveCloudWork.state !== 'running'
      )
        throw Error('stopped');
    };
    await check();
    const signal = AbortSignal.timeout(
      Math.max(
        1,
        Math.min(o.computeUrl ? 14500 : 19000, deadline - Date.now()),
      ),
    );
    const reads = new Map<string, Promise<Page>>();
    for (const row of rows)
      if (!reads.has(row.url)) {
        reads.set(
          row.url,
          readPublicPage(row.url, {
            signal,
            browserKey: o.browserKey,
            browserUrl: o.browserUrl,
          }),
        );
      }
    const pending = Promise.allSettled(reads.values());
    const pages: Page[] = [];
    for (const row of rows) {
      const page = await reads.get(row.url)!;
      pages.push(page);
      const interim = compareRows([row], [page]);
      if (!verifyComparison([row], [page], interim)) throw Error('evidence');
      const updated: Stored | null = await advance(o.db, owner, job, {
        results: [...job.eveCloudWork.results, ...interim.rows],
      });
      if (!updated) {
        await pending;
        return finishStop(o, owner, queued.id);
      }
      job = updated;
    }
    await pending;
    await check();
    const result = await compute(o, rows, pages, deadline);
    if (!verifyComparison(rows, pages, result)) throw Error('verification');
    const file = await resultFile(result.csv);
    await check();
    const saved = await advance(o.db, owner, job, {
      state: result.status,
      results: result.rows,
      ...(result.verified
        ? {
            csv: result.csv,
            receipt: {
              verified: result.verified,
              chargeMinor: 0,
              fileSha256: file.sha256,
              reader: o.browserUrl ? 'browser' : 'public-html',
              compute: o.computeUrl ? 'sandbox' : 'worker',
            },
          }
        : {
            error:
              '同じ条件の月額を確認できませんでした。各行の理由を確認してください。',
          }),
    });
    if (!saved) await finishStop(o, owner, queued.id);
  } catch (error) {
    const current = await advance(o.db, owner, job, {
      state: 'failed',
      error:
        error instanceof NoahAgentError
          ? error.message
          : '確認を完了できませんでした。保存済みの行を確認してください。',
    });
    if (!current) await finishStop(o, owner, queued.id);
  }
}

async function reconcile(o: Options, owner: string, job: Stored) {
  if (job.status !== 'active' || Date.now() <= job.eveCloudWork.deadline)
    return job;
  const saved = await advance(
    o.db,
    owner,
    job,
    job.eveCloudWork.state === 'stopping'
      ? { state: 'stopped' }
      : {
          state: 'failed',
          error: '実行期限に達しました。確認できた行だけを表示しています。',
        },
  );
  return saved ?? (await recentWork(o.db, owner, job.id))[0] ?? job;
}

export async function eveWorkApi(
  request: Request,
  o: Options,
): Promise<Response> {
  try {
    const owner = await o.authenticate(request),
      ownerScope = await ownerScopeFor(owner);
    const url = new URL(request.url);
    if (request.method === 'GET') {
      const id = url.searchParams.get('jobId') ?? undefined;
      if (id !== undefined && !noahCloudId(id)) return missing();
      const saved = await recentWork(o.db, owner, id);
      if (id && !saved.length) return missing();
      const jobs = await Promise.all(
        saved.map(async (job) => workView(await reconcile(o, owner, job))),
      );
      return reply({ ownerScope, jobs });
    }
    if (request.method !== 'POST')
      return bad('この操作は利用できません。', 405);
    if (
      request.headers.get('origin') !== url.origin ||
      request.headers.get('sec-fetch-site') === 'cross-site'
    )
      return bad('Eve から操作してください。', 403);
    if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope)
      return bad(OWNER_CHANGED_MESSAGE, 409);
    if (!request.headers.get('content-type')?.startsWith('application/json'))
      return bad('JSON を送ってください。', 415);
    const input = JSON.parse(
      new TextDecoder().decode(await boundedNoahBody(request, 12_000)),
    );
    if (!input || typeof input !== 'object' || Array.isArray(input))
      return bad('依頼の形式を確認してください。');
    const { action, jobId, planId, planDigest } = input;
    const fields =
      action === 'plan'
        ? ['action', 'rows']
        : action === 'start'
          ? ['action', 'rows', 'jobId', 'planId', 'planDigest']
          : action === 'stop'
            ? ['action', 'jobId', 'revision']
            : [];
    if (!fields.length || Object.keys(input).some((k) => !fields.includes(k)))
      return bad('操作を確認してください。');
    if (action !== 'plan' && !noahCloudId(jobId))
      return bad('依頼番号を確認してください。');
    const present =
      action === 'plan' ? null : (await recentWork(o.db, owner, jobId))[0];
    const answer = async (job: Stored, status = 200) =>
      reply({ ownerScope, job: await workView(job) }, status);
    if (action === 'stop') {
      if (!present) return missing();
      if (
        present.status !== 'active' ||
        present.eveCloudWork.state === 'stopping'
      )
        return answer(await reconcile(o, owner, present));
      if (input.revision !== present.revision)
        return bad('進捗が変わりました。もう一度停止してください。', 409);
      const saved = await advance(o.db, owner, present, {
        state: present.eveCloudWork.state === 'queued' ? 'stopped' : 'stopping',
      });
      if (!saved) return bad('進捗が変わりました。読み直してください。', 409);
      return answer(saved);
    }
    let rows: Row[];
    try {
      rows = validateRows(input.rows);
    } catch (error) {
      return bad(
        error instanceof Error ? error.message : '比較対象を確認してください。',
      );
    }
    const now = Date.now();
    if (present) {
      const value = present.eveCloudWork;
      if (
        value.planId !== planId ||
        value.planDigest !== planDigest ||
        JSON.stringify(rows) !== JSON.stringify(value.rows)
      )
        return bad('同じ依頼番号の内容を変更できません。', 409);
      return answer(await reconcile(o, owner, present));
    }
    if (o.closed) return bad('新しい料金比較の受付を休止しています。', 503);
    // 別配備の設定不足で本人の枠を消費しない。履歴照会と停止は常に許す。
    if (((o.browserUrl || o.browserKey) && !validBrowserEndpoint(o.browserUrl, o.browserKey)) ||
        ((o.computeUrl || o.computeKey) && !validComputeEndpoint(o.computeUrl, o.computeKey)))
      return bad('専用の作業環境を準備中です。時間をおいてお試しください。', 503);
    if (action === 'plan') {
      const expires = now + planLifetime;
      const id = expires + '.' + crypto.randomUUID();
      const plan = {
        planId: id,
        planDigest: await digest(o, owner, id, rows),
        rows,
        expiresAt: new Date(expires).toISOString(),
        remaining: await remaining(o.db, owner, now),
      };
      return reply({ ownerScope, plan });
    }
    if (
      typeof planId !== 'string' ||
      !/^\d{13}\.[0-9a-f-]{36}$/.test(planId) ||
      +planId.slice(0, 13) < now ||
      planDigest !== (await digest(o, owner, planId, rows))
    )
      return bad(
        '確認内容が変わったか期限を過ぎました。もう一度確認してください。',
        409,
      );
    await o.authorize(owner, operation, 'run', planDigest, true);
    const job = await reserve(
      o.db,
      owner,
      jobId,
      {
        schema: 'eve.cloud-work/1',
        rows,
        planId,
        planDigest,
        state: 'queued',
        results: [],
        deadline: Date.now() + 28_000,
      },
      Date.now(),
    );
    if (!job) {
      const [other] = await recentWork(o.db, owner, jobId);
      if (other?.eveCloudWork.planDigest === planDigest) return answer(other);
      if (!(await remaining(o.db, owner, now)))
        return bad('本日の料金比較の枠を使い切りました。', 429);
      return bad('受付済みの依頼があります。履歴で確認してください。', 409);
    }
    o.waitUntil(
      run(o, owner, job).catch(() =>
        console.warn('Eve comparison interrupted'),
      ),
    );
    return answer(job, 202);
  } catch (error) {
    if (error instanceof NoahAgentError)
      return reply({ error: error.message }, error.status);
    if (error instanceof SyntaxError)
      return reply({ error: '依頼の形式を確認してください。' }, 400);
    if (error instanceof Error && error.message === 'UNAUTHORIZED')
      return reply({ error: 'サインインすると料金を比較できます。' }, 401);
    if (error instanceof Error && error.message === 'ORIGIN')
      return reply({ error: 'Eve から操作してください。' }, 403);
    return reply(
      {
        error:
          '仕事の状態を取得できませんでした。時間をおいて確認してください。',
      },
      503,
    );
  }
}
