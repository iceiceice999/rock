'use client';

import { useEffect, useState } from 'react';
import {
  NOAH_NEED_EVENT_SOURCES, NOAH_NEED_SOURCE_INFO, noahNeedFromBrowserHistory, noahNeedFromCalendar,
  noahNeedFromHealth, noahNeedFromMoney, noahNeedFromOwnPosts, noahNeedFromPurchases,
  noahNeedFromReminders, noahNeedFromScreenTime, type NoahNeedEventSource,
} from '@/lib/noah-need-sources';
import { NOAH_REGION_LABEL } from '@/lib/noah-need-concepts';
import {
  noahNeedClear, noahNeedClock, noahNeedRememberMany, noahNeedSetConsent,
  noahNeedSetSensitiveRetention, noahNeedStoreLoad, noahNeedStoreUpdate, type NoahNeedRawEvent, type NoahNeedStoreState,
} from '@/lib/noah-need-store';
import styles from './noah-pins.module.css';

type Props = { onChange?: () => void };
type Reader = (text: string, now: number) => NoahNeedRawEvent[];
type Importer = { source: NoahNeedEventSource; label: string; reader: Reader };

const importers: Importer[] = [
  { source: 'history-search', label: '検索履歴・閲覧した頁', reader: noahNeedFromBrowserHistory },
  { source: 'calendar', label: '予定', reader: noahNeedFromCalendar },
  { source: 'purchase', label: '買った記録', reader: noahNeedFromPurchases },
  { source: 'reminder', label: 'リマインダーとメモ', reader: noahNeedFromReminders },
  { source: 'own-post', label: '自分の投稿', reader: noahNeedFromOwnPosts },
  { source: 'screen-time', label: '画面の時間', reader: noahNeedFromScreenTime },
  { source: 'health', label: '健康の様子', reader: noahNeedFromHealth },
  { source: 'money', label: '家計の様子', reader: noahNeedFromMoney },
];

const voices = [
  ['told', '本人が話したこと'], ['searched', '本人が検索したこと'], ['did', '本人がしたこと'],
  ['received', '受け取った題名'], ['measured', '端末でまとめた様子'],
] as const;

export default function NoahNeedSettings({ onChange }: Props) {
  const [state, setState] = useState<NoahNeedStoreState | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { void noahNeedStoreLoad().then(setState); }, []);

  async function save(operation: (current: NoahNeedStoreState) => NoahNeedStoreState) {
    setBusy(true); setError('');
    const result = await noahNeedStoreUpdate(operation);
    setState(result.state);
    if (!result.saved) setError('このブラウザーに設定を保存できませんでした。');
    setBusy(false); onChange?.();
  }

  async function toggle(source: NoahNeedEventSource, enabled: boolean) {
    if (!state) return;
    await save(current => noahNeedSetConsent(current, source, enabled));
  }

  async function importFile(importer: Importer, file: File | undefined) {
    if (!state || !file) return;
    setBusy(true); setError('');
    try {
      const now = noahNeedClock();
      const raw = importer.reader(await file.text(), now);
      const result = await noahNeedRememberMany(raw, now);
      if (!result.saved) throw new Error('保存できませんでした。');
      setState(result.state); onChange?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '読み込みに失敗しました。');
    } finally { setBusy(false); }
  }

  if (!state) return <p>負の入口を読み込んでいます…</p>;
  const active = new Set(Object.entries(state.consent).filter(([, value]) => value).map(([key]) => key));
  return <div className={styles.recommendations}>
    <p>ここでオンにした入口だけを、端末の中で計算します。初めはすべてオフです。マイクの裏録音、他の人の本文、細かい位置、広告会社の行動データは読みません。</p>
    {voices.map(([voice, heading]) => <fieldset key={voice}>
      <legend>{heading}</legend>
      {NOAH_NEED_EVENT_SOURCES.filter(source => NOAH_NEED_SOURCE_INFO[source].voice === voice && source !== 'mail').map(source => <label key={source}>
        <input type="checkbox" checked={active.has(source)} disabled={busy} onChange={event => void toggle(source, event.target.checked)} />
        <span>{NOAH_NEED_SOURCE_INFO[source].label}<small>{NOAH_NEED_SOURCE_INFO[source].what}</small></span>
      </label>)}
    </fieldset>)}
    <p>メールの件名は今は使いません。接続や本文の許可を求めることもありません。</p>
    <fieldset>
      <legend>ファイルから読み込む（同意した入口だけ）</legend>
      {importers.map(importer => <label key={importer.source}>
        <span>{importer.label}<input type="file" accept=".json,.csv,text/plain,application/json,text/csv" disabled={busy || !active.has(importer.source)} onChange={event => void importFile(importer, event.target.files?.[0])} /></span>
      </label>)}
    </fieldset>
    <label><input type="checkbox" checked={state.keepSensitive} disabled={busy} onChange={event => void save(current => noahNeedSetSensitiveRetention(current, event.target.checked))} />健康・家計など慎重な内容を端末に残す</label>
    <fieldset>
      <legend>地域（道具の候補を絞る）</legend>
      {Object.entries(NOAH_REGION_LABEL).slice(0, 12).map(([region, label]) => <label key={region}>
        <input type="checkbox" checked={state.homeRegions.includes(region)} disabled={busy} onChange={event => {
          const regions = event.target.checked ? [...new Set([...state.homeRegions, region])] : state.homeRegions.filter(item => item !== region);
          void save(current => ({ ...current, homeRegions: regions.length ? regions : ['jp'] }));
        }} />{label}
      </label>)}
    </fieldset>
    <button type="button" disabled={busy} onClick={() => void save(noahNeedClear)}>端末に保存した負・拒否・候補を消す</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
