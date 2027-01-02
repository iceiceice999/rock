'use client';
import { useEffect, useRef, useState } from 'react';
import { AudioLines, ListChecks, Mic, MicOff, VolumeX, X } from 'lucide-react';
import type { EveLocalChat, EveLocalMessage } from '@/lib/eve-chat-local';
import { pcContext, pcName } from '@/lib/eve-pc';
import { PcReview } from './eve-pc';
import { createEveLiveVoice } from '@/lib/eve-live-voice';
import { createEveOnlineVoice } from '@/lib/eve-live-online-client';
import { useVoiceDesigner, type VoiceBuildProps } from './eve-voice-designer';
import { voiceAmendment, voiceCommand, voiceJobActive, voiceProgress } from '@/lib/eve-voice-work';
import { EveVoiceOrb } from './noah-eve-voice-orb';
import { useVoiceJobs, VoiceWorkReview } from './eve-voice-jobs';
import css from './eve-voice-conversation.module.css';

type Turn = {text:string; design:boolean; aside:boolean; version:number};
type Online = {available:boolean; ownerScope:string|null; disclosure:string; maxSessionSeconds:number|null};
type Props = VoiceBuildProps & {
  takeIdea?:(text:string)=>boolean;
  pc?: {
    model: string; connected: boolean; reconnect: () => void; cancel?: () => void;
    send: (review: ReturnType<typeof pcContext>, text: string) => Promise<void>;
  };
  chat: EveLocalChat; local: boolean; busy: boolean; disabled: boolean;
  error: string; confirmation: boolean; ask: (text:string, design:boolean) => Promise<EveLocalMessage | "confirm" | undefined>;
  confirm: () => Promise<EveLocalMessage | undefined>; edit: () => void; open: boolean; close: () => void;
};
type Voice = ReturnType<typeof createEveLiveVoice> | ReturnType<typeof createEveOnlineVoice>;
type Phase = 'preparing' | 'listening' | 'muted' | 'stopped';

