import type { EveCloudWork, EveWorkView } from './eve-work-types.ts';
import type { NoahAskItem } from './noah-ask-view.ts';
import type { WorkJob } from './workflow.ts';
import { noahCloudDigest, noahCloudResult } from './noah-cloud-contract.ts';
export type Stored = WorkJob & { eveCloudWork: EveCloudWork };
export type Store = Pick<D1Database, 'prepare'>;
const ownerLimit = 3,
  dailyLimit = 60;
const kind = "json_extract(payload,'$.templateId')='eve-cloud-work'";
const iso = (n: number) => new Date(n).toISOString();
const today = (n: number) => iso(n).slice(0, 10);

export async function workView(job: Stored): Promise<EveWorkView> {
  const { state, rows, results, csv, error } = job.eveCloudWork;
  const { id: jobId, revision, createdAt, updatedAt } = job;
  const validFile = csv === undefined || (csv && (await noahCloudDigest(csv)) === job.eveCloudWork.receipt?.fileSha256);
  return {
    jobId,
    revision,
    createdAt,
    updatedAt,
    state,
    rows,
    results,
    csv: validFile ? csv : undefined,
    error: validFile ? error : '保存した比較表と受領票が一致しないため、CSVは開けません。',
    processed: results.length,
  };
}

export async function recentWork(
  db: Store,
  owner: string,
  id?: string,
): Promise<Stored[]> {
  const query =
    'SELECT payload FROM work_jobs WHERE user_id=? AND ' +
    kind +
    (id ? ' AND id=?' : ' ORDER BY updated_at DESC,id DESC LIMIT 20');
  const rows = await db
    .prepare(query)
    .bind(owner, ...(id ? [id] : []))
    .all<{ payload: string }>();
  return rows.results.map((row) => JSON.parse(row.payload) as Stored);
}

export async function remaining(db: Store, owner: string, now: number) {
  const counts = await db
    .prepare(
      'SELECT COUNT(*) AS total, COUNT(CASE WHEN user_id=? THEN 1 END) AS mine FROM work_jobs WHERE updated_at>=? AND ' +
        kind +
        " AND json_extract(payload,'$.createdAt')>=?",
    )
    .bind(owner, today(now), today(now))
    .first<{ total: number; mine: number }>();
  return counts
    ? Math.max(0, Math.min(dailyLimit - counts.total, ownerLimit - counts.mine))
    : 0;
}

// Reserve both allowances and consume this plan atomically, even across two tabs.
export async function reserve(
  db: Store,
  owner: string,
  id: string,
  value: EveCloudWork,
  now: number,
) {
  const job: Stored = {
    id,
    templateId: 'eve-cloud-work',
    title: 'Eve の月額料金比較',
    status: 'active',
    plan: {
      schemaVersion: 1,
      objective: '公開料金を前回と比較して本人に返す',
      approvalGates: [],
    },
    steps: [],
    events: [],
    revision: 1,
    createdAt: iso(now),
    updatedAt: iso(now),
    eveCloudWork: value,
  };
  const r = await db
    .prepare(`INSERT INTO work_jobs (id,user_id,payload,revision,updated_at)
    SELECT ?,?,?,?,?
    WHERE (SELECT COUNT(*) FROM work_jobs WHERE updated_at>=? AND ${kind}
       AND json_extract(payload,'$.createdAt')>=?) < ?
    AND (SELECT COUNT(*) FROM work_jobs WHERE user_id=? AND updated_at>=? AND ${kind}
       AND json_extract(payload,'$.createdAt')>=?) < ?
    AND NOT EXISTS(SELECT 1 FROM work_jobs WHERE user_id=? AND ${kind} AND
      (json_extract(payload,'$.eveCloudWork.planId')=? OR
       (json_extract(payload,'$.status')='active' AND json_extract(payload,'$.eveCloudWork.deadline')>?)))
    ON CONFLICT(id) DO NOTHING`)
    .bind(
      id,
      owner,
      JSON.stringify(job),
      job.revision,
      job.updatedAt,
      today(now),
      today(now),
      dailyLimit,
      owner,
      today(now),
      today(now),
      ownerLimit,
      owner,
      value.planId,
      now,
    )
    .run();
  return r.meta.changes === 1 ? job : null;
}

export async function advance(
  db: Store,
  owner: string,
  job: Stored,
  change: Partial<EveCloudWork>,
): Promise<Stored | null> {
  const value = { ...job.eveCloudWork, ...change };
  const active = ['queued', 'running', 'stopping'].includes(value.state);
  const next: Stored = {
    ...job,
    revision: job.revision + 1,
    updatedAt: iso(Date.now()),
    eveCloudWork: value,
    status: active
      ? 'active'
      : value.state === 'stopped'
        ? 'cancelled'
        : 'review',
  };
  const r = await db
    .prepare(`UPDATE work_jobs SET payload=?, revision=?, updated_at=?
    WHERE user_id=? AND id=? AND revision=? AND ${kind} AND json_extract(payload,'$.status')='active'`)
    .bind(
      JSON.stringify(next),
      next.revision,
      next.updatedAt,
      owner,
      job.id,
      job.revision,
    )
    .run();
  return r.meta.changes === 1 ? next : null;
}

export async function resultFile(csv: string) {
  const bytes = new TextEncoder().encode(csv);
  if (bytes.length > 32768) throw Error('比較表が上限を超えています。');
  const file = {
    name: 'comparison.csv',
    bytes: bytes.length,
    base64: btoa(String.fromCharCode(...bytes)),
    sha256: await noahCloudDigest(csv),
  };
  const result = await noahCloudResult(
    { type: 'result', exitCode: 0, text: '料金比較', files: [file] },
    0,
  );
  return result.files[0];
}

export function asAsk(job: Stored): NoahAskItem {
  return {
    id: job.id,
    connectionId: job.id,
    workId: job.id,
    state: 'succeeded',
    mode: 'eve-comparison',
    revision: job.revision,
    tool: job.title,
    host: 'Eve',
    stopRequested: false,
    createdAt: Date.parse(job.createdAt),
    updatedAt: Date.parse(job.updatedAt),
    finishedAt: Date.parse(job.updatedAt),
  };
}

export async function comparisonDetail(job: Stored): Promise<NoahAskItem> {
  const { csv, receipt, results } = job.eveCloudWork;
  if (!csv || !receipt) throw Error('比較表がありません。');
  const file = await resultFile(csv);
  if (file.sha256 !== receipt.fileSha256)
    throw Error('比較表の内容が一致しません。');
  const text = [
    results.length + '件中' + receipt.verified + '件の月額を比較しました。',
    ...results.map(
      (r) =>
        r.company +
        ' ' +
        r.plan +
        '　' +
        (r.delta === null
          ? '未確認　' + r.reason
          : r.previous +
            '円 → ' +
            r.current +
            '円（' +
            (r.delta > 0 ? '+' : '') +
            r.delta +
            '円）') +
        '\n' +
        r.url +
        '　' +
        r.observedAt,
    ),
  ].join('\n');
  return {
    ...asAsk(job),
    result: { text, truncated: false, attachments: 1 },
    cloudFiles: [file],
  };
}
