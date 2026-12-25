import {
  automationId,
  automationStore,
  type AutomationDb,
  type AutomationRecord,
} from './noah-automation-store.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { workspaceDigest, workspaceUuid } from './noah-workspace.ts';
import {
  createNoahBrowserQuota,
  NOAH_BROWSER_QUOTA_MESSAGE,
} from './noah-browser-quota.ts';
export type ScheduleTarget = {
  projectId: string;
  connectionId: string;
  digest: string;
  name: string;
};
export type ScheduleSpec = ScheduleTarget & {
  prompt: string;
  firstAt: number;
  intervalMs: number;
  maxRuns: number;
  expiresAt: number;
  timeZone: string;
};
export type ScheduledRun = {
  id: string;
  dueAt: number;
  claimedAt: number;
  state: string;
  error?: string;
  /** 返ってきた成果の SHA-256（文は入れない）。次の回に、新しい事があるかを比べる。 */
  sha?: string;
  /** 前に返ってきた成果と同じだった回（鳴らさない。R-noah-standing-03）。 */
  quiet?: true;
};
/** 予定の回の結果（lib/noah-remote-work.ts の noahCloudWorkView の一部）。result と files は、前の回と比べるだけで、予定の記録には残さない。 */
export type ScheduleResult = {
  state: string;
  error?: string;
  result?: { text?: string };
  files?: unknown;
};
export type NoahSchedule = {
  deleted?: boolean;
  spec: ScheduleSpec;
  state: 'active' | 'paused' | 'attention' | 'completed';
  nextAt: number | null;
  attempts: number;
  current: ScheduledRun | null;
  history: ScheduledRun[];
  error?: string;
  requestHash: string;
};
export type ScheduleDependencies = {
  db: AutomationDb;
  authenticate: (r: Request) => Promise<string>;
  enabled: boolean;
  now?: () => number;
  inspect: (owner: string, project: string) => Promise<ScheduleTarget>;
  authorize: (owner: string, target: ScheduleTarget) => Promise<void>;
  start: (
    owner: string,
    spec: ScheduleSpec,
    id: string,
  ) => Promise<ScheduleResult>;
  poll: (
    owner: string,
    spec: ScheduleSpec,
    id: string,
  ) => Promise<ScheduleResult | null>;
  notify?: (owner: string, id: string) => Promise<void>;
};
const fail = (message: string, status = 400): never => {
  throw new NoahAgentError(message, status);
};
const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Cookie, Authorization',
    },
  });
const finished = (state: string) =>
  ['returned', 'failed', 'cancelled', 'unknown'].includes(state);
export function scheduleSpec(v: unknown, now: number): ScheduleSpec {
  if (!v || typeof v !== 'object' || Array.isArray(v))
    fail('予定を確認してください。');
  const s = v as ScheduleSpec;
  if (
    Object.keys(s).some(
      (k) =>
        ![
          'projectId',
          'connectionId',
          'digest',
          'name',
          'prompt',
          'firstAt',
          'intervalMs',
          'maxRuns',
          'expiresAt',
          'timeZone',
        ].includes(k),
    ) ||
    !/^project-[a-f0-9]{64}$/.test(s.projectId) ||
    !workspaceUuid(s.connectionId) ||
    !/^[a-f0-9]{64}$/.test(s.digest) ||
    typeof s.name !== 'string' ||
    s.name.length > 200 ||
    typeof s.prompt !== 'string' ||
    !s.prompt.trim() ||
    new TextEncoder().encode(s.prompt).length > 12000 ||
    !Number.isSafeInteger(s.firstAt) ||
    s.firstAt < now + 60000 ||
    s.firstAt > now + 30 * 86400000 ||
    ![0, 3600000, 86400000, 604800000].includes(s.intervalMs) ||
    !Number.isSafeInteger(s.maxRuns) ||
    s.maxRuns < 1 ||
    s.maxRuns > 100 ||
    (s.intervalMs === 0 && s.maxRuns !== 1) ||
    !Number.isSafeInteger(s.expiresAt) ||
    s.expiresAt < s.firstAt ||
    s.expiresAt > now + 30 * 86400000 ||
    typeof s.timeZone !== 'string' ||
    s.timeZone.length > 80
  )
    fail('開始・頻度・回数・終了は30日以内で指定してください。');
  try {
    new Intl.DateTimeFormat('ja', { timeZone: s.timeZone });
  } catch {
    fail('タイムゾーンを確認してください。');
  }
  return { ...s };
}
/** 1 回の合図で進める予定の数（W-noah-standing-4。候補）。待ちが多い時は、時間の上限まで増やす。 */
const SCHEDULES_PER_TICK = 20,
  SCHEDULES_PER_TICK_MAX = 100,
  SCHEDULES_TICK_MS = 20_000;
