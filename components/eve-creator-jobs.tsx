'use client';

import { useMemo, useState } from 'react';
import {
  appendEvent,
  createJob,
  feedbackTrend,
  matchDemand,
  orderBrief,
  rehydrate,
  serialize,
  type CreatorJob,
  type CreatorJobStore,
  type DemandInput,
  type JobEventKind,
  type NormalizedDemand,
} from '../lib/eve-creator-jobs';
import { inspectInterest } from '../lib/eve-creator-signals';
import { Archive, Amount, Check, Select, yen } from './eve-creator-shared';
import creator from './eve-creator.module.css';
import story from './eve-story.module.css';

type Props = {
  seed: string;
  onChange: () => void;
  onCompare: (amount: number) => void;
};

type Form = {
  label: string;
  requestId: string;
  buyerKey: string;
  buyerLabel: string;
  buyerEntered: boolean;
  evidenceUrl: string;
  priceYen: number | null;
  fundingMode: 'interest-only' | 'user-declared' | 'user-confirmed';
  fundingEvidence: string;
  deadline: string;
  format: string;
  channel: string;
  acceptance: string;
  rightsScope: string;
  rightsOwner: 'buyer' | 'creator' | 'shared' | 'unspecified';
  license: string;
};


let sequence = 0;

function nextId(prefix: string) {
  sequence += 1;
  return `${prefix}-${Date.now().toString(36)}-${sequence}`;
}

function initialForm(seed: string): Form {

  return {
    label: seed.trim().slice(0, 120), requestId: '', buyerKey: '', buyerLabel: '', buyerEntered: false,
    evidenceUrl: '', priceYen: null, fundingMode: 'interest-only', fundingEvidence: '',
    deadline: '', format: '', channel: '',
    acceptance: '', rightsScope: '', rightsOwner: 'unspecified', license: '',
  };
}

function demandFrom(form: Form): DemandInput {
  const funding = form.fundingMode === 'interest-only'
    ? { mode: 'interest-only' as const }
    : {
        mode: form.fundingMode,
        payerKey: form.buyerKey.trim(),
        amountYen: form.priceYen ?? 0,
        ...(form.fundingEvidence.trim() ? { evidenceUrl: form.fundingEvidence.trim() } : {}),
      };
  return {
    id: form.requestId.trim(), outcome: form.format.trim() || '未定', label: form.label.trim(),
    buyer: { entered: form.buyerEntered, key: form.buyerKey.trim(), ...(form.buyerLabel.trim() ? { label: form.buyerLabel.trim() } : {}) },
    priceYen: form.priceYen ?? 0, priceBasis: 'entered', evidenceUrl: form.evidenceUrl.trim(), funding,
    delivery: { format: form.format.trim(), channel: form.channel.trim(), acceptance: form.acceptance.trim() },
    deadline: { at: Date.parse(form.deadline + '+09:00'), timezone: 'Asia/Tokyo' },
    rights: { scope: form.rightsScope.trim(), owner: form.rightsOwner, ...(form.license.trim() ? { license: form.license.trim() } : {}) },
  };
}

function statusText(status: CreatorJob['status']) {
  return ({
    matched: '候補', 'awaiting-funding': '資金の本人確認待ち', funded: '開始待ち', 'in-progress': '制作中',
    delivered: '納品済み・受領待ち', completed: '完了', cancelled: 'キャンセル', returned: '返品', stopped: '停止中',
  } as Record<CreatorJob['status'], string>)[status];
}

function eventLabel(kind: JobEventKind) {
  return ({
    'consent-granted': '同意', 'consent-revoked': '同意取消', 'funding-declared': '資金申告', 'funding-confirmed': '資金確認',
    start: '制作開始', deliver: '納品', 'accept-delivery': '受領', 'income-noted': '入金メモ', cancel: 'キャンセル', return: '返品', stop: '停止', resume: '再開', feedback: '感想',
  } as Record<JobEventKind, string>)[kind];
}

