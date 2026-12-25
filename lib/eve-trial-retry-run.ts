/**
 * 「もう一度試す」を押した時の、画面の側の進め方（W-eve-search-to-build-12）。保存はしない。通信と時計は、呼ぶ側が渡せる。
 *
 * 1. サーバー（lib/eve-trial-retry.ts）に、試す回の番号を聞く。番号は、サーバーが決める（2 つの画面で押しても、同じ番号）。
 * 2. 「始めてよい」と言われた時だけ、今あるクラウドの口で、その番号の回を 1 回始める。「動いている」と言われた時は、始めずに待つ。
 * 3. 終わったら、結果をサーバーの Jev に見てもらう。合否を決めるのも、印を替えるのも、サーバー。ここは、返事を返すだけ。
 * 画面は、検索の言葉も依頼の文も送らない。送るのは、Agent の番号・回の番号・設計案の入力例だけ。
 */
import { NOAH_EVE_HERMES_PROJECT } from './noah-cloud-contract.ts';
import { OWNER_SCOPE_HEADER } from './owner-intent.ts';
import type { JevTrialNeed } from './jev-trial.ts';

export const EVE_RETRIAL_PATH = '/api/noah/personal-agents/trial';
/** 1 回の押しで、結果を待つ長さ。過ぎたら「まだ試しています」と返す（回は、クラウドで続く。次の押しは、同じ番号を読むだけ）。 */
export const EVE_RETRIAL_WAIT_MS = 120_000;
const POLL_MS = 1500;

export type EveRetrialOutcome = {
  state: 'passed' | 'running' | 'failed' | 'stopped' | 'unreadable';
  jobId?: string;
  missing?: readonly JevTrialNeed[];
  error?: string;
};
type Asked = Omit<EveRetrialOutcome, 'state'> & { state: EveRetrialOutcome['state'] | 'start' };
type Reply = { ownerScope?: string; error?: string; state?: string; jobId?: string; missing?: JevTrialNeed[]; connection?: { id?: string; state?: string } | null; job?: { id?: string; state?: string } | null };

export async function eveRetrialRun(input: {
  owner: string; agentId: string;
  /** 設計案の入力例。新しく試す時だけ、クラウドへ渡す。 */
  prompt: string;
  signal: AbortSignal;
  fetcher?: typeof fetch; pause?: (ms: number) => Promise<void>; now?: () => number; newId?: () => string;
}): Promise<EveRetrialOutcome> {
  const { owner, agentId, signal } = input;
  const fetcher = input.fetcher ?? fetch, now = input.now ?? Date.now, newId = input.newId ?? (() => crypto.randomUUID());
  const pause = input.pause ?? ((ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); }));
  const headers = { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: owner };
  const call = async (url: string, body?: Record<string, unknown>) => {
    const response = await fetcher(url, { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      ...(body ? { method: 'POST', headers, body: JSON.stringify({ ...body, confirm: true }) } : {}) });
    const data = await response.json() as Reply;
    if (!response.ok) throw Object.assign(Error(data.error || 'クラウドに接続できません。'), { status: response.status });
    if (data.ownerScope !== owner) throw Error('利用者が変わりました。画面を読み直してください。');
    return data;
  };
  /** サーバーの Jev に聞く。jobId を付けた時は、その回の結果を見てもらう。 */
  const ask = async (jobId?: string): Promise<Asked> => {
    const data = await call(EVE_RETRIAL_PATH, { id: agentId, ...(jobId ? { jobId } : {}) });
    if (!['passed', 'start', 'running', 'failed', 'stopped', 'unreadable'].includes(String(data.state))) throw Error('試した結果を確かめられませんでした。もう一度試してください。');
    return { state: data.state as Asked['state'], jobId: data.jobId, missing: data.missing, error: data.error };
  };
  /** 結果を見てもらった後の返事。「始めてよい」は、結果の返事としては来ない（来た時は、まだ動いている物として扱う）。 */
  const settled = (asked: Asked): EveRetrialOutcome => asked.state === 'start' ? { state: 'running', jobId: asked.jobId } : { ...asked, state: asked.state };
  const target = { projectId: NOAH_EVE_HERMES_PROJECT, personalAgentId: agentId };
  const cloud = (action?: Record<string, unknown>, jobId?: string) => action
    ? call('/api/noah/cloud-agents', { ...target, ...action })
    : call('/api/noah/cloud-agents?' + new URLSearchParams({ ...target, ...(jobId ? { jobId } : {}) }).toString());
  const started = now();
  /** 少し待つ。待つ長さを過ぎたら false。 */
  const wait = async () => { await pause(POLL_MS); signal.throwIfAborted(); return now() - started <= EVE_RETRIAL_WAIT_MS; };

  const first = await ask();
  if (first.state !== 'start' && first.state !== 'running') return settled(first);
  const jobId = first.jobId;
  if (!jobId) throw Error('試した結果を確かめられませんでした。もう一度試してください。');
  let job: Reply['job'];
  if (first.state === 'start') {
    let { connection } = await cloud({ action: 'connect', id: newId() });
    while (connection?.state === 'preparing') {
      if (!await wait()) return { state: 'running', jobId };
      connection = (await cloud()).connection;
    }
    if (connection?.state !== 'connected' || !connection.id) throw Error('試運転の接続を確認してください。');
    try { job = (await cloud({ action: 'start', connectionId: connection.id, jobId, prompt: input.prompt })).job; }
    catch (error) {
      // 受け付けられなかった回の理由は、仕事の記録に残る。残っていれば、サーバーの読みを返す。無ければ、そのままの理由を出す。
      if (signal.aborted) throw error;
      let recorded: Asked;
      try { recorded = await ask(jobId); } catch { throw error; }
      return settled(recorded);
    }
  } else job = (await cloud(undefined, jobId)).job;
  while (job?.id === jobId && ['queued', 'running'].includes(String(job.state))) {
    if (!await wait()) return { state: 'running', jobId };
    job = (await cloud(undefined, jobId)).job;
  }
  return settled(await ask(jobId));
}
