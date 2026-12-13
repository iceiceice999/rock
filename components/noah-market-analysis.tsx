'use client';

import {IndexShelf} from './noah-index-shelf';
import {consultCloud} from '@/lib/eve-market-consult';
import {localIndex, formulaOf, type Observation} from '@/lib/eve-market-index';
import { valuePlan, valueScore, valueLabels, type ValueFacts, type Perspective } from '@/lib/eve-market-values';
import type { EveIndicator } from '@/lib/eve-market-indicators';
import { useState, useRef } from 'react';
import { analyze, iso, readSeries, type Daily } from '@/lib/noah-market-analysis';
import styles from './noah-market-analysis.module.css';

const sample = `日付,完了件数,健康食品の検索数,更新回数,出来事
2026-12-01,17,30,1,
2026-12-02,21,46,0,
2026-12-03,28,41,1,新機能
2026-12-04,23,58,2,
2026-12-05,35,50,0,
2026-12-06,31,71,1,特集記事
2026-12-07,42,63,2,`;
type Setup = { sources?: string[]; period?: string; name: string; text: string; weights: number[]; target: number; lag: number; example: boolean; market: boolean };
const blank: Setup = { name: '', text: '', weights: [], target: 0, lag: 0, example: false, market: false };
type Props = { marketStatus?: string; agentRef: string; probability?: number | null; facts?: ValueFacts; market?: { orders?: number; month: string; daily?: Daily[] } | null };
export default function NoahMarketAnalysis(props: Props) {
  const [open, setOpen] = useState<boolean | null>(null);
  return <div className={styles.panel}>
    <button type="button" className={styles.trigger} aria-expanded={!!open} onClick={() => setOpen(!open)}>
      <strong>自分の指標・相関分析</strong><span>{open ? '閉じる' : '＋ 指標を作る'}</span>
    </button>
    <div hidden={!open}>{open !== null && <Editor {...props} />}</div>
  </div>;
}

