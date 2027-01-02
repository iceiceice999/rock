'use client';

import { useRef, useState } from 'react';
import capabilities from '@/data/noah-business-capabilities.json';
import { INVENT_TERMS, inventRequest, inventRunnable, type InventIdea } from '@/lib/eve-invent';
import { mediaIdeas, mediaPermitted, type MediaPacket, type MediaOutcome, type MediaCheck } from '@/lib/eve-invent-media';
import styles from './eve-invent.module.css';

type Group = ReturnType<typeof mediaIdeas>['groups'][number];
const verified = capabilities.verified as Parameters<typeof mediaIdeas>[1];
type Props = {
  quiet: boolean; disabled?: boolean; results?: MediaOutcome[];
  onRun?: (pick: { problem: string; quiet: boolean; key: string }) => void;
  onUse?: (text: string) => void;
};
const value = (form: FormData, key: string) => { const v = form.get(key); return typeof v === 'string' ? v.trim() : ''; };
const costs = { delivery: '制作・納品費', acquisition: '集客費', refunds: '手数料・返品の備え', compute: '文字起こし・計算費', minutes: '校正と作業の分数', perMinute: '作業1分の価値' };

function Review({ group, idea, save, disabled }: { group: Group; idea: InventIdea; save: (check: MediaCheck) => void; disabled?: boolean }) {
  const e = group.evidence[0];
  return <details><summary>需要と費用を確かめる</summary>
    <form onSubmit={event => {
      event.preventDefault(); event.stopPropagation();
      const data = new FormData(event.currentTarget);
      const checkedAt = value(data, 'date'), url = value(data, 'url'), place = value(data, 'place');
      const check: MediaCheck = { source: e.url, quote: e.quote, position: e.position, capturedAt: e.capturedAt, speaker: e.speaker,
        reference: e.grant.reference, key: idea.key, problem: group.problem, independent: true,
        counterexample: value(data, 'counter'), verdict: data.has('reject') ? 'reject' : 'reviewed',
        demand: { id: 'market:' + idea.key, origin: 'market', label: idea.title, outcome: idea.key, payer: idea.payer,
          place, priceYen: Number(value(data, 'price')), volumePerWeek: null, competitors: null, finance: false,
          sources: [{ url, checkedAt }], checkedAt },
        costs: Object.fromEntries(Object.keys(costs).map(k => [k, Number(value(data, k))])) as MediaCheck['costs'] };
      save(check);
    }}>
      <fieldset disabled={disabled}>
        <legend>同じ買い手と成果に対する、別の市場の価格</legend>
        <label>掲載元と集客方法<input required name="place" maxLength={100} /></label>
        <label>掲載ページのURL<input required name="url" type="url" placeholder="https://" /></label>
        <label>確認日<input required name="date" type="date" /></label>
        <label>掲載価格（円）<input required name="price" type="number" min="1" /></label>
        <p>1件を試すための費用を円で記入してください。無料は0、不明なら保留します。</p>
        {Object.entries(costs).map(([k, title]) => <label key={k}>{title}<input name={k} type="number" required min="0" /></label>)}
        <label>必要ない人や、失敗する条件<input required maxLength={300} name="counter" /></label>
        <label className={styles.check}><input type="checkbox" name="reject" />反例があるため見送る</label>
        <label className={styles.check}><input type="checkbox" required />原文・話者を確認し、転載や金融案件を除きました</label>
        <button type="submit">端末内で照合する</button>
      </fieldset>
    </form>
  </details>;
}

