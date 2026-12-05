'use client';
/**
 * 「仕事・配給」の運営の道具（審査者だけに出る。画面のラベルはNoahの言語設定に従う。docs/services/noah-work-share.md）。
 * 営業の Agent（公開の募集を読む → 条件を確かめる → 提案の下書き）→ 受けた仕事を記録して人と端末に分ける → 検収 → 納品の記録 → 台帳。
 * 端末の計算は、みんなの計算（/noah/shared-compute）へ送る。受けて分けるのは、会社で受けてよい根拠（task 156）がある売り場だけ。
 * 応募と送信はしない（下書きをコピーして、本人が売り場で確かめてから送る。許可の後）。お金は動かさない。
 */
import { useState, type SubmitEvent } from 'react';
import { WORK_KINDS, WORK_KIND_LABELS, type WorkKind } from '@/lib/noah-work-share-view';
import { useNoahLocale } from './noah-locale';
import unified from './noah-unified.module.css';
import styles from './noah-work-share.module.css';

type Condition = { state: string; note: string };
type Draft = {
  posting: { id: string; url: string | null; title: string } & Record<string, unknown>;
  offerId: string | null;
  offerName: string | null;
  decision: 'draft' | 'skip' | 'hold';
  reasons: string[];
  conditions: {
    budget: Condition & { minYen: number | null; maxYen: number | null; proposeYen: number | null };
    deadline: Condition & { closesOn: string | null; wishOn: string | null; deliverOn: string | null };
    split: Condition;
    ai: Condition;
  };
  capacity: { fits: boolean; people: number; humanFree: number; computeFree: number; needHuman: number; needLots: number; reasons: string[] };
  deviceSteps: boolean;
  proposal: { text: string; priceYen: number; deliverOn: string } | null;
};
type Order = {
  id: string;
  state: 'accepted' | 'reviewed' | 'delivered' | 'cancelled';
  revision: number;
  title: string;
  orderRef: string;
  offerName: string;
  postingUrl: string | null;
  outputDigest: string | null;
  cancelReason: string | null;
  input: { rows: number; keptRows: number; removedDuplicates: number };
  lots: { lot: number; attempt: number; status: string; verified: boolean; verifiedBy: string | null; devices: string[] }[];
  tasks: { total: number; answered: number };
  questions: { taskId: string; question: string; options: string[]; pass: string }[];
  review: { passed: boolean; reasons: string[]; split: string[]; waiting: string[] } | null;
  ledger: { reference: string; kind: WorkKind; member: string; device: string | null; units: number }[];
  totals: Record<WorkKind, number>;
};
export type WorkShareOperatorView = {
  capacity: { people: number; humanFree: number; computePeople: number; computeFree: number };
  /** みんなの計算（受け付けているか・運営の計算枠の残り・1 つの塊の値段・1 つの塊に要る端末の数）。 */
  pool: { open: boolean; points: number; lotCost: number; replication: number };
  /** 売り場で受けた仕事を会社で受けて参加者に分けてよい根拠（task 156。無い時は text が null）。 */
  basis: { channel: string; text: string | null; source: string | null };
  search: boolean;
  company: string;
  orders: Order[];
};
type Send = (body: Record<string, unknown>) => Promise<Record<string, unknown> | null>;

const DECISIONS = { draft: '下書きを作った', skip: '見送り', hold: '保留（空き容量が足りない）' } as const;
const STATES = { accepted: '進行中', reviewed: '検収済み', delivered: '納品済み', cancelled: '取り消し' } as const;
const LOT_STATES: Record<string, string> = {
  missing: '未送信', open: 'みんなの計算で計算・検収中', verified: '検収済み', failed: '期限までに通らなかった（送り直せます）', cancelled: '取り消し',
};
const VERIFIED_BY: Record<string, string> = { quorum: '持ち主の違う端末が一致', referee: 'クラウドの参照計算で判定' };
const CHECKS = [
  { question: '依頼の条件（列・形式）どおりになっていますか', pass: 'はい' },
  { question: '消すべき重複が残っていませんか（残っていなければ「はい」）', pass: 'はい' },
  { question: '文字化けや崩れた行はありませんか（無ければ「はい」）', pass: 'はい' },
];
const OPTIONS = 'はい,いいえ,わからない';

