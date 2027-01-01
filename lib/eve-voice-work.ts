import type { EveChatPlan } from './eve-chat.ts';
import { eveCloudBuildModels, type EveCloudBuildModel } from './eve-personal-build.ts';
import { noahCloudId, NOAH_CLOUD_LIMITS } from './noah-cloud-contract.ts';

export type VoiceAgent =
  | { name: string; kind: 'local'; task: 'dates' | 'actions' }
  | { name: string; kind: 'design'; model: EveCloudBuildModel; plan: EveChatPlan }
  | { name: string; kind: 'personal'; id: string };

function design(name: string, role: string, output: string, model: EveCloudBuildModel): VoiceAgent {
  return { name, kind: 'design', model, plan: {
    name, summary: role, input: '本人が確認した依頼文', outcome: output, acceptance: '与えられた条件を守り、不明な点と提案を区別する。',
    steps: [{ agentId: null, role, output }],
  } };
}

// Each trial has an independent service identity per model. Neither plan has tools or side effects.
export const cloudVoiceAgents = [
  design('企画担当', '目的と条件から具体案を作る。依頼に役割の指定があれば企画の部分を担当する。', '目的に合う提案と理由、すぐに着手できる手順', eveCloudBuildModels[0]),
  design('検討担当', '依頼を別の視点から検討し、見落としや制約を洗い出す。検収の判定はしない。', '懸念点と対策、不明な点を確かめる質問', eveCloudBuildModels[1]),
];
export const localVoiceAgents: VoiceAgent[] = [
  { name: '日程の抽出', kind: 'local', task: 'dates' },
  { name: '作業の抽出', kind: 'local', task: 'actions' },
];

export function personalVoiceAgents(data: unknown, owner: string): VoiceAgent[] {
  const board = data as {ownerScope?: unknown; agents?: unknown};
  if (!owner || board?.ownerScope !== owner || !Array.isArray(board.agents)) return [];
  const agents = new Map<string, VoiceAgent>();
  for (const row of board.agents) {
    if (row?.trial === 'passed' && noahCloudId(row.id) && typeof row.name === 'string' && row.name.trim() && !row.hands?.length) {
      agents.set(row.id, {kind:'personal', name:row.name.slice(0,100), id:row.id});
    }
  }
  return [...agents.values()];
}

export function voiceCommand(text: string) {
  const words = text.trim().normalize('NFKC').replace(/[。.!?！？\s]+$/u, '');
  if (/^(?:(?:いま|今)(?:の)?|仕事の|作業の|エージェントの|任せた仕事の)?(?:進捗|進み具合|状況|状態)(?:は|を)?(?:教えて|聞かせて|どう|どうなってる|どうなっています|どんな感じ)?(?:ですか)?$/u.test(words) ||
      /^(?:今|いま)(?:の)?(?:仕事|作業|依頼)(?:の)?(?:進捗|進み具合|状況|状態)(?:は|を)?(?:教えて|聞かせて|どう|どうなってる|どうなっています|どんな感じ)?(?:ですか)?$/u.test(words) ||
      /^(?:(?:いま|今)(?:の)?(?:仕事|作業|依頼|任せた仕事)?(?:は|が)?)?(?:どうなってる|どうなった|どうなっています|どこまで(?:進んだ|進んでる|進みました)|どんな感じ)(?:の|ですか)?$/u.test(words))
    return { type: 'status' as const };
  const match = /^(?:エージェント|agents?)(?:に(?!ついて|関して|よる|なる)|で(?!す|き|は))(?:分担して|任せて|頼んで|お願い|依頼して)?[。、,:\s]*([\s\S]*)$/iu.exec(words);
  return match ? { type:'review' as const, request:match[1].trim() } : { type:'chat' as const };
}

