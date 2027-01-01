'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { trialRequest, trialText } from './eve-studio';
import { NoahNeuronSlap, NoahNeuronsOutText, useNoahNeuronGate } from './noah-neurons-out';
import { readVoiceTickets, voiceTickets, localRun, cloudVoiceAgents, createVoiceWork, localVoiceAgents, personalVoiceAgents, voiceJobActive, voiceJobLabels, type VoiceAgent, type VoiceJob } from '@/lib/eve-voice-work';
import { NOAH_CLOUD_LIMITS } from '@/lib/noah-cloud-contract';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import css from './eve-voice-conversation.module.css';

function target(agent: Exclude<VoiceAgent, {kind:'local'}>) {
  return agent.kind === 'personal' ? {personalAgentId:agent.id} : {trialModel:agent.model};
}

function agentKey(agent: VoiceAgent) {
  return agent.kind === 'personal' ? agent.id : agent.kind === 'design' ? `design:${agent.model}` : `local:${agent.task}`;
}

// Keep work outside the microphone lifecycle, scoped to one owner, conversation and destination.
export function useVoiceJobs(owner: string, chatId: string, local: boolean) {
  const key = JSON.stringify(['eve-voice-jobs',owner,chatId]);
  const [jobs, setJobs] = useState<VoiceJob[]>(() => {
    if (local) return [];
    try { return readVoiceTickets(sessionStorage.getItem(key)); } catch { return []; }
  });
  const [work] = useState(() => createVoiceWork(async (job, prompt, signal, change) => {
    const agent = job.agent;
    if (agent.kind === 'local') {
      change({state:'running'});
      return localRun(agent.task, prompt, signal);
    }
    return trialText({
      who:target(agent), owner, prompt, signal, jobId:job.jobId,
      plan:agent.kind === 'design' ? agent.plan : undefined,
      onJob:jobId => change({jobId}), onStarted:() => change({state:'running'}),
    });
  }, async (job, signal) => {
    if (job.agent.kind === 'local') return {state:'cancelled'};
    const result = await trialRequest(owner, target(job.agent), signal, {action:'stop',jobId:job.jobId});
    if (result.job && result.job.id === job.jobId) {
      if (result.job.state === 'cancelled') return {state:'cancelled'};
      if (result.job.state === 'returned' && result.job.result?.text) return {state:'returned',text:result.job.result.text};
    }
    throw Error('停止を確認できません。状況を再確認してください。');
  }, rows => {
    setJobs(rows);
    if (!local) {
      try { sessionStorage.setItem(key,voiceTickets(rows)); } catch { /* Still available in this view. */ }
    }
  }, jobs));
  useEffect(() => () => work.dispose(), [work]);
  const working = jobs.some(voiceJobActive);
  const [amendText, setAmendText] = useState<string | null>(null);
  const [keepOriginal,setKeepOriginal] = useState(false);
  const [amendTargetId, setAmendTargetId] = useState<string | null>(null);
  const [amendNotice, setAmendNotice] = useState('');
  const eligible = jobs.filter(job => job.state === 'running' && (job.agent.kind === 'local' || !!job.jobId));
  const reviewTargetId = amendTargetId;
  const amend = (next: string, incremental=false) => {
    setKeepOriginal(incremental);
    const request = next.trim();
    if (!request || request.length > 3000) {
      setAmendText(null);
      setAmendTargetId(null);
      setAmendNotice('変更後の依頼文を3000文字以内で確認してください。');
      return;
    }
    if (!eligible.length) {
      setAmendText(null);
      setAmendTargetId(null);
      setAmendNotice('変更できる実行中の仕事がありません。終了済み・結果不明の仕事は自動で再送しません。');
      return;
    }
    setAmendNotice('');
    setAmendText(request);
    setAmendTargetId(current => current && eligible.some(job => job.id === current)
      ? current : eligible.length === 1 ? eligible[0].id : null);
  };
  const clearAmendment = () => { setKeepOriginal(false); setAmendText(null); setAmendTargetId(null); setAmendNotice(''); };
  const board = (!!jobs.length || !!amendNotice) && <section className={css.jobs} aria-label="Agentの仕事">
    {jobs.map(job => <div key={job.id} className={css.job}>
      <div><strong>{job.agent.name}</strong><output>{voiceJobLabels[job.state]}</output>
        {job.state === 'running' && <button type="button" onClick={() => work.cancel(job.id)} aria-label={job.agent.name + 'を停止'}>停止</button>}
        {job.state === 'unconfirmed' && job.jobId && <button type="button" onClick={() => work.check(job.id)}>状況を再確認</button>}
        {amendText !== null && job.state === 'running' && (job.agent.kind === 'local' || !!job.jobId) &&
          <button type="button" aria-pressed={reviewTargetId === job.id} onClick={() => setAmendTargetId(job.id)}>この仕事を変更</button>}
        {amendText === null && job.state === 'running' && (job.agent.kind === 'local' || !!job.jobId) && job.request &&
          <button type="button" onClick={() => { setKeepOriginal(false); setAmendText(job.request!); setAmendTargetId(job.id); setAmendNotice(''); }}>指示を変更</button>}
      </div>
      {job.error && <p role="alert">{job.error}</p>}
      {job.text && <details><summary>結果を見る</summary><p dir="auto">{job.text}</p></details>}
    </div>)}
    {amendNotice && <p role="alert">{amendNotice}</p>}
    {amendText !== null && reviewTargetId && (() => {
      const selected = jobs.find(job => job.id === reviewTargetId);
      if (!selected || selected.state !== 'running') return <div>
        <p role="alert">対象の仕事が終了したため、変更を開始できません。終了済みの仕事は自動で再送しません。</p>
        <div className={css.controls}>
          {eligible.length > 0 && <button type="button" onClick={() => setAmendTargetId(null)}>変更対象を選び直す</button>}
          <button type="button" onClick={clearAmendment}>戻る</button>
        </div>
      </div>;
      const combined = keepOriginal && selected.request ? selected.request+'\n\n変更点　'+amendText : amendText;
      return <VoiceWorkReview key={`amend-${selected.id}`} owner={owner} local={local} request={combined}
        onlyAgent={selected.agent} onTextChange={value=>{setKeepOriginal(false);setAmendText(value);}}
        start={(_agents, text) => {
          if (!work.replace(selected.id, text)) {
            setAmendNotice('仕事の状態を確認できないため、変更後の依頼を送りませんでした。状況を確認してください。');
            return false;
          }
          clearAmendment();
          return true;
        }} close={clearAmendment} />;
    })()}
    {amendText !== null && !reviewTargetId && <div className={css.controls}>
      <p>{eligible.length?'変更する仕事を1件選んでください。':'変更可能な仕事はありません。'}</p>
      <button type="button" onClick={clearAmendment}>戻る</button>
    </div>}
  </section>;
  return {jobs, work, board, working, amend, amending: amendText !== null};
}

