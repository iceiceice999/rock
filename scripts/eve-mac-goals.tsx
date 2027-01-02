import * as React from 'react'
import { planSales, type SalesInputs } from './eve-sales-plan.mjs'

const example = { target: '3000000', price: '50000', months: '12', weeklyHours: '10', hoursPerJob: '4' }
const fields: [keyof SalesInputs, string, string][] = [
  ['target', '目標売上', '円'], ['price', '1件の単価', '円'], ['months', '期間', 'か月'],
  ['weeklyHours', '週の稼働', '時間'], ['hoursPerJob', '1件の制作', '時間'],
]
const format = (value: number) => value.toLocaleString('ja-JP', { maximumFractionDigits: 2 })



export function EveMacGoals({ onChoose, disabled }: { onChoose: (prompt: string) => void; disabled?: boolean }) {
  const [open, setOpen] = React.useState(false)
  const [values, setValues] = React.useState(example)
  const panel = React.useId()
  let plan: ReturnType<typeof planSales> | undefined
  let error = ''
  try {
    plan = planSales({ target: Number(values.target), price: Number(values.price), months: Number(values.months),
      weeklyHours: Number(values.weeklyHours), hoursPerJob: Number(values.hoursPerJob) })
  } catch (e) {
    error = e instanceof Error ? e.message : '数値を確認してください。'
  }
  const summary = plan ? format(plan.price) + '円 × ' + format(plan.jobs) + '件 ＝ ' + format(plan.sales) + '円' : ''
  const time = plan ? '制作に' + format(plan.totalHours) + '時間。' + (plan.spareHours < 0
    ? '制作だけで' + format(-plan.spareHours) + '時間不足します。'
    : '営業・修正などに使える時間は残り' + format(plan.spareHours) + '時間です。') : ''
  function chooseSales() {
    if (!plan) return
    onChoose(plan.target + '円を稼げるようにエージェントを設計して。売上目標の対象期間は合計' + plan.months + 'か月間。週' + values.weeklyHours +
      '時間、1件' + values.hoursPerJob + '時間での試算は' + summary + '。' + time +
      'まず得意なことと予算を確認し、需要調査、提案文、納品前の点検、入金照合の役割を分けて。初週の検証手順と撤退条件を出して。試算と実際の入金を分け、外部送信・契約・支払いはしない。')
  }
  return <section className="eve-goals" aria-label="設計の出発点">

    <div className="eg-choice">
      <button type="button" className="eg-pick" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>売上目標から考える</button>
      <button type="button" className="eg-pick" disabled={disabled} onClick={() => onChoose('通院前のメモから、受診時に自分が聞きたいことを順番に整理するエージェントを設計して。診断や処方はせず、情報が足りないときは聞き返して。外部には送らない。')}>受診前の質問を整理する</button>
    </div>
    <div id={panel} hidden={!open}>{open && <div className="eg-pane">
      <div className="eg-line"><h3>何件の仕事が必要？</h3><small>数値を変えるとその場で再計算します</small></div>
      <div className="eg-fields">{fields.map(([key, label, unit]) => <label key={key}>{label}（{unit}）
        <input type="number" value={values[key]} min={key === 'weeklyHours' || key === 'hoursPerJob' ? 0.01 : 1} step={key === 'weeklyHours' || key === 'hoursPerJob' ? 'any' : 1}
          onChange={event => setValues({ ...values, [key]: event.currentTarget.value })} />
      </label>)}</div>
      <div aria-live="polite">{plan ? <>
        <div className="eg-total">{summary}</div>
        <progress className={'eg-track' + (plan.spareHours < 0 ? ' eg-over' : '')} aria-label="稼働時間に占める制作時間" value={Math.min(1, plan.totalHours / plan.availableHours)} max={1} />
        <p>月平均{format(plan.jobsPerMonth)}件。{time}</p>
        <small>年52週で換算した売上の試算です。経費・手数料は未控除です。金額と稼ぐ仕事の基本設計には、選択したモデルを使いません。</small>
      </> : <p role="alert">{error}</p>}</div>
      <div className="eg-line"><button className="eg-action" type="button" disabled={!plan || disabled} onClick={chooseSales}>この条件を設計欄に入れる</button>
        <button type="button" className="eg-pick" onClick={() => setValues(example)}>例に戻す</button></div>
    </div>}</div>
  </section>
}
