'use client';
import { useEffect, useRef, useState } from 'react';
import { EVE_BROWSER_MB, EveInBrowser, eveBrowserReady, eveBrowserSelected, prepareEveBrowser, registerEveOffline, rememberEveBrowser } from '@/lib/eve-in-browser';
import { importParts } from '../toolkits/eve-local-noah/site.mjs';
import { type ExtractRow } from '@/lib/eve-extract';
import { extractCsv } from '@/lib/eve-extract-ui';
import { useNoahLocale } from './noah-locale';
import styles from './eve-in-browser.module.css';

const full = (reason: unknown) => reason instanceof Error && reason.name === 'QuotaExceededError';
type State = 'checking' | 'off' | 'getting' | 'on' | 'missing';
/** この端末の中のエヴァ。受け取り中と失敗時にも相談をクラウドに送らない。 */
export function useEveInBrowser() {
  const [state, setState] = useState<State>('checking'), [progress, setProgress] = useState(0), [error, setError] = useState('');
  const mode = useRef<State>('checking');
  function update(next: State) { mode.current = next; setState(next); }
  const engine = useRef<EveInBrowser | null>(null), work = useRef<AbortController | null>(null);
  const [importing, setImporting] = useState('');
  const start = async (files: File[] = []) => {
    if (work.current) return;
    const mine = work.current = new AbortController();
    setError(''); setImporting(''); setProgress(0); update('getting');
    try {
      if (files.length) {
        await importParts(files, mine.signal, setImporting);
        mine.signal.throwIfAborted();
        setImporting('');
      }
      await prepareEveBrowser({ signal: mine.signal, progress: setProgress });
      if (!mine.signal.aborted) update('on');
    } catch (reason) {
      if (!mine.signal.aborted) { update('missing'); setError(full(reason) ? '端末の空きが足りません。1GB以上あけてから、もう一度押してください。' : reason instanceof Error && reason.message ? reason.message : 'エヴァの頭脳を受け取れませんでした。つながる所で、もう一度押してください。'); }
    } finally { if (work.current === mine) work.current = null; }
  };
  useEffect(() => {
    // 前に選んだ端末では、もう届いている時だけ自動で入れる。勝手に受け取りを始めない。
    let open = true;
    if (eveBrowserSelected()) void eveBrowserReady().then(ready => { if (open) { update(ready ? 'on' : 'missing'); if (ready) void registerEveOffline(); } });
    else void Promise.resolve().then(() => { if (open) update('off'); });
    return () => { open = false; work.current?.abort(); void engine.current?.close(); engine.current = null; };
  }, []);
  return {
    state, progress, error, importing,
    loadFiles(files: File[]) { if (mode.current === 'missing' && files.length) void start(files); },
    allowsCloud: () => mode.current === 'off',
    retry: () => { if (mode.current === 'missing') void start(); },
    toggle() {
      if (mode.current === 'checking') return;
      if (mode.current === 'off') { rememberEveBrowser(true); void start(); return; }
      rememberEveBrowser(false); work.current?.abort(); work.current = null; setError(''); update('off');
      void engine.current?.close(); engine.current = null;
    },
    reset: async () => {
      const previous = engine.current;
      engine.current = null;
      await previous?.close();
    },
    eve: () => engine.current ??= new EveInBrowser(),
  };
}

type ExtractResult = { rows: ExtractRow[]; missing: number };

