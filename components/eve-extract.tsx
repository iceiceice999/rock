'use client';
import { useEffect, useRef, useState } from 'react';
import { EXTRACT_MAX } from '@/lib/eve-extract';
import { extractCsv, extractTable, extractTsv, parseExtractFields } from '@/lib/eve-extract-table';
import type { EveInBrowser } from '@/lib/eve-in-browser';
import { useNoahLocale } from './noah-locale';
import styles from './eve-in-browser.module.css';

type Found = Awaited<ReturnType<EveInBrowser['extract']>> & { fields: string[] };

/** 端末の中のエヴァで、文章から表を作る。入れた文は、端末の外へ出さず、保存も記録もしない。 */
export function EveExtract({ eve, disabled, onBusy }: { eve: () => EveInBrowser; disabled: boolean; onBusy: (busy: boolean) => void }) {
  const { t } = useNoahLocale();
  const [text, setText] = useState(''), [find, setFind] = useState(''), [wanted, setWanted] = useState('');
  const [busy, setBusy] = useState(false), [found, setFound] = useState<Found | null>(null), [error, setError] = useState(''), [note, setNote] = useState('');
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  async function run() {
    if (stop.current) return;
    const mine = stop.current = new AbortController();
    setError(''); setNote(''); setFound(null); setBusy(true); onBusy(true);
    try {
      const fields = parseExtractFields(wanted), result = await eve().extract(text, find, fields, mine.signal);
      if (!mine.signal.aborted) setFound({ ...result, fields });
    } catch (reason) {
      if (!mine.signal.aborted) setError(reason instanceof Error && reason.message ? reason.message : '抜き出せませんでした。もう一度試してください。');
    } finally { stop.current = null; setBusy(false); onBusy(false); }
  }
  const table = () => extractTable(found!.fields, found!.rows, t('元の行'));
  async function copy() {
    try { await navigator.clipboard.writeText(extractTsv(table())); setNote('コピーしました。'); }
    catch { setNote('コピーできませんでした。'); }
  }
  function save() {
    const url = URL.createObjectURL(new Blob([extractCsv(table())], { type: 'text/csv;charset=utf-8' })), link = document.createElement('a');
    link.href = url; link.download = 'eve-extract.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  return <details className={styles.extract}>
    <summary>{t('文章から抜き出す（お試し）')}</summary>
    <p>{t('お試しです。間違えることがあります。元の行と見比べてください。')}</p>
    <form onSubmit={event => { event.preventDefault(); void run(); }}>
      <label>{t('文章')}<textarea rows={4} value={text} disabled={busy} spellCheck={false} onChange={event => setText(event.target.value)} /></label>
      <label>{t('何を探す？')}<input value={find} disabled={busy} placeholder={t('例：買った物')} autoComplete="off" spellCheck={false} onChange={event => setFind(event.target.value)} /></label>
      <label>{t('欲しい項目')}<input value={wanted} disabled={busy} placeholder={t('例：品物、個数、値段')} autoComplete="off" spellCheck={false} onChange={event => setWanted(event.target.value)} /></label>
      {busy ? <button key="stop" type="button" onClick={() => stop.current?.abort()}>{t('止める')}</button>
        : <button key="run" type="submit" disabled={disabled || !text.trim()}>{t('抜き出す')}</button>}
    </form>
    <output aria-live="polite">{busy ? t('抜き出しています…') : found ? found.rows.length ? t('{count}件見つかりました。', { count: found.rows.length }) : t('見つかりませんでした。') : ''}</output>
    {error && <p role="alert">{t(error)}</p>}
    {!!found?.missing && <p>{t('文章に無い言葉を{count}個、外しました。', { count: found.missing })}</p>}
    {found?.full && <p>{t('一度に読み取るのは{count}件までです。残りがないか確かめてください。', { count: EXTRACT_MAX })}</p>}
    {!!found?.rows.length && <>
      <div className={styles.table}><table>
        <thead><tr>{found.fields.map((field, at) => <th key={at} scope="col" dir="auto"><span>{field}</span></th>)}<th scope="col"><span>{t('元の行')}</span></th></tr></thead>
        <tbody>{found.rows.map((row, at) => <tr key={at}>{row.values.map((value, column) => <td key={column} dir="auto"><span>{value || '—'}</span></td>)}<td dir="auto"><span>{row.line || '—'}</span></td></tr>)}</tbody>
      </table></div>
      <div className={styles.actions}>
        <button type="button" onClick={() => void copy()}>{t('コピー')}</button>
        <button type="button" onClick={save}>{t('CSVを保存')}</button>
        <output>{note && t(note)}</output>
      </div>
    </>}
  </details>;
}