/** Detect a spoken correction and return the replacement text for a full review. */
export function voiceAmendment(text: string): string | null {
  let words = text.trim().normalize('NFKC').replace(/[。.!?！？\s]+$/u, '');
  if (!words) return null;
  let marked = false;
  if (/^やっぱり(?=.+(?:にして|に変えて|を加えて|追加して|をお願い|直して|含めて|作って|やめて|だけで)(?:ください)?$)/u.test(words)) {
    words = words.slice(4).replace(/^[、,：:\s]+/u,'');
    marked = true;
  }
  while (/^(?:やっぱり|違う)(?:[、,：:\s]+|$)/u.test(words)) {
    words = words.replace(/^(?:やっぱり|違う)(?:[、,：:\s]+|$)/u, '').trim();
    marked = true;
  }
  const explicit = /^(?:さっきの|先ほどの|今の|いまの)(?:依頼|仕事|指示)(?:を|は)[、,：:\s]*([\s\S]+?)\s*(?:に|へ)\s*(?:変更(?:して|してください)?|変えて(?:ください)?)$/u.exec(words);
  if (explicit) words = explicit[1];
  else if (!marked) return null;
  words = words.trim().replace(/^[、,：:\s「『"“]+|[」』"”]+$/gu, '').trim();
  return words && words.length <= 3000 ? words : null;
}

export type VoiceJob = {
  id: string; agent: VoiceAgent; jobId?: string;
  state: 'starting' | 'running' | 'returned' | 'failed' | 'rejected' | 'unconfirmed' | 'stopping' | 'cancelled';
  /** The full request exists only in this view's memory; voiceTickets deliberately omits it. */
  request?: string; text?: string; error?: string;
};
export const voiceJobLabels = {
  failed:'失敗しました', rejected:'受け付けられませんでした', starting:'受付を確認中', running:'進行中', returned:'結果を受け取りました', unconfirmed:'結果を確認できません',
  stopping:'停止を確認中', cancelled:'停止済み',
};
export const voiceJobActive = (row: VoiceJob) => ['starting','running','stopping'].includes(row.state);
export const voiceProgress = (jobs: VoiceJob[]) => jobs.length
  ? jobs.map(job => job.agent.name + '、' + voiceJobLabels[job.state]).join('。') + '。'
  : 'この会話で頼んだ仕事はまだありません。';

type Run = (job: VoiceJob, text: string, signal: AbortSignal, update: (change: Partial<VoiceJob>) => void) => Promise<string>;
type Stop = (job: VoiceJob, signal: AbortSignal) => Promise<{state:'returned'; text:string} | {state:'cancelled'}>;

// The tab stores only routing IDs. The server rechecks the current owner on every read.
export function voiceTickets(jobs: VoiceJob[]) {
  return JSON.stringify(jobs.flatMap(({agent,jobId,state}) =>
    !jobId || agent.kind === 'local' || !['starting','running','stopping','returned','unconfirmed'].includes(state)
      ? [] : [{jobId, ...(agent.kind === 'personal' ? {personal:agent.id} : {model:agent.model})}]).slice(-12));
}
export function readVoiceTickets(raw: string | null): VoiceJob[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const jobs = new Map<string,VoiceJob>();
    for (const row of data.slice(-12)) {
      if (!noahCloudId(row?.jobId)) continue;
      const agent: VoiceAgent | undefined = noahCloudId(row.personal)
        ? {kind:'personal',id:row.personal,name:'自分用Agent'}
        : cloudVoiceAgents.find(a => a.kind === 'design' && a.model === row.model);
      if (agent) jobs.set(row.jobId,{agent,jobId:row.jobId,id:row.jobId,state:'unconfirmed'});
    }
    return [...jobs.values()];
  } catch { return []; }
}

