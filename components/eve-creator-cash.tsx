'use client';

import { useState } from 'react';
import { eveReadResults, type EveResults } from '../lib/eve-part-results.ts';
import {
  cashTotals,
  emptyCash,
  readCash,
  type CashBucket,
  type CashEntryKind,
  type CashEntryStatus,
  type CreatorCash,
} from '../lib/eve-creator-cash.ts';
import { Amount, Check, Select, yen } from './eve-creator-shared';
import creator from './eve-creator.module.css';
import story from './eve-story.module.css';

type Props = {
  cash?: CreatorCash;
  save: (newCash: CreatorCash) => void;
};

const BUCKET_LABELS: Record<CashBucket, string> = {
  direct: '本人へ直接入金',
  company: '会社が受け取った額',
  distributed: '会社から本人へ分配',
};
const KIND_LABELS: Record<CashEntryKind, string> = {
  receipt: '受取',
  correction: '訂正（減額）',
  refund: '返金',
  expense: '費用',
};

type EntryDraft = {
  bucket: CashBucket;
  kind: CashEntryKind;
  status: CashEntryStatus;
  amountYen: number | null;
  proofRef: string;
  againstProofRef: string;
};

let sequence = 0;
function nextId() {
  sequence += 1;
  return `cash-${Date.now().toString(36)}-${sequence}`;
}

function initialEntry(): EntryDraft {
  return { bucket: 'direct', kind: 'receipt', status: 'pending', amountYen: null, proofRef: '', againstProofRef: '' };
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : '収支を保存できません。';
}

function safeTotals(cash: CreatorCash) {
  try {
    return cashTotals(cash);
  } catch {
    return { direct: 0, distributed: 0, net: 0, company: 0 };
  }
}

