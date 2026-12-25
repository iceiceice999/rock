'use client';
/**
 * Eve の精度（作業票 295）。運営だけの画面（/noah/review/stats/internal）の中の、8 週 × 4 つの数の表と「Eve の穴を記録する」。
 * 設定 EVE_BUILD_RECORD が閉じている時は、ページがこの部品を置かない（HTML に 1 字も足さない）。
 * 数の決め方: lib/eve-build-record.ts の eveBuildWeekly。分母が 0 の割合は「まだ無い」。
 */
import { useState } from 'react';
import { NoahText, useNoahLocale } from '@/components/noah-locale';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { EVE_BUILD_GAP_NOTE_MAX, EVE_BUILD_GAP_REASONS, type EveBuildGapReason, type EveBuildRate, type EveBuildWeek } from '@/lib/eve-build-record';
import type { EveBuildRecordView } from '@/lib/eve-build-record-api';
import styles from './noah-stats.module.css';
import own from './eve-build-record-panel.module.css';

const API = '/api/eve/build-record';
export const EVE_BUILD_GAP_LABELS: Record<EveBuildGapReason, string> = {
  no_hand: '外に手を出せない',
  no_tool: '道具が無い',
  example_fail: '例題に通らない',
  too_long: '設計が上限を超える',
  other: 'そのほか',
};
const REASON_LABELS: Record<string, string> = {
  ...EVE_BUILD_GAP_LABELS,
  busy: 'ビルド中だった', no_model: '例題に通るモデルが無い', quota: '利用枠が埋まっていた', bad_result: 'ビルドの結果が合わない', unavailable: 'ビルドを受け取れない', save: '保存できない',
};

function day(at: number) {
  return new Date(at).toISOString().slice(0, 10);
}

export default function EveBuildRecordPanel({ ownerScope, initial }: { ownerScope: string; initial: EveBuildRecordView }) {
  const { t } = useNoahLocale();
  const [view, setView] = useState(initial);
  const [reason, setReason] = useState<EveBuildGapReason>('no_hand');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const none = t('まだ無い');
  const percent = (value: EveBuildRate) => value.rate === null ? none : `${Math.round(value.rate * 100)}%（${value.count}/${value.of}）`;
  const minutes = (week: EveBuildWeek) => week.firstResult.medianMinutes === null ? none : t('{minutes} 分', { minutes: week.firstResult.medianMinutes });

  async function record() {
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch(API, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope }, body: JSON.stringify({ reason, note }) });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) { setStatus(body.error ?? t('記録できませんでした。少し待ってから再試行してください。')); return; }
      setNote('');
      setStatus(t('記録しました。'));
      const next = await fetch(API, { cache: 'no-store' });
      if (next.ok) setView(await next.json() as EveBuildRecordView);
    } catch {
      setStatus(t('記録できませんでした。少し待ってから再試行してください。'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.section} aria-labelledby="eve-build-record">
      <h2 id="eve-build-record"><NoahText text={'Eve の精度（最近 8 週）'} /></h2>
      <p><NoahText text={'会社が Noah に載せる Agent は、まず Eve で作ります。数は、設計の文や名前を残さずに数えます。'} /></p>
      {view.state === 'preparing' ? <p className={styles.note}><NoahText text={'記録の表を準備しています。'} /></p> : (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <caption><NoahText text={'週ごとの、一発で通った割合・最初の成果までの時間・7 日後も使われている割合・作れなかった数'} /></caption>
            <thead><tr>
              <th scope="col"><NoahText text={'週（月曜から）'} /></th>
              <th scope="col"><NoahText text={'一発で通った'} /></th>
              <th scope="col"><NoahText text={'最初の成果まで'} /></th>
              <th scope="col"><NoahText text={'7 日後も使われている'} /></th>
              <th scope="col"><NoahText text={'作れなかった'} /></th>
            </tr></thead>
            <tbody>{view.weeks.map(week => (
              <tr key={week.weekStart}>
                <th scope="row">{day(week.weekStart)}</th>
                <td>{percent(week.oneShot)}</td>
                <td>{minutes(week)}</td>
                <td>{percent(week.retained)}</td>
                <td>{week.failed.count}{week.failed.topReasons.length ? `（${week.failed.topReasons.map(item => `${t(REASON_LABELS[item.reason] ?? item.reason)} ${item.count}`).join('・')}）` : ''}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <h3><NoahText text={'Eve の穴を記録する'} /></h3>
      <p className={styles.note}><NoahText text={'Eve で作れなかった時は、足りなかった物を 1 行で残してから、手で作ります。メール・電話番号・URL は書けません。'} /></p>
      <form className={own.form} onSubmit={event => { event.preventDefault(); void record(); }}>
        <label>
          <NoahText text={'理由'} />
          <select value={reason} onChange={event => setReason(event.currentTarget.value as EveBuildGapReason)}>
            {EVE_BUILD_GAP_REASONS.map(item => <option key={item} value={item}>{t(EVE_BUILD_GAP_LABELS[item])}</option>)}
          </select>
        </label>
        <label className={own.wide}>
          <NoahText text={'足りなかった物（1 行）'} />
          <input value={note} maxLength={EVE_BUILD_GAP_NOTE_MAX} required onChange={event => setNote(event.currentTarget.value)} />
        </label>
        <button type="submit" disabled={busy || !note.trim()}><NoahText text={'記録する'} /></button>
      </form>
      {status ? <output className={own.status}>{status}</output> : null}
    </section>
  );
}
