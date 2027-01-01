'use client';
import { useEffect, useRef, useState } from 'react';
import { AudioLines, ListChecks, Mic, MicOff, VolumeX, X } from 'lucide-react';
import type { EveLocalChat } from '@/lib/eve-chat-local';
import { pcContext, pcName } from '@/lib/eve-pc';
import { PcReview } from './eve-pc';
import { createEveLiveVoice } from '@/lib/eve-live-voice';
import { voiceCommand, voiceJobActive, voiceProgress } from '@/lib/eve-voice-work';
import { EveVoiceOrb } from './noah-eve-voice-orb';
import { useVoiceJobs, VoiceWorkReview } from './eve-voice-jobs';
import css from './eve-voice-conversation.module.css';

type Props = {
  pc?: {
    model: string; connected: boolean; reconnect: () => void; cancel?: () => void;
    send: (review: ReturnType<typeof pcContext>, text: string) => Promise<void>;
  };
  chat: EveLocalChat; local: boolean; busy: boolean; disabled: boolean;
  error: string; confirmation: boolean; ask: (text:string) => Promise<boolean | undefined>;
  confirm: () => void; edit: () => void; open: boolean; close: () => void;
};
type Voice = ReturnType<typeof createEveLiveVoice>;
type Phase = 'preparing' | 'listening' | 'muted' | 'stopped';

