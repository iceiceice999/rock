'use client';

import { useEffect, useRef, useState } from 'react';
import { BookOpen, Clapperboard, Download, FileUp, ImagePlus, Pause, Play, Plus, Trash2, X } from 'lucide-react';
import { cutScript, frameAt, handoffBlock, maxPanels, newStory, origins, platforms, postingText, restoreStory, rules, scenes, shots, type Destination, type Origin, type Panel, type Story } from '../lib/eve-studio';
import { comic, filmFrame, importDrawing, loadDrawings, png, record, recordingFormat, type Drawings } from '../lib/eve-studio-render';
import type { StoryAccess } from '../lib/eve-story-cloud';
import type { StoryOutput } from '../lib/eve-story-build';
import css from './eve-story.module.css';
import { blankWork, chooseRoutes, describeWork, type Work } from '../lib/eve-creator-routing';

function save(data: Blob, name: string) {
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function errorText(error: unknown) {
  return error instanceof Error && /[ぁ-んァ-ン一-龠]/.test(error.message) ? error.message : '処理できませんでした。ファイルの形式や端末の空き容量を確認してください。';
}

export default function EveStoryEditor({ close, initialBrief = '', access, capture }: { capture?:(work:Work)=>void; close: () => void; initialBrief?:string; access?:StoryAccess }) {
  const [story, setStory] = useState<Story>(() => ({...newStory(),
    destination:/ファンザ|FANZA/i.test(initialBrief) ? 'fanza' : /ファンティア|Fantia/i.test(initialBrief) ? 'fantia' : 'local',
    format:/動画|アニメ/.test(initialBrief) ? 'film' : 'comic'}));
  const [idea,setIdea]=useState(initialBrief);
  const [pairCode,setPairCode]=useState('');
  const [useCloud,setUseCloud]=useState<boolean>();
  const cloud=(useCloud ?? !!access) && access;
  const [pcArt,setPcArt]=useState(false);
  const [installed,setInstalled]=useState<boolean>();
  const [files,setFiles]=useState<StoryOutput>();
  const [author,setAuthor]=useState('');
  const [progress,setProgress]=useState('');
  useEffect(()=>{
    let live=true;
    void import('../lib/eve-browser-model').then(m=>m.readVerifiedEveBrowserModel()).then(info=>{
      if (live) setInstalled(!!info);
    }).catch(()=>{ if(live) setInstalled(false); });
    return ()=>{live=false;};
  },[]);
  const [reopened, setReopened] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [checked, setChecked] = useState(false);
  const [description, setDescription] = useState('');
  const [script, setScript] = useState<string>();
  const [selected, setSelected] = useState(0);
  const [images, setImages] = useState<Drawings>(() => new Map());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [purpose, setPurpose] = useState<Work['goal']>('sell');
  const canvas = useRef<HTMLCanvasElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const job = useRef<AbortController | null>(null);
  const { panels, destination, format } = story;
  const active = panels[selected];
  const film = format === 'film';
  const duration = panels.reduce((sum, panel) => sum + panel.seconds, 0);
  const ext = film ? recordingFormat()?.ext ?? '' : 'png';
  const blocked = handoffBlock(story, checked, ext);
  // The editor has already collected the adult / illustration declaration.
  // Applying a suggestion resets the separate final rights confirmation.
  const routeWork: Work = { ...blankWork(), title: story.title, medium: format, origin: story.origin,
    goal: purpose, adult: true, rights: accepted, brief: description };
  const plan = chooseRoutes(routeWork, ext);
  const first = plan.main[0]?.id;
  const frame = playing ? frameAt(panels, elapsed) : { index: selected, progress: .5 };
  const requestClose = () => {
    if (busy) { job.current?.abort(); return; }
    setPlaying(false);
    if (dirty || script !== undefined) { setLeaving(true); editor.current?.closest('dialog')?.scrollTo(0, 0); }
    else close();
  };
  useEffect(() => {
    const dialog = editor.current?.closest('dialog');
    const cancel = (event: Event) => { event.preventDefault(); requestClose(); };
    dialog?.addEventListener('cancel', cancel);
    return () => dialog?.removeEventListener('cancel', cancel);
  });
  useEffect(() => () => { job.current?.abort(); }, []);
  useEffect(() => {
    if (!canvas.current) return;
    try {
      if (film) filmFrame(canvas.current, panels[frame.index], images, frame.progress);
      else comic(canvas.current, panels, images);
    } catch (error) { queueMicrotask(() => setMessage(errorText(error))); }
  }, [panels, film, images, frame.index, frame.progress, accepted]);
  useEffect(() => {
    if (!playing || busy) return;
    const start = performance.now();
    let raf = 0;
    const draw = () => {
      const t = (performance.now() - start) / 1000;
      if (t >= duration) { setPlaying(false); setElapsed(0); setSelected(0); return; }
      setElapsed(t);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [playing, busy, duration]);

  function change(next: Partial<Story>, source = false) {
    setPlaying(false);
    setMessage('');
    setChecked(false);
    setRemoving(false);
    setDirty(true);
    if (next.panels) setFiles(undefined);
    setStory(old => ({ ...old, ...next, ...(source ? { origin: old.generated ? 'mixed' as const : 'unknown' as const } : {}) }));
  }
  function edit(next: Partial<Panel>) {
    change({ panels: panels.map((p, i) => i === selected ? { ...p, ...next } : p) }, 'image' in next || 'line' in next);
  }
  async function create() {
    if (busy || job.current || !idea.trim() || (!cloud && installed === undefined) || (pcArt && !pairCode.trim())) return;
    if (accepted && (dirty || script !== undefined) && !window.confirm('今の原稿を新しい作品で置き換えますか？')) return;
    if (cloud && !window.confirm('この依頼文だけをエヴァの無料クラウド（Cloudflare）に送って台本を作ります。投稿先には送りません。\n\n'+idea.trim())) return;
    const controller=new AbortController();
    job.current=controller;
    const signal=controller.signal;
    setBusy(true); setPlaying(false); setMessage('');setProgress('エヴァを起動中…');
    let previewed=false;
    let created:Story|undefined;
    try {
      const {buildStory}=await import('../lib/eve-story-build');
      const result=await buildStory(idea.trim(),story,{signal,cloud:cloud||undefined,code:pcArt ? pairCode.trim() : '', allowSetup:installed === false,
        progress:setProgress, preview:(next,drawings,model)=>{
          created=next;previewed=true;setAccepted(true);if (!cloud) setInstalled(true);setDirty(true);setFiles(undefined);
          setStory(next);setAuthor(model);setImages(drawings);setScript(undefined);setDescription('');setChecked(false);pick(0);
          editor.current?.closest('dialog')?.scrollTo(0,0);
        }});
      setFiles(result);
      if (created && !signal.aborted) {
        const product={...blankWork(),title:created.title,origin:created.origin,goal:purpose,adult:true};
        capture?.({...product,medium:'comic'});
        if (result.video && result.ext) capture?.({...product,medium:'film',filmExt:result.ext});
      }
      setMessage(result.video ? '漫画と動画を保存できます。外部には投稿していません。' : '漫画を保存できます。このブラウザでは動画の録画ができません。');
    } catch(error) {
      setMessage((previewed ? '台本と漫画は残っています。' : '') + (signal.aborted ? '制作を中止しました。' : errorText(error)));
    } finally {
      job.current=null;setProgress('');setBusy(false);
    }
  }
  function pick(index: number) {
    setSelected(index);
    setRemoving(false);
    setPlaying(false);
  }
  function move(offset: number) {
    const copy = panels.slice();
    copy.splice(selected + offset, 0, ...copy.splice(selected, 1));
    change({ panels: copy });
    pick(selected + offset);
  }

  async function load(file: File, project: boolean) {
    setBusy(true);
    setPlaying(false);
    setMessage('');
    try {
      if (project) {
        if (file.size > 32_000_000) throw Error('制作データは32 MB以内です。');
        const next = restoreStory(await file.text());
        const decoded = await loadDrawings(next.panels);
        if ((dirty || script !== undefined) && !window.confirm('今の原稿を置き換えますか？ 未保存の変更は消えます。')) return;
        setStory(next);
        setFiles(undefined);setAuthor('');setIdea('');setPairCode('');setPcArt(false);
        setAccepted(false);setReopened(true);
        setImages(decoded);
        setChecked(false);
        setDirty(false);
        setDescription('');
        setScript(undefined);
        pick(0);
      } else {
        const image = await importDrawing(file);
        const next = panels.map((p, i) => i === selected ? { ...p, image } : p);
        setImages(await loadDrawings(next, images));
        change({ panels: next }, true);
      }
    } catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }

  async function output(withNote: boolean) {
    if (busy || !accepted || !ext || (withNote && blocked)) return;
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    setElapsed(0);
    setPlaying(film);
    setMessage(film ? '画面を開いたままお待ちください。' : '保存の準備中…');
    try {
      const note = withNote ? postingText(story, description, checked, ext) : '';
      let media: Blob;
      if (film && files?.video && files.ext === ext) media = files.video;
      else if (!film && files) media = files.page;
      else if (film) media = await record(panels, images, controller.signal, setElapsed);
      else {
        const page = document.createElement('canvas');
        comic(page, panels, images);
        media = await png(page);
      }
      const name = (story.title.trim().replace(/[\\/:*?"<>|]/g, '_') || 'Eve') + '.' + ext;
      if (withNote) {
        const { zipSync, strToU8 } = await import('fflate');
        const bytes = zipSync({ ['work.' + ext]: new Uint8Array(await media.arrayBuffer()), 'readme.txt': strToU8(note) }, { level: 0 });
        if (!controller.signal.aborted) save(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }), 'Eve-' + destination + '.zip');
      } else if (!controller.signal.aborted) save(media, name);
      if (!controller.signal.aborted) capture?.({...routeWork,filmExt:film?ext:undefined,rights:false});
      setMessage(controller.signal.aborted ? '保存を中止しました。' : 'ダウンロードを開始しました。作品は送信していません。'+(capture?' 「作品と仕事」で販売準備を続けられます。':''));
    } catch (error) { setMessage(errorText(error)); }
    finally { job.current = null; setPlaying(false); setBusy(false); }
  }

  const filename = story.title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'Eve';
  const generator = <div className={css.generator}>
    <label>どんな作品にしますか？
      <textarea rows={3} value={idea} maxLength={280}
        placeholder="例　雪の駅で十年ぶりに会う元恋人。渡せなかった手紙の話。"
        onChange={e=>{setIdea(e.target.value);setMessage('');}} />
    </label>
    {idea.length>280 && <p>依頼は280文字以内で入力してください。</p>}
    {access && <label className={css.check}><input type="checkbox" checked={!!cloud} onChange={e=>setUseCloud(e.target.checked)}/>台本にエヴァの無料クラウドを使う</label>}
    {cloud && <p>送信前に依頼文を確認します。絵・動画・相談履歴は送りません。</p>}
    <label className={css.check}><input type="checkbox" checked={pcArt} onChange={e=>setPcArt(e.target.checked)}/>このPCの画像モデルで原画を描く</label>
    {pcArt ? <label>作画用の接続コード<input autoComplete="off" type="password" value={pairCode} onChange={e=>setPairCode(e.target.value)} maxLength={128}/>
      このPCで作画ツールを起動して、一時コードを入力します。依頼と台詞から4枚を順に描きます。Macの軽量設定では原画は256×256で、1枚に数分かかります。画面を開いたままお待ちください。
      </label> : <p>標準では台本に合わせて人物や背景を図形で描きます。動画は無音の短編です。</p>}
    {!cloud && installed === false && <p>初回に端末用のエヴァ（約533 MB）を取得します。入力した文は外部に送りません。</p>}
    {destination==='fantia' && <p className={css.caution}>生成した作品本体はFantiaの限定投稿・販売に使えません。</p>}
    <button className={css.primary} type="button" disabled={!idea.trim() || idea.length>280 || (!cloud && installed===undefined) || (pcArt && !pairCode.trim())} onClick={()=>void create()}>
      {!accepted ? '18歳以上です。条件に同意して' : ''}{!cloud && installed===false ? 'モデルを取得し、' : ''}漫画と動画を作る
    </button>
  </div>;
  return <div className={css.shell} ref={editor}>
    <header className={css.header}>
      <h2>漫画・動画を作る</h2>
      <button type="button" onClick={requestClose} aria-label={busy ? '中止' : '閉じる'}><X size={20}/></button>
    </header>
    {leaving && <section className={css.warning} role="alert">
      <p>未保存の変更があります。閉じると、この原稿は消えます。</p>
      <div className={css.row}><button type="button" onClick={() => setLeaving(false)}>編集に戻る</button>
        <button type="button" onClick={close}>保存せず閉じる</button></div>
    </section>}
    <fieldset disabled={busy || leaving} className={css.container}>
      <div className={css.options}>
        <div><h3>投稿先</h3><div className={css.choices}>
          {(Object.keys(platforms) as Destination[]).map(key => <button type="button" key={key}
            aria-pressed={destination === key} onClick={() => change({ destination: key })}>{platforms[key]}</button>)}
        </div></div>
        <div><h3>作品の種類</h3><div className={css.choices}>
          <button type="button" aria-pressed={!film} onClick={() => change({ format: 'comic' })}><BookOpen size={18}/>漫画</button>
          <button type="button" aria-pressed={film} onClick={() => change({ format: 'film' })}><Clapperboard size={18}/>短編動画</button>
        </div></div>
      </div>
      <p className={css.note}>{destination === 'fantia' ? '限定コンテンツ・販売商品本体にはAIを使えません。' :
        destination === 'fanza' ? 'FANZA同人は、AI区分と最新の受付条件をサークル管理画面で確認してください。' :
          '投稿先はあとから変えられます。作品を外部へ自動投稿することはありません。'}</p>
      {!accepted ? <div className={css.gate}>
        <h3>成人向けのイラスト作品</h3>
        <p>18歳以上の方専用です。登場人物は全員、成人と明確にわかる架空の人物に限ります。実写や実在の人物、権利や同意を確認できない素材は使えません。</p>
        {generator}
        <button type="button" onClick={() => { setAccepted(true); setDirty(false); }}>18歳以上です。{reopened ? '開いた原稿を編集する' : '見本から自分で編集する'}</button>
        <button type="button" onClick={close}>Eveに戻る</button>
      </div> : <div className={css.work}>
        <section className={css.preview}>
          {files && <div className={css.ready}>
            <div className={css.row}>
              <button type="button" className={css.primary} onClick={()=>save(files.page,filename+'.png')}><Download size={18}/>漫画を保存（PNG）</button>
              {files.video && files.ext && <button type="button" className={css.primary} onClick={()=>save(files.video!,filename+'.'+files.ext)}><Download size={18}/>動画を保存（{files.ext.toUpperCase()}）</button>}
            </div>
            <p>台本　エヴァ（{author}）<br/>作画　{files.painted ? 'このPCの画像モデル' : 'エヴァの作画指示による図形描画'}</p>
          </div>}
          <canvas ref={canvas} aria-label={film ? '動画のプレビュー' : '漫画のプレビュー。右から左に読みます。'}/>
          <div className={css.bar}>
            {film ? <><button type="button" onClick={() => { setElapsed(0); setPlaying(!playing); }}>
              {playing ? <><Pause size={16}/>停止</> : <><Play size={16}/>再生</>}</button>
              <span>{playing ? Math.floor(elapsed) : 0} / {duration}秒 · 無音</span></> : <span>右から左に読む · {panels.length}コマ</span>}
            <span>{film ? '1280 × 720' : '幅1440 px'}</span>
          </div>
          <div className={css.row}>
            {!files && <button type="button" className={css.primary} disabled={!ext} onClick={() => void output(false)}><Download size={18}/>{film ? '動画' : '漫画'}を保存{ext && '（' + ext.toUpperCase() + '）'}</button>}
            <button type="button" onClick={() => {
              save(new Blob([JSON.stringify({ ...story, version: 1 })], { type: 'application/json' }), 'Eve-story.json');
              setDirty(false); setMessage('原稿のダウンロードを開始しました。紹介文と確認内容は含みません。');
            }}>原稿を保存</button>
            <label className={css.file}><FileUp size={16}/>原稿を開く<input type="file" accept=".json" onChange={event => {
              const file = event.target.files?.[0]; event.target.value = ''; if (file) void load(file, true);
            }}/></label>
          </div>
          {!ext && <p>動画の保存には録画に対応したブラウザが必要です。原稿は保存できます。</p>}
        </section>
        <section className={css.controls}>
          <details><summary>一言から新しく作る</summary>{generator}</details>
          <label>作品名<input value={story.title} maxLength={50} onChange={e => change({ title: e.target.value })}/></label>
          <div className={css.bar}><h3>{film ? 'カット' : 'コマ'}を編集</h3>
            <button type="button" onClick={() => setScript(script === undefined ? panels.map(p => p.line).join('\n') : undefined)}>{script === undefined ? '台本から作る' : '台本を閉じる'}</button></div>
          {script !== undefined && <div className={css.stack}>
            <label>1行ごとに1場面（最大8行）<textarea rows={5} value={script} onChange={e => setScript(e.target.value)} maxLength={500}/></label>
            <button type="button" onClick={() => {
              try { change({ panels: cutScript(panels, script) }, true); pick(0); setScript(undefined); }
              catch (error) { setMessage(errorText(error)); }
            }}>絵を残してセリフを割り振る</button>
          </div>}
          <div className={css.row}>{panels.map((_, i) => <button type="button" key={i} aria-label={(film ? 'カット' : 'コマ') + (i + 1)} aria-pressed={i === frame.index} onClick={() => pick(i)}>{i + 1}</button>)}
            {panels.length < maxPanels && <button type="button" aria-label="場面を追加" onClick={() => {
              change({ panels: [...panels, { scene: active.scene, shot: panels.length % 4, seconds: 3, line: '' }] });
              pick(panels.length);
            }}><Plus size={18}/></button>}
          </div>
          <label>{film ? '字幕' : 'セリフ'}<textarea rows={2} maxLength={60} value={active.line} onChange={e => edit({ line: e.target.value.replace(/[\r\n]/g, '') })}/></label>
          {active.art && !active.image && <div className={css.stack}>
            <label>舞台<select value={active.art.place} onChange={e=>edit({art:{...active.art!,place:e.target.value as NonNullable<Panel['art']>['place']}})}>
              {Object.entries({platform:'駅',beach:'海辺',rooftop:'屋上',cafe:'カフェ',forest:'森',room:'部屋',city:'街',snow:'雪景色'}).map(([key,label])=><option key={key} value={key}>{label}</option>)}
            </select></label>
            <div className={css.choices}>{shots.map((shot,i)=><button type="button" key={i} aria-pressed={active.shot===i} onClick={()=>edit({shot:i})}>{shot}</button>)}</div>
          </div>}
          {!active.image && !active.art && <>
            <div className={css.choices}>{(Object.keys(scenes) as Panel['scene'][]).map(key => <button type="button" key={key} aria-pressed={active.scene === key} onClick={() => edit({ scene: key })}>{scenes[key]}</button>)}</div>
            <div className={css.choices}>{shots.map((shot, i) => <button type="button" key={i} aria-pressed={active.shot === i} onClick={() => edit({ shot: i })}>{shot}</button>)}</div>
          </>}
          {film && <div className={css.choices}>{[2,3,4,5].map(seconds => <button type="button" key={seconds} aria-pressed={active.seconds === seconds} onClick={() => edit({ seconds })}>{seconds}秒</button>)}</div>}
          <div className={css.row}>
            <label className={css.file}><ImagePlus size={18}/>自分の絵に差し替え<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
              const file = event.target.files?.[0]; event.target.value = ''; if (file) void load(file, false);
            }}/></label>
            {active.image && <button type="button" onClick={() => edit({ image: undefined })}>元の絵に戻す</button>}
          </div>
          <div className={css.row}>
            <button type="button" disabled={!selected} onClick={() => move(-1)}>前へ移動</button>
            <button type="button" disabled={selected === panels.length - 1} onClick={() => move(1)}>後へ移動</button>
            <button type="button" disabled={panels.length === 1} onClick={() => {
              if (!removing) { setRemoving(true); return; }
              change({ panels: panels.filter((_, i) => i !== selected) }); pick(Math.max(0, selected - 1));
            }}><Trash2 size={16}/>{removing ? '削除する' : '削除'}</button>
          </div>
          <section className={css.stack}>
            <h3>作品に合う届け先</h3>
            <div className={css.choices}>
              <button type="button" aria-pressed={purpose==='sell'} onClick={()=>setPurpose('sell')}>単品販売</button>
              <button type="button" aria-pressed={purpose==='fans'} onClick={()=>setPurpose('fans')}>継続支援</button>
            </div>
            <label>作品本体へのAI利用<select value={story.origin} onChange={e => change({ origin: e.target.value as Origin })}>
              {(Object.keys(origins) as Origin[]).map(key => <option key={key} value={key} disabled={!!story.generated && (key==='human' || key==='unknown')}>{origins[key]}</option>)}
            </select></label>
            {plan.stop ? <p>{plan.stop}</p> : <>
              {first === 'fanza' || first === 'fantia' ? <>
                <p>{platforms[first]}　{plan.main[0].reason}</p>
                {destination !== first && <button type="button" onClick={() => change({ destination: first })}>{platforms[first]}を選ぶ</button>}
              </> : <p>この条件に合う候補がありません。端末には保存できます。</p>}
              {plan.excluded.map(r => r.id === 'fanza' || r.id === 'fantia' ?
                <p key={r.id}>{platforms[r.id]}を外した理由　{r.blocked}</p> : null)}
            </>}
          </section>
          {destination !== 'local' && <section className={css.stack}>
            <h3>{platforms[destination]}の投稿準備</h3>
            <p>公式画面での手動登録です。Eveからは送信しません。</p>
            <a target="_blank" rel="noreferrer" href={rules[destination]}>{platforms[destination]}のAIに関する案内</a>
            {handoffBlock(story, true, ext) ? <p className={css.caution}>{blocked}</p> : <>
              <label>紹介文<textarea rows={3} value={description} maxLength={600} onChange={e => { setDescription(e.target.value); setChecked(false); }}/></label>
              {!description && <button type="button" onClick={()=>{
                setDescription(describeWork(routeWork).headline + '。' + panels.length + (film ? 'カットの短編動画です。' : 'コマの短編です。'));
                setChecked(false);
              }}>紹介文の下書きを作る</button>}
              <label className={css.check}><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)}/>登場人物の成人性、権利、必要な修正、投稿先の最新の受付条件を確認しました。</label>
              <button type="button" disabled={!!blocked || !ext} onClick={() => void output(true)}>作品と投稿用メモを保存（ZIP）</button>
              {checked && <button type="button" onClick={async () => {
                try {
                  await navigator.clipboard.writeText([story.title.trim(),description.trim()].filter(Boolean).join('\n\n'));
                  setMessage('作品名と入力済みの紹介文をコピーしました。公式画面に貼り付けられます。');
                } catch { setMessage('コピーできませんでした。入力欄から選択してコピーしてください。'); }
              }}>作品名と紹介文をコピー</button>}
              {checked && <a target="_blank" rel="noreferrer" href={destination === 'fanza' ? 'https://support.fanza.jp/doujin/article/41312' : 'https://fantia.jp/'}>
                {destination === 'fanza' ? 'FANZA同人のサークル案内を開く' : 'Fantiaを開く'}
              </a>}
            </>}
          </section>}
        </section>
      </div>}
    </fieldset>
    {(message || progress) && <output className={css.status}>{progress || message}
      {busy && <button type="button" onClick={() => job.current?.abort()}>中止</button>}
    </output>}
  </div>;
}
