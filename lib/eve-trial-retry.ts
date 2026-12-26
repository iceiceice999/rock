/**
 * 試す途中で画面を閉じた Agent の印を、後から替える道（W-eve-search-to-build-12。R-eve-search-to-build-04・08）。
 *
 * 1 回押しで作った Agent は、試験に通るまで「試験に通っていない」の印（trial: 'untested'）を持つ。
 * ここは、本人が「もう一度試す」を押した時に、試す回の番号を決め、終わった結果を Jev の同じ判定（lib/jev-trial.ts）に通す。
 * 印を替えるのは、ここの Jev の判定が「通った」と言った時だけ。作った Eve も、画面も、印を替えない（AGENTS.md §7）。
 *
 * 守る事:
 * - 試す回の番号は、本人・Agent・回の数から決まる。2 回押しても、2 つの画面で同時に押しても、同じ番号になる（試すのは 1 回）。
 *   試す事そのものは、今あるクラウドの口（/api/noah/cloud-agents）を通る。だから、試した回は、クラウドの枠に数えられる。
 * - 回の数は、新しい表を作らずに、アカウントの回数表 rockstar_account_rate_limits に置く（lib/eve-one-tap-quota.ts と同じ置き方）。
 *   鍵には、本人の印の指紋と Agent の番号だけを入れる。言葉も設計も書かない。表が読めない時は、番号を決められないので、誤りにする。
 * - 見るのは、本人の仕事の記録にある、その Agent を、設計案の入力例で試した回の結果だけ。本人が別の文で動かした回は、使わない。
 *   ほかの人の Agent は、見つからない（404）。
 * - 「もう一度試す」の前に、その Agent の一番新しい試した回を見る。もう通っていれば、試さずに印を替える。動いていれば、その回を待つ。
 * - クラウドが止まった回・落ちた回は、印を変えずに、理由を返す。
 * - 設定 EVE_MAKE_ONE_TAP が閉じている時は、本人も DB も読まずに 404 を返す。
 */
import { boundedNoahBody } from './noah-bounded-body.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { noahCloudDigest, noahCloudId } from './noah-cloud-contract.ts';
import { eveOneTapTrialRun } from './eve-one-tap.ts';
import { jevTrialNeeds, jevTrialVerdict, type JevTrialNeed } from './jev-trial.ts';
import { personalAgents, personalWorks } from './noah-personal-agents.ts';
import type { AutomationDb } from './noah-automation-store.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';

export const EVE_RETRIAL_NOT_ONE_TAP = 'この Agent は、試験の印を持っていません。';
export const EVE_RETRIAL_NO_JOB = '試した記録が見つかりません。もう一度試してください。';
export const EVE_RETRIAL_STOPPED = 'クラウドで試せませんでした。時間をおいて、もう一度試してください。';
export const EVE_RETRIAL_AGAIN = 'ほかの画面と重なりました。もう一度押してください。';

/** 回の数を置く window。日で変わらず、アカウントの側の掃除（過ぎた分の行を消す）にも当たらない、ずっと先の分。 */
const ROUND_WINDOW = 2_000_000_000;
const TABLE = 'rockstar_account_rate_limits';

/**
 * 返事の形。state は、
 * passed=印を替えた（または、もう替わっている）・start=この番号で試し始めてよい・running=その番号の回が動いている・
 * failed=試した結果が合格条件に届かなかった・stopped=クラウドで試せなかった・unreadable=合格条件を機械で確かめられない。
 */
export type EveRetrialReply = {
  ownerScope: string;
  trial: 'untested' | 'passed';
  state: 'passed' | 'start' | 'running' | 'failed' | 'stopped' | 'unreadable';
  jobId?: string;
  missing?: JevTrialNeed[];
  error?: string;
};

/** 試す回の番号。本人・Agent・回の数が同じなら、いつ・どの画面で作っても同じ番号になる。 */
export async function eveRetrialJobId(owner: string, agentId: string, round: number) {
  const h = await noahCloudDigest(JSON.stringify(['eve-retrial-v1', owner, agentId, round]));
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: {
  'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff',
} });

