'use client';

import { useEffect, useState } from 'react';
import {
  dayContract, dayResult, decideDaySlot, localDay, packDayGoal, reviseDayGoal, showWindow,
  startDayGoal, unpackDayGoal, updateAvailability, type DayGoal, type DayKind, type Window,
} from '@/lib/eve-day-goal';
import styles from './noah-engineering-eve.module.css';

type Aim = Pick<DayGoal, 'date' | 'minutes' | 'kind'>;
type Props = { owner: string; chatId: string; request: Aim | null; dismiss: () => void };
const lines = (ranges: Window[]) => ranges.map(showWindow).join('、');
const fields = (g: DayGoal) => ({ mine: lines(g.mine), peer: lines(g.peer), busy: lines(g.busy) });
const differs = (g: DayGoal, r: Aim) => g.kind !== r.kind || g.date !== r.date || g.minutes !== r.minutes;

/** Mount with an owner/chat key. A resumed plan is never proof of consent. */
export default function EveDayGoal({ owner, chatId, request, dismiss }: Props) {
  const key = 'eve-day/1/' + JSON.stringify([owner, chatId]);
  const [now, setNow] = useState(() => new Date());
  const [initial] = useState(() => {
    if (typeof window === 'undefined' || !owner || !chatId) return null;
    try {
      const raw = sessionStorage.getItem(key);
      return raw ? unpackDayGoal(raw, now) : null;
    } catch { return null; }
  });
  const [goal, setGoal] = useState<DayGoal | null>(initial);
  const [pending, setPending] = useState<Aim | null>(null);
  const [remember, setRemember] = useState(!!initial);
  const [note, setNote] = useState(initial ? 'このタブの条件を読み直しました。候補をもう一度確認してください。' : '');
  const [error, setError] = useState('');
  const [input, setInput] = useState(() => initial ? fields(initial) : { mine: '', peer: '', busy: '' });
  const [seen, setSeen] = useState<Aim | null>(null);
  if (request && request !== seen) {
    setSeen(request);
    if (!goal) {
      const first = startDayGoal(request);
      setGoal(first);
      setInput(fields(first));
    } else setPending(differs(goal, request) ? request : null);
  }
  useEffect(() => { if (request) dismiss(); }, [request, dismiss]);

  const open = !!goal;
  useEffect(() => {
    if (!open) {
      try {
        const raw = sessionStorage.getItem(key);
        if (raw && !unpackDayGoal(raw, new Date())) sessionStorage.removeItem(key);
      } catch { /* Normal use does not require storage. */ }
      return;
    }
    const tick = () => {
      const clock = new Date();
      setNow(clock);
      if (!remember) return;
      try {
        const raw = sessionStorage.getItem(key);
        if (raw && unpackDayGoal(raw, clock)) return;
        sessionStorage.removeItem(key);
        setRemember(false);
        setNote('保存期限が切れました。必要なら条件を保存し直してください。');
      } catch { setRemember(false); setError('このタブの保存状態を確認できません。'); }
    };
    const timer = window.setInterval?.(tick, 30000);
    window.addEventListener?.('focus', tick);
    return () => { window.clearInterval?.(timer); window.removeEventListener?.('focus', tick); };
  }, [open, remember, key]);

  if (!goal) return null;
  const active = goal;
  const result = dayResult(active, now);
  const contract = dayContract(active);
  const original = fields(active);
  const dirty = input.mine !== original.mine || input.peer !== original.peer || input.busy !== original.busy;
  function persist(next: DayGoal | null) {
    try {
      const value = next && packDayGoal(next, new Date());
      if (value) sessionStorage.setItem(key, value);
      else sessionStorage.removeItem(key);
      if (sessionStorage.getItem(key) !== value) throw Error();
      setRemember(!!next);
      return true;
    } catch {
      setError('このタブの保存状態を確認できません。共有端末ではタブを閉じてください。');
      return false;
    }
  }
  function apply(next: DayGoal, message = '') {
    setNow(new Date());
    setError('');
    setNote(message);
    setGoal(next);
    setPending(null);
    setInput(fields(next));
    if (remember) persist(next);
  }
  function safely(change: () => void) {
    try { change(); }
    catch (cause) {
      setNow(new Date());
      setError(cause instanceof Error ? cause.message : '条件を確認してください。');
    }
  }
  function decide(slot: Window, action: 'pick' | 'exclude') {
    safely(() => apply(decideDaySlot(active, slot, action, new Date()), action === 'exclude' ? showWindow(slot) + ' を候補から外しました。' : ''));
  }
  return <section className={styles.plan} data-eve-day-goal aria-label="時間の候補">
    <h3>{contract.goal}</h3>
    <p className={styles.note}>端末の現地時間で計算します。カレンダーの読み取り、連絡、予約は行いません。</p>
    {pending && <div className={styles.actions}>
      <p>「{dayContract(startDayGoal(pending)).goal}」に変更しますか？ 日付が変わると空き時間は引き継ぎません。</p>
      <button type="button" disabled={dirty} onClick={() => apply(reviseDayGoal(active, pending))}>目的を変更</button>
      <button type="button" onClick={() => setPending(null)}>今のまま続ける</button>
    </div>}
    <div aria-live="polite">
      {note && <p className={styles.note}>{note}</p>}
      {dirty ? <p>入力中の時間を反映すると、候補を計算し直します。</p>
        : result.state === 'missing' ? <p>{result.source === 'mine' ? 'あなたが空いている時間を教えてください。' : 'あとは相手の空き時間が分かれば候補を出せます。'}</p>
        : result.state === 'conflict' ? <p>この条件に合う時間はありません。空き時間を追加するか、長さを変更できます。</p>
        : result.state === 'expired' ? <p>この日は残り時間が足りません。別の日を選んでください。</p>
        : 'slot' in result && <>
          <h3>{result.state === 'picked' ? '選んだ候補' : '最も早い候補'}　{showWindow(result.slot)}</h3>
          <p>自分 {showWindow(result.mine)}{result.peer && ' ／ 相手 ' + showWindow(result.peer)} の範囲内です。</p>
          <div className={styles.actions}>
            {result.state === 'candidate' && <button type="button" className={styles.primary} disabled={!!pending} onClick={() => decide(result.slot, 'pick')}>この候補を選ぶ</button>}
            <button type="button" disabled={!!pending} onClick={() => decide(result.slot, 'exclude')}>この時間が埋まった</button>
          </div>
          {result.state === 'picked' && <p>候補を選びました。予定は登録していません。</p>}
        </>}
    </div>
    <form onSubmit={event => {
      event.preventDefault();
      safely(() => {
        let next = updateAvailability(active, 'mine', input.mine);
        if (active.kind === 'meeting') next = updateAvailability(next, 'peer', input.peer);
        apply(updateAvailability(next, 'busy', input.busy));
      });
    }}>
      {(['mine','peer','busy'] as const).map(source => source === 'peer' && active.kind === 'focus' ? null :
        <label key={source}>{source === 'mine' ? '自分の空き時間' : source === 'peer' ? '相手の空き時間' : '除外する時間（任意）'}
          <input type="text" maxLength={500} autoComplete="off" spellCheck={false} placeholder={source === 'mine' ? '10:00-12:00、14:00-16:00' : source === 'peer' ? '11:00-12:00' : '11:30-12:00'}
            value={input[source]} onChange={e => { setError(''); setNote(''); const value = e.target.value; setInput(previous => ({ ...previous, [source]: value })); }} />
        </label>)}
      <div className={styles.actions}>
        <button type="submit" disabled={!dirty}>空き時間を反映</button>
        {dirty && <button type="button" onClick={() => { setInput(original); setError(''); }}>編集を戻す</button>}
      </div>
    </form>
    <details className={styles.fold}>
      <summary>目的や長さを変更 · 第{active.version}版</summary>
      <form key={active.version} onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        safely(() => apply(reviseDayGoal(active, { date: data.get('date') as string, kind: data.get('kind') as DayKind, minutes: Number(data.get('minutes')) })));
      }}>
        <label>目的<select name="kind" defaultValue={active.kind}><option value="meeting">二人で話す</option><option value="focus">一人で集中する</option></select></label>
        <label>日付<input type="date" required name="date" min={localDay(now)} defaultValue={active.date} /></label>
        <label>長さ（分）<input type="number" required name="minutes" min="1" max="1440" defaultValue={active.minutes} /></label>
        <p className={styles.note}>日付を変えると、空き時間は引き継ぎません。</p>
        <div className={styles.actions}><button type="submit" disabled={dirty || !!pending}>変更を反映</button></div>
      </form>
      {active.history.map(h => <p className={styles.note} key={h.version}>第{h.version}版　{h.date}・{h.kind === 'meeting' ? '二人' : '一人'}・{h.minutes}分　自分 {lines(h.mine) || '未入力'}{h.kind === 'meeting' && ' ／ 相手 ' + (lines(h.peer) || '未入力')}{h.busy.length > 0 && ' ／ 除外 ' + lines(h.busy)}</p>)}
    </details>
    {error && <p role="alert">{error}</p>}
    <div className={styles.actions}>
      <button type="button" disabled={dirty && !remember} onClick={() => {
        setError('');
        if (persist(remember ? null : active)) setNote(remember ? '保存した条件を消しました。' : 'このタブで今日中に再開できます。選択は再確認します。');
      }}>{remember ? 'タブの保存を解除' : 'このタブに条件を保存'}</button>
      <button type="button" onClick={() => {
        if (remember && !persist(null)) return;
        setGoal(null); setPending(null); setError(''); setNote(''); dismiss();
      }}>条件を消して閉じる</button>
    </div>
  </section>;
}