export function VoiceWorkReview({owner, local, request, start, close, onTextChange, preferred, onlyAgent}: {
  owner:string; local:boolean; request:string;
  start:(agents:VoiceAgent[], text:string) => boolean; close:()=>void;
  onTextChange?:(value:string)=>void; preferred?:{id:string;name:string}; onlyAgent?:VoiceAgent;
}) {
  const [draft,setDraft] = useState(request);
  const text = onTextChange ? request : draft;
  const fixed = !!onlyAgent || !!preferred;
  const [extra, setExtra] = useState<VoiceAgent[]>([]);
  const [notice,setNotice] = useState('');
  const choices = useMemo<VoiceAgent[]>(() => {
    if (onlyAgent) return [onlyAgent];
    if (preferred) return local ? [] : [{kind:'personal',id:preferred.id,name:preferred.name}];
    return local ? localVoiceAgents : [cloudVoiceAgents[0],localVoiceAgents[1],cloudVoiceAgents[1],localVoiceAgents[0],...extra];
  },[onlyAgent,preferred,local,extra]);
  const [selected,setSelected] = useState<number[]>(() => fixed ? choices.length ? [0] : [] : [0,1]);
  const cloudCount = selected.filter(i => choices[i]?.kind && choices[i].kind !== 'local').length;
  const neurons = useNoahNeuronGate();
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    field.current?.focus({preventScroll:true});
    field.current?.closest('section')?.scrollIntoView({block:'start'});
  }, []);
  useEffect(() => {
    if (local) return;
    if (fixed) return;
    const ctl = new AbortController();
    void fetch('/api/noah/personal-agents', {cache:'no-store', headers:{[OWNER_SCOPE_HEADER]:owner}, signal:AbortSignal.any([ctl.signal,AbortSignal.timeout(12000)])})
      .then(async response => {
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!ctl.signal.aborted) {
          setExtra(personalVoiceAgents(data,owner));
        }
      }).catch(() => { if (!ctl.signal.aborted) setNotice('自分用Agentの一覧を取得できませんでした。'); });
    return () => ctl.abort();
  },[local,owner,fixed]);
  const changeText = (value:string) => {
    setDraft(value);
    onTextChange?.(value);
  };
  return <section className={css.review} aria-label="Agentへの依頼を確認">
    <strong>{onlyAgent?'指示を変更する':'Agentに任せる'}</strong>
    {text.length>3000 && <p role="alert">変更後の文を3000文字以内に短くしてください。</p>}
    {onlyAgent && <small>元の仕事を停止できたら、下の全文で同じ担当に依頼し直します。</small>}
    <label>渡す内容<textarea ref={field} rows={3} maxLength={3000} value={text} onChange={e=>changeText(e.target.value)} /></label>
    <small>{cloudCount ? 'クラウドの担当には上の文を送信し、利用枠を使います。' : '端末内で該当する文を抜き出します。'}</small>
    {choices.map((agent,i) => fixed ? <div key={agentKey(agent)} className={css.pick}>
      <span>{agent.name}<small>{agent.kind === 'design' ? 'クラウド · ' + agent.plan.outcome : agent.kind === 'personal' ? 'クラウド · 自分用Agent' : '端末内 · 該当する文を抜き出す'}</small></span>
    </div> : <label key={agentKey(agent) + ':' + i} className={css.pick}>
      <input type="checkbox" checked={selected.includes(i)} disabled={!selected.includes(i) && selected.length >= NOAH_CLOUD_LIMITS.concurrent}
        onChange={e=>setSelected(e.target.checked ? [...selected,i] : selected.filter(at=>at!==i))}/>
      <span>{agent.name}<small>{agent.kind === 'design' ? 'クラウド · ' + agent.plan.outcome : agent.kind === 'personal' ? 'クラウド · 自分用Agent' : '端末内 · 該当する文を抜き出す'}</small></span>
    </label>)}
    {preferred && !selected.length && <small role="alert">指定した担当を確認できません。別のAgentへ自動で切り替えません。</small>}
    {cloudCount === 2 && <small>2件ともクラウドで動く間は、次の相談をこの画面で待たせます。進捗はすぐに聞けます。</small>}
    {notice && <small>{notice}</small>}
    <div className={css.controls}>
      <button type="button" onClick={close}>戻る</button>
      <NoahNeuronSlap refusal={neurons.refusal} place="voice-work"><button type="button" className={css.main}
        disabled={!selected.length || (!!preferred && selected.length !== 1) || !text.trim() || text.length>3000} onClick={() => {
          if (cloudCount && neurons.stop('voice-work')) return;
          if (start(selected.map(i=>choices[i]),text)) close();
        }}>{onlyAgent ? '停止を確認して変更' : cloudCount ? '確認して' : '端末で'}{onlyAgent ? '' : `${selected.length}件開始`}</button></NoahNeuronSlap>
    </div>
    <NoahNeuronsOutText refusal={neurons.refusal} place="voice-work" />
  </section>;
}
