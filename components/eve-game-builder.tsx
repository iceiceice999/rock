'use client';

import { useEffect, useRef, useState } from 'react';
import type { GameSpec } from '../lib/eve-game-engine';
import type { Genre, Target } from '../lib/eve-game-project';
import css from './eve-game.module.css';

const endpoint='http://127.0.0.1:48329/eve/game/v1/';
const phases = { build:'ビルド中',test:'テスト中',repair:'自動修正中',done:'ビルドとテストが完了',blocked:'環境の準備が必要',failed:'未合格',cancelled:'中止' };
type Update = {
  phase:keyof typeof phases; detail:string; folder?:string; artifact?:string; attempt?:number;
  level?:string; history:{number:number;stage:string;repair?:string;source:string}[];
};
type Game = {target:Target;genre:Genre;spec:GameSpec};
type Active = {access:string;id?:string;stopped:boolean};
class LinkError extends Error {}
async function call(action:string,body:unknown,access?:string) {
  const response=await fetch(endpoint+action,{
    method:'POST',mode:'cors',referrerPolicy:'no-referrer',credentials:'omit',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},
    body:JSON.stringify(body),signal:AbortSignal.timeout(10000),
  }).catch(()=>{ throw new LinkError('同じPCで接続プログラムを起動し、ブラウザのローカル接続を許可してください。'); });
  if(response.status===409)throw Error('このPCでは別のビルドを実行中です。終了後に再試行してください。');
  if(response.status===403)throw new LinkError('接続コードが無効または期限切れです。プログラムを再起動して接続し直してください。');
  if(!response.ok)throw Error('PCのビルド結果を取得できませんでした。プログラムの版を確認してください。');
  return response.json();
}
function stop(job:Active|null){
  if(!job||job.stopped)return;
  job.stopped=true;
  if(job.id)void call('stop',{id:job.id},job.access).catch(()=>{});
}

export function useGameBuilder(owner?:string) {
  const [link,setLink]=useState<{owner:string;access:string}>();
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState('');
  const [report,setReport]=useState<Update>();
  const job=useRef<Active|null>(null);
  const session=useRef('');
  const connection=useRef('');
  const epoch=useRef(0);
  const access=owner===link?.owner?link?.access:undefined;

  useEffect(()=>{
    session.current=owner||'';
    return ()=>{
      session.current='';
      stop(job.current);
      epoch.current=epoch.current+1;
      if(connection.current)void call('disconnect',{},connection.current).catch(()=>{});
      connection.current='';
    };
  },[owner]);

  function clear() {
    epoch.current=epoch.current+1;
    stop(job.current);job.current=null;
    setPending(false);setReport(undefined);setMessage('');
  }
  async function start(game:Game, accessKey=access) {
    if(!accessKey||session.current!==owner)return;
    clear();
    const active:Active={access:accessKey,stopped:false};
    job.current=active;
    setPending(true);
    try {
      const {title,hero,prize,palette,goal,pace,seed,choices,test}=game.spec;
      const input={target:game.target,genre:game.genre,spec:{title,hero,prize,palette,goal,pace,seed,choices,test}};
      const {id}=await call('start',input,accessKey) as {id:string};
      if(active.stopped){void call('stop',{id},accessKey).catch(()=>{});return;}
      active.id=id;
      while(!active.stopped){
        const result=await call('status',{id},accessKey) as Update;
        if(active.stopped)return;
        if(!Object.hasOwn(phases,result.phase)||!Array.isArray(result.history))throw Error('検査結果の形式を確認できません。');
        setReport(result);
        if(!['build','test','repair'].includes(result.phase))break;
        await new Promise(resolve=>window.setTimeout(resolve,1000));
        if(active.stopped)return;
      }
    }catch(error){
      if(!active.stopped){
        stop(active);setReport(undefined);
        setMessage(error instanceof Error?error.message:'PCに接続できません。');
        if(error instanceof LinkError)setLink(undefined);
      }
    }finally{
      if(job.current===active){job.current=null;setPending(false);}
    }
  }
  async function pair(code:string,game?:Game){
    if(!owner||pending)return;
    const request=epoch.current+1;
    epoch.current=request;
    setPending(true);setMessage('');
    try {
      const result=await call('pair',{code:code.trim()}) as {access:string};
      if(session.current!==owner||request!==epoch.current){
        void call('disconnect',{},result.access).catch(()=>{});return;
      }
      if(!/^[\w-]{32}$/.test(result.access))throw Error('PCの接続コードを確認できません。');
      connection.current=result.access;
      setLink({owner,access:result.access});
      if(game)await start(game,result.access);
    }catch(error){if(request===epoch.current)setMessage(error instanceof Error?error.message:'PCと接続できません。');}
    finally{if(request===epoch.current)setPending(false);}
  }
  function disconnect(){
    clear();setLink(undefined);connection.current='';
    if(access)void call('disconnect',{},access).catch(()=>{});
  }
  return {connected:!!access,pending,message,report,pair,start,clear,disconnect};
}