function Input({ label, value, set, type = 'text', placeholder }: { label: string; value: string; set: (value: string) => void; type?: string; placeholder?: string }) {
  return <label>{label}<input type={type} value={value} placeholder={placeholder} onChange={event => set(event.target.value)} /></label>;
}

function DemandEditor({ form, setForm, onCompare }: { form: Form; setForm: (next: Form) => void; onCompare: (amount: number) => void }) {
  const update = <K extends keyof Form>(key: K, value: Form[K]) => setForm({ ...form, [key]: value });
  return <section className={creator.section} aria-labelledby="creator-demand-title">
    <h3 id="creator-demand-title">依頼の条件を確認</h3>
    <p className={creator.caption}>確認できた条件だけを入れてください。実名や連絡先、ログイン用のリンクは不要です。</p>
    <div className={creator.fields}>
      <Input label="案件番号（半角英数字）" value={form.requestId} set={value => update('requestId', value.slice(0,80))} placeholder="例　order-17" />
      <Input label="仕事の題名" value={form.label} set={value => update('label', value.slice(0, 120))} />
      <Input label="買い手の識別子" value={form.buyerKey} set={value => update('buyerKey', value.slice(0, 80))} placeholder="例　お店A" />
      <Input label="買い手の表示名（任意）" value={form.buyerLabel} set={value => update('buyerLabel', value.slice(0, 120))} />
      <Input label="根拠URL（https・クエリなし）" value={form.evidenceUrl} set={value => update('evidenceUrl', value.slice(0, 512))} type="url" placeholder="https://…" />
      <Amount label="価格（円）" value={form.priceYen} set={value => update('priceYen', Number.isFinite(value) ? value : null)} />
      <label>納期（日本時間）<input type="datetime-local" value={form.deadline} onChange={event => update('deadline', event.target.value)} /></label>
      <Input label="納品形式" value={form.format} set={value => update('format', value.slice(0, 120))} />
      <Input label="渡し方" value={form.channel} set={value => update('channel', value.slice(0, 120))} />
      <Input label="受領条件" value={form.acceptance} set={value => update('acceptance', value.slice(0, 160))} />
      <Input label="権利の範囲" value={form.rightsScope} set={value => update('rightsScope', value.slice(0, 160))} />
      <Select label="権利の帰属" options={{ buyer: '買い手', creator: '作り手', shared: '共有', unspecified: '未定' }} value={form.rightsOwner} set={value => update('rightsOwner', value)} />
      <Input label="ライセンス（任意）" value={form.license} set={value => update('license', value.slice(0, 160))} />
    </div>
    <Check value={form.buyerEntered} set={value => update('buyerEntered', value)}>買い手は私が入力しました（推測ではありません）</Check>
    <Select label="資金の状態" options={{ 'interest-only': '関心のみ（支払い済みではない）', 'user-declared': '本人申告（未照合）', 'user-confirmed': '本人が証拠URLを確認' }} value={form.fundingMode} set={value => update('fundingMode', value)} />
    {form.fundingMode !== 'interest-only' && <Input label="資金の証拠URL（https）" value={form.fundingEvidence} set={value => update('fundingEvidence', value.slice(0, 512))} type="url" placeholder="https://…" />}
    <div className={story.row}>
      <button type="button" className={story.primary} onClick={() => { if (form.priceYen && form.priceYen > 0) onCompare(form.priceYen); }}>この価格を比較へ渡す</button>
    </div>
  </section>;
}