export default function EveInventMedia({ quiet, onUse, onRun, results, disabled }: Props) {
  const [packet, setPacket] = useState<MediaPacket | null>(null);
  const [message, setMessage] = useState('');
  const [open, setOpen] = useState(false);
  const serial = useRef(0);
  const [checkedAt, setCheckedAt] = useState(0);
  function scan(input: MediaPacket, now: number) {
    return mediaIdeas({ ...input, results: [...(input.results ?? []), ...(results ?? [])].slice(-256) }, verified, now, quiet);
  }
  function clear() { serial.current++; setPacket(null); setMessage(''); }
  function accept(input: MediaPacket) {
    try {
      const now = Date.now(), r = scan(input, now);
      setCheckedAt(now);
      setPacket(r.groups.length || input.sources.length > r.blocked ? input : null);
      setMessage(r.groups.length ? '' : '使える発言がありません。利用期限・字幕の時刻・課題を確かめてください。');
    } catch { setPacket(null); setMessage('形式や大きさを確認してください。'); }
  }
  const report = packet && scan(packet, checkedAt);
  function choose(group: Group, idea: InventIdea) {
    const current = packet && scan(packet, Date.now()).groups.find(g => g.problem === group.problem);
    const match = current?.picks.find(p => p.idea.key === idea.key);
    if (!match || !current || onRun && (!match.ready || !inventRunnable(match.idea))) {
      setMessage('期限切れ、または再確認が必要なため保留しました。'); return;
    }
    if (onRun) onRun({ problem: current.problem, quiet, key: match.idea.key });
    else onUse?.(inventRequest(match.idea) + '\n試す仕組みは「' + current.hint + '」。');
  }
  return <div className={styles.media}>
    <button type="button" aria-expanded={open} disabled={disabled} onClick={() => { clear(); setOpen(!open); }}>番組や記事から探す</button>
    {open && <>
      <p>利用を許された素材を、この端末で調べます。番組の本文や許諾の記録は送信しません。</p>
      <label>端末で集めたファイル（packet.json）
        <input type="file" accept=".json" disabled={disabled} onChange={async event => {
          const file = event.target.files?.[0]; event.target.value = ''; clear();
          const id = serial.current;
          if (!file) return;
          if (file.size > 8_000_000) { setMessage('8MB以内のファイルを選んでください。'); return; }
          try { const input = JSON.parse(await file.text()); if (id === serial.current) accept(input); }
          catch { if (id === serial.current) setMessage('ファイルを読み取れませんでした。'); }
        }} />
      </label>
      <details><summary>字幕や記事を貼り付ける</summary>
        <form onChange={clear} onSubmit={event => {
          event.preventDefault(); event.stopPropagation(); clear();
          const data = new FormData(event.currentTarget);
          accept({ sources: [{ url: value(data, 'source'), speaker: value(data, 'speaker'), capturedAt: new Date().toISOString(),
            format: data.has('vtt') ? 'vtt' : 'article', text: value(data, 'text'),
            grant: { analyze: true, derive: true, reference: value(data, 'reference'), expires: value(data, 'until') } }] });
        }}>
          <fieldset disabled={disabled}>
            <legend>発言の出どころ</legend>
            <label>出典URL（検索条件を除く）<input type="url" required name="source" placeholder="https://" /></label>
            <label>話者・著者<input required name="speaker" maxLength={80} /></label>
            <label>利用許可の記録名<input name="reference" required maxLength={160} /></label>
            <label>利用期限（UTCのこの日から停止）<input name="until" required type="date" /></label>
            <label>本文<textarea name="text" required maxLength={500000} rows={4} /></label>
            <label className={styles.check}><input type="checkbox" name="vtt" />時刻付き字幕（VTT・SRT）</label>
            <label className={styles.check}><input type="checkbox" required />本人や権利者から、分析と事業案への利用許可を得ています</label>
            <button type="submit">発言から案を作る</button>
          </fieldset>
        </form>
      </details>
      {message && <output>{message}</output>}
      {report && packet && <>
        <output>{report.groups.length}件の手がかり。利用できない素材 {report.blocked}件。{report.limited && '表示上限に達しました。'}</output>
        {packet.sources.map((source, index) => mediaPermitted(source, checkedAt) && typeof source.text === 'string'
          && source.text.length <= 500000 && !packet.sources.some(item => item?.grant?.reference === source.grant.reference && item.grant.revoked)
          && <details key={index + source.capturedAt}>
            <summary>文字起こしを直す · {source.speaker}</summary>
            <form onSubmit={event => {
              event.preventDefault(); event.stopPropagation();
              const text = value(new FormData(event.currentTarget), 'correction');
              if (text === source.text) return;
              const sources = packet.sources.map((item, i) => i === index ? { ...item, text, capturedAt: new Date().toISOString() } : item);
              accept({ ...packet, sources, checks: packet.checks?.filter(c => c?.source !== source.url) });
            }}>
              <label>原音や記事に合わせて直してください。訂正前の照合は取り消します。
                <textarea name="correction" rows={5} defaultValue={source.text} maxLength={500000} required disabled={disabled} />
              </label>
              <button type="submit" disabled={disabled}>訂正して案を作り直す</button>
            </form>
          </details>)}
        {report.groups.map((group, i) => <article key={group.problem + i}>
          <strong>{group.problem || '困りごとを確認してください'}</strong>
          <p>{group.kind}の仮説です。{group.hint}。</p>
          {group.evidence.map((e, j) => <details key={j} open={j === 0}>
            <summary>{e.speaker} · {e.position}</summary>
            <p>「{e.quote}」</p><small>{e.url} ｜ {e.grant.reference} ｜ {e.grant.expires}まで</small>
          </details>)}
          {group.next && <p>{group.next.text}</p>}
          <ol>{group.picks.map(({ idea, ready, reason }) => <li key={idea.key}>
            <strong>{idea.title}</strong><span className={styles.level}>{INVENT_TERMS[idea.term]}</span>
            <p>{idea.offer}</p><p>{idea.trial}</p><small>{idea.stop}</small>
            <small>{reason}</small>
            {onRun && !inventRunnable(idea) && <small>今は設計まで。「Agentを作る」で試せます。</small>}
            {onRun && inventRunnable(idea) && !ready && <Review disabled={disabled} group={group} idea={idea} save={check => {
              const checks = (packet.checks ?? []).filter(c => c && (c.problem !== group.problem || c.key !== idea.key || c.verdict === 'reject'));
              accept({ ...packet, checks: [...checks, check] });
            }} />}
            {(!onRun || ready && inventRunnable(idea)) && <button type="button" disabled={disabled} onClick={() => choose(group, idea)}>
              {onRun ? 'この案で見本を作る' : 'この案を設計欄に入れる'}</button>}
          </li>)}</ol>
        </article>)}
        <button type="button" onClick={() => { clear(); setOpen(false); }}>読み込んだ内容を消す</button>
      </>}
    </>}
  </div>;
}