export default function CreatorCashPanel({ cash, save }: Props) {
  const [fallback] = useState(()=>emptyCash());
  const draft = cash ?? fallback;
  const [entry, setEntry] = useState<EntryDraft>(initialEntry);
  const [csv, setCsv] = useState('');
  const [affiliateProofRef, setAffiliateProofRef] = useState('');
  const [affiliateBucket, setAffiliateBucket] = useState<'direct' | 'company'>('direct');
  const [affiliatePreview, setAffiliatePreview] = useState<EveResults | null>(null);
  const [notice, setNotice] = useState('');

  const totals = safeTotals(draft);
  const pendingCount = draft.entries.filter(item => item.status === 'pending').length;

  const persist = (next: CreatorCash, success: string) => {
    try {
      const checked = readCash(next);
      save(checked);
      setNotice(success);
      return true;
    } catch (error) {
      setNotice(messageOf(error));
      return false;
    }
  };

  const addEntry = () => {
    const amountYen = entry.amountYen;
    if (typeof amountYen !== 'number' || !Number.isSafeInteger(amountYen) || amountYen < 0) {
      setNotice('金額は0円以上の整数を入力してください。');
      return;
    }
    const proofRef = entry.proofRef.trim();
    if (!proofRef) {
      setNotice('証拠参照の記号を入力してください。');
      return;
    }
    const next: CreatorCash = {
      ...draft,
      entries: [...draft.entries, {
        id: nextId(), bucket: entry.bucket, kind: entry.kind, status: entry.status,
        amountYen, proofRef,
        ...(entry.kind === 'correction' || entry.kind === 'refund'
          ? { againstProofRef: entry.againstProofRef.trim() }
          : {}),
      }],
    };
    if (persist(next, '収支の行を保存しました。')) setEntry(initialEntry());
  };

  const importCsv = () => {
    setAffiliatePreview(null);
    try {
      const result = eveReadResults({ csv, currency: 'JPY' });
      setAffiliatePreview(result);
      // Keep the parsed summary, never the raw CSV. The snapshot is saved only
      // after the person supplies its bucket and a proof reference.
      setCsv('');
      setNotice('成果CSVを端末内で読みました。承認額を入金と分けて保存できます。');
    } catch (error) {
      setNotice(messageOf(error));
    }
  };

  const saveAffiliate = () => {
    if (!affiliatePreview) {
      setNotice('先に成果CSVを端末内で読み込んでください。');
      return;
    }
    const proofRef = affiliateProofRef.trim();
    if (!proofRef) {
      setNotice('成果CSVの証拠参照を入力してください。');
      return;
    }
    const next: CreatorCash = {
      ...draft,
      // A CSV import is one replaceable snapshot, never an additive history.
      affiliate: { proofRef, bucket: affiliateBucket, results: affiliatePreview, importedAt: new Date().toISOString() },
    };
    if (persist(next, '成果CSVのスナップショットを置き換えて保存しました。')) {
      setAffiliatePreview(null);
      setAffiliateProofRef('');
    }
  };

  return <section className={creator.flow} aria-label="作品ごとの収支">
    <header className={story.header}>
      <div><h2>作品ごとの収支</h2><p>版ごとに、本人の直接入金と会社経由の分配を分けて端末内で記録します。</p></div>
      <button type="button" className={story.primary} onClick={() => persist(draft, '収支を保存しました。')}>現在の記録を保存</button>
    </header>
    <p className={creator.caption}>ここで入力する金額は本人の記録です。外部サービス・銀行には接続せず、Eveが確認済み・保証済みとは扱いません。</p>
    {notice && <output className={story.status}>{notice}</output>}

    <div className={creator.grid}>
      <section className={creator.flow}>
        <h3>入出金を記録</h3>
        <p className={creator.caption}>作品版　{draft.editionId}</p>
        <div className={creator.fields}>
          <Select label="区分" options={BUCKET_LABELS} value={entry.bucket} set={value => setEntry({ ...entry, bucket: value })} />
          <Select label="種類" options={KIND_LABELS} value={entry.kind} set={value => setEntry({ ...entry, kind: value })} />
          <Amount label="金額（円）" value={entry.amountYen} set={value => setEntry({ ...entry, amountYen: Number.isSafeInteger(value) && value >= 0 ? value : null })} />
          <label>証拠参照（記号）<input value={entry.proofRef} maxLength={160} onChange={event => setEntry({ ...entry, proofRef: event.target.value })} placeholder="例　market-2027-01-02-01" /></label>
        </div>
        {(entry.kind === 'correction' || entry.kind === 'refund') && <label>元の受取の証拠参照<input value={entry.againstProofRef} maxLength={160} onChange={event => setEntry({ ...entry, againstProofRef: event.target.value })} placeholder="この版の受取行の記号" /></label>}
        <Check value={entry.status === 'actual'} set={value => setEntry({ ...entry, status: value ? 'actual' : 'pending' })}>本人の記録として実績に数える（外部確認済みではありません）</Check>
        <button type="button" className={story.primary} onClick={addEntry}>この行を追加して保存</button>
        <p className={creator.caption}>保留の行は一覧に残りますが、合計には入りません。訂正・返金・費用は種類を選ぶとその区分から差し引きます。訂正・返金には元の受取の証拠参照が必要です。</p>
      </section>

      <section className={creator.result} aria-live="polite">
        <h3>この版の集計</h3>
        <div className={creator.line}><span>本人へ直接</span><span className={creator.number}>{yen(totals.direct)}</span></div>
        <div className={creator.line}><span>会社から本人へ分配</span><span className={creator.number}>{yen(totals.distributed)}</span></div>
        <div className={creator.line}><strong>本人の合計（直接＋分配）</strong><strong className={creator.number}>{yen(totals.net)}</strong></div>
        <div className={creator.line}><span>会社の受取区分</span><span className={creator.number}>{yen(totals.company)}</span></div>
        {pendingCount > 0 && <p className={creator.caption}>保留 {pendingCount} 行は合計に含めていません。</p>}
        {draft.entries.length > 0 && <div className={creator.section}>
          <h4>記録した行</h4>
          {draft.entries.map(item => <div className={creator.line} key={item.id}>
            <span>{BUCKET_LABELS[item.bucket]}・{KIND_LABELS[item.kind]}・{item.status === 'actual' ? '実績' : '保留'}<br /><small>{item.proofRef}</small></span>
            {item.status==='pending' && <div className={story.row}>
              <button type="button" onClick={()=>persist({...draft,entries:draft.entries.map(row=>row.id===item.id?{...row,status:'actual'}:row)},'本人が確認した記録に変更しました。')}>本人確認済みにする</button>
              <button type="button" onClick={()=>persist({...draft,entries:draft.entries.filter(row=>row.id!==item.id)},'保留中の記録を取り消しました。')}>保留を取り消す</button>
            </div>}
            <span>{item.kind === 'receipt' ? '' : '−'}{yen(item.amountYen)}</span>
          </div>)}
        </div>}
      </section>
    </div>

    <section className={creator.section}>
      <h3>成果CSVを読み込む（任意）</h3>
      <p className={creator.caption}>ASPのCSVはこの端末で集計し、最新の1つだけをスナップショットとして置き換えます。CSV本体は収支ファイルに保存せず、承認額は入金ではなく別の承認記録として表示します。保留額は数えません。</p>
      <textarea value={csv} onChange={event => {setCsv(event.target.value);setAffiliatePreview(null);}} placeholder="日付,クリック,発生,承認,承認報酬\n2027-01-02,10,2,1,800" aria-label="成果CSV" />
      <div className={creator.fields}>
        <Select label="成果の区分（本人が選ぶ）" options={{ direct: BUCKET_LABELS.direct, company: BUCKET_LABELS.company }} value={affiliateBucket} set={setAffiliateBucket} />
        <label>成果CSVの証拠参照<input value={affiliateProofRef} maxLength={160} onChange={event => setAffiliateProofRef(event.target.value)} placeholder="例　asp-2027-01" /></label>
      </div>
      <div className={story.row}>
        <button type="button" onClick={importCsv}>CSVを端末内で読む</button>
        <button type="button" className={story.primary} disabled={!affiliatePreview} onClick={saveAffiliate}>最新の集計に置き換えて保存</button>
      </div>
      {affiliatePreview && <div className={creator.result}>
        <strong>読み取り結果（保存前）</strong>
        <div className={creator.line}><span>形式・行数</span><span>{affiliatePreview.format}・{affiliatePreview.rows}行</span></div>
        <div className={creator.line}><span>承認額（承認記録。入金に加算しない）</span><span>{yen(affiliatePreview.approvedYen)}</span></div>
        <div className={creator.line}><span>保留額（加算しない）</span><span>{yen(affiliatePreview.pendingYen)}</span></div>
      </div>}
      {draft.affiliate && <div className={creator.caption}>現在の承認記録: {draft.affiliate.proofRef} / {draft.affiliate.bucket === 'direct' ? '本人へ直接' : '会社受取'} / 承認 {yen(draft.affiliate.results.approvedYen)}（入金合計には含めず、新しいCSVを保存すると置換）</div>}
    </section>
  </section>;
}
