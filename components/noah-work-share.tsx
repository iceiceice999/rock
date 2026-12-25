'use client';
/**
 * 「仕事・配給」の画面（アカウントメニュー → 計算資源共有。docs/services/noah-work-share.md）。
 * 仕事に参加する・スマホで参加する・仕事と配給の記録を、同じ管理画面のタブで切り替える（2026-12-03 の本人の指示）。
 * 額は出さない（単価は、配り方の決め事が決まってから）。運営（審査者）には、記録のタブに運営の道具を出す。
 */
import { useCallback, useEffect, useState, type SubmitEvent } from 'react';
import Link from 'next/link';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { WORK_KINDS, WORK_KIND_LABELS, WORK_LIMITS, type WorkKind, type WorkShareView } from '@/lib/noah-work-share-view';
import { useNoahLocale } from './noah-locale';
import NoahWorkShareOperator, { type WorkShareOperatorView } from './noah-work-share-operator';
import unified from './noah-unified.module.css';
import styles from './noah-work-share.module.css';

type Task = {
  taskId: string;
  orderId: string;
  title: string;
  deliverable: string;
  question: string;
  options: string[];
  answer: string | null;
  state: 'preparing' | 'ready' | 'answered' | 'closed';
  material: { text: string; shownRows: number; totalRows: number } | null;
};
type LedgerLine = { orderId: string; title: string; state: 'accepted' | 'reviewed' | 'delivered' | 'cancelled'; kind: WorkKind; device: string | null; units: number };
type View = {
  open: boolean;
  signedIn: boolean;
  reviewerPreview?: boolean;
  reviewer?: boolean;
  ownerScope?: string;
  consentVersion?: string;
  member?: { humanCapacity: number; consentCurrent: boolean } | null;
  devices?: number;
  tasks?: Task[];
  ledger?: LedgerLine[];
  totals?: Record<WorkKind, number>;
  operator?: WorkShareOperatorView;
};

const endpoint = '/api/noah/work-share';
const TASK_STATES = { preparing: '材料の準備中', ready: '答えられます', answered: '答えました', closed: '締め切りました' } as const;
const ORDER_STATES = { accepted: '進行中', reviewed: '検収済み', delivered: '納品済み', cancelled: '取り消し' } as const;
const KIND_NOTES: Record<WorkKind, string> = {
  compute: 'みんなの計算の検収で、あなたの端末の結果が採用された塊の数。',
  human: '多数側だった答えの数。答えが割れた問いは、答えた全員の分。',
  referral: '見つけて運営に知らせた案件を、受けた数。',
  judgment: '条件を確かめて受けた・検収した・割れた問いを決めた数。',
};

/** 1 件の仕事ごとに、自分の行をまとめる。 */
function groupLedger(lines: readonly LedgerLine[]) {
  const orders = new Map<string, { title: string; state: LedgerLine['state']; lines: LedgerLine[] }>();
  for (const line of lines) {
    const entry = orders.get(line.orderId) ?? { title: line.title, state: line.state, lines: [] };
    entry.lines.push(line);
    orders.set(line.orderId, entry);
  }
  return [...orders.entries()];
}

