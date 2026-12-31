'use client';

import { useEffect, useRef, useState } from 'react';
import type { NoahLocale } from '../lib/noah-i18n-core';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Compass, Download, ExternalLink, FolderOpen, Gamepad2, Layers, LockKeyhole, Puzzle, RotateCcw, Crosshair, Timer, X } from 'lucide-react';
import { destinations, games, genreKeys, inspectProject, projectPlan, targetKeys, type Source, type Genre, type Target } from '../lib/eve-game-project';
import { GameBuildPanel, useGameBuilder } from './eve-game-builder';
import { canWrap, projectFiles, projectZip } from '../lib/eve-game-package';
import { ConfirmGame, runGame, stages, type GameAccess, type GameSpec, type GameCheckpoint } from '../lib/eve-game-engine';
import { previewGame } from '../lib/eve-game-preview';
import { EveScene, PlatformMark } from './eve-game-art';
import css from './eve-game.module.css';

type StudioProps = { access?: GameAccess; local?: boolean; close?: () => void; append?: (text: string) => boolean };
type Screen = 'targets' | 'genre' | 'import' | 'project';
const genreIcon = { action: Crosshair, puzzle: Puzzle, rhythm: Timer, adventure: Compass };

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = name;
  document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function EveGameStudio({ access, local = false, close, append }: StudioProps) {
  const builder = useGameBuilder(access?.owner);
  const [screen, setScreen] = useState<Screen>('targets');
  const [target, setTarget] = useState<Target>('steam');
  const [genre, setGenre] = useState<Genre>();
  const [source, setSource] = useState<Source>();
  const [html, setHtml] = useState<File>();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [replay, setReplay] = useState(0);
  const [idea, setIdea] = useState('');
  const [built, setBuilt] = useState<GameSpec>();
  const [done, setDone] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const checkpoint = useRef<GameCheckpoint>({ answers: [], models: [] });
  const controller = useRef<AbortController | null>(null);
  const testFrame = useRef<HTMLIFrameElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const current = destinations[target];
  const selected = genre ?? current.genre;
  const project = projectPlan(target, selected, source, local);
  const suggested: readonly Target[] = genre ? games[genre].targets : [];
  const choices = [...suggested, ...targetKeys.filter(id => !suggested.includes(id))];
  const wrap = html && canWrap(project);
  const projectPage = screen === 'project';

  useEffect(() => () => controller.current?.abort(), [access?.owner]);
  function cancel() {
    builder.clear();
    controller.current?.abort();
    controller.current = null;
    setDone([]); setWorking(false); setConfirm(false); setFailed(false); setStatus(''); setBuilt(undefined);
    checkpoint.current = { answers: [], models: [] };
  }
  function verify(kind: Genre, spec: GameSpec, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      const frame = testFrame.current;
      if (!frame) { reject(Error('試遊画面を準備できませんでした。')); return; }
      const id = crypto.randomUUID();
      function settle(ok: boolean) {
        window.clearTimeout(timer);
        window.removeEventListener('message', receive);
        signal.removeEventListener('abort', stop);
        frame?.removeAttribute('srcdoc');
        if (ok) resolve(); else reject(Error('ブラウザの操作テストを通過できませんでした。'));
      }
      function stop() { settle(false); }
      function receive(e: MessageEvent) {
        if (e.source === frame?.contentWindow && e.data?.eveTest === id) settle(e.data.ok === true);
      }
      const timer = window.setTimeout(stop, 15000);
      signal.addEventListener('abort', stop, { once: true });
      window.addEventListener('message', receive);
      frame.srcdoc = previewGame(kind, spec, id);
    });
  }
  async function build(destination: Target, kind: Genre, resume = false, permission = false) {
    if (!access || busy) return;
    if (!resume) cancel();
    const job = new AbortController();
    controller.current = job;
    const state = checkpoint.current;
    setWorking(true); setConfirm(false); setFailed(false); setMessage('');
    setStatus('使えるモデルを確認中…');
    try {
      const spec = await runGame({ owner: access.owner, target: destination, genre: kind, idea, source: source?.kind },
        access, state, step => {
          if (step.completed && !job.signal.aborted) setDone([...state.models]);
          if (!job.signal.aborted) setStatus((step.index+1) + ' / 4　' + stages[step.index] + ' · ' + step.model.replace('@cf/openai/','') + (step.completed ? ' ✓' : '…'));
        }, job.signal, permission);
      if (job.signal.aborted) return;
      setStatus('4 / 4　起動・操作・クリア・再開を確認中…');
      await verify(kind, spec, job.signal);
      if (job.signal.aborted) return;
      if (!access.allowed()) throw Error('利用者または接続設定が変わったため停止しました。');
      setBuilt(spec);
      if (!source) void builder.start({ target:destination, genre:kind, spec });
      setStatus('ブラウザ版のテストに合格しました。起動・操作・クリア・再開を確認済みです。');
    } catch (error) {
      if (job.signal.aborted) return;
      setConfirm(error instanceof ConfirmGame);
      setFailed(true);
      setStatus(error instanceof Error && error.name !== 'TimeoutError' ? error.message : '応答を受け取れませんでした。');
    } finally {
      if (!job.signal.aborted) setWorking(false);
    }
  }
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    root.current?.scrollTo(0, 0);
  }, [screen]);
  function open(next: Screen) {
    if (next !== 'project') cancel();
    setScreen(next); setMessage(''); setReplay(0);
  }
  function reset() {
    setSource(undefined); setHtml(undefined); setGenre(undefined); setAgreed(false); open('targets');
  }
  function back() {
    if (projectPage) open('targets');
    else if (screen === 'targets' && source) open('import');
    else if (screen === 'targets' && genre) { setGenre(undefined); open('genre'); }
    else if (screen === 'genre' && source) open('targets');
    else reset();
  }
  async function read(files: File[]) {
    if (!files.length) return;
    setMessage(''); setSource(undefined); setHtml(undefined); setGenre(undefined); setAgreed(false);
    if (files.length > 250) { setMessage('設定ファイルを中心に250件以内で選んでください。'); return; }
    setBusy(true);
    try {
      const manifest = files.find(file => file.name.toLowerCase() === 'eve-game.json' && file.size <= 16384);
      const info = inspectProject(files.map(f => f.name), await manifest?.text());
      if (info.kind === 'Web' && files.length === 1 && files[0].size > 0 && files[0].size <= 5 * 1024 * 1024) {
        setHtml(files[0]);
        info.singleHtml = true;
      }
      setSource(info); setGenre(info.genre);
    } catch { setMessage('ファイルを読み取れません。もう一度選んでください。'); }
    finally { setBusy(false); }
  }
  async function download() {
    if (busy || (source && !agreed)) return;
    setMessage(''); setBusy(true);
    try {
      const markup = wrap ? await html.text() : undefined;
      const files = projectFiles(project, markup, built);
      if (built && !source && builder.report && !builder.pending) {
        files['pc-build.json'] = JSON.stringify(builder.report, null, 2);
        const playtest = JSON.parse(files['playtest.json']);
        playtest.pcBuildReport = 'pc-build.json';
        if (builder.report.phase === 'done') playtest.nativeBuild = target === 'youtube' ? 'web-package' : 'artifact-built';
        files['playtest.json'] = JSON.stringify(playtest, null, 2);
        files['README.md'] += '\n\n## PCでの検査\n' + builder.report.detail + '\n詳細はpc-build.json、ビルドに使ったソースと生成物はPCのEve-Buildsに保存しています。';
      }
      save(projectZip(files), 'Eve-' + target + '-' + selected + '.zip');
      setMessage('ZIPを作成しました。展開してREADME.mdを開いてください。');
    } catch { setMessage('ZIPを作成できません。元のファイルを選び直してください。'); }
    finally { setBusy(false); }
  }
  return <div className={css.studio} ref={root} lang="ja" dir="ltr">
    <div className={css.top}>
      <div className={css.word}><Gamepad2 size={24} aria-hidden="true"/><strong>Eve</strong><span>ゲーム開発</span></div>
      <div className={css.end}><small><LockKeyhole size={14}/>{access ? 'Eve 無料クラウド' : 'この端末のみ'}</small>{close && <button type="button" className={css.icon} aria-label="ゲーム開発を閉じる" onClick={close}><X size={20}/></button>}</div>
    </div>
    <div className={css.center}>
      <div className={css.body}>
        {!projectPage && <EveScene/>}
        {screen === 'targets' && <>
          <h2 ref={title} tabIndex={-1}><span>どこ向けのゲームを</span><wbr/><span>作りますか？</span></h2>
          {(genre || source) && <div className={css.context}>
            {source && <button type="button" onClick={() => open('import')}><FolderOpen size={16}/>{source.kind}から移植</button>}
            {genre && <button type="button" onClick={() => open('genre')}>{games[genre].name}のおすすめ順<ChevronDown size={16}/></button>}
            <button type="button" onClick={reset}>選び直す</button>
          </div>}
          {access && <div className={css.brief}>
            <input aria-label="作りたいゲーム" value={idea} maxLength={180} onChange={e=>setIdea(e.target.value)} placeholder="任意のアイデア　例　夜の森で宝石を集めたい"/>
            <p>配信先を選ぶと、希望と制作条件をEveの無料クラウドに送り、3工程を実行します。ファイルや会話履歴は送りません。</p>
          </div>}
          {!access && <p className={css.offline}>{local ? '端末内・PC利用中はクラウドに送らず、操作見本を開きます。' : 'Eveに接続するまで、操作見本と開発ファイルを利用できます。'}</p>}
          <div className={css.targets}>
            {choices.map(id => <button key={id} type="button" onClick={() => { setTarget(id); open('project'); void build(id,genre ?? destinations[id].genre); }}>
              <PlatformMark target={id}/><span>{destinations[id].name}</span>
            </button>)}
          </div>
          <div className={css.links}>
            <button type="button" onClick={() => open('genre')}><Layers size={18}/>{genre ? 'ゲームの種類を変える' : 'ゲームの種類から選ぶ'}<ChevronRight size={16}/></button>
            {!source && <button type="button" onClick={() => open('import')}><FolderOpen size={18}/>既存ゲームを移植する<ChevronRight size={16}/></button>}
          </div>
          {access && !source && <GameBuildPanel builder={builder}/>}
        </>}
        {screen === 'genre' && <>
          <h2 ref={title} tabIndex={-1}>どんなゲームを作りますか？</h2>
          <div className={css.genres}>{genreKeys.map(id => {
            const Icon = genreIcon[id];
            return <button type="button" key={id} onClick={() => { setGenre(id); open('targets'); }}>
              <Icon size={24}/><span><strong>{games[id].name}</strong><small>{games[id].rule}</small></span><ChevronRight size={16}/>
            </button>;
          })}</div>
          <div className={css.links}><button type="button" onClick={back}><ArrowLeft size={18}/>配信先に戻る</button></div>
        </>}
        {screen === 'import' && <>
          <h2 ref={title} tabIndex={-1}>どのゲームを移植しますか？</h2>
          <div className={css.importBox}>
            <label className={css.file}><FolderOpen size={22}/>{source ? 'ファイルを選び直す' : 'プロジェクトのファイルを選ぶ'}
              <input type="file" multiple disabled={busy} onChange={event => { void read(Array.from(event.target.files ?? [])); event.target.value = ''; }}/>
            </label>
            <p>project.godot、.unity、.rbxl、index.html、eve-game.json などを選べます。元のファイルは書き換えず、実行も送信もしません。</p>
            {source && <><strong>{source.kind === '不明' ? '開発環境を特定できませんでした' : source.kind + ' のプロジェクト'} · {source.count}件</strong>
              <p>{html ? 'iOS・Android向けには、選んだ単一HTMLを組み込むコードも作成します。' : source.kind === 'Eve' ? '作品名と種類を引き継ぎます。' : 'ファイル名から移植手順と見本を作ります。元のコードの変換は行いません。単一HTMLの移植は5 MBまでです。'}</p>
              <label className={css.consent}><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)}/>コードと素材を移植する権利があります</label>
              <button type="button" className={css.primary} disabled={!agreed || busy} onClick={() => open('targets')}>移植先を選ぶ<ArrowRight size={18}/></button>
            </>}
          </div>
          <div className={css.links}><button type="button" disabled={busy} onClick={reset}><ArrowLeft size={18}/>新規制作に戻る</button></div>
        </>}
        {projectPage && <>
          <div className={css.breadcrumb}><button type="button" disabled={busy} onClick={back}><ArrowLeft size={17}/>配信先を変える</button>
            <button type="button" onClick={reset} disabled={busy}>最初に戻る</button></div>
          <div className={css.heading}><PlatformMark target={target}/><div>
            <h2 ref={title} tabIndex={-1}>{current.name}向けの{source ? '移植' : '試作'}</h2>
            <p>{project.engine} · {project.language}{target === 'switch' && ' · 専用ビルドには承認が必要'}</p></div>
          </div>
          {status && <div className={css.progress}>
            <output>{status}</output>
            {working && <button type="button" onClick={cancel}>中止</button>}
            {failed && <button type="button" onClick={() => void build(target,selected,true,confirm)}>{confirm ? '3工程の送信を許可して続ける' : 'この工程から再開'}</button>}
          </div>}
          {access && !source && built && <GameBuildPanel builder={builder} game={{target,genre:selected,spec:built}}/>}
          <div className={css.playbar}><label>種類<select aria-label="ゲームの種類" value={selected} disabled={busy || working} onChange={e => { const next = e.target.value as Genre; setGenre(next); setMessage(''); void build(target,next); }}>
            {genreKeys.map(id => <option key={id} value={id}>{games[id].name}</option>)}
          </select></label><button type="button" aria-label="試遊をやり直す" onClick={() => setReplay(i => i+1)}><RotateCcw size={16}/>{built ? 'もう一度遊ぶ' : '操作見本'}</button></div>
          {!working && <iframe className={css.preview} title={built ? built.title : 'ゲームの操作見本'} key={selected + replay} sandbox="allow-scripts" srcDoc={previewGame(selected, built)}/>}
          {access && <iframe hidden title="自動操作テスト" ref={testFrame} sandbox="allow-scripts"/>}
          {working && <div className={css.building}><EveScene/><p>Eveがゲームを作っています</p></div>}
          {!built && !working && access && !failed && <button type="button" className={css.secondary} onClick={() => void build(target,selected)}>ゲームを作ってテストする</button>}
          {source && <p className={css.note}>{source.title && '「' + source.title + '」'}{wrap ? '選んだHTMLと端末用コードをZIPのportに入れます。上の見本は元のゲームとは別です。' : project.transfer + ' ZIPには移植手順と独立した見本が入ります。'}</p>}
          {target === 'youtube' && <p className={css.note}>PCで生成するPlayables ZIPには公式SDKを組み込みます。掲載には参加枠と審査の確認が必要です。</p>}
          {target === 'switch' && <p className={css.note}>Switch専用SDKと実機での開発には任天堂の承認が必要です。</p>}
          <div className={css.actions}>
            <button type="button" className={css.primary} disabled={busy || working || builder.pending} onClick={() => void download()}><Download size={18}/>{builder.pending ? 'PCで検査中…' : wrap ? '移植用コードを保存' : built ? 'ゲームとコードを保存' : '見本を保存'}（ZIP）</button>
            {append && <button type="button" className={css.secondary} disabled={busy || working} onClick={() => {
              if (append(built ? [built.title, current.name, project.engine, project.language, ...built.models.map((m,i)=>stages[i]+' '+m),status].join('\n') : project.summary)) close?.(); else setMessage('相談欄の文字数を超えます。今の下書きを短くしてください。');
            }}>Eveの下書きに追加<ArrowRight size={16}/></button>}
          </div>
          <output className={css.message}>{message}</output>
          <details className={css.details}><summary>開発手順とモデルの自動選択<ChevronDown size={18}/></summary>
            <ol>{project.steps.map(step => <li key={step}>{step}</li>)}</ol>
            {built && built.models.map((m,i) => <div className={css.model} key={stages[i]}><span>{stages[i]}</span><strong>{m.replace('@cf/openai/','')} ✓</strong></div>)}
            {!built && !access && project.models.map(m => <div className={css.model} key={m.name}><span>{m.name}</span><strong>{m.model?.replace('@cf/openai/','') ?? '候補なし'}</strong></div>)}
            {!built && access && done.map((m,i) => <div className={css.model} key={stages[i]}><span>{stages[i]}</span><strong>{m.replace('@cf/openai/','')} ✓</strong></div>)}
            <p>{access ? 'Eveで利用できるモデルから、設計と検査は軽量なモデル、ルール作成は推論向きのモデルを優先します。検査対象は生成したブラウザ版です。' : '表示しているのはモデル候補です。クラウドの呼び出しはありません。'}</p>
          </details>
          <details className={css.details}><summary>SDK・権利・公開条件<ChevronDown size={18}/></summary>
            <p>{current.develop}</p><p>{current.release}</p><p>コード・画像・音源の利用権をご確認ください。公開資格、SDKの接続、端末上の動作は未確認です。</p>
            <a href={current.url} target="_blank" rel="noopener noreferrer">公式の条件を見る<ExternalLink size={15}/></a>
          </details>
        </>}
        {!projectPage && <output className={css.message}>{message}</output>}
      </div>
    </div>
  </div>;
}

// The studio currently speaks Japanese. Keep its deep link independent of the host UI language.
const entryLabels: Record<NoahLocale, string> = {
  ja: 'ゲームを作る', en: 'Make a game (Japanese)', 'zh-CN': '制作游戏（日语）',
  ko: '게임 만들기 (일본어)', es: 'Crear un juego (japonés)', ar: 'صنع لعبة (باليابانية)',
};

export function EveGameEntry({ access, local, disabled, append, locale = 'ja' }: StudioProps & { disabled: boolean; locale?: NoahLocale }) {
  const [show, setShow] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('game') !== '1') return;
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      url.searchParams.delete('game');
      window.history.replaceState(window.history.state, '', url);
      setShow(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => { if (show && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [show]);
  return <>
    <button type="button" disabled={disabled} onClick={() => setShow(true)}><Gamepad2 size={17} aria-hidden="true"/>{entryLabels[locale]}</button>
    {show && createPortal(<dialog ref={dialog} aria-label="Eveのゲーム開発" className={css.dialog} onClose={() => setShow(false)}>
      <EveGameStudio key={access?.owner} access={access} local={local} append={append} close={() => dialog.current?.close()}/>
    </dialog>, document.body)}
  </>;
}