export function createEveTrialRetryApi(deps: {
  authenticate: (request: Request) => Promise<string>;
  db: AutomationDb;
  /** 設定 EVE_MAKE_ONE_TAP が開いているか。 */
  open: boolean;
  /** 順番待ちから用意した型だけにも、試す口を使う。 */
  typeTrialOpen?: boolean;
}) {
  const { db } = deps;
  /** 今の回の数（行が無い時は 0）。 */
  const roundOf = async (key: string) => (await db.prepare(`SELECT attempts FROM ${TABLE} WHERE request_key = ? AND window = ?`)
    .bind(key, ROUND_WINDOW).first<{ attempts: number }>())?.attempts ?? 0;
  /** 回の数を 1 つ進める。見た数と違っていたら（ほかの画面が先に進めた）、何もしない。 */
  const advance = (key: string, seen: number) => db.prepare(`INSERT INTO ${TABLE}(request_key, window, attempts) VALUES (?, ?, 1)
    ON CONFLICT(request_key, window) DO UPDATE SET attempts = attempts + 1 WHERE ${TABLE}.attempts = ?`).bind(key, ROUND_WINDOW, seen).run();
  /** 本人の仕事の記録から、その Agent の、その番号の回だけを読む。 */
  const jobOf = async (owner: string, agentId: string, jobId: string) => {
    const row = await db.prepare(`SELECT payload FROM work_jobs WHERE user_id = ? AND id = ?
      AND json_extract(payload,'$.noahRemote.cloud.personalAgentId') = ?`).bind(owner, jobId, agentId).first<{ payload: string }>();
    if (!row) return null;
    const remote = (JSON.parse(row.payload) as { noahRemote?: { state?: string; prompt?: unknown; result?: { text?: unknown }; error?: unknown } }).noahRemote;
    return { state: remote?.state ?? '', prompt: remote?.prompt, text: remote?.result?.text, error: typeof remote?.error === 'string' ? remote.error : undefined };
  };

  return async (request: Request) => {
    try {
      // 閉じている間は、本人も DB も読まない（今ある口の返事を変えず、新しい記録も増やさない）。
      if (!deps.open && !deps.typeTrialOpen) return json({ error: 'not_found' }, 404);
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
      const url = new URL(request.url);
      const owner = await deps.authenticate(request), ownerScope = await ownerScopeFor(owner);
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') throw new NoahAgentError('同じNoahから操作してください。', 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) throw new NoahAgentError('利用者が変わりました。読み直してください。', 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) throw new NoahAgentError('JSONで操作してください。', 415);
      const body = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 1000))) as { id?: unknown; confirm?: unknown; jobId?: unknown } | null;
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !['id', 'confirm', 'jobId'].includes(key))
        || !noahCloudId(body.id) || body.confirm !== true || (body.jobId !== undefined && !noahCloudId(body.jobId))) throw new NoahAgentError('試す Agent を確認してください。');
      const agentId = body.id, store = personalAgents(db);
      // 本人の Agent だけを読む。ほかの人の Agent は、ここで見つからない。
      let record = await store.get(owner, agentId);
      if (!deps.open && !record?.noahAutomation.value.typeExamplePassed) return json({ error: 'not_found' }, 404);
      if (!record) throw new NoahAgentError('自分のAgentが見つかりません。', 404);
      const reply = (state: EveRetrialReply['state'], extra: Partial<EveRetrialReply> = {}) =>
        json({ ownerScope, trial: state === 'passed' ? 'passed' : 'untested', state, ...extra } satisfies EveRetrialReply);
      if (record.noahAutomation.value.trial === 'passed') return reply('passed');
      if (record.noahAutomation.value.trial !== 'untested') throw new NoahAgentError(EVE_RETRIAL_NOT_ONE_TAP, 409);
      const design = record.noahAutomation.value, acceptance = design.acceptance;
      // 「〇〇を含む」が 1 つも無い条件・読めない条件は、何回試しても合格にならない。クラウドを使わずに、そう伝える。
      if (!jevTrialNeeds(acceptance)) return reply('unreadable');

      const live = (state: unknown) => ['queued', 'running'].includes(String(state));
      const passes = (job: { state?: unknown; text?: unknown; prompt?: unknown }) => job.state === 'returned' && typeof job.text === 'string'
        && eveOneTapTrialRun(design, job.prompt) && jevTrialVerdict(acceptance, job.text).verdict === 'pass';
      /** 終わった回を Jev の判定に通す。通った時だけ印を替える。null は「まだ動いている・記録が無い」。 */
      const settle = async (jobId: string, job: NonNullable<Awaited<ReturnType<typeof jobOf>>>) => {
        if (live(job.state)) return reply('running', { jobId });
        // 設計案の入力例で試した回でなければ、試した記録とは見なさない。
        if (!eveOneTapTrialRun(design, job.prompt)) throw new NoahAgentError(EVE_RETRIAL_NO_JOB, 404);
        if (job.state !== 'returned' || typeof job.text !== 'string') return reply('stopped', { jobId, error: job.error ?? EVE_RETRIAL_STOPPED });
        const verdict = jevTrialVerdict(acceptance, job.text);
        if (verdict.verdict !== 'pass') return reply('failed', { jobId, missing: verdict.verdict === 'fail' ? verdict.missing : [] });
        try { record = await store.save(owner, record!, { ...record!.noahAutomation.value, trial: 'passed' }); }
        catch (error) {
          // 同時に 2 つの画面が替えようとした時。もう替わっていれば、それでよい。
          const latest = await store.get(owner, agentId);
          if (latest?.noahAutomation.value.trial !== 'passed') throw error;
        }
        return reply('passed');
      };

      if (body.jobId) {
        const job = await jobOf(owner, agentId, body.jobId);
        if (!job) throw new NoahAgentError(EVE_RETRIAL_NO_JOB, 404);
        return await settle(body.jobId, job);
      }
      // 「もう一度試す」を押した時。途中で閉じた最初の回が、もうクラウドで通っている事がある。先に、一番新しい試した回を見る（枠をむだに使わない）。
      const recent = (await personalWorks(db, owner, agentId)).find(job => !job.standing && eveOneTapTrialRun(design, job.prompt));
      if (recent) {
        const job = { state: recent.state ?? '', prompt: recent.prompt, text: (recent.result as { text?: unknown } | undefined)?.text, error: undefined };
        if (live(job.state) || passes(job)) return await settle(recent.id, job);
      }
      // 今の回がまだ無ければ、その番号で始めてもらう。動いていれば、同じ番号を返す（2 つ目を始めない）。
      // 今の回が、落ちて・止まって終わっていた時だけ、回の数を 1 つ進めて、新しい番号を返す。
      const key = `eve-retrial:${await noahCloudDigest(owner)}:${agentId}`;
      for (let turn = 0; turn < 3; turn++) {
        const round = await roundOf(key), jobId = await eveRetrialJobId(owner, agentId, round);
        const job = await jobOf(owner, agentId, jobId);
        if (!job) return reply('start', { jobId });
        if (live(job.state) || passes(job)) return await settle(jobId, job);
        await advance(key, round);
      }
      throw new NoahAgentError(EVE_RETRIAL_AGAIN, 409);
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'Noahを読み直して利用を開始してください。' }, 401);
      return json({ error: '試した結果を確かめられませんでした。もう一度試してください。' }, 503);
    }
  };
}