export function createNoahSchedules(deps: ScheduleDependencies) {
  const now = deps.now ?? Date.now,
    store = automationStore<NoahSchedule>(deps.db, 'schedule', now),
    notices = automationStore<{
      source: string;
      devices: Record<string, string>;
      done: boolean;
    }>(deps.db, 'notice', now),
    quota = createNoahBrowserQuota(deps.db, now);
  const noticeId = (owner: string, runId: string) =>
    automationId('notice:' + owner + ':' + runId);
  /**
   * 予定の回の仕事は、終わると通知の合図（lib/noah-push.ts の tick）が鳴らす。新しい事があるか分かる前に鳴らないよう、
   * 始める前に「送り終えた」の印を置き、新しい事があった回と失敗した回だけ、finish が印を外す。
   * 印を置けない時は、今までどおり鳴る（知らせを失わない）。
   */
  async function holdNotice(owner: string, runId: string) {
    await notices
      .create(
        owner,
        notices.record(
          await noticeId(owner, runId),
          { source: runId, devices: {}, done: true },
          '通知の送信記録',
        ),
        1000,
      )
      .catch(() => null);
  }
  async function releaseNotice(owner: string, runId: string) {
    const row = await notices.get(owner, await noticeId(owner, runId));
    const value = row?.noahAutomation.value;
    // もう送った印（端末の記録がある）は外さない。同じ回を 2 回鳴らさない。
    if (row && value?.done && !Object.keys(value.devices).length)
      await notices.save(owner, row, { ...value, done: false });
  }
  async function match(owner: string, spec: ScheduleSpec) {
    if (!deps.enabled) fail('予定実行の接続を準備しています。', 503);
    const target = await deps.inspect(owner, spec.projectId);
    if (
      target.connectionId !== spec.connectionId ||
      target.digest !== spec.digest
    )
      fail(
        'Agentの版か接続が変わりました。新しい予定で確認してください。',
        409,
      );
    await deps.authorize(owner, target);
    return target;
  }
  async function finish(
    owner: string,
    row: AutomationRecord<NoahSchedule>,
    result: ScheduleResult,
  ) {
    const s = row.noahAutomation.value;
    if (!s.current) return;
    const success = result.state === 'returned';
    const text = result.result?.text?.trim() ?? '',
      files = Array.isArray(result.files) ? result.files : [];
    const sha =
      success && (text || files.length)
        ? await workspaceDigest(JSON.stringify([text, files]))
        : undefined;
    // 新しい事が無い回: 前に返ってきた成果と同じ。成果が読めない時は、新しい事として扱う。
    const quiet =
      !!sha && s.history.find((h) => h.state === 'returned')?.sha === sha;
    const run: ScheduledRun = {
      ...s.current,
      state: result.state,
      ...(result.error ? { error: result.error.slice(0, 200) } : {}),
      ...(sha ? { sha } : {}),
      ...(quiet ? { quiet } : {}),
    };
    const nextAt = s.spec.intervalMs
      ? s.spec.firstAt +
        (Math.floor((now() - s.spec.firstAt) / s.spec.intervalMs) + 1) *
          s.spec.intervalMs
      : null;
    const exhausted =
      s.attempts >= s.spec.maxRuns ||
      nextAt === null ||
      nextAt > s.spec.expiresAt;
    const value: NoahSchedule = {
      ...s,
      current: null,
      history: [run, ...s.history].slice(0, 20),
      nextAt: !success || exhausted ? null : nextAt,
      state: !success
        ? 'attention'
        : exhausted
          ? 'completed'
          : s.state === 'paused'
            ? 'paused'
            : 'active',
      error: success
        ? undefined
        : (result.error ??
          '結果を確認してください。自動再送は停止しています。'),
    };
    if (!quiet) await releaseNotice(owner, run.id);
    await store.save(owner, row, value);
    if (!quiet) await deps.notify?.(owner, run.id);
  }
  async function process(owner: string, row: AutomationRecord<NoahSchedule>) {
    const s = row.noahAutomation.value;
    if (s.current) {
      let result;
      try {
        result = await deps.poll(owner, s.spec, s.current.id);
      } catch {
        if (now() - s.current.claimedAt > 3600000) {
          await finish(owner, row, {
            state: 'unknown',
            error: '結果を確認できません。自動再送を停止しています。',
          });
          return;
        }
        await store.save(owner, row, s);
        return;
      }
      if (result && finished(result.state)) {
        await finish(owner, row, result);
        return;
      }
      if (
        (!result && now() - s.current.claimedAt > 60000) ||
        now() - s.current.claimedAt > 3600000
      ) {
        await finish(owner, row, {
          state: 'unknown',
          error: '受付または結果を確認できません。重複を避けて停止しました。',
        });
        return;
      }
      // Move the poll cursor so one slow run cannot starve later owners.
      await store.save(owner, row, s);
      return;
    }
    if (s.state !== 'active' || s.nextAt === null || s.nextAt > now()) return;
    if (now() > s.spec.expiresAt) {
      await store.save(owner, row, { ...s, state: 'completed', nextAt: null });
      return;
    }
    try {
      await match(owner, s.spec);
    } catch (e) {
      await store.save(owner, row, {
        ...s,
        state: 'attention',
        nextAt: null,
        error:
          e instanceof NoahAgentError
            ? e.message
            : '実行条件を確認できません。',
      });
      await deps.notify?.(owner, row.id + ':' + row.revision);
      return;
    }
    if (!(await quota.take(owner, 'asks'))) {
      await store.save(owner, row, {
        ...s,
        state: 'attention',
        nextAt: null,
        error: NOAH_BROWSER_QUOTA_MESSAGE,
      });
      return;
    }
    const current: ScheduledRun = {
      id: crypto.randomUUID(),
      dueAt: s.nextAt,
      claimedAt: now(),
      state: 'claimed',
    };
    // The CAS is the admission point. Pausing later stops future admissions, not this accepted run.
    const claimed = await store.save(owner, row, {
      ...s,
      current,
      attempts: s.attempts + 1,
    });
    await holdNotice(owner, current.id);
    let result: ScheduleResult;
    try {
      result = await deps.start(owner, s.spec, current.id);
    } catch (e) {
      result = {
        state: 'unknown',
        error:
          e instanceof NoahAgentError
            ? e.message
            : '受付応答を確認できません。自動再送していません。',
      };
    }
    const latest = await store.get(owner, row.id);
    if (!latest || latest.noahAutomation.value.current?.id !== current.id)
      return;
    if (finished(result.state)) await finish(owner, latest, result);
    else
      await store.save(owner, latest, {
        ...latest.noahAutomation.value,
        current: { ...current, state: result.state },
      });
    void claimed;
  }
  return {
    store,
    async tick() {
      if (!deps.enabled) return { processed: 0, failed: 0 };
      const from = now();
      const rows = await deps.db
        .prepare(
          "SELECT user_id,payload FROM work_jobs WHERE json_extract(payload,'$.noahAutomation.kind')='schedule' AND (json_extract(payload,'$.noahAutomation.value.current') IS NOT NULL OR (json_extract(payload,'$.noahAutomation.value.state')='active' AND json_extract(payload,'$.noahAutomation.value.nextAt')<=?)) ORDER BY updated_at ASC,id ASC LIMIT ?",
        )
        .bind(now(), SCHEDULES_PER_TICK_MAX)
        .all<{ user_id: string; payload: string }>();
      let failed = 0,
        processed = 0;
      for (const r of rows.results) {
        // 今までの数は、いつも進める。それより多い分は、時間が残っている間だけ（残りは次の合図へ）。
        if (processed >= SCHEDULES_PER_TICK && now() - from >= SCHEDULES_TICK_MS)
          break;
        processed++;
        try {
          await process(r.user_id, JSON.parse(r.payload));
        } catch (e) {
          if (!(e instanceof NoahAgentError && e.status === 409)) failed++;
        }
      }
      return { processed, failed };
    },
    async handle(request: Request) {
      try {
        if (!['GET', 'POST'].includes(request.method))
          return json({ error: '対応しない操作です。' }, 405);
        const owner = await deps.authenticate(request),
          ownerScope = await ownerScopeFor(owner),
          url = new URL(request.url);
        if (request.method === 'GET')
          return json({
            ownerScope,
            enabled: deps.enabled,
            ...(url.searchParams.has('project') && deps.enabled
              ? {
                  target: await deps.inspect(
                    owner,
                    url.searchParams.get('project')!,
                  ),
                }
              : {}),
            items: (await store.list(owner)).filter(
              (r) => !r.noahAutomation.value.deleted,
            ),
          });
        if (
          request.headers.get('origin') !== url.origin ||
          request.headers.get('sec-fetch-site') === 'cross-site'
        )
          fail('同じNoahから操作してください。', 403);
        if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope)
          fail('アカウントが変わりました。', 409);
        if (
          !request.headers.get('content-type')?.startsWith('application/json')
        )
          fail('JSONで操作してください。', 415);
        const b = JSON.parse(
          new TextDecoder().decode(await boundedNoahBody(request, 18000)),
        );
        if (
          !b ||
          !workspaceUuid(b.id) ||
          !Number.isSafeInteger(b.revision) ||
          Object.keys(b).some(
            (k) => !['id', 'revision', 'action', 'spec', 'confirm'].includes(k),
          )
        )
          fail('予定と版を確認してください。');
        const row = await store.get(owner, b.id);
        if (b.action === 'create') {
          if (b.confirm !== 'noah-schedule/1' || b.revision !== 0)
            fail('頻度・入力・終了条件を確認してください。');
          const requestHash = await workspaceDigest(JSON.stringify(b.spec));
          if (row) {
            if (row.noahAutomation.value.requestHash !== requestHash)
              fail('同じ予定IDの条件は変更できません。', 409);
            return json({ ownerScope, item: row });
          }
          const spec = scheduleSpec(b.spec, now()),
            target = await match(owner, spec);
          spec.name = target.name;
          if (
            !(await quota.take(
              owner,
              'workMaterialBytes',
              new TextEncoder().encode(JSON.stringify(spec)).length,
            ))
          )
            fail(NOAH_BROWSER_QUOTA_MESSAGE, 429);
          const value: NoahSchedule = {
            spec,
            state: 'active',
            nextAt: spec.firstAt,
            attempts: 0,
            current: null,
            history: [],
            requestHash,
          };
          const saved = await store.create(
            owner,
            store.record(b.id, value, '予定: ' + target.name),
            10,
          );
          if (!saved || saved.noahAutomation.value.requestHash !== requestHash)
            fail('予定は10件までです。終了した予定を整理してください。', 409);
          return json({ ownerScope, item: saved }, 201);
        }
        if (!row) throw new NoahAgentError('予定が見つかりません。', 404);
        if (row.revision !== b.revision)
          fail('予定が更新されています。読み直してください。', 409);
        const s = row.noahAutomation.value;
        if (b.action === 'pause')
          return json({
            ownerScope,
            item: await store.save(owner, row, {
              ...s,
              state: s.state === 'completed' ? 'completed' : 'paused',
            }),
          });
        if (b.action === 'resume') {
          if (s.deleted) fail('削除済みの予定です。', 409);
          if (s.current || s.history[0]?.state === 'unknown')
            fail(
              '受付済みの結果を確認してください。応答不明の予定は再開できません。',
              409,
            );
          if (
            b.confirm !== 'noah-schedule/1' ||
            s.attempts >= s.spec.maxRuns ||
            now() >= s.spec.expiresAt
          )
            fail('終了条件か再開の確認を見直してください。', 409);
          await match(owner, s.spec);
          return json({
            ownerScope,
            item: await store.save(owner, row, {
              ...s,
              state: 'active',
              nextAt: now() + 60000,
              error: undefined,
            }),
          });
        }
        if (b.action === 'delete') {
          if (s.current || s.state === 'active')
            fail(
              '予定を停止し、受付済みの回が終了してから整理してください。',
              409,
            );
          // Retain a small tombstone so delayed creates cannot resurrect recurring execution.
          return json({
            ownerScope,
            item: await store.save(owner, row, {
              ...s,
              deleted: true,
              state: 'completed',
              nextAt: null,
              spec: { ...s.spec, prompt: '' },
              error: '削除済みの予定',
            }),
          });
        }
        fail('対応しない操作です。');
      } catch (e) {
        return json(
          {
            error:
              e instanceof NoahAgentError
                ? e.message
                : e instanceof Error && e.message === 'UNAUTHORIZED'
                  ? '本人の接続を確認してください。'
                  : '予定を保存できません。',
          },
          e instanceof NoahAgentError
            ? e.status
            : e instanceof SyntaxError
              ? 400
              : e instanceof Error && e.message === 'UNAUTHORIZED'
                ? 401
                : 503,
        );
      }
    },
  };
}
