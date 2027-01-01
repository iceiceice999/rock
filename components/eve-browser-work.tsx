'use client';

import { useEffect, useRef, useState } from 'react';
import { hasEveUpdate, type EveInBrowser } from '@/lib/eve-in-browser';
import {
  active, collectInput, editLocal, executeLocal, historyLocal, importUpdate, newId,
  planLocal, removable, reopenLocal, toggleLocal, type Draft, type LocalInput, type LocalOutput, type LocalTask,
} from '../toolkits/eve-local-noah/site.mjs';
import { useNoahLocale } from './noah-locale';
import styles from './eve-browser-work.module.css';

type Props = {
  scope: string; temporary?: boolean; request: string; edit: (text: string) => void;
  eve: () => EveInBrowser; reset: () => Promise<void>; disabled: boolean;
  onBusy: (working: boolean) => void;
};
type Preview = { draft: Draft; input: LocalInput; id: string; text: string };

function save(name: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], {type: 'application/octet-stream'}));
  const link = document.createElement('a');
  link.href = url; link.download = name.split('/').pop() || 'eve-result';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function Results({value,temporary}: {value: LocalOutput; temporary: boolean}) {
  const { t } = useNoahLocale();
  const decode = (name: string) => new TextDecoder().decode(value.artifacts[name]);
  const rows: {fields: Record<string,string>; source: string}[] = value.artifacts['records.json'] ? JSON.parse(decode('records.json')) : [];
  const columns = Object.keys(rows[0]?.fields || {});
  const files = value.output.files;
  return <div className={styles.output} data-eve-local-result="">
    <strong>{t(temporary ? 'この画面だけの結果' : 'この端末に保存した結果')}</strong>
    {temporary && <p>{t('画面を閉じる前に必要なファイルを保存してください。')}</p>}
    {value.messages.map(line => <output key={line}>{t(line)}</output>)}
    {!!rows.length && <div className={styles.table}><table><thead><tr>
      {columns.map(c => <th key={c}>{c}</th>)}<th>{t('根拠行')}</th>
    </tr></thead><tbody>{rows.map((row,i) => <tr key={i}>{columns.map(c =>
      <td key={c}>{row.fields[c] || '—'}</td>)}<td>{row.source}</td></tr>)}</tbody></table></div>}
    {value.artifacts['answer.txt'] && <p dir="auto">{decode('answer.txt')}</p>}
    {files.filter(name => name.startsWith('code.')).map(name => <pre dir="ltr" key={name}>{decode(name)}</pre>)}
    {files.map(name => <button key={name} type="button" onClick={() => save(name,value.artifacts[name])}>
      {name === 'sandbox/receipt.json' ? t('実行記録') : name.replace(/^sandbox\/result\//u,'')} · {t('保存する')}</button>)}
    <small>{t(temporary ? 'ファイルの内容を照合しました。' : '保存後に内容を照合しました。')}</small>
    {files.some(name=>name.startsWith('code.')) && <small>{t('コードは実行していません。使う前に中身を確認してください。')}</small>}
  </div>;
}

/** An explicit user action is required both to plan and to write local outputs. */
export function EveBrowserWork({scope,temporary=false,request,edit,eve,reset,disabled,onBusy}: Props) {
  const {t} = useNoahLocale();
  const [source,setSource] = useState(''), [columns,setColumns] = useState(''), [api,setApi] = useState('');
  const [files,setFiles] = useState<File[]>([]), [change,setChange] = useState('');
  const [preview,setPreview] = useState<Preview|null>(null), [value,setValue] = useState<LocalOutput|null>(null);
  const [status,setStatus] = useState(''), [error,setError] = useState(''), [hasUpdate,setHasUpdate] = useState(false);
  const [busy,setBusy] = useState(false), [history,setHistory] = useState<string[]>([]);
  const signal = useRef<AbortController|null>(null), alive = useRef(true);
  const callback = useRef(onBusy);
  useEffect(() => { callback.current = onBusy; },[onBusy]);

  const locked = disabled || busy;
  useEffect(() => {
    alive.current = true;
    void hasEveUpdate().then(ok => { if(alive.current) setHasUpdate(ok); }).catch(() => {});
    if(!temporary)void historyLocal(scope).then(rows => { if(alive.current) setHistory(rows); }).catch(() => {});
    return () => { alive.current=false; signal.current?.abort(); callback.current(false); };
  },[scope,temporary]);
  const run = async (work: (s: AbortSignal) => Promise<void>) => {
    if (disabled || signal.current) return;
    const c = signal.current = new AbortController();
    setBusy(true); callback.current(true); setError(''); setStatus('');
    try { await work(c.signal); }
    catch (e) { if (alive.current) setError(c.signal.aborted ? t('停止しました。') : e instanceof Error ? e.message : t('実行できませんでした。')); }
    finally {
      if(signal.current === c) {
        signal.current=null;
        if(alive.current) { setBusy(false); callback.current(false); setStatus(''); }
      }
    }
  };
  const infer = (s: AbortSignal) => (task: LocalTask) => {
    s.throwIfAborted();
    setStatus(t(({design:'依頼を担当に分けています…',extract:'資料の原文と照合しています…',base:'成果物を作っています…',update:'変更する作業を確認しています…'})[task.skill]));
    return eve().localTask(task,s);
  };
  const clear = () => { setPreview(null); setValue(null); setChange(''); setError(''); };
  const prepare = () => run(async s => {
    const text = request.trim();
    const input = await collectInput(files,source,columns,api,s);
    const draft = await planLocal(text,infer(s));
    s.throwIfAborted();
    setPreview({draft,input,id:newId(scope),text}); setValue(null);
  });
  const revise = (draft: Draft) => {
    if(preview)setPreview({...preview,draft,id:newId(scope)});
    setChange('');setError('');
  };
  const execute = () => run(async s => {
    if(!preview || request.trim()!==preview.text)throw Error(t('依頼が変わりました。もう一度内容を確認してください。'));
    const result = await executeLocal(preview.id,preview.draft,preview.input,infer(s),s,temporary);
    s.throwIfAborted();
    setValue(result);setPreview(null);setSource('');setColumns('');setFiles([]);setApi('');setChange('');
    if(!temporary)setHistory(await historyLocal(scope));
  });
  const changed = !!preview && preview.text !== request.trim();
  return <section className={styles.work} data-eve-local-work="" aria-label={t('ノアで仕上げる')}>
    <header><strong>{t('ノアで仕上げる')}</strong><small>{t('この端末の中だけ')}</small></header>
    {!value && !preview && <>
      <p>{t('Eveに入力した依頼を使います。原本を残し、この端末内に成果物を作ります。')}</p>
      <div className={styles.row}>
        {['複数のPDFをファイル名順に結合して。','このファイルを一つのZIPにまとめて。','この資料から指定した項目を抜き出して表にして。'].map((v,i) =>
          <button type="button" key={v} disabled={locked || !!request.trim()} onClick={()=>edit(v)}>{t(['PDFを結合','ZIPにする','表にする'][i])}</button>)}
      </div>
      <label>{t('資料とファイル')}<input disabled={locked} type="file" multiple
        onChange={e=>{setFiles(Array.from(e.currentTarget.files || []));e.currentTarget.value='';}} /></label>
      {!!files.length && <div className={styles.row}><small>{files.map(f=>f.name).join('、')}</small><button type="button" disabled={locked} onClick={()=>setFiles([])}>{t('選択を解除')}</button></div>}
      <label>{t('資料の本文')}<textarea rows={3} disabled={locked} value={source} onChange={e=>setSource(e.target.value)} /></label>
      <label>{t('表にする項目（任意）')}<input disabled={locked} value={columns} onChange={e=>setColumns(e.target.value)} placeholder={t('品名、数量、金額')} /></label>
      <details><summary>{t('追加の設定')}</summary>
        <label>{t('プログラムの入出力仕様')}<textarea disabled={locked} rows={2} value={api} onChange={e=>setApi(e.target.value)}/></label>
        {hasUpdate ? <p>{t('B-Dで会話の変更を判定します。')}</p> : <label>{t('B-Dを端末に追加（任意）')}
          <input type="file" accept=".gguf" disabled={locked} onChange={e=>{
            const file=e.currentTarget.files?.[0]; e.currentTarget.value='';
            if(file)void run(async s=>{await importUpdate(file,s,setStatus);await reset();s.throwIfAborted();setHasUpdate(await hasEveUpdate());});
          }} /></label>}
      </details>
      <button type="button" className={styles.go} data-eve-local-plan="" disabled={locked || !request.trim()} onClick={prepare}>{t('担当と作業を確認する')}</button>
    </>}
    {preview && <>
      <strong>{t('実行する内容')}</strong>
      <ol>{preview.draft.lines.map((line,i)=>{
        const off=preview.draft.removed.includes(i+1),label=preview.draft.labels[i];
        return <li key={i}><small>{t(label==='no'?'禁止':label==='rule'?'条件':'作業')}</small>{' '}
          {off?<s>{line}</s>:line}
          {removable(preview.draft,i) && <button type="button" disabled={locked} onClick={()=>revise(toggleLocal(preview.draft,i+1))}>{t(off?'作業を戻す':'この作業を除く')}</button>}
        </li>;
      })}</ol>
      <small>{[...new Set(preview.draft.agents.filter(a=>preview.draft.lines.some((_,i)=>{
        const l=preview.draft.labels[i];return !preview.draft.removed.includes(i+1)&&Array.isArray(l)&&l.includes(a.work);
      })).map(a=>a.role))].join('・')}</small>
      <label>{t('作業を変更する')}<input disabled={locked} value={change} onChange={e=>setChange(e.target.value)} placeholder={t('2番を取り消して')} /></label>
      <small>{t(hasUpdate?'B-Dで変更を判定します。':'番号または項目名を指定してください。端末の規則で確認します。')}</small>
      <button type="button" disabled={locked||!change.trim()} onClick={()=>void run(async s=>revise(await editLocal(preview.draft,change,infer(s),hasUpdate)))}>{t('変更を反映する')}</button>
      {preview.draft.waiting && <p>{t('保留中です。依頼の編集に戻ると再開できます。')}</p>}
      {changed && <p role="alert">{t('依頼が変わりました。編集に戻ってもう一度確認してください。')}</p>}
      <p>{t('メール送信、投稿、予約、通知、外部サービスの更新は行いません。')}</p>
      <div className={styles.row}><button type="button" disabled={locked} onClick={clear}>{t('編集に戻る')}</button>
        <button type="button" className={styles.go} data-eve-local-run="" disabled={locked||changed||!!change.trim()||!active(preview.draft).length} onClick={execute}>{t('この端末で実行する')}</button></div>
    </>}
    {value && <><Results value={value} temporary={temporary}/><button type="button" disabled={locked} onClick={clear}>{t('依頼に戻る')}</button></>}
    {busy && <div><output>{status}</output><button type="button" onClick={()=>signal.current?.abort()}>{t('停止する')}</button></div>}
    {error && <p role="alert">{error}</p>}
    {!!history.length && <details><summary>{t('この端末の成果物')}</summary>{history.map(id=><div key={id} className={styles.row}>
      <button type="button" disabled={locked||!!preview} onClick={()=>void run(async()=>setValue(await reopenLocal(scope,id)))}>{new Date(Number(id.split('-').at(-1)?.split('_')[0])).toLocaleString()}</button>
      <button type="button" disabled={locked} onClick={()=>{if(confirm(t('この記録を消しますか？')))void run(async()=>{await reopenLocal(scope,id,true);setHistory(await historyLocal(scope));setValue(null);});}}>{t('削除')}</button>
    </div>)}</details>}
  </section>;
}
