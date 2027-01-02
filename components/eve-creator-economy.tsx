'use client';

import { useState } from 'react';
import { allocatePool, compareShares } from '../lib/eve-creator-economy';
import { BusinessMix, ExecutionComparison, Renewals } from './eve-creator-mix';
import { Amount, yen } from './eve-creator-shared';
import css from './eve-creator.module.css';
import ui from './eve-story.module.css';

const labels: Record<string,string> = {
  'ordinary-support':'通常の仕事・応援', agency:'販売代行', fixed:'会社が定額で発注',
  combined:'定額発注＋手数料（比較のみ）', license:'ライセンス収入を権利者へ全額還元',
};
const keys = {ec:'EC売上',affiliate:'確定した紹介報酬',esim:'eSIM利用料',refunds:'返品・返金',production:'仕入・制作・外注費',
  lines:'回線原価・サポート',compute:'計算費',common:'共通費',reserve:'確保しておく金額',people:'対象人数',target:'1人に渡したい額'};
const base = {ec:0,affiliate:0,esim:0,refunds:0,production:0,lines:0,compute:0,common:0,reserve:0,people:1,target:0};
const valid=(n:number) => Number.isSafeInteger(n) && n>=0 && n<=999999999;

export default function CreatorEconomy({income,onChange,openJobs}:{income:{ amount: number };onChange:()=>void;openJobs:()=>void}) {
  const [poolView, setPoolView] = useState(false);
  const [price, setPrice] = useState(income.amount);
  const [previous, remember] = useState(income);
  const [offer, setOffer] = useState(20000);
  const [rate, setRate] = useState('5');
  const [cost, setCost] = useState(0);
  const [cap, setCap] = useState<number|null>(null);
  const [month, setMonth] = useState('');
  const [months, setMonths] = useState<Record<string, typeof base>>({});
  const pool = months[month] ?? base;
  const update = (next: typeof base) => setMonths({ ...months, [month]: next });
  // A new comparison can have the same amount as the last one. Keep the other assumptions.
  if (previous !== income) { remember(income); setPrice(income.amount); setPoolView(false); }
  const rateBps = Math.round(Number(rate)*100);
  const rows = [price,offer,cost].every(valid) && (cap === null || valid(cap)) && /^\d{1,3}(\.\d{0,2})?$/.test(rate) && rateBps<=10000 ?
    compareShares({income:price,offer,rateBps,cap,cost}) : null;
  const result = Object.values(pool).every(valid) && pool.people<=1000000 ? allocatePool(pool) : null;
  return <section className={css.flow} aria-label="収支の試算" onChange={onChange}>
    <div className={ui.row}>
      <button type="button" aria-pressed={!poolView} onClick={()=>setPoolView(false)}>1件の取り分</button>
      <button type="button" aria-pressed={poolView} onClick={()=>setPoolView(true)}>会社からの還元</button>
    </div>
    <p>入力した仮の金額で比べます。実際の請求・送金・残高の変更はありません。</p>
    {!poolView && <div className={css.grid}>
      <div className={css.flow}>
        <h3>仕事の条件</h3>
        <div className={css.fields}>
          <Amount label="外部からの入金（円）" value={price} set={setPrice}/>
          <Amount label="定額の発注額（円）" value={offer} set={setOffer}/>
          <label>手数料率（%）<input type="number" min="0" max="100" step="0.01" inputMode="decimal" value={rate} onChange={e=>setRate(e.target.value)}/></label>
          <Amount label="手数料上限（円）" value={cap} optional set={v=>setCap(Number.isNaN(v)?null:v)}/>
        </div>
        <Amount label="会社の費用（円）" value={cost} set={setCost}/>
        <p>通常の仕事と応援は会社取り分0%。販売代行は入金額に、定額発注に手数料を加える案では発注額に料率を掛けます。手数料の端数は1円未満を切り捨てます。</p>
        <p>ライセンスは売価の全額を権利者へ渡す仮定です。決済・審査などの負担は会社の費用に入れてください。販売には別途、利用範囲と許諾の確認が必要です。</p>
      </div>
      <div className={css.result} aria-live="polite">
        <h3>本人と会社に残る額</h3>
        {rows ? rows.map(row=><div key={row.key} className={css.section}>
          <strong>{labels[row.key]}</strong>
          <div className={css.line}><span>{row.key==='license'?'権利者':'本人'}　{yen(row.creator)}</span>
            <span className={row.net<0?ui.caution:''}>会社　{yen(row.net)}</span></div>
          {price>0&&row.creator<=price&&<progress aria-label={labels[row.key]+'の本人分'} max={price} value={row.creator}/>}
          {row.key!=='license'&&row.key!=='ordinary-support'&&<span className={css.caption}>受発注の差額 {yen(row.gap)}　手数料 {yen(row.fee)}</span>}
          {row.key==='combined' && <p>会社の費用を引く前は差額と手数料の合計 {yen(row.gap+row.fee)}{price>0?'（入金の'+((row.gap+row.fee)*100/price).toLocaleString('ja-JP',{maximumFractionDigits:2})+'%）':''}。再委託の可否と返品時の負担を確認してください。</p>}
          {row.key==='license' && <span className={css.caption}>会社負担 {yen(cost)}　権利者には売価の100%</span>}
        </div>) : <p role="alert">金額は0〜999,999,999円の整数、料率は0〜100%で小数第2位まで入力してください。</p>}
      </div>
    </div>}
    <div hidden={!poolView} className={css.grid}>
      <section className={css.flow}>
        <h3>会社の1か月分</h3>
        <label>対象月（任意）<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>
        <p>個人の売上と未確定の成果報酬を除き、同じ期間の収入と費用を入れてください。すでに差し引いた返金は重ねて入力しません。月ごとに入力を分けます。月を戻すと同じ入力が表示されます。画面を閉じると試算は消えます。</p>
        <div className={css.fields}>{(Object.keys(base) as (keyof typeof base)[]).map(k=>
          <Amount key={k} label={keys[k]+(k==='people'?'（人）':'（円）')} max={k==='people'?1000000:999999999} value={pool[k]} set={v=>update({...pool,[k]:v})}/>)}</div>
        <Renewals month={month} revenue={pool.esim}/>
      </section>
      <div className={css.result} aria-live="polite">
        {result ? <>
          <strong>{month ? month + '　' : ''}1人あたりの試算</strong><h2>{yen(result.perPerson)}</h2>
          <div className={css.line}><span>会社の入金</span><span>{yen(result.total)}</span></div>
          <div className={css.line}><span>費用・返金・確保分の控除後</span><span>{yen(result.net)}</span></div>
          <div className={css.line}><span>配分可能額</span><span>{yen(result.available)}</span></div>
          <div className={css.line}><span>配分合計</span><span>{yen(result.distributed)}</span></div>
          <div className={css.line}><span>会社に残す額</span><span>{yen(result.remainder)}</span></div>
          <div className={css.line}><span>目標額に足りない原資</span><span>{yen(result.shortfall)}</span></div>
          <p>原資の範囲で目標額まで均等に分け、端数は残します。対象人数が0人なら分けません。</p>
        </> : <p role="alert">金額は0〜999,999,999円、人数は0〜100万人の整数で入力してください。</p>}
        <BusinessMix month={month} pool={pool} ready={result !== null}/>
      </div>
    </div>
    <ExecutionComparison/>
    <details>
      <summary>反応を次の仕事につなげる</summary>
      <div className={css.flow}>
        <p>利用を許可された問い合わせから、誰が・何を・いくらで依頼したいかを整理します。閲覧や反応だけで発注せず、検収条件と権利、支払・取消条件を確認してください。</p>
        <p>紹介案件では広告表示、掲載者、成果の帰属、再委託の許可を確認し、承認・入金・返品後に残った金額で比べます。</p>
        <button type="button" onClick={openJobs}>仕事の条件を確認する</button>
      </div>
    </details>
  </section>;
}