function Editor({ agentRef, market, facts, probability, marketStatus }: Props) {
  const key = 'noah:analysis:v1:' + agentRef;
  const [saved, setSaved] = useState<Setup[]>(() => {
    try {
      const data = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(data) ? data.filter(s => s && typeof s.name === 'string' && typeof s.text === 'string'
        && Array.isArray(s.weights) && s.weights.every(Number.isFinite) && Number.isInteger(s.target) && Number.isInteger(s.lag) && Math.abs(s.lag) <= 90) : [];
    } catch { return []; }
  });
  const [config, set] = useState<Setup>({ ...blank, market: !!market?.daily?.length });
  const [lens, setLens] = useState<Perspective | null>(null);
  const [extra,observations]=useState<Observation[]>([]);
  const [reason,explain]=useState('');
  const [periods, setPeriods] = useState<ValueFacts>({});
  const lensKey = 'noah:perspectives:v1:' + agentRef;
  const [plans, setPlans] = useState<Perspective[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(lensKey) ?? '[]');
      return Array.isArray(stored) ? stored.filter(p => typeof p?.title === 'string' && Array.isArray(p.weights)
        && formulaOf({...p,keys:p.keys??[]})) : [];
    } catch { return []; }
  });
  const [asOf, stamp] = useState(0);
  function saveLens(plan: Perspective, remove = false) {
    const other = plans.filter(p => p.title !== plan.title.trim());
    const next = remove ? other : [{ ...plan, title: plan.title.trim() }, ...other];
    try {
      localStorage.setItem(lensKey, JSON.stringify(next));
      setPlans(next); notify(remove ? '保存を削除しました。' : '評価方法をこのブラウザに保存しました。');
    } catch { notify('保存できませんでした。ブラウザの空き容量を確認してください。'); }
  }
  const [status, message] = useState('');
  const [prompt, ask] = useState('');
  const [pending, busy] = useState(false);
  const [notice, notify] = useState('');
  const active = useRef<AbortController | null>(null);
  const update = (change: Partial<Setup>) => {
    if (active.current) active.current.abort();
    busy(false);
    notify('');
    set({ ...config, ...change, ...('text' in change && !change.sources ? { sources: undefined, period: undefined } : {}) });
    message('');
  };
  async function consult(question: string, savedPlan?: Perspective, cloud=false) {
    if (active.current) active.current.abort();
    const controller = new AbortController();
    active.current = controller;
    busy(true); notify(''); ask(question);
    try {
      const advice=cloud?await consultCloud(question,AbortSignal.any([controller.signal,AbortSignal.timeout(65000)])):null;
      if(controller.signal.aborted)return;
      explain(advice?.reason??'');
      const plan = savedPlan ?? advice?.plan ?? localIndex(question) ?? valuePlan(question);
      if (plan) {
        stamp(Date.now());
        setLens(plan);
        setPeriods({});
        observations([]);
        const rows=await Promise.all((plan.keys??[]).map(async key=>{
          try{
            const res=await fetch('/api/noah/eve-chat/observations?'+new URLSearchParams({key}),{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(16000)])});
            if(!res.ok) throw Error();
            return await res.json() as Observation;
          }catch{return {key,label:key,score:null,reason:'データを取得できませんでした'};}
        }));
        if(controller.signal.aborted)return;
        observations(rows);
        if (facts?.users != null && facts.users >= 3) {
          try {
            const response = await fetch('/api/noah/eve-chat/value-facts?' + new URLSearchParams({ agent:agentRef }), { signal:AbortSignal.any([controller.signal,AbortSignal.timeout(8000)]) });
            if (!response.ok) throw Error();
            const data = await response.json() as ValueFacts;
            if (!controller.signal.aborted) setPeriods({ growth:data.growth, active:data.active });
          } catch { if (!controller.signal.aborted) notify('完了履歴を取得できませんでした。成長と安定は計算から除外しています。'); }
        }
        return;
      }
      setLens(null);
      const days = market && market.daily;
      const last = days && days.length ? days[days.length-1].date : null;
      const response = await fetch('/api/noah/eve-chat/indicators', {
        method: 'POST', headers: { 'Content-Type':'application/json' },
        body: JSON.stringify({ prompt: question, agent: agentRef, marketEnd: last ? Date.parse(last) / 86400000 : null }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
      });
      const data = await response.json() as EveIndicator & { error?: string };
      if (controller.signal.aborted) return;
      if (!response.ok || !data || typeof data.text !== 'string') { notify((data && data.error) || '取得できませんでした。'); return; }
      set({ ...data, example: false });
      message('');
    } catch (e) {
      if (!controller.signal.aborted) notify(cloud && e instanceof Error ? e.message : '通信できませんでした。もう一度お試しください。');
    } finally { if (!controller.signal.aborted) busy(false); }
  }
  const { name, text, lag, example } = config;
  const daily = config.market ? market?.daily : undefined;
  let error = '', labels: string[] = [], result: ReturnType<typeof analyze> | undefined;
  let target = 0, weights: number[] = [], count = 0;
  try {
    if (config.market && !daily?.length) throw Error('この月には日別の取引データがありません。');
    const table = readSeries(text, daily);
    labels = table.labels;
    count = table.rows.size;
    target = labels[config.target] ? config.target : 0;
    weights = labels.map((_, i) => config.weights[i] ?? (i === target ? 0 : 1));
    if (labels.length) result = analyze(table.rows, target, weights, lag);
  } catch (e) { error = (e as Error).message; }

  function persist(remove: boolean) {
    const rest = saved.filter(s => s.name !== name.trim());
    const next = remove ? rest : [{ ...config, name: name.trim() }, ...rest];
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setSaved(next);
      message(remove ? '保存した指標を削除しました。' : 'このブラウザに保存しました。');
    } catch { message('保存領域を確認してください。変更を保存できませんでした。'); }
  }
  const existing = saved.some(s => s.name === name.trim());
  const plot = result && <Plot result={result} count={count} target={labels[target]} name={(example ? '架空例 · ' : '') + (name || '自分の指標')} lag={lag} labels={labels} weights={weights} />;
  const automatic = Array.isArray(config.sources) && config.sources.every(v => typeof v === 'string') && typeof config.period === 'string';
  return <div className={styles.editor}>
    <label><strong>Eveに価値観や比較したい指標を伝える</strong>
      <textarea rows={2} value={prompt} maxLength={300} disabled={pending} placeholder="使いやすさを最優先、利用実績と無料かどうかも重視"
        onChange={e => ask(e.target.value)} />
    </label>
    <div className={styles.row}>
      <button type="button" className={styles.run} disabled={pending || !prompt.trim()} onClick={() => void consult(prompt)}>{pending ? '取得中…' : 'Eveで分析'}</button>
      <button type="button" disabled={pending} onClick={() => void consult('使いやすさを最優先、利用実績と無料かどうかも重視')}>使いやすさ重視</button>
      <button type="button" disabled={pending} onClick={() => void consult('成長と安定を3対1で評価')}>成長と安定</button>
      <button type="button" disabled={pending} onClick={() => void consult('直近60日の東京の気温とドル円を比較して')}>東京の気温 × ドル円</button>
    </div>
    <div className={styles.row}>
      <button type="button" disabled={pending||!prompt.trim()} onClick={()=>void consult(prompt,undefined,true)}>分野を問わずEveに相談</button>
      <button type="button" disabled={pending} onClick={()=>void consult('日本の穀物の収量を重視')}>日本の穀物収量</button>
    </div>
    <small>「分野を問わずEveに相談」は相談文をクラウドに送り、使える統計を選びます。取得先には国・統計コードや記事名などが送られます。個人情報は入力しないでください。</small>
    <small>気温・降水量、ドル円・ユーロ円、Wikipedia「記事名」に対応。外部には地域の座標、通貨、記事名、期間のうち必要なものだけを送ります。</small>
    {plans.length > 0 && <select aria-label="保存した評価方法" value="" disabled={pending} onChange={e => {
      const plan = plans[Number(e.target.value)]; void consult(plan.title, plan);
    }}><option disabled value="">保存した評価方法を開く</option>{plans.map((p,i) => <option key={p.title} value={i}>{p.title}</option>)}</select>}
    {reason && <p>Eveの仮説　{reason}</p>}
    {lens && <ValueComparison extra={extra} plan={lens} facts={{ ...facts, ...periods }} now={asOf} marketStatus={marketStatus} market={market} probability={probability}
      busy={pending} change={setLens} save={saveLens} exists={plans.some(p => p.title === lens.title.trim())} />}
    {notice && <output>{notice}{!lens && text && ' 下は前の結果です。'}</output>}
    <IndexShelf agent={agentRef} plan={lens && !pending && valueScore({...facts,...periods},lens.weights,asOf,extra).score!==null ? lens:null}
      busy={pending} open={p=>void consult(p.title,p)} />
    {lens && <button type="button" onClick={() => { update({}); setLens(null); }}>時系列の相関分析に戻る</button>}
    {!lens && <>
    {automatic && <>
      <small>{config.period} · {(config.sources ?? []).join(' ／ ')}</small>
      {plot}
    </>}
    <div className={styles.row}>
      <button type="button" onClick={() => update({ ...blank, example: true, name: '健康と開発', text: sample, lag: 1, weights: [0, 3, 1] })}>架空例で試す</button>
      <button type="button" onClick={() => update(blank)}>新規作成</button>
      {saved.length > 0 && <select aria-label="保存した指標" value="" onChange={e => update(saved[Number(e.target.value)])}>
        <option value="" disabled>保存した指標を開く</option>{saved.map((s,i) => <option key={s.name} value={i}>{s.name}</option>)}
      </select>}
    </div>
    {example && <strong>架空のデータを使用中 · このAgentの実績ではありません</strong>}
    {(market || config.market) && !example && <label className={styles.row}>
      <input type="checkbox" checked={config.market} onChange={e => update({ market: e.target.checked, target: 0, weights: [] })} />
      {market?.month} 市場の「はい」確率と取引口数を使う（日本時間の取引日・当日は途中値）
    </label>}
    <label>指標名<input placeholder="例　健康需要指数" maxLength={48} value={name} onChange={e => update({ name: e.target.value })} /></label>
    <label>表を貼り付ける（カンマ・タブ区切り）
      <textarea rows={5} value={text} maxLength={100000} spellCheck={false} placeholder={'日付,利用数,検索数,出来事\n2026-12-01,20,75,記事掲載'}
        onChange={e => update({ text: e.target.value, ...(e.target.value.split('\n')[0] !== text.split('\n')[0] ? { weights: [], target: 0 } : {}) })} />
    </label>
    <small>1行目は日付と列名。日付はYYYY-MM-DD、数値は最大10列。任意で最後に「出来事」列を追加できます。空欄は欠測です。</small>
    {labels.length > 0 && <>
      <div className={styles.row}>
        <label>比較対象<select value={target} onChange={e => update({ target: Number(e.target.value), weights: [] })}>
          {labels.map((v,i) => <option key={v} value={i}>{v}</option>)}</select></label>
        <label>指標の先行日数（±90日）<select value={lag} onChange={e => update({ lag: Number(e.target.value) })}>{Array.from({ length: 181 }, (_, i) => <option key={i} value={i-90}>{i-90}日</option>)}</select></label>
      </div>
      <small>各列を0〜100に換算し、重みの比で平均します。負の値は上下を反転、0は除外します。</small>
      {labels.map((v,i) => i !== target && <label className={styles.weight} key={v}>{v}
        <input type="range" min="-10" max="10" value={weights[i]} onChange={e => update({ weights: weights.map((w,j) => j === i ? Number(e.target.value) : w) })} />
        <b>{weights[i]}</b></label>)}
    </>}
    {error && <p role="alert">{error}</p>}
    {!automatic && plot}
    <small>表と設定はこのブラウザに保存します。共有端末では他の人も閲覧できます。</small>
    <div className={styles.row}>
      <button type="button" disabled={!name.trim() || !result} onClick={() => persist(false)}>{existing ? '上書き保存' : '指標を保存'}</button>
      {existing && <button type="button" onClick={() => persist(true)}>保存を削除</button>}
      <output>{status}</output>
    </div>
    </> }
  </div>;
}

