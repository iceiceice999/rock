'use client';
import { useState } from 'react';
import { useNoahLocale } from './noah-locale';
import {
  HOME_POWER_KINDS, HOME_POWER_MAX_APPLIANCES, HOME_POWER_STORAGE, homePowerClock, homePowerMinute, homePowerProtected, isDevicePowerRecord, measuredHomePeak, planHomePower,
  type DevicePowerRecord, type HomePowerInput, type HomePowerKind, type HomePowerProblem, type HomePowerResult,
} from '@/lib/noah-home-power';
import styles from './noah-home-power.module.css';

/** 入力の途中の形。数字も、打った文字のまま持つ（空と 0 を取り違えない）。 */
type Row = { id: string; name: string; kind: HomePowerKind; watts: string; minutes: string; start: string; from: string; to: string; movable: boolean };
type Draft = { rows: Row[]; limit: string; prices: string[]; day: string; records: DevicePowerRecord[] };
type Meter = { watts: string; start: string; end: string };

const KIND_LABELS: Record<HomePowerKind, string> = { general: 'ふつうの家電', medical: '医療の機器', fridge: '冷蔵庫・冷凍庫', climate: '暖房・冷房' };
const PROBLEMS: Record<HomePowerProblem['code'], string> = {
  empty: '家電を 1 台以上入れてください。', too_many: '1 回に入れられる家電は 50 台までです。', bad_id: '家電の一覧を読めません。入れた内容を消して、入れ直してください。',
  bad_name: '家電の名前を入れてください。', bad_kind: '家電の種類を選んでください。', watts_unknown: '機器の表示か取扱説明書を見て、W を入れてください。',
  bad_watts: 'W は、1 以上の整数で入れてください。', bad_minutes: '1 回の時間は、1 分から 1440 分（24 時間）までの整数で入れてください。',
  bad_start: '今、使い始める時刻を入れてください。', bad_window: '使ってよい時間帯を入れてください。', bad_limit: '契約の上限は、1 以上の整数の W で入れてください。',
  bad_price: '料金は、0 時台から 23 時台までの 24 個を全部入れるか、全部空にしてください。',
  window_too_short: '守れる案がありません。使ってよい時間帯が、1 回の時間より短いです。',
  fixed_outside_window: '守れる案がありません。動かさない家電の今の時刻が、使ってよい時間帯の外にあります。',
  window_raises_peak: '守れる案がありません。使ってよい時間帯に動かすと、一番高い所が今より上がります。',
};
const UNCHANGED = {
  fixed: '下げられる案がありません。動かさない家電だけで、今の一番高い所になります。',
  single: '下げられる案がありません。家電 1 台だけで、今の一番高い所になります。',
  not_found: 'この計算では、下げられる案が見つかりませんでした。',
} as const;

const newRow = (rows: readonly Row[]): Row => ({ id: `a${rows.reduce((high, row) => Math.max(high, Number(row.id.slice(1)) || 0), 0) + 1}`, name: '', kind: 'general', watts: '', minutes: '', start: '', from: '00:00', to: '00:00', movable: true });
const today = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };
const emptyDraft = (): Draft => ({ rows: [newRow([])], limit: '', prices: Array.from({ length: 24 }, () => ''), day: today(), records: [] });

/** 保存した物の形を確かめてから使う。1 つでも違えば、最初から。 */
function loadDraft(): Draft {
  try {
    const saved = JSON.parse(window.localStorage.getItem(HOME_POWER_STORAGE) ?? 'null') as Draft | null;
    const text = (value: unknown, max: number) => typeof value === 'string' && value.length <= max;
    if (!saved || !Array.isArray(saved.rows) || !saved.rows.length || saved.rows.length > HOME_POWER_MAX_APPLIANCES || new Set(saved.rows.map(row => row?.id)).size !== saved.rows.length
      || !saved.rows.every(row => row && /^a\d{1,6}$/u.test(row.id) && text(row.name, 80) && HOME_POWER_KINDS.includes(row.kind) && [row.watts, row.minutes, row.start, row.from, row.to].every(value => text(value, 12)) && typeof row.movable === 'boolean')
      || !text(saved.limit, 12) || !Array.isArray(saved.prices) || saved.prices.length !== 24 || !saved.prices.every(value => text(value, 12))
      || !/^\d{4}-\d{2}-\d{2}$/u.test(saved.day) || !Array.isArray(saved.records)) return emptyDraft();
    return { rows: saved.rows, limit: saved.limit, prices: saved.prices, day: saved.day, records: saved.records.filter(isDevicePowerRecord) };
  } catch { return emptyDraft(); }
}
/** 記録は 1 つだけ。何回押しても、同じ 1 つを書き直す。 */
function saveDraft(draft: Draft) {
  try { window.localStorage.setItem(HOME_POWER_STORAGE, JSON.stringify(draft)); } catch { /* 保存できない端末でも、開いている間は使える。 */ }
}

