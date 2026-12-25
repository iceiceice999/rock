/**
 * Eve が Agent を 1 つ作り終えるたびに、成績の台帳と名義の台帳へ 1 行ずつ足す（W-company-role-4・R-company-role-08）。
 *
 * - 成績の行（eve_build_results）: どの工程で、どのモデルが、合格したか。名義の行（noah_akira_titles の first）: その Agent はだれの物か。
 *   2 つは同じ agent_ref でつながる。成績の行に、人の番号・依頼の文・成果の中身を入れない。
 * - 合格は Jev だけが決める（AGENTS.md §7）。サーバーが受け取って保存した成果を、保存した合格条件で、ここで Jev の判定（jevTrialVerdict）に通す。
 *   呼ぶ側（Eve・画面）から「合格した」を受け取る引数は無い。機械で判定できない条件（unknown）の時は、行を足さない。
 * - 作った 1 回 = 自分用 Agent 1 つ。最初に判定できた 1 回だけが残る。後の仕事で書き換えない。
 * - 続けて任せた回（cloud.standing。サーバーが仕事を作る時に付ける印）では、成績の行を足さない。作り終えた時の試しではなく、
 *   文の末尾に成果でない制御の部分（@@noah）が付く事があるため。名義だけの修復は、この回でも動く。
 * - 成績だけ書けて名義で失敗した時は、同じ Agent の次の仕事が終わった時に、名義だけを足す。
 * - 設定 EVE_BUILD_RESULTS が閉じている間は、口が無い（undefined）。表を読みも書きもしない。失敗しても、仕事の結果は止めない。
 */
import { eveCloudCostMilliYen, eveStepRef } from './eve-step-shadow.ts';
import { jevTrialVerdict } from './jev-trial.ts';
import { NOAH_PERSONAL_TEXT_PURPOSE, noahCloudId, noahCloudUsageOf } from './noah-cloud-contract.ts';
import { personalAgents } from './noah-personal-agents.ts';
import type { WorkJob } from './workflow.ts';

type Db = Pick<D1Database, 'prepare'>;

/** 自分用 Agent の、2 つの台帳での番号。 */
export const evePersonalAgentRef = (id: string) => `personal:${id}`;

export function eveBuildResultHook(deps: {
  open: boolean;
  db: Db;
  now: () => number;
  /** 名義の最初の行を足す口（lib/noah-akira-store.ts の titleFirst。もう名義があれば何もしない）。 */
  titleFirst: (agentRef: string, ownerId: string) => Promise<void>;
  warn?: (message: string) => void;
}) {
  if (!deps.open) return undefined;
  const { db } = deps;
  const warn = deps.warn ?? ((message: string) => console.warn(message));
  return async (owner: string, work: WorkJob): Promise<void> => {
    try {
      const remote = work.noahRemote, cloud = remote?.cloud, id = cloud?.personalAgentId;
      if (remote?.state !== 'returned' || cloud?.runtimePurpose !== NOAH_PERSONAL_TEXT_PURPOSE || !noahCloudId(id) || !cloud.runtimeModel) return;
      const agentRef = evePersonalAgentRef(id);
      const known = await db.prepare('SELECT 1 AS hit FROM eve_build_results WHERE build_id=?').bind(id).first<{ hit: number }>();
      if (!known) {
        if (cloud.standing) return;
        const plan = (await personalAgents(db).get(owner, id))?.noahAutomation.value;
        if (!plan || typeof remote.result?.text !== 'string') return;
        const { verdict } = jevTrialVerdict(plan.acceptance, remote.result.text);
        if (verdict === 'unknown') return;
        const usage = noahCloudUsageOf(cloud.usage);
        const started = remote.startedAt ?? Date.parse(work.createdAt), duration = (remote.completedAt ?? NaN) - started;
        await db.prepare(`INSERT INTO eve_build_results (build_id, agent_ref, step_ref, model_ref, place, passed, cost_milli_yen, duration_ms, recorded_at)
          VALUES (?, ?, ?, ?, 'cloud', ?, ?, ?, ?) ON CONFLICT(build_id) DO NOTHING`)
          .bind(id, agentRef, eveStepRef(plan), cloud.runtimeModel, verdict === 'pass' ? 1 : 0, usage ? eveCloudCostMilliYen(usage) : null,
            Number.isSafeInteger(duration) && duration >= 0 ? duration : null, deps.now()).run();
      }
      await deps.titleFirst(agentRef, owner);
    } catch (error) {
      warn(JSON.stringify({ event: 'eve_build_result_failure', workId: work.id, detail: error instanceof Error ? error.message.slice(0, 200) : 'unknown' }));
    }
  };
}

/** 1 人が、1 日（UTC）に、自分の記録を受け取れる回数（候補）。 */
export const EVE_AGENT_RECORDS_PER_DAY = 10;
export const EVE_AGENT_RECORDS_SCHEMA = 'eve-agent-records/1' as const;
export type EveAgentRecords = {
  schema: typeof EVE_AGENT_RECORDS_SCHEMA; exportedAt: string; agentRef: string; name: string;
  /** この Agent が自分の名義になった記録。ほかの人の名義の行は入れない。 */
  titles: { cause: string; effectiveAt: string }[];
  results: { stepRef: string | null; modelRef: string; place: string; passed: boolean; costMilliYen: number | null; durationMs: number | null; recordedAt: string }[];
};
const iso = (at: number) => new Date(at).toISOString();

/** 自分の Agent の、名義と成績（W-company-role-5・R-company-role-04）。今の名義がほかの人なら null。呼ぶ側が、本人の Agent である事を先に確かめる。 */
export async function eveAgentRecords(db: Db, input: { owner: string; realm: 'test' | 'live'; id: string; name: string; now: number }): Promise<EveAgentRecords | null> {
  const agentRef = evePersonalAgentRef(input.id);
  const holder = await db.prepare('SELECT owner_id AS owner FROM noah_akira_titles WHERE realm=? AND agent_ref=? ORDER BY effective_at DESC, created_at DESC LIMIT 1')
    .bind(input.realm, agentRef).first<{ owner: string }>();
  if (holder && holder.owner !== input.owner) return null;
  const titles = (await db.prepare('SELECT cause, effective_at AS at FROM noah_akira_titles WHERE realm=? AND agent_ref=? AND owner_id=? ORDER BY effective_at')
    .bind(input.realm, agentRef, input.owner).all<{ cause: string; at: number }>()).results;
  const results = (await db.prepare(`SELECT step_ref AS stepRef, model_ref AS modelRef, place, passed, cost_milli_yen AS costMilliYen, duration_ms AS durationMs, recorded_at AS at
    FROM eve_build_results WHERE agent_ref=? ORDER BY recorded_at, build_id`).bind(agentRef)
    .all<{ stepRef: string | null; modelRef: string; place: string; passed: number; costMilliYen: number | null; durationMs: number | null; at: number }>()).results;
  return {
    schema: EVE_AGENT_RECORDS_SCHEMA, exportedAt: iso(input.now), agentRef, name: input.name,
    titles: titles.map(({ cause, at }) => ({ cause, effectiveAt: iso(at) })),
    results: results.map(({ at, passed, ...row }) => ({ ...row, passed: passed === 1, recordedAt: iso(at) })),
  };
}