export function EveVoiceConversation({chat,local,pc,busy,disabled,error,confirmation,ask,confirm,edit,open,close}: Props) {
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
  const [queue,setQueue] = useState<string[]>([]);
  const [heard,setHeard] = useState('');
  const [caption,setCaption] = useState('');
  const [writing,setWriting] = useState('');
  const [inFlight,setInFlight] = useState(false);
  const [transcript,setTranscript] = useState(false);
  const {jobs,working,board,work} = useVoiceJobs(chat.owner,chat.id,localJobs);
  const full = jobs.filter(j => j.agent.kind !== 'local' && voiceJobActive(j)).length >= 2;
  const lastUser = chat.messages.findLast(m=>m.role==='user')?.content ?? '';
  const last = chat.messages.at(-1);
  const spoken = useRef('');
  const generation = useRef(0);
  const active = phase === 'listening' || phase === 'muted';
  const muted = phase === 'muted';
  const latest = useRef({jobs,working,review,confirming,lastUser});
  useEffect(() => { latest.current = {jobs,working,review,confirming,lastUser}; }, [jobs,working,review,confirming,lastUser]);

  function stopAudio() {
    generation.current++;
    const session = voice.current;
    voice.current = null;
    session?.stop();
    setPhase('stopped'); setSpeaking(false); setPartial(''); setQueue([]);
  }
  function finish() {
    stopAudio();
    setPcReview(undefined); setReview(null); setWriting(''); setHeard(''); setCaption(''); setNotice(''); setDownload(false); setTranscript(false);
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

  function receive(text: string) {
    const value = text.trim();
    if (!value) return;
    const state = latest.current;
    setHeard(value); setPartial(''); setCaption('');
    const command = voiceCommand(value);
    if (command.type === 'status') {
      const status = voiceProgress(state.jobs);
      setCaption(status); voice.current?.say(status); return;
    }
    if (state.review !== null || state.confirming) {
      setNotice('確認待ちです。発言は送信していません。'); return;
    }
    if (command.type === 'review') {
      if (state.working) { setNotice('進行中の仕事が終わってから次を依頼できます。'); return; }
      setReview(command.request || state.lastUser); return;
    }
    if (value.length > 3000) { setNotice('長い発言は送信していません。短く分けてください。'); return; }
    setQueue(previous=>[...previous,value]);
  }
  function start(allowWhisperDownload=false) {
    stopAudio(); setDownload(false); setNotice(''); setPhase('preparing');
    spoken.current = last?.id ?? '';
    const current = generation.current;
    const live = () => current === generation.current;
    const session = createEveLiveVoice({
      allowWhisperDownload,
      onDownloadRequired:()=>{ if (live()) setDownload(true); },
      onNotice:message=>{ if (live()) setNotice(message); },
      onPartial:text=>{ if (live()) setPartial(text); },
      onText:text=>{ if (live()) receive(text); },
      onPhase:next=>{ if (live()) setPhase(next); },
      onSpeaking:value=>{ if (live()) setSpeaking(value); },
    });
    voice.current = session;
    void session.start().catch(()=>{ if (live()) { stopAudio(); setNotice('マイクを開始できませんでした。設定を確認してください。'); } });
  }

  // Only one consultation writes a turn at a time. Progress requests stay on the device.
  const sending = useRef(false);
  useEffect(() => {
    if (!open || !queue.length || inFlight || busy || disabled || full || confirming || review !== null) return;
    let valid = true;
    void Promise.resolve().then(async () => {
      if (!valid || sending.current) return;
      if (pc) {
        setPcReview({text:queue[0], messages:pcContext(chat,queue[0])});
        setQueue(items=>items.slice(1));
        return;
      }
      sending.current = true; setInFlight(true); setQueue(items=>items.slice(1));
      try { if (!await ask(queue[0])) setQueue([]); }
      catch { setQueue([]); setNotice('応答を確認できませんでした。'); }
      finally { sending.current=false; setInFlight(false); }
    });
    return () => { valid=false; };
  },[ask,open,queue,busy,disabled,full,confirming,inFlight,review,pc,chat]);
  useEffect(() => {
    if (!open || !active || last?.role !== 'assistant' || spoken.current === last.id) return;
    spoken.current = last.id;
    if (!queue.length && !partial && review === null) voice.current?.say(last.content);
  },[last,open,active,queue,partial,review]);
  async function confirmPc() {
    if (!pc?.connected || !pcReview || busy || disabled || sending.current) return;
    sending.current = true;
    setInFlight(true); setNotice(''); setPcReview(undefined);
    try { await pc.send(pcReview.messages,pcReview.text); }
    finally { sending.current = false; setInFlight(false); }
  }
  const wasWorking = useRef(false);
  useEffect(() => {
    if (wasWorking.current && !working && open && active && !busy && !partial && !speaking && !queue.length)
      voice.current?.say(voiceProgress(jobs.slice(-2)));
    wasWorking.current = working;
  },[working,open,active,jobs,busy,partial,speaking,queue]);
  const state = phase === 'preparing' ? 'マイクを準備中' : speaking ? '話しています' : muted ? 'ミュート中' :
    active ? (busy || inFlight ? '考えています' : '聞いています') : 'Eveと話す';
  const response = caption || (last?.role === 'assistant' ? last.content : '');
  return <>
    {!open && board}
    <dialog ref={dialog} className={css.dialog} aria-label="Eveのボイスモード" onCancel={event=>{event.preventDefault();finish();}}>
      {open && <>
        <header><span><AudioLines size={20} aria-hidden />ボイスモード</span>
          <button type="button" onClick={finish} aria-label="ボイスモードを終了"><X size={20} aria-hidden /></button>
        </header>
        <div ref={body} className={css.body}>
          <button type="button" className={css.orb} data-work={jobs.length > 0 || undefined} aria-label={transcript?'会話をたたむ':'会話の全文を見る'} aria-expanded={transcript} onClick={()=>setTranscript(!transcript)}>
            <EveVoiceOrb speaking={speaking} paused={muted} />
          </button>
          <h2 aria-live="polite">{state}</h2>
          {disabled && !active && <p>今は音声で相談できません。「Agentに任せる」からこの端末で日程や作業を抽出できます。</p>}
          {!disabled && !active && phase !== 'preparing' && <p>音声はこの端末で処理します。{pc ? `送る内容を毎回確認してから、PCの${pcName(pc.model)}に送ります。` : local?'相談も端末内で続けます。':'話し終えると、確定した文と直近の会話をEveのクラウドに送ります。'}</p>}
          {transcript && <div className={css.log}>{!chat.messages.length && <p>会話を始めると、ここに全文が表示されます。</p>}{chat.messages.map(m=><p key={m.id} dir="auto"><strong>{m.role==='user'?'あなた':'Eve'}</strong>　{m.content}</p>)}</div>}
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
              <button type="button" disabled={busy} className={css.main} onClick={()=>{setNotice('');confirm();}}>確認して送信</button></div>
          </div>}
          {review !== null && !confirming && <VoiceWorkReview key={String(localJobs || disabled)} owner={chat.owner} local={localJobs || disabled} request={review} start={(agents,text)=>work.start(agents,text)} close={()=>{setReview(null);setNotice('');}} />}
          {board}
        </div>
        <footer>
          {review === null && !confirming && <form onSubmit={event=>{event.preventDefault(); if (!disabled && writing.trim()) {voice.current?.hush();receive(writing);setWriting('');}}}>
            <input maxLength={3000} aria-label="文字で会話" placeholder="文字でも話せます" value={writing} onChange={e=>setWriting(e.target.value)}/>
            <button type="submit" disabled={!writing.trim() || disabled}>{pc?'送信内容を確認':'送信'}</button>
          </form>}
          <div className={css.controls}>
            {active && <button type="button" onClick={()=>{voice.current?.setMuted(!muted);setPartial('');}} aria-pressed={muted}>
              {muted?<Mic size={18} aria-hidden/>:<MicOff size={18} aria-hidden/>}{muted?'解除':'ミュート'}</button>}
            {speaking && <button type="button" aria-label="読み上げを止める" onClick={()=>voice.current?.hush()}><VolumeX size={18} aria-hidden/></button>}
            {!active && phase !== 'preparing' && !confirming && review === null && <button type="button" className={css.main} disabled={disabled || busy} onClick={()=>start(download)}>
              <Mic size={18} aria-hidden/>{download?'約1.1 GBを取得して開始':'話し始める'}</button>}
            {review === null && !confirming && !working && <button type="button" disabled={busy || inFlight} onClick={()=>setReview(writing.trim() || heard || lastUser)}>
              <ListChecks size={18} aria-hidden/>Agentに任せる</button>}
            {(active || phase==='preparing') && <button type="button" onClick={finish}>終了</button>}
          </div>
          <small>{working?'音声を終了しても仕事は続きます。':'「エージェントに、…」で依頼を準備。「進捗は？」で確認。'}</small>
        </footer>
      </>}
    </dialog>
  </>;
}