export function EveVoiceConversation({takeIdea,chat,local,pc,busy,disabled,error,confirmation,ask,confirm,edit,open,close,...settings}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const voice = useRef<Voice | null>(null);
  const [phase,setPhase] = useState<Phase>('stopped');
  const [speaking,setSpeaking] = useState(false);
  const [partial,setPartial] = useState('');
  const [notice,setNotice] = useState('');
  const [download,setDownload] = useState(false);
  const [review,setReview] = useState<string|null>(null);
  const [pcReview,setPcReview] = useState<{text:string; messages:ReturnType<typeof pcContext>}>();
  const confirming = confirmation || !!pcReview;
  const localJobs = local || !!pc;
  const [queue,setQueue] = useState<Turn[]>([]);
  const [addressed,setAddressed] = useState(false);
  const [online,setOnline] = useState<Online>();
  const [remote,setRemote] = useState(false);
  const [liveLog,setLiveLog] = useState<{role:string; text:string}[]>([]);
  const builder = useVoiceDesigner(chat.owner,localJobs,settings);
  const [preferred,setPreferred] = useState<{id:string; name:string}>();
  const [heard,setHeard] = useState('');
  const [caption,setCaption] = useState('');
  const [writing,setWriting] = useState('');
  const [inFlight,setInFlight] = useState(false);
  const [transcript,setTranscript] = useState(false);
  const {jobs,working,board,work,amending,amend} = useVoiceJobs(chat.owner,chat.id,localJobs);
  const full = jobs.filter(j => j.agent.kind !== 'local' && voiceJobActive(j)).length >= 2;
  const lastUser = chat.messages.findLast(m=>m.role==='user')?.content ?? '';
  const last = chat.messages.at(-1);
  const spoken = useRef('');
  const generation = useRef(0);
  const drafting = useRef(false);
  const active = phase === 'listening' || phase === 'muted';
  const muted = phase === 'muted';
  const now = {jobs,working,review,confirmation:confirming,lastUser,builder,amend,amending};
  const latest = useRef(now);
  useEffect(() => { latest.current = now; });

  useEffect(()=>{
    if (!open || localJobs || disabled) return;
    const abort = new AbortController();
    void fetch('/api/eve/live-session',{cache:'no-store',signal:abort.signal})
      .then(async response=>response.ok ? await response.json() as Online : undefined)
      .then(option=>{
        if (!abort.signal.aborted) setOnline(option?.available && option.ownerScope===chat.owner && option.disclosure ? option : undefined);
      }).catch(()=>{ if (!abort.signal.aborted) setOnline(undefined); });
    return ()=>abort.abort();
  },[open,localJobs,disabled,chat.owner]);

  function stopAudio() {
    generation.current++;
    const session = voice.current;
    voice.current = null;
    session?.stop();
    setPhase('stopped'); setRemote(false); setSpeaking(false); setPartial(''); setQueue([]);
  }
  function finish() {
    stopAudio();
    setPcReview(undefined); setReview(null); setPreferred(undefined); setLiveLog([]); setOnline(undefined); setWriting(''); setHeard(''); setCaption(''); setNotice(''); setDownload(false); setTranscript(false);
    close();
  }
  useEffect(() => {
    if (!open) { dialog.current?.close?.(); return; }
    dialog.current?.showModal?.();
    const hidden = () => { if (document.hidden) { stopAudio(); setNotice('画面を離れたためマイクを停止しました。'); } };
    const pageHide = () => stopAudio();
    const release = () => { generation.current++; voice.current?.stop(); voice.current = null; };
    window.addEventListener('pagehide', pageHide);
    document.addEventListener('visibilitychange',hidden);
    return () => {
      document.removeEventListener('visibilitychange',hidden);
      window.removeEventListener('pagehide',pageHide);
      release();
    };
  },[open]);

  useEffect(() => {
    if (review === null && body.current) body.current.scrollTop = 0;
  }, [review]);
  useEffect(() => {
    if (!open || !disabled || (!active && phase !== 'preparing')) return;
    let valid = true;
    void Promise.resolve().then(() => { if (valid) stopAudio(); });
    return () => { valid = false; };
  }, [open,disabled,active,phase]);

  function openRequest(text:string, agent?:{id:string;name:string}) {
    setPreferred(agent); setReview(text); setNotice('');
  }
  function receive(text: string) {
    const value = text.trim();
    if (!value) return;
    if (takeIdea?.(value)) {
      stopAudio(); setHeard(''); setPartial(''); setCaption('作品と仕事で準備します。'); close(); return;
    }
    const state = latest.current;
    setHeard(value); setPartial(''); setCaption(''); setNotice('');
    const command = voiceCommand(value);
    if (command.type === 'status') {
      const status = [state.builder.stage, state.jobs.length || !state.builder.stage ? voiceProgress(state.jobs) : ''].filter(Boolean).join(' ');
      setCaption(status); voice.current?.say(status); return;
    }
    if (value.length > 3000) { setNotice('長い発言は送信していません。短く分けてください。'); return; }
    const aside = /^(?:ところで|別件|別の(?:話|相談|質問)|話(?:は|が|を)変わ|話を変え|それとは別|関係ないけど|雑談|ちなみに)/u.test(value);
    const change = aside ? null : voiceAmendment(value);
    const creation = !aside && /(?:エージェント|agents?|担当|自動化).*(?:作って|つくって|作りたい|つくりたい|設計して|組み立てて|作成して|作れる)/iu.test(value);
    const approval = /^(?:うん|はい|いいよ|オッケー|そのまま|それで|これで|お願い|開始|実行|進めて|やって|承認|頼む|送信|動かして|試して)(?:して|ください|お願い|いいよ|実行して|進めて|やって|動かして|試して)?[。！!、\s]*$/u.test(value);
    const run = /^(?:この|その|今の|さっきの)(?:担当|エージェント|agent)(?:に|で)[、,\s]*(.*)$/iu.exec(value);
    if (!state.confirmation && state.review===null && !state.working && state.builder.ready && !creation &&
        (run || /^(?:それで|これで|(?:作った|この|その|さっきの)(?:担当|エージェント|Agent)を)?(?:実行して|動かして|やってみて)[。！!]*$/u.test(value))) {
      openRequest(run?.[1] || '',state.builder.ready); return;
    }
    if (state.confirmation || (approval && (state.review !== null || state.amending || state.builder.design))) {
      setNotice('確認待ちです。発言は送信していません。'); return;
    }
    if (!aside && state.review !== null && (change || command.type==='review' || (!state.review && !creation))) {
      setReview(change || (command.type==='review'?command.request:value)); return;
    }
    if (change && state.working && !/設計案?/u.test(value)) {
      const incremental = /^(?:やっぱり|違う)/u.test(value) && /(?:にして|を加えて|追加して|直して|含めて)(?:ください)?$/u.test(change);
      state.amend(change,incremental); return;
    }
    if (command.type === 'review' && !creation) {
      if (state.working) { setNotice('「今の仕事を〇〇に変更して」で依頼を変更できます。'); return; }
      if (state.builder.design && !state.builder.ready) { setNotice('この設計の試運転が通ってから依頼できます。'); return; }
      openRequest(command.request || (state.builder.ready ? '' : state.lastUser),state.builder.ready); return;
    }
    const editing = change || /(?:変えて|変更して|直して|にして|を加えて|も入れて|を省いて|も含めて|を追加して)(?:ください)?[。！!]*$/u.test(value);
    const design = creation || !!(!aside && (state.builder.design || drafting.current) && editing);
    if (design) {
      drafting.current = true;
      if (state.builder.replace()) setNotice('前の案の確認を中断しました。送信済みの処理は残る場合があります。');
      setReview(null); setPreferred(undefined);
    }
    const version = state.builder.version.current;
    setQueue(previous=>[...previous,{text:value,design,aside,version}]);
  }
  function start(allowWhisperDownload=false,cloud=false) {
    if (cloud && (localJobs || !online?.available || online.ownerScope!==chat.owner || addressed)) return;
    stopAudio(); setDownload(false); setNotice(''); setPhase('preparing'); setRemote(cloud);
    spoken.current = last?.id ?? '';
    const current = generation.current;
    const live = () => current === generation.current;
    const callbacks = {
      onNotice:(message:string)=>{ if (live()) setNotice(message); },
      onPartial:(text:string)=>{ if (live() && !addressed) setPartial(text); },
      onPhase:(next:Phase)=>{ if (live()) setPhase(next); },
      onSpeaking:(value:boolean)=>{ if (live()) setSpeaking(value); },
    };
    const session: Voice = cloud ? createEveOnlineVoice({
      ...callbacks, ownerScope:chat.owner, consent:true,
      onTranscript:(role,text)=>{
        if (!live()) return;
        setLiveLog(rows=>[...rows.slice(-99),{role,text}]);
        if (role==='user') { setHeard(text); setPartial(''); } else setCaption(text);
      },
      onText:text=>{ if (live()) receive(text); },
    }) : createEveLiveVoice({
      ...callbacks, allowWhisperDownload,
      onDownloadRequired:()=>{ if (live()) setDownload(true); },
      onText:text=>{
        if (!live()) return;
        if (!addressed) { receive(text); return; }
        const call = /^(?:ねえ[、,\s]*)?(?:エヴァ|エバ|エヴァー|イブ|イヴ|eve)[、。,:：\s]*(.+)$/iu.exec(text.trim());
        if (call) receive(call[1]);
      },
    });
    voice.current = session;
    void session.start().catch(()=>{ if (live()) { stopAudio(); setNotice('音声を開始できませんでした。接続とマイクの設定を確認してください。'); } });
  }

  // Only one consultation writes a turn at a time. Progress requests stay on the device.
  const sending = useRef(false);
  useEffect(() => {
    if (!open || !queue.length || inFlight || busy || disabled || full || confirming || (pc && review!==null)) return;
    let valid = true;
    void Promise.resolve().then(async () => {
      if (!valid || sending.current) return;
      if (pc) {
        setPcReview({text:queue[0].text, messages:pcContext(chat,queue[0].text)});
        setQueue(items=>items.slice(1));
        return;
      }
      sending.current = true; setInFlight(true); setQueue(items=>items.slice(1));
      try {
        const turn = queue[0];
        const reply = await ask(turn.text,turn.design);
        if (turn.version === latest.current.builder.version.current && turn.design) drafting.current=false;
        if (!reply || reply === 'confirm') setQueue([]);
        else if (!turn.aside && reply.plan && turn.version===latest.current.builder.version.current) latest.current.builder.replace(reply);
      }
      catch { drafting.current=false; setQueue([]); setNotice('応答を確認できませんでした。'); }
      finally { sending.current=false; setInFlight(false); }
    });
    return () => { valid=false; };
  },[ask,open,queue,busy,disabled,full,confirming,inFlight,pc,chat,review]);
  useEffect(() => {
    if (!open || !active || last?.role !== 'assistant' || spoken.current === last.id) return;
    spoken.current = last.id;
    if (!queue.length && !partial && !muted) voice.current?.say(last.content);
  },[last,open,active,queue,partial,muted]);
  async function confirmPc() {
    if (!pc?.connected || !pcReview || busy || disabled || sending.current) return;
    sending.current = true;
    setInFlight(true); setNotice(''); setPcReview(undefined);
    try { await pc.send(pcReview.messages,pcReview.text); }
    finally { sending.current = false; setInFlight(false); }
  }
  const wasWorking = useRef(false);
  useEffect(() => {
    if (wasWorking.current && !working && open && active && !muted && !busy && !partial && !speaking && !queue.length)
      voice.current?.say(voiceProgress(jobs.slice(-2)));
    wasWorking.current = working;
  },[working,open,active,jobs,busy,partial,speaking,queue,muted]);
  const state = phase === 'preparing' ? 'マイクを準備中' : speaking ? '話しています' : muted ? 'ミュート中' :
    active ? (busy || inFlight ? '考えています' : '聞いています') : 'Eveと話す';
  const response = caption || (last?.role === 'assistant' ? last.content : '');
  return <>
    {!open && builder.stage && <output aria-live="polite">{builder.stage}</output>}
    {!open && board}
    <dialog ref={dialog} className={css.dialog} aria-label="Eveのボイスモード" onCancel={event=>{event.preventDefault();finish();}}>
      {open && <>
        <header><span><AudioLines size={20} aria-hidden />ボイスモード</span>
          <button type="button" onClick={finish} aria-label="ボイスモードを終了"><X size={20} aria-hidden /></button>
        </header>
        <div ref={body} className={css.body}>
          <button type="button" className={css.orb} data-work={!!(jobs.length || builder.design || online || !active) || undefined} aria-label={transcript?'会話をたたむ':'会話の全文を見る'} aria-expanded={transcript} onClick={()=>setTranscript(!transcript)}>
            <EveVoiceOrb speaking={speaking} paused={muted} />
          </button>
          <h2 aria-live="polite">{state}</h2>
          {disabled && !active && <p>今は音声で相談できません。「Agentに任せる」からこの端末で日程や作業を抽出できます。</p>}
          {!disabled && !active && phase !== 'preparing' && <p>音声はこの端末で処理します。{pc ? `送る内容を毎回確認してから、PCの${pcName(pc.model)}に送ります。` : local?'相談も端末内で続けます。':'話し終えると、確定した文と直近の会話をEveのクラウドに送ります。'}</p>}
          {!active && phase!=='preparing' && !disabled && <>
            <label className={css.pick}><input type="checkbox" checked={addressed} onChange={e=>setAddressed(e.target.checked)} />「エヴァ」と呼んだ発言だけ送る</label>
            {online && !localJobs && !addressed && <details>
              <summary>オンラインで話す</summary>
              <p>{online.disclosure}</p>
              <div className={css.controls}><button type="button" disabled={busy || confirmation || review!==null} onClick={()=>start(false,true)}>同意して通話を開始</button></div>
            </details>}
          </>}
          {remote && active && <small>オンライン通話中 · OpenAI</small>}
          {addressed && active && <small>「エヴァ、」に続けて話してください</small>}
          {transcript && <div className={css.log}>{!chat.messages.length && !liveLog.length && <p>会話を始めると、ここに全文が表示されます。</p>}{chat.messages.map(m=><p key={m.id} dir="auto"><strong>{m.role==='user'?'あなた':'Eve'}</strong>　{m.content}</p>)}{liveLog.map((row,i)=><p key={i} dir="auto"><strong>{row.role==='user'?'あなた':'Eve'} · 通話</strong>　{row.text}</p>)}</div>}
          {(partial || heard) && <p className={css.heard} dir="auto">{partial || heard}</p>}
          {!transcript && response && <p dir="auto" className={css.answer}>{response}</p>}
          {!!queue.length && <p aria-live="polite">{full?'クラウドの空きを待っています':'次の相談'} · {queue.length}件 <button type="button" onClick={()=>setQueue([])}>待機を解除</button></p>}
          {(notice || error) && <p role="alert">{error || notice}</p>}
          {pc && !pc.connected && <p>PCに接続していません。再接続するとボイスモードを閉じます。<button type="button" onClick={()=>{finish();pc.reconnect();}}>PCに再接続</button></p>}
          {pc?.cancel && <p><button type="button" onClick={pc.cancel}>PCの応答待ちを中止</button></p>}
          {pc && pcReview && <div className={css.review}>
            <strong>PCに送る内容の確認</strong>
            <PcReview selected={pc.model} review={pcReview.messages} className={css.log} />
            <div className={css.controls}>
              <button type="button" onClick={()=>{setWriting(pcReview.text);setPcReview(undefined);setQueue([]);setNotice('');}}>編集に戻る</button>
              <button type="button" disabled={!pc.connected || disabled || busy} className={css.main} onClick={()=>void confirmPc()}>確認してPCに送信</button>
            </div>
          </div>}
          {confirmation && <div className={css.review}>
            <strong>この相談をクラウドへ送信してよいですか？</strong><p>{lastUser}</p>
            <div className={css.controls}><button type="button" disabled={busy} onClick={()=>{edit();finish();}}>編集に戻る</button>
              <button type="button" disabled={busy} className={css.main} onClick={async ()=>{
                setNotice('');
                const reply=await confirm();
                if (reply?.plan) builder.replace(reply);
              }}>確認して送信</button></div>
          </div>}
          {!confirming && !amending && review===null && builder.panel(disabled || working || busy || inFlight || !!queue.length,()=>openRequest(writing.trim(),builder.ready))}
          {review !== null && !confirming && <VoiceWorkReview key={String(localJobs || disabled)} owner={chat.owner} local={localJobs || disabled} request={review} preferred={preferred} onTextChange={setReview} start={(agents,text)=>work.start(agents,text)} close={()=>{setReview(null);setPreferred(undefined);setNotice('');}} />}
          {board}
        </div>
        <footer>
          {review === null && !confirming && <form onSubmit={event=>{event.preventDefault(); if (!disabled && writing.trim()) {voice.current?.hush();receive(writing);setWriting('');}}}>
            <input maxLength={3000} aria-label="文字で会話" placeholder="文字でも話せます" value={writing} onChange={e=>setWriting(e.target.value)}/>
            <button type="submit" disabled={!writing.trim() || disabled}>送信</button>
          </form>}
          <div className={css.controls}>
            {active && <button type="button" onClick={()=>{voice.current?.setMuted(!muted);setPartial('');}} aria-pressed={muted}>
              {muted?<Mic size={18} aria-hidden/>:<MicOff size={18} aria-hidden/>}{muted?'解除':'ミュート'}</button>}
            {speaking && <button type="button" aria-label="読み上げを止める" onClick={()=>voice.current?.hush()}><VolumeX size={18} aria-hidden/></button>}
            {!active && phase !== 'preparing' && !confirming && review === null && <button type="button" className={css.main} disabled={disabled || busy} onClick={()=>start(download)}>
              <Mic size={18} aria-hidden/>{download?'約1.1 GBを取得して開始':'話し始める'}</button>}
            {review === null && !confirming && !working && !builder.design && <button type="button" disabled={busy || inFlight || builder.running} onClick={()=>openRequest(writing.trim() || (builder.ready ? '' : heard || lastUser),builder.ready)}>
              <ListChecks size={18} aria-hidden/>Agentに任せる</button>}
            {(active || phase==='preparing') && <button type="button" onClick={finish}>終了</button>}
          </div>
          <small>{disabled?'マイクを使えるようになるまで、端末内の作業を選べます。':working?'「進捗は？」「今の仕事を〇〇に変更して」。通話を終えても仕事は続きます。':review!==null?'「やっぱり、…」で依頼文を変更できます。':builder.design?'「やっぱり、表にして」で設計を変更。別の話もできます。':'「会議メモを整理するエージェントを作って」と話してみてください。'}</small>
        </footer>
      </>}
    </dialog>
  </>;
}