function localDownload(name: string, value: string) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', value], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** ⑤の端末内抽出。結果と原文はこの画面の中だけで扱い、送信・保存はしない。 */
export function EveExtractionPanel({ eve, disabled, onBusy }: {
  eve: () => EveInBrowser;
  disabled: boolean;
  onBusy?: (busy: boolean) => void;
}) {
  const { t } = useNoahLocale();
  const [raw, setRaw] = useState('');
  const [find, setFind] = useState('');
  const [fields, setFields] = useState(() => Array.from({ length: 6 }, () => ''));
  const [result, setResult] = useState<ExtractResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const requestId = useRef(0);
  const busyCallback = useRef(onBusy);
  useEffect(() => { busyCallback.current = onBusy; }, [onBusy]);
  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
    busyCallback.current?.(false);
  }, []);

  function setWorking(next: boolean) {
    setBusy(next);
    busyCallback.current?.(next);
  }
  function discard() {
    requestId.current += 1;
    active.current?.abort();
    active.current = null;
    setResult(null);
    setError('');
    if (busy) setWorking(false);
  }
  function changeRaw(value: string) { discard(); setRaw(value); }
  function changeFind(value: string) { discard(); setFind(value); }
  function changeField(index: number, value: string) {
    discard();
    setFields(current => current.map((field, i) => i === index ? value : field));
  }
  function cancel() { discard(); }

  async function run() {
    if (disabled || busy) return;
    const source = raw;
    const target = find.trim();
    const selected = fields.map(field => field.trim()).filter(Boolean);
    if (!source.trim()) { setError(t('抜き出す原文を入力してください。')); return; }
    if (!target) { setError(t('何を探すかを入力してください。')); return; }
    if (!selected.length) { setError(t('項目を1つ以上入力してください。')); return; }
    const controller = new AbortController(), id = ++requestId.current;
    active.current = controller;
    setError('');
    setResult(null);
    setWorking(true);
    try {
      const output = await eve().extract({ find: target, fields: selected }, source, controller.signal);
      if (controller.signal.aborted || id !== requestId.current) return;
      setResult({ rows: output.rows, missing: output.missing });
    } catch (reason) {
      if (controller.signal.aborted || id !== requestId.current) return;
      setError(reason instanceof Error && reason.message ? reason.message : t('抜き出しを確認できませんでした。'));
    } finally {
      if (id === requestId.current) {
        active.current = null;
        setWorking(false);
      }
    }
  }

  const selectedFields = fields.map(field => field.trim()).filter(Boolean);
  return <details className={styles.extract} onToggle={event => { if (!event.currentTarget.open) cancel(); }}>
    <summary>{t('文章から抜き出す（お試し）')}</summary>
    <div className={styles.extractBody}>
      <label className={styles.extractField}>
        <span>{t('原文')}</span>
        <textarea value={raw} disabled={disabled} rows={6} onChange={event => changeRaw(event.target.value)} />
      </label>
      <label className={styles.extractField}>
        <span>{t('何を探すか')}</span>
        <input value={find} disabled={disabled} onChange={event => changeFind(event.target.value)} />
      </label>
      <div className={styles.extractFields}>
        {fields.map((field, index) => <label className={styles.extractField} key={index}>
          <span>{t('項目')}{index + 1}</span>
          <input value={field} disabled={disabled} onChange={event => changeField(index, event.target.value)} />
        </label>)}
      </div>
      <div className={styles.extractActions}>
        {busy ? <button type="button" className={styles.extractCancel} onClick={cancel}>{t('中断')}</button> :
          <button type="button" className={styles.extractRun} disabled={disabled} onClick={() => void run()}>{t('抜き出す')}</button>}
        {error && <p className={styles.extractError} role="alert">{t(error)}</p>}
      </div>
      {result && <div className={styles.extractResult} aria-live="polite">
        <div className={styles.extractResultHead}>
          <h3>{t('結果')}</h3>
          <button type="button" className={styles.extractDownload} disabled={!result.rows.length}
            onClick={() => localDownload('eve-extract.csv', extractCsv(selectedFields, result.rows))}>{t('CSVを書き出す')}</button>
        </div>
        <p className={styles.extractCheck}>{t('要確認')}{result.missing ? ` · ${t('見つからない欄')} ${result.missing}` : ''}</p>
        {result.rows.length ? <div className={styles.extractTableWrap}>
          <table>
            <thead><tr>{selectedFields.map((field, index) => <th key={index} scope="col">{field}</th>)}<th scope="col">{t('根拠行')}</th></tr></thead>
            <tbody>{result.rows.map((row, rowIndex) => <tr key={rowIndex}>
              {row.values.map((value, valueIndex) => <td key={valueIndex}>{value}</td>)}
              <td>{row.line}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p>{t('見つかりませんでした。')}</p>}
      </div>}
    </div>
  </details>;
}

export function EveInBrowserSwitch({ inside, disabled, onExtract }: { onExtract?: (busy: boolean) => void; inside: ReturnType<typeof useEveInBrowser>; disabled: boolean }) {
  const { t } = useNoahLocale(), { state, progress, error } = inside;
  const [extracting, setExtracting] = useState(false);
  return <div className={styles.inside}>
    <button type="button" role="switch" aria-checked={state !== 'off' && state !== 'checking'} disabled={disabled || extracting || state === 'checking'} onClick={() => inside.toggle()} data-eve-in-browser={state}>
      <span>{t('この端末の中だけで使う（お試し）')}
        <small>{state === 'on' ? t('ネットなしでも答えます。相談の文は、端末の外へ出ません。')
          : state === 'getting' ? inside.importing || t('端末で準備中です。依頼は送信されません。') + ` ${Math.floor(progress * 100)}%`
          : t('最初の1回だけ受け取ります。Wi-Fiがおすすめです。') + ` ${EVE_BROWSER_MB}MB · ` + t('無検閲')}</small></span>
      <i aria-hidden="true" />
    </button>
    {state === 'getting' && <progress max={1} value={progress} aria-label={t('エヴァの準備')} />}
    {state === 'missing' && <>
      <p role="alert">{t(error || 'エヴァの頭脳が、まだこの端末に届いていません。')}</p>
      <label className={styles.partPicker}>{t('手元の②設計・⑤抽出を選ぶ（GGUF）')}
        <small>{t('共通モデルも追加できます。ファイルは外部に送りません。不足分だけ受け取ります。')}</small>
        <input type="file" data-eve-local-models="" multiple disabled={disabled} accept=".gguf" onChange={event => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          inside.loadFiles(files);
        }} />
      </label>
      <button type="button" disabled={disabled} onClick={inside.retry}>{t('もう一度受け取る')}</button>
    </>}
    {state === 'on' && <EveExtractionPanel eve={inside.eve} disabled={disabled} onBusy={busy => { setExtracting(busy); onExtract?.(busy); }} />}
  </div>;
}
