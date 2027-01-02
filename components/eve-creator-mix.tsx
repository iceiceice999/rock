'use client';

import { useState } from 'react';
import type { PoolAllocationInput } from '../lib/eve-creator-economy';
import {
  businessMix, costs, perAccepted, renewalBps, streams, type Assignments,
} from '../lib/eve-creator-mix';
import { Check, yen } from './eve-creator-shared';
import css from './eve-creator.module.css';
import ui from './eve-story.module.css';

const names = {
  ec: 'EC', affiliate: '確定した紹介報酬', esim: 'eSIM',
  refunds: '返品・返金', production: '仕入・制作・外注費',
  lines: '回線原価・サポート', compute: '計算費',
};
const percent = (bps: number) => (bps / 100).toLocaleString('ja-JP', { maximumFractionDigits: 2 }) + '%';
const format = (n: number) => n > 0 && n < 0.005 ? '0.01未満' : n.toLocaleString('ja-JP', { maximumFractionDigits: 2 });
const valid = (s: string) => /^\d{1,9}$/.test(s);

function Count({ label, value, set, hint = '未集計' }: {
  label: string; value: string; set: (s: string) => void; hint?: string;
}) {
  return <label>{label}
    <input type="text" inputMode="numeric" maxLength={12} placeholder={hint}
      value={value} aria-invalid={value !== '' && !valid(value)}
      onChange={e => set(e.target.value.normalize('NFKC').trim())}/>
  </label>;
}

type Cost = typeof costs[number];
type Stream = typeof streams[number];
type Draft = Partial<Record<Cost, Partial<Record<Stream, string>>>>;

export function BusinessMix({ month, pool, ready }: {month: string; pool: PoolAllocationInput; ready: boolean}) {
  const [months, save] = useState<Record<string, Draft>>({});
  const draft = months[month] ?? {};
  const edit = (next: Draft) => save({ ...months, [month]: next });
  const assigned: Assignments = {};
  const errors: Partial<Record<Cost,string>> = {};
  const visible = costs.filter(k => pool[k] > 0 || streams.some(s => draft[k]?.[s]));
  for (const k of visible) {
    let sum = 0;
    const part: Partial<Record<Stream,number>> = {};
    for (const s of streams) {
      const v = draft[k]?.[s];
      if (!v) continue;
      if (!valid(v)) errors[k] = '0〜999,999,999円の整数を入力してください。';
      else { part[s] = Number(v); sum += Number(v); }
    }
    assigned[k] = part;
    if (sum > pool[k]) errors[k] = '元の金額を' + yen(sum - pool[k]) + '超えています。';
  }
  if (!ready) return null;
  const invalid = costs.filter(k => errors[k]);
  const mix = businessMix(pool, invalid.length ? {} : assigned);
  const anyCost = costs.some(k => pool[k] > 0);
  return <section className={css.section} aria-label="事業別の収支">
    <h3>収入の構成</h3>
    {mix.rows[0].shareBps === null && <p>比較できる収入がありません。</p>}
    {mix.rows.map(row => <div key={row.key} className={css.flow}>
      <div className={css.line}><strong>{names[row.key]}</strong>
        <span>{yen(row.amount)}　{row.shareBps === null ? '—' : percent(row.shareBps)}</span></div>
      {row.shareBps !== null && <progress aria-label={names[row.key]+'の収入構成比'} max={10000} value={row.shareBps}/>}
      {!invalid.length && anyCost && (row.assigned || !mix.unassigned ?
        <div className={css.caption}>割当額 {yen(row.assigned)}　残額 <span className={row.remaining < 0 ? ui.caution : ''}>{yen(row.remaining)}</span>
          {row.marginBps === null ? '（率は算出不可）' : '（収入の'+percent(row.marginBps)+'）'}</div>
        : <span className={css.caption}>費用の割り当てなし</span>)}
    </div>)}
    {invalid.length > 0 ? <p role="alert">{invalid.map(k => names[k]+'は'+errors[k]).join(' ')} 内訳を直すまで事業別の残額は表示しません。</p>
      : anyCost && <p>{mix.unassigned ? '未割当 '+yen(mix.unassigned)+'。残額は暫定です。' : '入力した費用に未割当はありません。'} 共通費と確保分を引く前の金額です。</p>}
    {!!visible.length && <details>
      <summary>費用を事業別に分ける（任意）</summary>
      <div className={css.flow}>
        <p>どの事業の費用か分かる分だけ入力します。空欄の分は会社全体で一度だけ引きます。還元額は変わりません。</p>
        {visible.map(k => <section key={k} className={css.section} aria-label={names[k]+'の内訳'}>
          <strong>{names[k]}　{yen(pool[k])}</strong>
          {streams.map(s => <Count key={s} label={names[k]+'・'+names[s]+'（円）'} hint="未割当"
            value={draft[k]?.[s] ?? ''} set={v => edit({...draft,[k]:{...draft[k],[s]:v}})}/>)}
          {errors[k] ? <span className={ui.caution}>{errors[k]}</span> :
            !invalid.length && <span>未割当　{yen(mix.byCost[k])}</span>}
          <button type="button" onClick={()=>edit({...draft,[k]:{}})}>この費目の内訳を消す</button>
        </section>)}
      </div>
    </details>}
  </section>;
}