const numeric = (value: string) => (value.trim() ? Number(value) : NaN);
function toInput({ rows, limit, prices }: Draft): HomePowerInput {
  return {
    appliances: rows.map(row => ({
      id: row.id, name: row.name, kind: row.kind, watts: row.watts.trim() ? Number(row.watts) : null, minutes: numeric(row.minutes),
      start: homePowerMinute(row.start) ?? NaN, window: { from: homePowerMinute(row.from) ?? NaN, to: homePowerMinute(row.to) ?? NaN }, movable: row.movable,
    })),
    limitWatts: limit.trim() ? Number(limit) : null,
    yenPerKwh: prices.some(value => value.trim()) ? prices.map(numeric) : null,
  };
}

/**
 * 家の電気の使い方の計算。Agent 詳細の「使う」の中に出す（新しいページを足さない）。計算は端末の中だけ。家電は動かさない。
 * 見込み（計算）と実測（本人が測った物）を、別の列に出す。
 */
export default function NoahHomePower() {
  const { t, locale } = useNoahLocale();
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [result, setResult] = useState<HomePowerResult | null>(null);
  const [meters, setMeters] = useState<Record<string, Meter>>({});
  const [meterError, setMeterError] = useState<string | null>(null);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const watts = (value: number) => `${number.format(value)} W`;
  const nameOf = (id?: string) => draft.rows.find(row => row.id === id)?.name.trim() || t('名前の無い家電');

  /** 入力を変えたら、前の結果を消す（今の入力と違う答えを残さない）。 */
  function change(next: Partial<Draft>) { setDraft(current => ({ ...current, ...next })); setResult(null); }
  /** 家電を直したら、その家電の実測も消す（別の使い方の実績として残さない）。 */
  function changeRow(id: string, next: Partial<Row>) {
    change({ rows: draft.rows.map(row => (row.id === id ? { ...row, ...next } : row)), records: 'name' in next ? draft.records : draft.records.filter(record => record.deviceId !== id) });
  }
  function calculate() { saveDraft(draft); setResult(planHomePower(toInput(draft))); }
  function clear() {
    try { window.localStorage.removeItem(HOME_POWER_STORAGE); } catch { /* 画面の中だけでも消す。 */ }
    setDraft(emptyDraft()); setResult(null); setMeters({}); setMeterError(null);
  }
  function fillPrices() {
    let last = '';
    change({ prices: draft.prices.map(value => { if (value.trim()) last = value; return value.trim() ? value : last; }) });
  }
  function record(id: string) {
    const meter = meters[id], start = new Date(`${draft.day}T${meter?.start}:00`), end = new Date(`${draft.day}T${meter?.end}:00`);
    if (meter && end <= start) end.setDate(end.getDate() + 1);
    const next = { deviceId: id, watts: numeric(meter?.watts ?? ''), startedAt: Number.isNaN(start.getTime()) ? '' : start.toISOString(), endedAt: Number.isNaN(end.getTime()) ? '' : end.toISOString(), basis: 'measured' as const };
    if (!isDevicePowerRecord(next)) { setMeterError(id); return; }
    const saved = { ...draft, records: [...draft.records.filter(item => item.deviceId !== id), next] };
    setMeterError(null); setDraft(saved); saveDraft(saved);
  }

  const plan = result && 'plan' in result ? result.plan : null;
  const dayStart = new Date(`${draft.day}T00:00:00`).getTime();
  const measuredPeak = plan ? measuredHomePeak(draft.rows, draft.records, dayStart) : null;
  const clockOf = (iso: string) => new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

  return <div className={styles.panel} data-noah-home-power>
    <p>{t('計算はこの端末の中だけでします。家電の一覧と結果は、Noah に送りません。')}</p>
    <p>{t('家電は動かしません。案を読んで、あなたが使う時間を変えます。')}</p>
    <h3>{t('家電の一覧')}</h3>
    {draft.rows.map(row => {
      const kept = homePowerProtected(row);
      return <fieldset className={styles.card} key={row.id} data-home-power-appliance={row.id}>
        <legend>{row.name.trim() || t('家電')}</legend>
        <label>{t('名前')}<input type="text" maxLength={80} value={row.name} onChange={event => changeRow(row.id, { name: event.target.value })} /></label>
        <label>{t('種類')}<select value={row.kind} onChange={event => changeRow(row.id, { kind: event.target.value as HomePowerKind })}>
          {HOME_POWER_KINDS.map(kind => <option key={kind} value={kind}>{t(KIND_LABELS[kind])}</option>)}
        </select></label>
        <label>{t('電力（W。機器の表示を見る）')}<input type="number" inputMode="numeric" min="1" value={row.watts} onChange={event => changeRow(row.id, { watts: event.target.value })} /></label>
        <label>{t('1 回の時間（分）')}<input type="number" inputMode="numeric" min="1" max="1440" value={row.minutes} onChange={event => changeRow(row.id, { minutes: event.target.value })} /></label>
        <label>{t('今、使い始める時刻')}<input type="time" value={row.start} onChange={event => changeRow(row.id, { start: event.target.value })} /></label>
        {kept ? <p className={styles.note}>{t('止めてはいけない機器です。動かす案も、止める案も出しません。')}</p>
          : <label className={styles.check}><input type="checkbox" checked={row.movable} onChange={event => changeRow(row.id, { movable: event.target.checked })} />{t('使う時間を動かしてよい')}</label>}
        <label>{t('使ってよい時間帯の始まり')}<input type="time" value={row.from} onChange={event => changeRow(row.id, { from: event.target.value })} /></label>
        <label>{t('使ってよい時間帯の終わり（始まりと同じなら、丸 1 日）')}<input type="time" value={row.to} onChange={event => changeRow(row.id, { to: event.target.value })} /></label>
        <button type="button" onClick={() => change({ rows: draft.rows.filter(item => item.id !== row.id), records: draft.records.filter(item => item.deviceId !== row.id) })}>{t('この家電を外す')}</button>
      </fieldset>;
    })}
    <button type="button" disabled={draft.rows.length >= HOME_POWER_MAX_APPLIANCES} onClick={() => change({ rows: [...draft.rows, newRow(draft.rows)] })}>{t('家電を足す')}</button>
    <label>{t('契約の上限（W。分かる時だけ）')}<input type="number" inputMode="numeric" min="1" value={draft.limit} onChange={event => change({ limit: event.target.value })} /></label>
    <details>
      <summary>{t('時間ごとの料金（検針票を見て入れる時だけ）')}</summary>
      <div className={styles.prices}>{draft.prices.map((price, hour) => <label key={hour}>{t('{hour} 時台（円 / kWh）', { hour })}<input type="number" inputMode="decimal" min="0" step="0.01" value={price}
        onChange={event => change({ prices: draft.prices.map((value, n) => (n === hour ? event.target.value : value)) })} /></label>)}</div>
      <button type="button" onClick={fillPrices}>{t('空の時間に、前の時間と同じ料金を入れる')}</button>
    </details>
    <div className={styles.actions}>
      <button type="button" className={styles.primary} onClick={calculate}>{t('計算する')}</button>
      <button type="button" onClick={clear}>{t('入れた内容を消す')}</button>
    </div>

    {result && 'problems' in result && <div role="alert" className={styles.card} data-home-power-problems={result.status}>
      {result.problems.map((problem, n) => <p key={n}>{problem.applianceId && <strong>{nameOf(problem.applianceId)}: </strong>}{t(PROBLEMS[problem.code])}</p>)}
    </div>}

    {plan && <section className={styles.card} aria-label={t('結果')} data-home-power-result={result!.status}>
      <h3>{t('結果')}</h3>
      {plan.unchanged && <p>{t(UNCHANGED[plan.unchanged])}</p>}
      <div className={styles.scroll}><table>
        <thead><tr><td /><th scope="col">{t('見込み（今）')}</th><th scope="col">{t('見込み（案）')}</th><th scope="col">{t('実測')}</th></tr></thead>
        <tbody>
          <tr><th scope="row">{t('同時に使う電力の一番高い所')}</th><td>{watts(plan.currentPeakWatts)}</td><td>{watts(plan.planPeakWatts)}</td><td data-home-power-measured>{measuredPeak === null ? t('まだ測っていません') : watts(measuredPeak)}</td></tr>
          <tr><th scope="row">{t('1 日に使う合計')}</th><td>{number.format(plan.currentWh)} Wh</td><td>{number.format(plan.planWh)} Wh</td><td>—</td></tr>
        </tbody>
      </table></div>
      <p>{t('使う時間を動かすだけなので、1 日に使う合計は変わりません。')}</p>
      {plan.moves.length > 0 && <><h4>{t('動かす家電')}</h4><ul>{plan.moves.map(move => <li key={move.id} data-home-power-move={move.id}>
        <strong>{move.name}</strong> {homePowerClock(move.from)} → {homePowerClock(move.to)}<br />
        {t(move.reason === 'peak' ? '理由: 一番高い所を下げるため。' : '理由: 今の時刻が、使ってよい時間帯の外にあるため。')}
      </li>)}</ul></>}
      {plan.limit && <p>{t(plan.limit.planOver ? '案の一番高い所は、契約の上限 {limit} を超えます。' : plan.limit.currentOver ? '今は契約の上限 {limit} を超えます。案では超えない見込みです。' : '今も案も、契約の上限 {limit} を超えない見込みです。', { limit: watts(plan.limit.watts) })}</p>}
      {plan.yen && <p>{t('電気代の見込み（1 日）: 今 {current} 円・案 {plan} 円。入れた料金だけの計算で、基本料金などは入っていません。', { current: number.format(plan.yen.current), plan: number.format(plan.yen.plan) })}</p>}
      <details>
        <summary>{t('15 分ごとの表（見込み）')}</summary>
        <div className={`${styles.scroll} ${styles.slots}`}><table>
          <thead><tr><th scope="col">{t('時刻')}</th><th scope="col">{t('見込み（今）')}</th><th scope="col">{t('見込み（案）')}</th></tr></thead>
          <tbody>{plan.slots.map(slot => <tr key={slot.start}><th scope="row">{homePowerClock(slot.start)}</th><td>{watts(slot.currentWatts)}</td><td>{watts(slot.planWatts)}</td></tr>)}</tbody>
        </table></div>
      </details>
      <details>
        <summary>{t('電力計で測った実績を入れる')}</summary>
        <p>{t('同じ日に、全部の家電を測ると、実測の一番高い所が出ます。')}</p>
        <label>{t('測った日')}<input type="date" value={draft.day} onChange={event => { if (!/^\d{4}-\d{2}-\d{2}$/u.test(event.target.value)) return; const next = { ...draft, day: event.target.value }; setDraft(next); saveDraft(next); }} /></label>
        {draft.rows.map(row => {
          const meter = meters[row.id] ?? { watts: '', start: '', end: '' }, saved = draft.records.find(item => item.deviceId === row.id && item.basis === 'measured');
          const set = (next: Partial<Meter>) => setMeters(current => ({ ...current, [row.id]: { ...meter, ...next } }));
          return <fieldset className={styles.card} key={row.id} data-home-power-meter={row.id}>
            <legend>{nameOf(row.id)}</legend>
            <p>{t('見込み')}: {watts(Number(row.watts))}</p>
            <p>{t('実測')}: {saved ? `${watts(saved.watts)}（${new Intl.DateTimeFormat(locale, { dateStyle: 'short' }).format(new Date(saved.startedAt))} ${clockOf(saved.startedAt)}–${clockOf(saved.endedAt)}）` : t('まだ測っていません')}</p>
            <label>{t('測った電力（W）')}<input type="number" inputMode="numeric" min="0" value={meter.watts} onChange={event => set({ watts: event.target.value })} /></label>
            <label>{t('測り始めた時刻')}<input type="time" value={meter.start} onChange={event => set({ start: event.target.value })} /></label>
            <label>{t('測り終えた時刻')}<input type="time" value={meter.end} onChange={event => set({ end: event.target.value })} /></label>
            {meterError === row.id && <p role="alert">{t('測った電力（0 以上の整数）と、始めと終わりの時刻を入れてください。')}</p>}
            <button type="button" onClick={() => record(row.id)}>{t('実測を記録する')}</button>
          </fieldset>;
        })}
      </details>
    </section>}
  </div>;
}
