/**
 * 持ち主が、自分の Agent の名義と成績を 1 つの JSON で受け取る口の、設定・回数の上限（W-company-role-5・R-company-role-04）。
 * 中身を作るのは lib/eve-build-results.ts の eveAgentRecords。入口は GET /api/noah/personal-agents?id=…&records=1（lib/noah-personal-agents.ts）。
 *
 * - 設定 EVE_BUILD_RESULTS（成績の台帳）が 'on' の時だけ開く。閉じている間は undefined で、2 つの台帳を読まず、画面に押す所も出さない。
 * - 回数は、1 人・1 日（UTC）で数える。新しい表は作らず、lib/eve-one-tap-quota.ts と同じアカウントの回数表を使う。本人の番号は指紋にする。
 * - 回数表が読めない時は、上限を確かめられないので、渡さずに誤りにする。
 */
import { EVE_AGENT_RECORDS_PER_DAY, eveAgentRecords, type EveAgentRecords } from './eve-build-results.ts';
import { parseAkiraFlags } from './noah-akira-config.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { noahQuotaWindow } from './noah-browser-quota.ts';
import { noahCloudDigest } from './noah-cloud-contract.ts';

export const EVE_AGENT_RECORDS_FULL = '今日の受け取りの回数に達しました。日本時間の 9 時を過ぎたら、また受け取れます。';
export const EVE_AGENT_RECORDS_NOT_HOLDER = '今の名義の持ち主ではないため、記録を受け取れません。';

export type EveAgentRecordsPort = (owner: string, agent: { id: string; name: string }) => Promise<EveAgentRecords>;

export function eveAgentRecordsPort(env: Record<string, string | undefined>, db: Pick<D1Database, 'prepare'>, now: () => number = Date.now): EveAgentRecordsPort | undefined {
  if (env.EVE_BUILD_RESULTS !== 'on') return undefined;
  const { realm } = parseAkiraFlags(env);
  return async (owner, agent) => {
    const at = now();
    // 先に読み、渡せる物がある時だけ数える（断った時と、読めなかった時は、回数を減らさない）。
    const records = await eveAgentRecords(db, { owner, realm, id: agent.id, name: agent.name, now: at });
    if (!records) throw new NoahAgentError(EVE_AGENT_RECORDS_NOT_HOLDER, 403);
    // 数えるのと上限を見るのを 1 つの文にするので、同時に来ても越えない。1 日の数（EVE_AGENT_RECORDS_PER_DAY = 10）は候補。
    const taken = await db.prepare(`INSERT INTO rockstar_account_rate_limits(request_key, window, attempts) VALUES (?, ?, 1)
      ON CONFLICT(request_key, window) DO UPDATE SET attempts = attempts + 1 WHERE rockstar_account_rate_limits.attempts < ? RETURNING attempts`)
      .bind(`eve-agent-records:${await noahCloudDigest(owner)}`, noahQuotaWindow(at), EVE_AGENT_RECORDS_PER_DAY).first();
    if (!taken) throw new NoahAgentError(EVE_AGENT_RECORDS_FULL, 429);
    return records;
  };
}