function Plot({ result: { points, r }, name, target, lag, count, labels, weights }: {
  result: ReturnType<typeof analyze>; name: string; target: string; lag: number; count: number; labels: string[]; weights: number[];
}) {
  const [cursor, select] = useState<number | null>(null);
  const first = points[0]?.row.day, last = points.at(-1)?.row.day ?? first;
  const x = (day: number) => 10 + 580 * (day - first) / Math.max(1, last - first);
  const y = (v: number) => 186 - 1.7 * v;
  const index = Math.min(cursor ?? points.length - 1, points.length - 1);
  const p = points[index];
  return <section className={styles.plot} aria-label="相関分析の結果">
    <strong aria-live="polite">相関係数 {r === null ? '—' : r.toFixed(3)}　{points.length}組 / 全{count}日</strong>
    <p>{lag === 0 ? '同日' : lag > 0 ? '指標が' + lag + '日先行' : '比較対象が' + -lag + '日先行'} · {r === null ? points.length < 3 ? '同じ条件で3組以上必要です。' : '変動がないため計算できません。' : Math.abs(r) < .1 ? '直線的な関係は弱めです。' : r > 0 ? '同じ方向に動く傾向' : r < 0 ? '逆方向に動く傾向' : '直線的な関係は見られません。'}</p>
    {p && <>
      <div className={styles.row}><b>━ {name}</b><span>┄ {target}</span> 各系列 0〜100</div>
      <svg viewBox="0 0 600 202" width="100%" aria-hidden="true" onPointerMove={e => {
        const box = e.currentTarget.getBoundingClientRect();
        const pos = (e.clientX - box.left) * 600 / box.width;
        select(points.reduce((best,a,i) => Math.abs(x(a.row.day)-pos) < Math.abs(x(points[best].row.day)-pos) ? i : best, 0));
      }}>
        {[0,50,100].map(v => <line key={v} x1="10" x2="590" y1={y(v)} y2={y(v)} stroke="currentColor" opacity=".18" />)}
        {(['x','y'] as const).map(k => <g key={k} color={k === 'x' ? 'var(--series-a)' : 'var(--series-b)'}>
          <path d={points.map((a,i) => (i && a.row.day === points[i-1].row.day+1 ? 'L' : 'M') + x(a.row.day) + ' ' + y(a[k])).join(' ')}
            stroke="currentColor" strokeWidth={4} strokeDasharray={k === 'x' ? undefined : '8 5'} fill="none" />
          {points.map(a => <circle key={a.row.day} cx={x(a.row.day)} cy={y(a[k])} r={a.row.event ? 7 : 3} fill="currentColor" />)}
        </g>)}
        <line x1={x(p.row.day)} x2={x(p.row.day)} y1="5" y2="198" stroke="currentColor" />
      </svg>
      <div className={styles.dates}>{iso(first)}<span>{iso(last)}</span></div>
      <input type="range" aria-label="確認する日" min={0} max={points.length-1} value={index} onChange={e => select(Number(e.target.value))} />
      <div>{iso(p.row.day)} · {name} {p.x.toFixed(1)}　{p.row.event}</div>
      <div>{iso(p.row.day + lag)} · {target} {Number(p.value.toFixed(4))}</div>
      <small>{labels.flatMap((label,i) => weights[i] && label !== target ? [label + ' ' + p.row.values[i]] : []).join(' ／ ')}</small>
    </>}
    <small>ピアソン相関は因果関係を示しません。少数の観測や共通の上昇傾向、時間差の選び方でも値は変わります。</small>
  </section>;
}