export default function NoahWorkShare({ view }: { view: WorkShareView }) {
  const { t, locale } = useNoahLocale();
  const number = new Intl.NumberFormat(locale);
  const [state, setState] = useState<View | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [agreed, setAgreed] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(endpoint, { cache: 'no-store', signal });
      if (!response.ok) throw Error(String(response.status));
      setState((await response.json()) as View);
      setFailed(false);
    } catch {
      if (!signal?.aborted) setFailed(true);
    }
  }, [setState]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => void load(controller.signal), 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [load]);

  /** 参加者の操作（参加・答え）。運営の道具も、同じ送り方を使う。 */
  const send = useCallback(async (body: Record<string, unknown>) => {
    const scope = state?.ownerScope;
    if (!scope) return null;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope },
        body: JSON.stringify(body),
      });
      const next = (await response.json()) as View & { error?: string };
      if (!response.ok) {
        setNotice(next.error ?? t('読み込めませんでした。もう一度試してください。'));
        return null;
      }
      return next as Record<string, unknown>;
    } catch {
      setNotice(t('読み込めませんでした。もう一度試してください。'));
      return null;
    } finally {
      setBusy(false);
    }
  }, [state?.ownerScope, t]);

  async function act(body: Record<string, unknown>) {
    const next = await send(body);
    if (next && 'signedIn' in next) setState(next as unknown as View);
  }

  function join(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    void act({
      action: 'join',
      humanCapacity: Number(values.get('human')),
      consentVersion: state?.consentVersion,
    });
  }

  if (!state) {
    return <section className={styles.view}>
      {failed ? <p role="alert" className={unified.error}>{t('読み込めませんでした。もう一度試してください。')}</p> : <p className={unified.meta}>{t('読み込んでいます…')}</p>}
    </section>;
  }
  if (!state.signedIn) {
    return <section className={styles.view}>
      <p>{t('Noah用eSIMで接続すると、仕事に参加して、自分の貢献の記録を見られます。')}</p>
      <div className={unified.actions}><Link className={unified.primary} href={noahEsimAccessHref(`/noah/shared-compute?view=${view}#work-share-content`)}>{t('eSIMの利用案内')}</Link></div>
    </section>;
  }
  if (!state.open) {
    return <section className={styles.view}>
      <h2>{t('仕事に参加する入口は、準備しています')}</h2>
      <p>{t('運営の「仕事を取ってくるAgent」が取ってきた仕事を、参加した人と端末で分けて進める仕組みです。始まる時に、ここでお知らせします。')}</p>
    </section>;
  }

  const member = state.member ?? null;
  const tasks = state.tasks ?? [];
  const totals = state.totals ?? { compute: 0, human: 0, referral: 0, judgment: 0 };
  return <section className={styles.view}>
    {state.reviewerPreview && <p className={styles.preview}>{t('運営の確認用に表示しています（まだ一般には開いていません）')}</p>}
    {notice && <p role="alert" className={unified.error}>{notice}</p>}

    {view === 'join' && <>
      <p className={styles.lead}>{t('運営の「仕事を取ってくるAgent」が取ってきた仕事を、参加した人の確認と、参加した端末の計算に分けて進めます。')}</p>
      <section className={styles.card} aria-labelledby="work-share-capacity">
        <h2 id="work-share-capacity">{member ? t('引き受ける件数') : t('仕事に参加する')}</h2>
        <form className={styles.form} onSubmit={join}>
          <label>{t('一度に引き受ける確認の件数')}
            <input name="human" type="number" inputMode="numeric" min={0} max={WORK_LIMITS.humanCapacity} required defaultValue={member?.humanCapacity ?? 5} key={`human-${member?.humanCapacity ?? 'new'}`} />
          </label>
          <p className={unified.meta}>{t('次の仕事をどれだけ受けるかは、参加している全員の空いている確認の件数と、みんなの計算で動いている端末で決めます。端末の計算は、みんなの計算に端末を登録した人に回ります。')}</p>
          {(!member || !member.consentCurrent) && <fieldset data-eye-lock="consent" className={styles.consent}>
            <legend>{t('参加する前に読んでください')}</legend>
            <ul>
              <li>{t('依頼者が「参加者に見せてよい」と答えた資料だけを見ます。個人情報や秘密を含む仕事は回しません。')}</li>
              <li>{t('答えと端末の計算の結果は、仕事ごとに記録します。計算は、みんなの計算の検収に通った物だけを数えます（持ち主の違う端末の結果が一致した物か、クラウドの参照計算と同じだった物）。')}</li>
              <li>{t('配給（お金や品物）への反映は、配り方の決め事が決まるまで行いません。今は、貢献の記録だけです。')}</li>
            </ul>
            <label className={styles.check}><input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />{t('読んで同意しました')}</label>
          </fieldset>}
          <div className={unified.actions}>
            <button className={unified.primary} disabled={busy || ((!member || !member.consentCurrent) && !agreed)}>{member ? t('件数を保存する') : t('参加する')}</button>
            {member && <button type="button" className={unified.secondary} disabled={busy} onClick={() => void act({ action: 'leave' })}>{t('参加をやめる')}</button>}
          </div>
        </form>
        {member && <label className={styles.code}>{t('あなたの確認コード（案件を見つけて運営に知らせる時に、一緒に伝えます）')}
          <input value={state.ownerScope ?? ''} readOnly onFocus={(event) => event.currentTarget.select()} />
        </label>}
      </section>

      <section aria-labelledby="work-share-tasks">
        <h2 id="work-share-tasks">{t('あなたに届いた確認')}</h2>
        {tasks.length === 0
          ? <p className={unified.meta}>{t('今、届いている確認はありません。')}</p>
          : <ul className={styles.tasks}>
            {tasks.map((task) => <li key={task.taskId} className={styles.card}>
              <header className={styles.taskHead}>
                <strong>{task.title}</strong>
                <span className={styles.chip} data-state={task.state}>{t(TASK_STATES[task.state])}</span>
              </header>
              <p className={styles.question}>{task.question}</p>
              {task.state === 'ready' && task.material && <figure className={styles.material}>
                <figcaption>{t('材料（納品物の頭の部分。全 {total} 行のうち {shown} 行）', { total: task.material.totalRows, shown: task.material.shownRows })}</figcaption>
                <pre>{task.material.text}</pre>
              </figure>}
              {task.state === 'preparing' && <p className={unified.meta}>{t('端末の計算が終わると、材料が出て、答えられるようになります。')}</p>}
              {task.state === 'ready' && <div className={unified.actions}>
                {task.options.map((option) => <button key={option} type="button" className={unified.secondary} disabled={busy} onClick={() => void act({ action: 'answer', taskId: task.taskId, option })}>{option}</button>)}
              </div>}
              {task.answer !== null && <p className={unified.meta}>{t('あなたの答え: {answer}', { answer: task.answer })}</p>}
            </li>)}
          </ul>}
      </section>
    </>}

    {view === 'phone' && <>
      <section className={styles.card}>
        <h2>{t('確認は、スマホで答えられます')}</h2>
        <p>{t('この画面は、スマホのブラウザでそのまま使えます。届いた確認に、1件30秒ほどで答えます。')}</p>
        <div className={unified.actions}><Link className={unified.secondary} href="/noah/shared-compute?view=join#work-share-content">{t('届いた確認を見る')}</Link></div>
      </section>
      <section className={styles.card}>
        <h2>{t('端末の計算は、みんなの計算に登録した端末が引き受けます')}</h2>
        <p>{t('スマホとパソコンは、みんなの計算の画面で「{join}」を押すと、その画面を開いて見えている間だけ計算します（充電中で、Wi-Fiなどにつながっている時）。iPhoneも同じです。', { join: t('同意して参加する') })}</p>
        <p>{t('MacとLinuxは、参加プログラムを使うと、画面を閉じても動きます。Androidのアプリの新しい手順は、まだです（今はブラウザーで参加します）。')}</p>
        <p>{t('計算は、みんなの計算の検収で採用された結果だけを数えます。持ち主の違う端末の結果が一致すると、採用されます。結果が食い違った時や、1台しか返さなかった時は、クラウドの参照計算と同じ結果が採用されます。端末の電気代と通信は、参加する人の負担です。')}</p>
        <p className={styles.count}>{t('みんなの計算に登録した端末: {count} 台', { count: number.format(state.devices ?? 0) })}</p>
        <div className={unified.actions}><Link className={unified.primary} href="/noah/shared-compute#pool-join">{t('みんなの計算の画面で端末を登録する')}</Link></div>
      </section>
    </>}

    {view === 'ledger' && <>
      <section aria-labelledby="work-share-totals">
        <h2 id="work-share-totals">{t('あなたの貢献')}</h2>
        <dl className={styles.totals}>
          {WORK_KINDS.map((kind) => <div key={kind}>
            <dt>{t(WORK_KIND_LABELS[kind])}</dt>
            <dd>{totals[kind]}</dd>
            <p className={unified.meta}>{t(KIND_NOTES[kind])}</p>
          </div>)}
        </dl>
        <p className={styles.note}>{t('配給（お金や品物）への反映は、配り方の決め事が決まってからです。今は、誰がどれだけ貢献したかの記録だけを残しています。単価も、まだ決めていません。')}</p>
      </section>
      <section aria-labelledby="work-share-orders">
        <h2 id="work-share-orders">{t('仕事ごとの記録')}</h2>
        {(state.ledger ?? []).length === 0
          ? <p className={unified.meta}>{t('まだ記録はありません。仕事が納品されるか取り消されると、採用された分がここに出ます。')}</p>
          : <ul className={styles.tasks}>
            {groupLedger(state.ledger ?? []).map(([orderId, order]) => <li key={orderId} className={styles.card}>
              <header className={styles.taskHead}><strong>{order.title}</strong><span className={styles.chip}>{t(ORDER_STATES[order.state])}</span></header>
              <ul className={styles.lines}>
                {order.lines.map((line) => <li key={`${line.kind}-${line.device ?? ''}`}>
                  <span>{t(WORK_KIND_LABELS[line.kind])}{line.device ? ` · ${t('端末 {device}', { device: line.device })}` : ''}</span>
                  <strong>{line.units}</strong>
                </li>)}
              </ul>
            </li>)}
          </ul>}
      </section>
      {state.reviewer && state.operator && <NoahWorkShareOperator view={state.operator} busy={busy} send={send} onView={(operator) => setState((current) => (current ? { ...current, operator } : current))} />}
    </>}
  </section>;
}