/** One confirmed batch. Audio shutdown never closes this queue. A retry reads an existing ID only. */
export function createVoiceWork(run: Run, stop: Stop, changed: (jobs: VoiceJob[]) => void, saved: VoiceJob[] = []) {
  const rows = new Map(saved.map(row => [row.id,row]));
  const active = new Map<string, AbortController>();
  function launch(job: VoiceJob, prompt: string, cancel = false) {
    const ctl = new AbortController();
    active.set(job.id, ctl);
    const patch = (change: Partial<VoiceJob>) => {
      if (ctl.signal.aborted) return;
      rows.set(job.id, {...rows.get(job.id)!, ...change});
      changed([...rows.values()]);
    };
    patch({state: cancel ? 'stopping' : 'starting', error:undefined});
    void (async () => {
      try {
        if (cancel) patch(await stop(job, ctl.signal));
        else {
          const text = await run(job, prompt, ctl.signal, patch);
          if (!text.trim()) throw Error('返答が空です。');
          patch({state:'returned', text});
        }
      } catch (e) {
        const failure = e as {status?:number; terminal?:string};
        const rejected = !cancel && !job.jobId && [400,403,409,429].includes(failure?.status ?? 0);
        const state = failure?.terminal === 'cancelled' ? 'cancelled'
          : failure?.terminal || job.agent.kind === 'local' ? 'failed'
          : rejected ? 'rejected' : 'unconfirmed';
        patch({state, error:state === 'cancelled' ? undefined : e instanceof Error ? e.message : '接続を確認してください。'});
      } finally { if (active.get(job.id) === ctl) active.delete(job.id); }
    })();
  }
  return {
    start(agents: VoiceAgent[], input: string) {
      if (active.size || !input.trim() || input.length > 3000 || !agents.length ||
        agents.length > NOAH_CLOUD_LIMITS.concurrent || new Set(agents.map(a =>
          a.kind === 'personal' ? a.id : a.kind === 'design' ? a.model : a.task)).size !== agents.length) return false;
      const request = input.trim();
      const jobs = agents.map(agent => ({id:crypto.randomUUID(), agent, request, state:'starting' as const}));
      for (const job of jobs) rows.set(job.id, job);
      for (const job of jobs) launch(job, request);
      return true;
    },
    replace(id: string, input: string) {
      const previous = rows.get(id);
      const request = input.trim();
      if (!previous || previous.state !== 'running' || !request || request.length > 3000 ||
          (previous.agent.kind !== 'local' && !previous.jobId)) return false;
      const oldController = active.get(id);
      const controller = new AbortController();
      oldController?.abort();
      active.set(id, controller);
      const patch = (change: Partial<VoiceJob>) => {
        if (controller.signal.aborted) return;
        rows.set(id, {...rows.get(id)!, ...change});
        changed([...rows.values()]);
      };
      patch({state:'stopping', error:undefined});
      void (async () => {
        try {
          const result = await stop(previous, controller.signal);
          if (controller.signal.aborted) return;
          if (result.state !== 'cancelled') {
            patch({state:'returned', text:result.text, error:'変更前に完了したため、新しい依頼は送っていません。'});
            return;
          }
          patch({state:'cancelled', jobId:undefined});
          const cloudActive = [...rows.values()].filter(row => row.id !== id && row.agent.kind !== 'local' && voiceJobActive(row)).length;
          if (previous.agent.kind !== 'local' && cloudActive >= NOAH_CLOUD_LIMITS.concurrent) {
            const blocked: VoiceJob = {id:crypto.randomUUID(), agent:previous.agent, request, state:'rejected', error:'クラウドの同時実行枠が埋まったため変更後の依頼を開始できません。状況を確認してから再度依頼してください。'};
            rows.set(blocked.id, blocked);
            changed([...rows.values()]);
            return;
          }
          const next: VoiceJob = {id:crypto.randomUUID(), agent:previous.agent, request, state:'starting'};
          rows.set(next.id, next);
          changed([...rows.values()]);
          launch(next, request);
        } catch (error) {
          const failure = error as {terminal?:string};
          const state = failure?.terminal === 'cancelled' ? 'cancelled' : failure?.terminal ? 'failed' : 'unconfirmed';
          patch({state, error:state === 'cancelled' ? undefined : error instanceof Error ? error.message : '停止を確認できません。状況を再確認してください。'});
        } finally {
          if (active.get(id) === controller) active.delete(id);
        }
      })();
      return true;
    },
    check(id: string) {
      const job = rows.get(id);
      if (job?.state === 'unconfirmed' && job.jobId && !active.has(id)) launch(job, '');
    },
    cancel(id: string) {
      const job = rows.get(id);
      if (!job || job.state !== 'running' || (!job.jobId && job.agent.kind !== 'local')) return;
      active.get(id)?.abort();
      launch(job, '', true);
    },
    dispose() { for (const ctl of active.values()) ctl.abort(); active.clear(); },
  };
}

export function localRun(task: 'dates' | 'actions', text: string, signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    const worker = new Worker(new URL('./eve-voice-extract-worker.ts', import.meta.url), {type:'module'});
    const end = () => { worker.terminate(); signal.removeEventListener('abort', abort); };
    const abort = () => { end(); reject(signal.reason); };
    signal.addEventListener('abort', abort, {once:true});
    worker.onmessage = e => { end(); resolve(e.data); };
    worker.onerror = () => { end(); reject(Error('この端末で処理を開始できませんでした。')); };
    worker.postMessage({task,text});
  });
}
