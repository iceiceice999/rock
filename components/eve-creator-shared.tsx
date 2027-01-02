import { useState, type ReactNode } from 'react';
import { Download, FileUp } from 'lucide-react';
import ui from './eve-story.module.css';

export function downloadFile(filename: string, body: string | Uint8Array) {
  const data = typeof body === 'string' ? new Blob([body], {type: 'application/json'}) : new Blob([new Uint8Array(body)], {type:'application/zip'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function Archive({name, save, load}: {name:string; save:()=>string; load:(text:string)=>void}) {
  const [message, say] = useState('');
  const [busy, setBusy] = useState(false);
  return <div className={ui.stack}>
    <p>{name==='作品の記録'?'保存を許可した作品は、改稿が止まっても端末の控えを消すまで残ります。ファイルから開くと許可は引き継ぎません。確認前の研究の下書きは保存しません。':'この画面を閉じると記録は消えます。続きは自分の端末に保存したファイルから開けます。'}</p>
    <div className={ui.row}>
      <button type="button" disabled={busy} onClick={() => {
        try { downloadFile('Eve-' + name + '.json', save()); say('保存を開始しました。ファイルには入力内容が含まれます。'); }
        catch { say('入力内容を確認してください。'); }
      }}><Download size={16}/>{name}を保存</button>
      <label className={ui.file}><FileUp size={16}/>{name}を開く<input type="file" disabled={busy} accept=".json" onChange={async e => {
        const file = e.target.files?.[0]; e.target.value = '';
        if (!file || !window.confirm('この欄の記録をファイルの内容で置き換えますか？ 作品の記録を置き換える場合は、今の自動改稿と端末の控えが消えます。')) return;
        setBusy(true);
        try {
          if (file.size > 4_000_000) throw Error();
          load(await file.text()); say('読み込みました。申告内容はもう一度確認してください。');
        } catch { say('ファイルを読み込めません。入力内容はそのままです。'); }
        finally { setBusy(false); }
      }}/></label>
    </div>
    {message && <output>{message}</output>}
  </div>;
}

export function Check({value, set, children}: {value:boolean; set:(v:boolean)=>void; children:ReactNode}) {
  return <label className={ui.check}><input type="checkbox" checked={value} onChange={e=>set(e.target.checked)}/>{children}</label>;
}

export function Select<K extends string>({label, options, value, set}: {
  label:string; options:Record<K,string>; value:K; set:(v:K)=>void;
}) {
  return <label>{label}<select value={value} onChange={e=>set(e.target.value as K)}>
    {(Object.keys(options) as K[]).map(k=><option key={k} value={k}>{options[k]}</option>)}
  </select></label>;
}
export function Amount({label, value, set, max=999999999, optional=false}: {
  label:string; value:number|null; set:(n:number)=>void; max?:number; optional?:boolean;
}) {
  return <label>{label}<input type="number" inputMode="numeric" min={0} max={max} step={1} placeholder={optional?'上限なし':'0'}
    value={value===null || !Number.isFinite(value) ? '' : value} onChange={e=>set(e.target.valueAsNumber)}/></label>;
}
export function yen(n:number) { return n.toLocaleString('ja-JP')+'円'; }