export function GameBuildPanel({builder,game}:{builder:ReturnType<typeof useGameBuilder>;game?:Game}) {
  const code=useRef<HTMLInputElement>(null);
  const {report,connected,pending,message}=builder;
  const current=game?report:undefined;
  return <section className={css.pcBuild} aria-label="配信先のビルドとテスト">
    {connected ? <>
      <div className={css.pcRow}>
        <strong>{game?pending&&!current?'PCに送信中…':current?phases[current.phase]:'PCでビルド可能':'PCで自動ビルド・テスト'}</strong>
        {pending?<button type="button" onClick={builder.clear}>ビルドを中止</button>
          : <button type="button" onClick={builder.disconnect}>接続を解除</button>}
      </div>
      {current&&<div aria-live="polite">
        {current.history.map(step=>step.repair?<p key={step.number}>{step.number}回目の修正　{step.repair}</p>:null)}
        <p>{current.history.length||1}回目　{current.detail}</p>
        {current.folder&&<code>Eve-Builds/{current.folder}/{current.artifact??'result.json'}</code>}
      </div>}
      {game&&!pending&&<button type="button" className={css.secondary} onClick={()=>void builder.start(game)}>
        {current?'もう一度ビルドしてテスト':'PCでビルドしてテスト'}
      </button>}
      {!game&&<p>新規作品とEve形式の移植は、ブラウザ検査後に接続したPCで自動実行します。</p>}
    </>:<details>
      <summary>PCでビルド・テスト・自動修正を使う</summary>
      <p>最初に開発用PCで接続します。配信先の開発ツールとNode.js 22以降が必要です。</p>
      <a download="eve-game-runner.mjs" href="/eve-game-runner.mjs">接続プログラムを保存</a>
      <p>保存したフォルダで次のコマンドを実行し、表示されたコードを入力してください。</p>
      <code>node eve-game-runner.mjs</code>
      <div className={css.pcRow}>
        <input ref={code} type="password" autoComplete="off" maxLength={64} aria-label="PCの接続コード" placeholder="PCの接続コード"/>
        <button type="button" disabled={pending} onClick={()=>{const value=code.current?.value||'';if(code.current)code.current.value='';void builder.pair(value,game)}}>{pending?'接続中…':game?'接続してビルド':'接続する'}</button>
      </div>
      <p>新規作品とEve形式の移植では、検証した設定だけを同じPCに渡し、診断に応じて最大2回修正します。移植元のコードは実行しません。接続は30分間有効です。Playables ZIPに公式SDKの参照を追加し、PCでは代替処理で起動通知の順序を確認します。公式SDKとの接続とYouTube内の動作は未確認です。</p>
      <details><summary>必要な開発環境</summary>
        <p>Steam は Godot 4、Roblox は Luau CLI、Playables は Chrome、iOS は Xcode と iOS Simulator、Android は Android SDK と Kotlin・JDK、Switch は承認済みのUnity開発環境が必要です。</p>
        <p>Switchは承認済みのPCで EVE_UNITY にUnity実行ファイルの絶対パスを設定し、EVE_SWITCH_APPROVED=1 を指定して起動します。開発機での確認は別途必要です。</p>
        <p>ビルド結果はPCの Eve-Builds に保存します。実行環境や実機で確認できた範囲を結果に表示します。</p>
      </details>
    </details>}
    {message&&<p role="alert">{message}</p>}
  </section>;
}