const CONDITION_LABELS: Record<string, string> = {
  ok: '合う', ng: '合わない', unconfirmed: '未確認', yes: '分けてよい', no: '分けない', allowed: '使ってよい', not_allowed: '使わない',
};

/** フォームの文字の欄を読む（ファイルの欄は無いので、文字でない値は空として扱う）。 */
function field(values: FormData, name: string) {
  const value = values.get(name);
  return typeof value === 'string' ? value : '';
}

function ConditionRow({ label, condition, detail }: { label: string; condition: Condition; detail?: string }) {
  const { t } = useNoahLocale();
  return <div><dt>{t(label)}</dt><dd><span className={styles.chip} data-state={condition.state}>{t(CONDITION_LABELS[condition.state] ?? condition.state)}</span> {condition.note}{detail ? `（${detail}）` : ''}</dd></div>;
}

function DraftCard({ draft, busy, send, onOrder, canAccept }: { draft: Draft; busy: boolean; send: Send; onOrder: (view: WorkShareOperatorView) => void; canAccept: boolean }) {
  const [copied, setCopied] = useState(false);
  const { t } = useNoahLocale();
  const { budget, deadline, split, ai } = draft.conditions;
  function accept(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const questions = CHECKS.map((_, index) => ({
      question: field(values, `q${index}`),
      options: field(values, `o${index}`).split(',').map((option) => option.trim()).filter(Boolean),
      pass: field(values, `p${index}`).trim(),
    })).filter((item) => item.question.trim());
    void send({
      action: 'accept', posting: draft.posting, orderRef: field(values, 'orderRef').trim(),
      answers: { ai: values.get('ai') === 'on', split: values.get('split') === 'on', inputPublic: values.get('public') === 'on' },
      csv: field(values, 'csv'), questions, finder: field(values, 'finder').trim(),
    }).then((result) => { if (result?.operator) onOrder(result.operator as WorkShareOperatorView); });
  }
  return <li className={styles.card}>
    <header className={styles.taskHead}>
      <strong>{draft.posting.url ? <a href={draft.posting.url} target="_blank" rel="noreferrer">{draft.posting.title}</a> : draft.posting.title}</strong>
      <span className={styles.chip} data-state={draft.decision}>{t(DECISIONS[draft.decision])}</span>
    </header>
    <p className={unified.meta}>{t('型')}: {draft.offerName ?? t('当たる型なし')} · {t('受注の前の空き容量: 人の確認 {humanFree} 件（{people} 人）', { humanFree: draft.capacity.humanFree, people: draft.capacity.people })} · {t('端末の計算 {count} 件', { count: draft.capacity.computeFree })}</p>
    <dl className={styles.conditions}>
      <ConditionRow label="予算" condition={budget} detail={budget.maxYen !== null ? t('価格 {min}〜{max} 円', { min: budget.minYen ?? '?', max: budget.maxYen }) : undefined} />
      <ConditionRow label="期限" condition={deadline} detail={[deadline.closesOn && t('締切 {date}', { date: deadline.closesOn }), deadline.wishOn && t('希望 {date}', { date: deadline.wishOn })].filter(Boolean).join('・') || undefined} />
      <ConditionRow label="分けて処理" condition={split} />
      <ConditionRow label="AI" condition={ai} />
    </dl>
    {draft.decision !== 'draft' && <ul className={unified.meta}>{draft.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
    {draft.proposal && <>
      <label className={styles.form}>{t('提案の下書き（{price}円 · 納品 {date}）', { price: draft.proposal.priceYen.toLocaleString('ja-JP'), date: draft.proposal.deliverOn })}
        <textarea readOnly rows={10} value={draft.proposal.text} />
      </label>
      <p className={unified.meta}>{t('応募と送信はしません。下書きをコピーし、本人が売り場で確かめてから送ります（許可の後）。')}</p>
      <div className={unified.actions}>
        <button type="button" className={unified.secondary} onClick={() => void navigator.clipboard?.writeText(draft.proposal!.text).then(() => setCopied(true), () => setCopied(false))}>{copied ? t('コピーしました') : t('下書きをコピー')}</button>
      </div>
    </>}
    {draft.decision === 'draft' && draft.deviceSteps && !canAccept && <p className={unified.meta}>{t('受けて人と端末に分けるには、会社で受けてよい根拠（task 156）と、みんなの計算の受け付けが要ります。今は下書きまでです。')}</p>}
    {draft.decision === 'draft' && draft.deviceSteps && canAccept && <details className={styles.details}>
      <summary>{t('受けた仕事を記録して、人と端末に分ける')}</summary>
      <form className={styles.form} onSubmit={accept}>
        <label>{t('売り場の取引番号')}<input name="orderRef" required minLength={3} maxLength={60} pattern="[A-Za-z0-9][A-Za-z0-9_\x2D]{2,59}" autoComplete="off" /></label>
        <fieldset className={styles.consent}>
          <legend>{t('依頼者の答え（売り場のやり取りで確かめた事だけ）')}</legend>
          <label className={styles.check}><input type="checkbox" name="ai" />{t('AIの使用を認めた')}</label>
          <label className={styles.check}><input type="checkbox" name="split" />{t('分けて処理してよいと答えた')}</label>
          <label className={styles.check}><input type="checkbox" name="public" />{t('資料は参加者に見せてよいと答えた（個人情報・秘密を含まない）')}</label>
        </fieldset>
        <label>{t('依頼のCSV（64 KiBまで。受けた時だけ使い、端末の計算が検証を通ったら消します）')}<textarea name="csv" rows={6} required /></label>
        {CHECKS.map((check, index) => <fieldset key={check.question} className={styles.consent}>
          <legend>{t('人の確認 {index}', { index: index + 1 })}</legend>
          <label>{t('問い')}<input name={`q${index}`} defaultValue={check.question} maxLength={300} /></label>
          <label>{t('選択肢（, で区切る）')}<input name={`o${index}`} defaultValue={OPTIONS} /></label>
          <label>{t('合格の答え')}<input name={`p${index}`} defaultValue={check.pass} maxLength={80} /></label>
        </fieldset>)}
        <label>{t('案件を見つけた人の確認コード（任意）')}<input name="finder" autoComplete="off" placeholder="owner-v1:…" /></label>
        <div className={unified.actions}><button className={unified.primary} disabled={busy}>{t('受注を記録して、人と端末に分ける')}</button></div>
      </form>
    </details>}
  </li>;
}

function OrderCard({ order, busy, send, onView }: { order: Order; busy: boolean; send: Send; onView: (view: WorkShareOperatorView) => void }) {
  const [reason, setReason] = useState('');
  const [delivered, setDelivered] = useState(false);
  const { t } = useNoahLocale();
  const run = (body: Record<string, unknown>) => void send(body).then((result) => { if (result?.operator) onView(result.operator as WorkShareOperatorView); });
  const verified = order.lots.filter((lot) => lot.verified).length;
  const pending = order.review ? [...order.review.split, ...order.review.waiting] : [];
  return <li className={styles.card}>
    <header className={styles.taskHead}>
      <strong>{order.postingUrl ? <a href={order.postingUrl} target="_blank" rel="noreferrer">{order.title}</a> : order.title}</strong>
      <span className={styles.chip} data-state={order.state}>{t(STATES[order.state])}</span>
    </header>
    <p className={unified.meta}>{t('取引 {orderRef} · {offerName} · 行 {rows}（重複を消して {keptRows}）', { orderRef: order.orderRef, offerName: order.offerName, rows: order.input.rows, keptRows: order.input.keptRows })}</p>
    <p>{t('端末の計算: {verified}/{lots} 件が検証済み · 人の確認: {answered}/{total} 件の答え', { verified, lots: order.lots.length, answered: order.tasks.answered, total: order.tasks.total })}</p>
    <ul className={styles.lots}>{order.lots.map((lot) => <li key={lot.lot}>
      {t('塊')} {lot.lot}: {t(LOT_STATES[lot.status] ?? lot.status)}{lot.attempt > 1 ? `（${t('{attempt} 回目', { attempt: lot.attempt })}）` : ''}
      {lot.verifiedBy ? ` · ${t(VERIFIED_BY[lot.verifiedBy] ?? lot.verifiedBy)}` : ''}{lot.devices.length ? ` · ${t('端末')} ${lot.devices.join('・')}` : ''}
    </li>)}</ul>
    {order.review && !order.review.passed && order.review.reasons.length > 0 && <ul className={unified.meta}>{order.review.reasons.map((item) => <li key={item}>{item}</li>)}</ul>}
    {order.state === 'accepted' && pending.map((taskId) => {
      const question = order.questions.find((item) => item.taskId === taskId);
      return question ? <div key={taskId} className={styles.decide}>
        <p>{t('会社の担当が決める問い: {question}', { question: question.question })}</p>
        <div className={unified.actions}>{question.options.map((option) => <button key={option} type="button" className={unified.secondary} disabled={busy} onClick={() => run({ action: 'decide', orderId: order.id, taskId, option })}>{option}</button>)}</div>
      </div> : null;
    })}
    <div className={unified.actions}>
      {order.state === 'accepted' && <>
        <button type="button" className={unified.secondary} disabled={busy} onClick={() => run({ action: 'resend', orderId: order.id })}>{t('計算を送り直す')}</button>
        <button type="button" className={unified.primary} disabled={busy} onClick={() => run({ action: 'review', orderId: order.id, revision: order.revision })}>{t('検収する')}</button>
      </>}
      {order.state === 'reviewed' && <a className={unified.secondary} href={`/api/noah/work-share?output=${order.id}`}>{t('納品物（CSV）を開く')}</a>}
    </div>
    {order.state === 'reviewed' && order.outputDigest && <div className={styles.form}>
      <label className={styles.check}><input type="checkbox" checked={delivered} onChange={(event) => setDelivered(event.target.checked)} />{t('売り場で正式に納品した（納品はこの画面からは送りません）')}</label>
      <div className={unified.actions}><button type="button" className={unified.primary} disabled={busy || !delivered} onClick={() => run({ action: 'deliver', orderId: order.id, revision: order.revision, outputDigest: order.outputDigest, delivered })}>{t('納品を記録して、貢献を台帳に残す')}</button></div>
    </div>}
    {(order.state === 'accepted' || order.state === 'reviewed') && <div className={styles.form}>
      <label>{t('取り消す理由')}<input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={200} /></label>
      <div className={unified.actions}><button type="button" className={unified.secondary} disabled={busy || reason.trim().length < 2} onClick={() => run({ action: 'cancel', orderId: order.id, revision: order.revision, reason })}>{t('この仕事を取り消す')}</button></div>
    </div>}
    {order.state === 'cancelled' && order.cancelReason && <p className={unified.meta}>{t('取り消した理由: {reason}', { reason: order.cancelReason })}</p>}
    {order.ledger.length > 0 && <table className={styles.ledger}>
      <caption>{t('貢献の台帳（{totals}。単価は未定）', { totals: WORK_KINDS.map((kind) => `${t(WORK_KIND_LABELS[kind])} ${order.totals[kind]}`).join(' · ') })}</caption>
      <thead><tr><th scope="col">{t('種類')}</th><th scope="col">{t('参加者')}</th><th scope="col">{t('端末')}</th><th scope="col">{t('量')}</th></tr></thead>
      <tbody>{order.ledger.map((line) => <tr key={line.reference}><td>{t(WORK_KIND_LABELS[line.kind])}</td><td>{line.member}</td><td>{line.device ?? '—'}</td><td>{line.units}</td></tr>)}</tbody>
    </table>}
  </li>;
}

export default function NoahWorkShareOperator({ view, busy, send, onView }: { view: WorkShareOperatorView; busy: boolean; send: Send; onView: (view: WorkShareOperatorView) => void }) {
  const { t } = useNoahLocale();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [seen, setSeen] = useState<string[]>([]);
  const [scan, setScan] = useState('');

  async function search() {
    const result = await send({ action: 'search', seen });
    if (!result) return;
    const items = (result.results as { requestId: string; draft?: Draft; error?: string }[]) ?? [];
    setDrafts(items.flatMap((item) => (item.draft ? [item.draft] : [])));
    setSeen((current) => [...new Set([...current, ...items.map((item) => item.requestId)])].slice(-200));
    setScan(t('公開の一覧 {scanned} 件（受付中 {open} 件）から {count} 件を読みました。{errors}', {
      scanned: String(result.scanned), open: String(result.open), count: items.length,
      errors: items.filter((item) => item.error).map((item) => item.error).join(' '),
    }));
  }
  function paste(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const text = field(values, 'text');
    const url = field(values, 'url').trim();
    const source = text.trimStart().startsWith('<') ? { kind: 'page', html: text, url } : { kind: 'text', text, url };
    void send({ action: 'draft', source }).then((result) => { if (result?.draft) setDrafts([result.draft as Draft]); });
  }

  return <section className={styles.operator} aria-labelledby="work-share-operator">
    <h2 id="work-share-operator">{t('運営: 仕事を取ってくるAgentと、受けた仕事')}</h2>
    <p>{t('受注の前の空き容量: 人の確認 {humanFree} 件（{people} 人）', { humanFree: view.capacity.humanFree, people: view.capacity.people })} · {view.pool.open
      ? t('みんなの計算: 今動いている端末の持ち主 {people} 人（1 つの塊に {replication} 人要る）· 計算枠の残り {points}（1 つの塊 {lotCost}。今送れる塊 {free} 個）', {
        people: view.capacity.computePeople, replication: view.pool.replication, points: view.pool.points, lotCost: view.pool.lotCost, free: view.capacity.computeFree,
      })
      : t('みんなの計算が依頼を受け付けていません（NOAH_COMPUTE_POOL）')}</p>
    <p className={unified.meta}>{view.basis.text
      ? t('会社で受けて参加者に分ける根拠（{channel}）: {text}（{source}）', { channel: view.basis.channel, text: view.basis.text, source: view.basis.source ?? '' })
      : t('会社で受けて参加者に分ける根拠（{channel}）は、まだありません。売り場の規約の文を確かめるまで（task 156）、受けた仕事を記録して分ける事はできません。下書きまでは作れます。', { channel: view.basis.channel })}</p>
    <section className={styles.card}>
      <h3>{t('仕事を取ってくるAgent')}</h3>
      <p className={unified.meta}>{t('公開の募集を読み、予算・期限・分けて処理してよいか・AIの可否を確かめ、受注の前の空き容量に収まる物だけ下書きを作ります。応募と送信はしません。提案の名乗りは「{company}」です。', { company: view.company })}</p>
      {view.search
        ? <div className={unified.actions}><button type="button" className={unified.primary} disabled={busy} onClick={() => void search()}>{t('ココナラの公開の募集を探す')}</button></div>
        : <p className={unified.meta}>{t('公開の募集を読む設定（NOAH_WORK_SHARE_PUBLIC_READ）はまだありません。募集の頁を開き、文字をコピーして貼り付けてください。')}</p>}
      {scan && <output className={`${unified.meta} ${styles.scanned}`}>{scan}</output>}
      <form className={styles.form} onSubmit={paste}>
        <label>{t('募集のURL')}<input name="url" type="url" required placeholder="https://coconala.com/requests/…" /></label>
        <label>{t('募集の文面（頁の文字をコピー）か、保存した頁の HTML')}<textarea name="text" rows={5} required /></label>
        <div className={unified.actions}><button className={unified.secondary} disabled={busy}>{t('条件を確かめて下書きを作る')}</button></div>
      </form>
      {drafts.length > 0 && <ul className={styles.tasks}>{drafts.map((draft) => <DraftCard key={draft.posting.id} draft={draft} busy={busy} send={send} onOrder={onView} canAccept={!!view.basis.text && view.pool.open} />)}</ul>}
    </section>
    <section>
      <h3>{t('受けた仕事')}</h3>
      {view.orders.length === 0
        ? <p className={unified.meta}>{t('まだ受けた仕事はありません。')}</p>
        : <ul className={styles.tasks}>{view.orders.map((order) => <OrderCard key={order.id} order={order} busy={busy} send={send} onView={onView} />)}</ul>}
    </section>
  </section>;
}