function JobControls({ job, onEvent }: { job: CreatorJob; onEvent: (kind: JobEventKind, data?: Record<string, unknown>) => void }) {
  const [fundAmount, setFundAmount] = useState<number | null>(job.demand.price.amountYen);
  const [fundEvidence, setFundEvidence] = useState(job.fundingEvidenceUrl ?? job.demand.funding.evidenceUrl ?? '');
  const [artifact, setArtifact] = useState('');
  const [deliveryEvidence, setDeliveryEvidence] = useState('');
  const canAct = !['completed', 'cancelled', 'returned'].includes(job.status);
  return <section className={creator.section} aria-labelledby="creator-progress-title">
    <h3 id="creator-progress-title">進行</h3>
    {canAct && job.consent !== 'granted' && <button type="button" onClick={() => onEvent('consent-granted')}>同意して進める</button>}
    {job.status === 'stopped' && job.consent === 'granted' && <button type="button" className={story.primary} onClick={() => onEvent('resume')}>再開</button>}
    {job.status === 'matched' && job.consent === 'granted' && <div className={creator.grid}>
      <div><Amount label="資金額（円）" value={fundAmount} set={setFundAmount} /><Input label="資金の証拠URL" value={fundEvidence} set={setFundEvidence} type="url" /></div>
      <div className={creator.flow}><button type="button" onClick={() => onEvent('funding-declared', { payerKey: job.demand.buyer.key, amountYen: fundAmount ?? 0 })}>申告だけ記録</button><button type="button" className={story.primary} onClick={() => onEvent('funding-confirmed', { payerKey: job.demand.buyer.key, amountYen: fundAmount ?? 0, evidenceUrl: fundEvidence })}>資金を本人確認</button></div>
    </div>}
    {job.status === 'awaiting-funding' && job.consent === 'granted' && <div className={creator.flow}><Input label="資金の証拠URL" value={fundEvidence} set={setFundEvidence} type="url" /><button type="button" className={story.primary} onClick={() => onEvent('funding-confirmed', { payerKey: job.demand.buyer.key, amountYen: fundAmount ?? job.demand.price.amountYen, evidenceUrl: fundEvidence })}>資金を本人確認</button></div>}
    {job.status === 'funded' && job.consent === 'granted' && <button type="button" className={story.primary} onClick={() => onEvent('start')}>制作を開始</button>}
    {job.status === 'in-progress' && <div className={creator.grid}><div><Input label="成果物キー" value={artifact} set={setArtifact} /><Input label="納品の証拠URL（任意）" value={deliveryEvidence} set={setDeliveryEvidence} type="url" /></div><button type="button" className={story.primary} onClick={() => onEvent('deliver', { artifactKey: artifact, ...(deliveryEvidence ? { evidenceUrl: deliveryEvidence } : {}) })}>納品を記録</button></div>}
    {job.status === 'delivered' && <button type="button" className={story.primary} onClick={() => onEvent('accept-delivery')}>受領条件を確認して受領</button>}
    {canAct && job.status !== 'stopped' && <div className={story.row}><button type="button" onClick={() => onEvent('stop')}>停止</button><button type="button" onClick={() => onEvent('cancel', { reasonCode: 'user-cancelled' })}>キャンセル</button>{['delivered', 'completed'].includes(job.status) && <button type="button" onClick={() => onEvent('return', { reasonCode: 'user-returned' })}>返品</button>}</div>}
    {job.status==='completed' && <button type="button" onClick={()=>onEvent('return',{reasonCode:'user-returned'})}>返品を記録</button>}
    <p className={creator.caption}>応募・公開・請求・送金・返金はこの画面から行いません。</p>
  </section>;
}

function PaymentNote({record}: {record: (data: Record<string,unknown>)=>void}) {
  const [amount,setAmount]=useState<number|null>(null);
  const [cost,setCost]=useState(0);
  const [minutes,setMinutes]=useState(0);
  const [ref,setRef]=useState('');
  return <section className={creator.section}>
    <h3>入金を確認したら</h3>
    <p>外部明細に対応する自分用の記号だけを記録します。口座番号・取引先名は入力しないでください。</p>
    <div className={creator.fields}>
      <Input label="照合記号（半角英数字）" value={ref} set={setRef}/>
      <Amount label="実際の入金額（円）" value={amount} set={setAmount}/>
      <Amount label="本人負担の費用（円）" value={cost} set={setCost}/>
      <Amount label="作業時間（分）" value={minutes} set={setMinutes}/>
    </div>
    <button type="button" onClick={()=>record({amountYen:amount,costYen:cost,minutes,artifactKey:ref})}>本人確認の入金を記録</button>
  </section>;
}

