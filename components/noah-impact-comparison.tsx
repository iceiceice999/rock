'use client';
import { useEffect, useRef, useState } from 'react';
import { commitComparison, emptyComparison, fileDelta, impactKey, parseComparison, sampleFile, savedTime, toggleTimer, type Comparison } from '@/lib/noah-impact-comparison';
import { eveLocalStore, newEveChat } from '@/lib/eve-chat-local';
import { eveChatHref } from '@/lib/noah-back-navigation';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import type { ImpactEntry } from '@/lib/noah-world-impact';
import { useNoahLocale } from './noah-locale';
import css from './noah-world-impact.module.css';

export default function ImpactComparison({ owner, work }: { owner: string; work: ImpactEntry }) {
  const { t, locale } = useNoahLocale();
  const key = impactKey(owner, work.id, work.revision);
  const [record, setRecord] = useState<Comparison>(emptyComparison);
  const [raw, setRaw] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [minutes, setMinutes] = useState('');
  const [href, setHref] = useState('');
  const [reset, setReset] = useState(false);
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    function read() {
      setMinutes(''); setReset(false); setHref(''); setError('');
      try {
        const value = window.localStorage.getItem(key);
        setRaw(value); setReady(!!navigator.locks);
        setRecord(parseComparison(value));
      } catch { setRecord(emptyComparison()); setError('端末の記録を読み取れませんでした。'); }
    }
    read();
    const changed = (e: StorageEvent) => { if (e.key === key || e.key === null) read(); };
    window.addEventListener('storage', changed);
    return () => { live.current = false; window.removeEventListener('storage', changed); };
  }, [key]);
  async function save(make: () => Comparison | null | Promise<Comparison>) {
    if (busy || !ready) return;
    setBusy(true); setReset(false); setError('');
    try {
      const next = await make();
      await navigator.locks.request(key, () => {
        if (!live.current) return;
        const value = commitComparison(window.localStorage, key, raw, next);
        setRaw(value); setRecord(next ?? emptyComparison()); setMinutes(''); setHref('');
      });
    } catch (e) {
      setError(e instanceof Error && e.message === 'conflict' ? '別タブで記録が変わりました。読み直してください。'
        : '保存できません。計測は24時間以内、ファイルは16 MiB以下、自由時間は短縮した範囲で入力してください。');
    } finally { setBusy(false); }
  }
  const duration = (ms: number | null) => ms === null ? t('未計測') : (ms / 1000).toLocaleString(locale, { maximumFractionDigits: 3 }) + t('秒');
  const diff = savedTime(record), files = fileDelta(record);
  const timeResult = diff === null ? t('未比較') : duration(Math.abs(diff)) + t(diff < 0 ? '増加' : diff > 0 ? '短縮' : '・同じ');
  const fileResult = files ? t(files.same ? '内容は同じ' : '内容が変化') + ' (' + (files.bytes > 0 ? '+' : '') + files.bytes.toLocaleString(locale) + ' B)' : t('未比較');
  async function handoff() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const reply = await fetch('/api/noah/world-impact', { cache: 'no-store', headers: { [OWNER_SCOPE_HEADER]: owner } });
      if (!reply.ok || (await reply.json() as { ownerScope?: string }).ownerScope !== owner || !live.current) throw Error();
      const draft = [
        '次の仕事について、私が残したい工程を確認してから、任せられる工程と別の進め方を設計してください。実行や外部送信はしません。',
        '仕事名（引用資料） ' + JSON.stringify(work.title), '版 ' + work.revision + (work.trial ? '（試験）' : ''),
        '本人の作業時間の比較 ' + timeResult, '本人が使えた自由時間 ' + (record.used === null ? '未申告' : duration(record.used)),
        '本人が選択したファイルの比較 ' + fileResult,
      ].join('\n');
      const chat = await eveLocalStore().save({ ...newEveChat(owner), title: '次の分担案', draft, assist: true });
      setHref(eveChatHref('/noah/engineering#eve-compose', chat.id));
    } catch { setError('相談の下書きを保存できません。接続と端末の保存設定を確認してください。'); }
    finally { setBusy(false); }
  }
  return <details className={css.compare}>
    <summary>{t('この端末で前後を比べる')} · {record.running ? t('計測中') : timeResult}</summary>
    <p className={css.scope}>{t('同じ作業で自分が手を動かした時間だけを計ります。この仕事の現在の版に保存し、全体の集計には加えません。')}</p>
    {!ready && <p className={css.scope}>{t('このブラウザーでは計測を保存できません。')}</p>}
    <fieldset disabled={!ready || busy}>
      {(['manual', 'assisted'] as const).map(mode => {
        const running = record.running?.mode === mode;
        const name = t(mode === 'manual' ? '手作業' : '任せた時の本人の作業');
        return <div className={css.controls} key={mode}>
          <span>{name} · {running ? t('計測中') : duration(record[mode])}</span>
          <button type="button" className={css.action} disabled={!!record.running && !running} onClick={() => void save(() => toggleTimer(record, mode))}>
            {name}{t(running ? 'を停止' : record[mode] === null ? 'を計る' : 'を計り直す')}
          </button>
        </div>;
      })}
      {record.manual !== null && record.assisted !== null && <label>
        <input type="checkbox" checked={record.comparable} onChange={() => void save(() => ({ ...record, comparable: !record.comparable, used: null }))}/>
        {t('同じ条件で比較できる')}
      </label>}
      <output>{t('本人の作業時間')} · {timeResult}</output>
      {diff !== null && diff > 0 && <div className={css.controls}>
        <label>{t('うち実際に自由に使えた分数（自己申告）')}
          <input type="number" min="0" max={diff / 60000} step="any" value={minutes} onChange={e => setMinutes(e.target.value)}/>
        </label>
        <button type="button" className={css.action} disabled={!minutes.trim() || !(Number(minutes) >= 0 && Number(minutes) <= diff / 60000)}
          onClick={() => void save(() => ({ ...record, used: Math.round(Number(minutes) * 60000) }))}>{t('分数を記録')}</button>
        <output>{record.used === null ? t('未申告') : duration(record.used)}</output>
      </div>}
      <p className={css.scope}>{t('同じ成果物の前後を選択してください。各16 MiBまで。ファイル本体や名前は保存も送信もしません。')}</p>
      {(['before','after'] as const).map(side => {
        const sample = record[side];
        return <label key={side}>{t(side === 'before' ? '変更前' : '変更後')} · {sample ? sample.bytes.toLocaleString(locale) + ' B · ' + new Date(sample.at).toLocaleString(locale) : t('未計測')}
          <input type="file" onChange={e => {
            const file = e.target.files?.[0]; e.target.value = '';
            if (file) void save(async () => ({ ...record, [side]: await sampleFile(file) }));
          }}/>
        </label>;
      })}
      <output>{fileResult}</output>
      {raw !== null && <div className={css.controls}>
        <button className={css.action} type="button" onClick={() => reset ? void save(() => null) : setReset(true)}>{t(reset ? 'この版の計測を消去する' : '計測をリセット')}</button>
        {reset && <button type="button" className={css.action} onClick={() => setReset(false)}>{t('やめる')}</button>}
      </div>}
    </fieldset>
    <p className={css.scope}>{t('仕事名と比較結果を、この端末で新しい相談の下書きにします。自動送信はしません。')}</p>
    {href ? <a href={href} target="_blank" rel="noopener noreferrer">{t('別タブでEveの下書きを開く')}</a>
      : <button className={css.action} type="button" disabled={busy} onClick={() => void handoff()}>{t('次の相談を下書きにする')}</button>}
    {error && <p role="alert">{t(error)}</p>}
  </details>;
}