const blank = { due: '', paid: '', renewed: '', closed: false };
export function Renewals({ month, revenue }: {month: string; revenue: number}) {
  const [data, save] = useState<Record<string, typeof blank>>({});
  const current = data[month] ?? blank;
  const { due, paid, renewed, closed } = current;
  const update = (patch: Partial<typeof blank>) =>
    save({ ...data, [month]: { ...current, closed: false, ...patch } });
  const missing = !due || !paid;
  const invalid = (due && !valid(due)) || (paid && !valid(paid));
  const excess = Number(paid) > Number(due);
  const bps = missing || invalid || excess ? null : renewalBps(Number(due), Number(paid));
  return <details>
    <summary>eSIMの有料更新を確かめる</summary>
    <div className={css.flow}>
      <p>月初に今月の更新対象を固定します。途中で解約した回線も対象に残し、新規契約は含めません。</p>
      <Count label="今月の更新対象（回線）" value={due} set={v=>update({due:v})}/>
      <Count label="対象のうち支払済み・取消なし（回線）" value={paid} set={v=>update({paid:v})}/>
      <output>{invalid ? '半角9桁までの整数を入力してください。' : missing ? '未集計' :
        excess ? '支払済みが更新対象を超えています。' : bps === null ? '更新対象なし' :
        (closed ? '締め後' : '暫定')+'の有料更新率　'+percent(bps)+'（'+Number(due)+'回線中'+Number(paid)+'回線）'}</output>
      <Count label="eSIM利用料のうち対象回線の更新入金（円）" value={renewed} set={v=>update({renewed:v})}/>
      {renewed && <output>{!valid(renewed) || !Number.isSafeInteger(revenue) || Number(renewed)>revenue ?
        '更新入金は今月のeSIM利用料の範囲で入力してください。' :
        missing || invalid || excess ? '対象と更新数を確認してください。' :
        Number(paid) === 0 && Number(renewed) > 0 ? '更新0件のため入金額を確認してください。' :
        '更新分 '+yen(Number(renewed))+' ／ その他 '+yen(revenue-Number(renewed))+'（再加算なし）'}</output>}
      {bps !== null && <Check value={closed} set={v=>update({closed:v})}>対象期間を締め、支払済みの回線数を確認した</Check>}
      <p className={css.caption}>支払待ちや失効は解約と区別してください。単月の更新率から翌月の入金や将来の利益は見積もりません。</p>
    </div>
  </details>;
}

function Observations({ name }: {name: string}) {
  const [attempts, setAttempts] = useState('');
  const [accepted, setAccepted] = useState('');
  const [cost, setCost] = useState('');
  const [minutes, setMinutes] = useState('');
  const values = [accepted, cost, minutes];
  const invalid = values.some(v => v !== '' && !valid(v));
  const missing = values.includes('');
  const unit = invalid || missing ? null : perAccepted(Number(accepted),Number(cost),Number(minutes));
  return <section className={css.result} aria-label={name+'の実測'}>
    <h3>{name}</h3>
    <Count label={name+'の検収済み件数'} value={accepted} set={setAccepted}/>
    <Count label={name+'の全試行件数（任意）'} value={attempts} set={setAttempts}/>
    {attempts && <output>{!valid(attempts) || !valid(accepted) || Number(accepted)>Number(attempts) ?
      '検収済み件数と全試行件数を確認してください。' : Number(attempts) === 0 ? '試行なし' :
      '検収率　'+percent(renewalBps(Number(attempts),Number(accepted)) ?? 0)}</output>}
    <Count label={name+'の実費合計（円）'} value={cost} set={setCost}/>
    <Count label={name+'の本人操作合計（分）'} value={minutes} set={setMinutes}/>
    <output>{invalid ? '各欄に9桁までの整数を入力してください。' : missing ? '未集計' :
      unit ? '検収1件あたり　'+format(unit.yen)+'円 ／ '+format(unit.minutes)+'分' :
      '検収0件のため単価なし。実費 '+yen(Number(cost))+' ／ 本人操作 '+Number(minutes)+'分'}</output>
  </section>;
}

export function ExecutionComparison() {
  const [same, setSame] = useState(false);
  const [permission, setPermission] = useState(false);
  return <details>
    <summary>端末とクラウドの費用・手間を比べる</summary>
    <div className={css.flow}>
      <p>同じ作業と検収条件で比べます。失敗・再試行・端末提供の対価も実費に含め、本人が操作した時間は待ち時間と分けてください。</p>
      <Check value={same} set={setSame}>作業内容・期限・品質の基準が同じ</Check>
      <Check value={permission} set={setPermission}>端末の許諾と停止・撤回、クラウドの課金上限と再試行条件を確認した</Check>
      {(!same || !permission) && <p className={css.notice}>比較条件を確認するまで方式の選択は保留です。費用が不明な欄は空けてください。</p>}
      <div className={css.grid}><Observations name="端末"/><Observations name="クラウド"/></div>
      <p>端末の提供は任意です。利用範囲、停止方法、料金上限を確認してください。ここでの入力は計算費に加算されず、実行先も切り替わりません。</p>
    </div>
  </details>;
}