export default function CreatorJobs({ seed, onChange, onCompare }: Props) {
  const [form, setForm] = useState(() => initialForm(seed));
  const [store, setStore] = useState<CreatorJobStore>(() => ({ schema: 'eve.creator-jobs/1', jobs: [], events: [] }));
  const [activeId, setActiveId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [match, setMatch] = useState<ReturnType<typeof matchDemand> | null>(null);
  const [lastSeed, setLastSeed] = useState(seed);
  const [signals, setSignals] = useState('');
  const interest = useMemo(()=>inspectInterest(signals),[signals]);
  if (seed !== lastSeed) {
    setLastSeed(seed); setActiveId(null); setMatch(null);
    setForm(initialForm(seed)); setNotice('');
  }
  const changeForm = (value:Form) => { setForm(value); setMatch(null); setNotice(''); onChange(); };
  const active = store.jobs.find(job => job.id === activeId) ?? null;
  const payment = store.events.find(e=>e.jobId===active?.id && e.kind==='income-noted');
  const trend = useMemo(() => feedbackTrend(store), [store]);
  const brief = active ? orderBrief(active) : null;
  const commit = (next: CreatorJobStore, message?: string) => { setStore(next); onChange(); if (message) setNotice(message); };
  const compare = () => { if (active) onCompare(active.demand.price.amountYen); };
  const runMatch = () => { const next = matchDemand(demandFrom(form), store.jobs); setMatch(next); setNotice(next.reasons.join(' ')); };
  const create = () => {
    if (!match?.demand || !match.matched) return;
    if (store.jobs.length>=500) {setNotice('案件は500件までです。ファイルを保存してから新しい記録を始めてください。');return;}
    const result = createJob({ id: nextId('creator-job'), demand: match.demand as NormalizedDemand });
    if (!result.ok) { setNotice(result.error.message); return; }
    const next = {...store, jobs:[...store.jobs,result.value]}; setActiveId(result.value.id); commit(next, '候補を仕事として保存しました。同意するまで進みません。');
  };
  const event = (kind: JobEventKind, data: Record<string, unknown> = {}) => {
    if (!active) return;
    const result = appendEvent(store, active.id, { id: nextId('event'), kind, actor: 'user', ...data });
    if (!result.ok) { setNotice(result.error.message); return; }
    commit(result.value, `${eventLabel(kind)}を記録しました。`);
  };
  const load = (text: string) => {
    const result = rehydrate(text);
    if (!result.ok) throw Error(result.error.message);
    const next = result.value; setForm(initialForm('')); setMatch(null); setSignals(''); setActiveId(next.jobs.at(-1)?.id ?? null); commit(next, '記録を読み込みました。申告内容はもう一度確認してください。');
  };
  return <section className={creator.flow} aria-label="仕事">
    <header className={story.header}><div><h2>仕事を作る</h2><p>問い合わせから納品までを端末で記録します。</p></div>{active && <button type="button" onClick={compare}>価格を比較</button>}</header>
    {store.jobs.length>0 && <label>保存中の仕事<select value={activeId??''} onChange={e=>{setActiveId(e.target.value||null);setNotice('');setMatch(null);}}>
      <option value="">新しい依頼</option>
      {store.jobs.map(job=><option key={job.id} value={job.id}>{job.demand.id}　{job.demand.label}（{statusText(job.status)}）</option>)}
    </select></label>}
    {notice && <output className={story.status}>{notice}</output>}
    {!active && <>
      <div className={creator.result}>
        <h3>何を求められていますか？</h3>
        <label>反応や依頼の要点を1行ずつ（任意）
          <textarea maxLength={8000} rows={3} value={signals} onChange={e=>{setSignals(e.target.value);onChange();}} placeholder="例　店の紹介漫画をお願いしたい。予算2万円"/>
        </label>
        <p>個人情報を省いてください。要点の原文は保存ファイルに含めません。</p>
        {signals.trim() && !interest.suggestions.length && <p>内容を分類できません。下の欄から直接入力できます。</p>}
        {interest.suggestions.map(s=><div className={creator.section} key={s.label}>
          <strong>{s.role}を提案　{ s.count }件中、依頼の表現があるもの{ s.requests }件</strong>
          <p>{s.sample}。{s.amount?'予算候補 '+s.amount.toLocaleString('ja-JP')+'円':'予算を確認してください。'}</p>
          <button type="button" onClick={()=>{
            if (form.requestId && !window.confirm('新しい候補で入力欄を置き換えますか？')) return;
            changeForm({...initialForm(seed ? seed+'の'+s.label:s.label),format:s.format,priceYen:s.amount});
          }}>{s.label}の依頼案を作る</button>
        </div>)}
      </div>
      <DemandEditor form={form} setForm={changeForm} onCompare={onCompare} />
      <section className={creator.section}>
        <div className={story.row}><button type="button" className={story.primary} onClick={runMatch}>条件を照合</button>{match?.demand && ['candidate', 'ready'].includes(match.status) && <button type="button" onClick={create}>この候補を仕事にする</button>}</div>
        {match && <div className={creator.result}><strong>{match.status === 'candidate' ? '関心の候補' : match.status === 'ready' ? '条件がそろった候補' : '照合できません'}</strong>{match.target && <><p>対象: {match.target.label}（{match.target.outcome}） / ¥{match.target.priceYen.toLocaleString('ja-JP')}</p><p>納品: {match.target.delivery.format} / {match.target.delivery.channel} / {match.target.delivery.acceptance}</p></>}{match.reasons.map(reason => <p key={reason}>{reason}</p>)}{match.next.map(next => <p className={creator.caption} key={next}>次にすること　{next}</p>)}</div>}
      </section>
    </>}
    {active && <>
      <section className={creator.result}><div className={creator.line}><h3>{brief?.headline}</h3><span className={creator.number}>{statusText(active.status)}</span></div>{brief?.lines.map(line => <p key={line}>{line}</p>)}{brief?.next.map(next => <p className={creator.caption} key={next}>次にすること　{next}</p>)}</section>
      {active.status==='completed' && !payment && <PaymentNote key={active.id} record={v=>event('income-noted',v)}/>}
      {payment && <div className={creator.result}><h3>入金メモ（本人の記録）</h3>
        <p>{payment.artifactKey}　入金 {yen(payment.amountYen??0)}　費用 {yen(payment.costYen??0)}　作業 {payment.minutes}分</p>
        {active.status==='returned' ? <p>返品のため、返金処理を別途照合してください。</p> : <strong>費用を引いた残額 {yen((payment.amountYen??0)-(payment.costYen??0))}</strong>}
      </div>}
      <details><summary>案件の履歴</summary>{store.events.filter(e=>e.jobId===active.id).map(e=><p key={e.id}>{new Date(e.at).toLocaleString('ja-JP')}　{eventLabel(e.kind)}</p>)}</details>
      <JobControls key={active.id} job={active} onEvent={event} />
      <section className={creator.section}><h3>感想の傾向</h3><p className={creator.caption}>{trend.recommendation}（{trend.total}件）</p><div className={story.row}>{(['clear', 'late', 'quality', 'price', 'buyer', 'rights'] as const).map(code => <button type="button" key={code} onClick={() => event('feedback', { feedback: code })}>{{clear:'問題なし',late:'納期',quality:'品質',price:'価格',buyer:'買い手',rights:'権利'}[code]}を記録</button>)}</div></section>
    </>}
    <Archive name="仕事の記録" save={() => serialize(store)} load={load} />
    <p className={creator.caption}>保存対象は登録した案件とその履歴です。入力中の候補、外部の入金証明は含みません。</p>
    {active && <button type="button" onClick={() => { setActiveId(null); setForm(initialForm('')); setSignals(''); setMatch(null); setNotice('新しい候補を入力できます。保存済みの仕事は残ります。'); }}>新しい候補を入力</button>}
  </section>;
}