function ValueComparison({ extra, plan, facts, now, probability, marketStatus, market, change, save, exists, busy }: {
  extra: Observation[]; plan: Perspective; facts: ValueFacts; now: number; marketStatus?: string; probability?: number | null; market: Props['market'];
  change: (p:Perspective) => void; save: (p:Perspective, remove?:boolean) => void; exists:boolean; busy:boolean;
}) {
  const { rows, score, total } = valueScore(facts,plan.weights,now,extra);
  const excluded = rows.filter(row => row.w && row.score == null);
  const weakest = rows.filter(row => row.w && row.score != null).sort((a,b) => Number(a.score)-Number(b.score))[0];
  return <section className={styles.plot} aria-label="市場と私の評価">
    <label>私の指数名<input maxLength={80} value={plan.title} onChange={e => change({ ...plan, title:e.target.value })} /></label>
    <div className={styles.dates}><b>自分の基準への適合度</b><strong>{busy ? '集計中' : score == null ? '算出不可' : score.toFixed(1)+'点'}</strong></div>
    <div className={styles.track}>{!busy && score != null && <i style={{width:score+'%'}} />}</div>
    <div className={styles.dates}><b>{market?.month} 市場の「はい」</b><strong>{marketStatus ?? (probability == null ? '未開設' : probability.toFixed(1)+'%')}</strong></div>
    <div className={styles.track}>{!marketStatus && probability != null && <i style={{width:probability+'%',background:'var(--series-b)'}} />}</div>
    <small>{!marketStatus && market?.orders === 0 && '取引前の初期値です。'}個人指数は100点満点です。市場は月間の完了者数についての予測確率です。点数は価格や精算に影響しません。</small>
    {!busy && excluded.length > 0 && <p>データ不足で除外　{excluded.map(r => r.label).join('・')}。{score == null ? '別の項目に重みを付けてください。' : '残りの重みで再計算しました。'}</p>}
    {!busy && weakest && Number(weakest.score) < 50 && <p>評価を下げた項目　{weakest.label}（{weakest.score?.toFixed(1)}点）</p>}
    <small>重みの比で平均します。マイナスは評価を反転、0は除外します。</small>
    {extra.length>0 && <small>外部統計は直近20年または90日の最小を0、最大を100として最新値を換算。閲覧数は関心度の目安です。</small>}
    {rows.map(({label,score:part,reason,w},i) => (w !== 0 || part !== null || i < 7 || i >= valueLabels.length) && <div key={label}>
      <label className={styles.weight}>{label}
        <input type="number" min={-100} max={100} value={w || ''} placeholder="0" disabled={busy} onChange={e => change({ ...plan, weights:plan.weights.map((v,j) =>
          i === j ? Math.max(-100,Math.min(100,Math.trunc(Number(e.target.value)))) : v) })} />
        <b>{part != null && total ? Number((Math.abs(w)*100/total).toFixed(1))+'%' : '—'}</b>
      </label>
      <small>{reason}{part != null && w !== 0 && ' · '+part.toFixed(1)+'点'}</small>
    </div>)}
    <div className={styles.row}>
      <button type="button" disabled={busy || !plan.title.trim() || !plan.weights.some(Boolean)} onClick={() => save(plan)}>{exists ? '評価方法を上書き' : '評価方法を保存'}</button>
      {exists && <button type="button" onClick={() => save(plan,true)}>評価方法を削除</button>}
    </div>
    <small>指数名と重みをこのブラウザに保存し、次回は取得できた最新の値で評価します。</small>
  </section>;
}
