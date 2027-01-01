'use client';
import { useEffect, useRef, useState } from 'react';
import type { EveLocalMessage } from '@/lib/eve-chat-local';
import type { EveCloudBuildModel } from '@/lib/eve-personal-build';
import { buildVoiceAgent } from '@/lib/eve-voice-build';
import { trialText } from './eve-studio';
import { NoahNeuronSlap, NoahNeuronsOutText, useNoahNeuronGate } from './noah-neurons-out';
import css from './eve-voice-conversation.module.css';

const stages:Record<string,string> = {
  building:'Agentを作成中', 'trial-ready':'作成しました。次は例文で試します。', trial:'例文で試運転中', 'checking-trial':'試運転を再確認中',
  jev:'合格条件を照合中', 'saving-pass':'試運転の結果を記録中', held:'作成を保留中', passed:'試運転に合格',
};
type Choice = {separateTrial?:boolean; buildModel?:EveCloudBuildModel; runModel?:EveCloudBuildModel; label:string};
type Agent = {id:string; name:string};
export type VoiceBuildProps = {
  buildChoice:(designId:string)=>Choice|null;
  recordBuild:(design:EveLocalMessage,id:string,build?:{model?:unknown; instructions?:unknown})=>void;
};

// The design lives with the conversation. Replacing it detaches any old trial.
export function useVoiceDesigner(owner:string, local:boolean, settings:VoiceBuildProps) {
  const neurons = useNoahNeuronGate();
  const [design,setDesign] = useState<EveLocalMessage>();
  const [ready,setReady] = useState<Agent>();
  const [trial,setTrial] = useState<{sample:string; start:()=>void}>();
  const [stage,setStage] = useState('');
  const [failure,setFailure] = useState('');
  const [running,setRunning] = useState(false);
  const [resume,setResume] = useState<{jobId:string; choice:Choice}>();
  const attempt = useRef<AbortController | null>(null);
  const version = useRef(0);
  const selected = useRef('');
  useEffect(()=>()=>{ attempt.current?.abort(); },[]);
  function replace(next?:EveLocalMessage) {
    if (!next) version.current++;
    const pending = attempt.current;
    attempt.current = null;
    pending?.abort();
    selected.current = next?.id ?? '';
    setTrial(undefined); setDesign(next); setReady(undefined); setRunning(false); setResume(undefined);
    setFailure(''); setStage(''); neurons.clear();
    return !!pending;
  }
  const plan = design?.plan;
  const choice = design && !local ? resume?.choice ?? settings.buildChoice(design.id) : null;
  const restricted = plan?.hands?.length || design?.plannedHands?.length;
  async function build() {
    if (!design || selected.current !== design.id || !plan || restricted || !choice || attempt.current || ready) return;
    const controller = new AbortController();
    const {signal} = controller;
    attempt.current = controller;
    setRunning(true); setStage(resume?'試運転の結果を確認中':'作成を準備中'); setFailure(''); neurons.clear();
    try {
      const result = await buildVoiceAgent({
        owner, designId:design.id, plan, signal, confirmed:true,
        buildModel:choice.buildModel, runModel:choice.runModel, trialJobId:resume?.jobId,
        confirmTrial:choice.separateTrial ? (sample,signal)=>new Promise<void>((resolve,reject)=>{
          const cancelled=()=>reject(signal.reason);
          signal.addEventListener('abort',cancelled,{once:true});
          setTrial({sample,start:()=>{
            signal.removeEventListener('abort',cancelled);
            setTrial(undefined); resolve();
          }});
        }) : undefined,
        beforeBuild:()=>!signal.aborted && !neurons.stop('voice-build'),
        onBuilt:(id,build)=>{ if (!signal.aborted) settings.recordBuild(design,id,build); },
        progress:message=>{ if (!signal.aborted) setStage(stages[message] ?? message); },
        onJob:id=>{ if (!signal.aborted) setResume(id ? {jobId:id,choice} : undefined); },
        trial:async (agentId,prompt,signal,jobId,onJob)=>{
          const text = await trialText({owner,who:{personalAgentId:agentId},signal,prompt,jobId,
            onJob:id=>{
              if (signal.aborted) return;
              jobId=id; onJob?.(id);
            }});
          if (!jobId) throw Error('試運転の受付番号を確認できません。');
          return {text,jobId};
        },
      });
      if (signal.aborted) return;
      setResume(undefined); setReady(result); setStage(result.name+'の試運転が通りました。');
    } catch (e) {
      if (signal.aborted) return;
      const reason = e instanceof Error ? e.message : '作成結果を確認できませんでした。';
      setStage('');
      if (!neurons.refused('voice-build',reason)) setFailure(reason);
    } finally {
      if (attempt.current === controller) { attempt.current=null; setRunning(false); }
    }
  }
  function panel(locked:boolean, request:()=>void) {
    if (!plan) return null;
    return <section className={css.review} aria-label="話して作るAgent">
      <strong>{plan.name}</strong>
      <div>{plan.input} → {plan.outcome}</div>
      <details><summary>設計と合格条件</summary>
        <p>{plan.summary}</p>
        {plan.steps.map((step,i)=><p key={i}>{step.role} → {step.output}</p>)}
        <p>合格条件　{plan.acceptance}</p>
      </details>
      {stage && <output aria-live="polite">{stage}</output>}
      {failure && <p role="alert">{failure}</p>}
      {ready ? <div className={css.controls}><button type="button" disabled={locked} className={css.main} onClick={request}>この担当に依頼</button></div> :
        trial ? <>
          <p dir="auto">{trial.sample}</p>
          <small>上の例文をクラウドの担当に送り、ニューロンを使います。</small>
          <div className={css.controls}><button type="button" className={css.main} disabled={locked} onClick={trial.start}>確認して試運転</button></div>
        </> : running ? <small>別の話を続けられます。送信済みの処理は音声を閉じても続きます。</small> :
        !choice || restricted ? <small>{local?'この端末で設計しました。クラウドには送りません。':'選んだ計算先や外部操作の設定は、会話の設計案から確認してください。'}</small> :
        <>
          <small>{choice.label}。{resume?'同じ試運転の結果を照会します。':choice.separateTrial?'設計をクラウドに保存します。作成にニューロンを使います。試運転の前に例文を確認できます。':'設計をクラウドに保存し、例文で試します。ニューロンを使います。'}</small>
          <div className={css.controls}>
            <NoahNeuronSlap refusal={neurons.refusal} place="voice-build">
              <button type="button" className={css.main} disabled={locked} onClick={()=>void build()}>{resume?'試運転を再確認':choice.separateTrial?'確認して作成':'確認して作成・試運転'}</button>
            </NoahNeuronSlap>
          </div>
          <NoahNeuronsOutText refusal={neurons.refusal} place="voice-build" />
        </>}
    </section>;
  }
  return {design,ready,running,stage,version,replace,panel};
}
