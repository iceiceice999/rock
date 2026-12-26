'use client';
import { useNoahLocale } from './noah-locale';
/**
 * つないだ相手の道具を選び、入力欄を埋めて、頼む。
 * - 道具の定義は保存していないので、開くたびに、相手から読む（GET /api/noah/connect/[id]/tools）。同じ接続については、5 分間、この画面が読んだ値を使う。
 * - 入力欄は、道具の定義から作った物（lib/noah-form.ts の noahToolForm）。値の検査は、API と同じ関数（noahFormArgs）で、送る前にも行う。
 * - 読み取りだけと宣言されていない道具は、最初の「頼む」では送らない。入力の一覧を見せて、「確かめて頼む」で送る。
 * - 「頼む」の上に、必ず、送り先（入力が送られる host）を出す。送った後も、欄の値は残す（少し変えて、もう一度頼める）。
 * 名前と説明は、提供者が書いた文のまま、文字として出す。頼めるかどうかを決めるのは、いつも API の側。
 * 仕様: docs/noah/spec-87-tool-agent.md の 11.3・11.5。
 */
import { NoahDelegationPicker } from './noah-profile';
import type { DelegationMode } from '@/lib/noah-profile-contract';
import {noahOperationLabel,noahInputLabel,noahChoiceLabel} from '@/lib/noah-operation-labels';
import NoahLoading from './noah-loading';
import { useEffect, useId, useRef, useState } from 'react';
import {
  NOAH_ASK_TEXT, noahAskOmittedText, noahConfirmRows, noahFieldInitial, noahFilterTools, noahFormInput, noahScreenKind, noahToolMarks,
  type NoahAskTool, type NoahFieldValue,
} from '@/lib/noah-ask-view';
import { noahFormArgs, type NoahFormField, type NoahToolForm } from '@/lib/noah-form';
import { NOAH_READY_TEXT } from '@/lib/noah-ready-view';
import type { NoahDetailStarter } from '@/lib/noah-detail-starter';
import { noahPanelAskHold, noahPanelAsksWatch, noahPanelRunFromAsk, noahPanelRunStarted, noahPanelSign, type NoahPanelSign } from '@/lib/noah-work-panels';
import { readNoahConnectMenu, keepNoahConnectMenu, forgetNoahConnectMenu } from '@/lib/noah-connect-menu';
import { withNoahCapacityRetry } from '@/lib/noah-capacity';
import NoahCapacityWait from './noah-capacity-wait';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { NoahWorkPanels } from './noah-work-panels';
import base from './noah-service.module.css';
import styles from './noah-ready.module.css';

type ToolsReply = { host?: string; toolsSha256?: string; tools?: NoahAskTool[]; error?: string; ownerScope?: string; retry?: unknown; retryAfterSeconds?: unknown };
type Loaded = { state: 'loading' } | { state: 'ready'; host: string; tools: NoahAskTool[] } | { state: 'error'; message: string; retry: boolean };
type UsableForm = Extract<NoahToolForm, { usable: true }>;
async function readTools(path: string, ownerScope: string | null, signal: AbortSignal, onWait: (until: number | null) => void) {
  return withNoahCapacityRetry(async () => {
    const response = await fetch(path, { cache: 'no-store', signal });
    const body = await response.json() as ToolsReply;
    if (body.ownerScope && body.ownerScope !== ownerScope) return { status: 409, body: { error: NOAH_READY_TEXT.offline } as ToolsReply };
    return { status: response.status, body };
  }, { ownerScope, signal, onWait });
}

export default function NoahAsk({ agentId, agentName, connectionId, initialTool = null, starter = null, ownerScope, onUnusable, onAsked }: {
  agentId?: string; agentName?:string;
  connectionId: string;
  /** 最初に選んでおく道具の名前（棚のカードから来た時）。使えない道具なら、一覧を出す。 */
  initialTool?: string | null;
  starter?: NoahDetailStarter | null;
  ownerScope: string | null;
  /** 道具の一覧を開いた時に、その接続が使えなくなっていた（取り下げ・接続先の変更）。詳細の画面が、接続を読み直す。 */
  onUnusable: () => void;
  /** 依頼を受け付けた（下の「仕事」を読み直す）。 */
  onAsked: (askId: string) => void;
}) {
  const {t}=useNoahLocale();

  // 読んだ一覧は、何回目の読み取りの物かと一緒に持つ（「読み直す」を押したら、届くまでは「読み込み中」）。最初は、控えがあれば、それを使う。
  const [attempt, setAttempt] = useState(0);
  const [capacityAt, setCapacityAt] = useState<number | null>(null);
  const toolRequest = useRef<AbortController | null>(null);
  const [result, setResult] = useState<{ attempt: number; ownerScope: string | null; loaded: Loaded } | null>(() => {
    const kept = readNoahConnectMenu(connectionId, ownerScope);
    return kept ? { attempt: 0, ownerScope, loaded: { state: 'ready', host: kept.host, tools: kept.tools } } : null;
  });
  const [picked, setPicked] = useState<{ name: string | null; example: boolean } | null>(null), [word, setWord] = useState('');
  // この画面で、本人が確かめた道具（名前と、その時の定義の hash）。同じ道具を続けて頼む時に、確かめ直さない。
  const [confirmedHere] = useState(() => new Set<string>());
  const loaded: Loaded = result?.attempt === attempt && result.ownerScope === ownerScope ? result.loaded : { state: 'loading' };
  const waiting = loaded.state === 'loading';
  useEffect(() => {
    if (!waiting) return;
    const controller = new AbortController();
    toolRequest.current = controller;
    const done = (next: Loaded) => { if (!controller.signal.aborted) setResult({ attempt, ownerScope, loaded: next }); };
    void readTools(`/api/noah/connect/${connectionId}/tools`, ownerScope, controller.signal, setCapacityAt).then((response) => {
      const { body } = response;
      if (controller.signal.aborted) return;
      if (response.status === 200 && typeof body.host === 'string' && Array.isArray(body.tools)) {
        done({ state: 'ready', host: body.host, tools: body.tools });
        keepNoahConnectMenu(connectionId, ownerScope, { host: body.host, tools: body.tools });
        return;
      }
      // 409: その接続は、今は使えない（取り下げ・相手の許可・接続先の変更）。やり直しても同じなので、接続を読み直してもらう。
      if (response.status === 409 || response.status === 404) onUnusable();
      done({ state: 'error', message: body.error ?? NOAH_READY_TEXT.offline, retry: response.status !== 409 && response.status !== 404 });
    }).catch(() => done({ state: 'error', message: NOAH_READY_TEXT.offline, retry: true }));
    return () => { controller.abort(); toolRequest.current = null; setCapacityAt(null); };
    // 読むのは、まだ読んでいない時だけ（接続が変わった時は、部品ごと作り直す）。
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionId, ownerScope, attempt, waiting]);

  /** 道具の定義が変わっていた時: 控えを捨てて、読み直す。 */
  const reload = () => {
    forgetNoahConnectMenu(connectionId, ownerScope);
    setAttempt((n) => n + 1);
  };

  const tools = loaded.state === 'ready' ? loaded.tools : [], usable = tools.filter((tool) => tool.usable);
  // 使える道具が 1 つだけなら、一覧を出さずに、入力欄を出す。
  const only = usable.length === 1 ? usable[0] : null;
  const selection = picked?.example === Boolean(starter) ? picked.name : starter?.tool ?? initialTool;
  const current = only ?? usable.find((tool) => tool.name === selection) ?? null;
  const preset = starter && current?.name === starter.tool && loaded.state === 'ready' && loaded.host === starter.host ? starter : null;
  const shown = noahFilterTools(tools, word, (tool) => t(noahOperationLabel(tool.name)));

  return <section className={styles.section} aria-labelledby="noah-ask-tools">
    <h2 id="noah-ask-tools">{only ? t(noahOperationLabel(only.name)) : t(NOAH_ASK_TEXT.pick)}{loaded.state === 'ready' && !only ? <small>{tools.length} {t("個")}</small> : null}</h2>
    {loaded.state === 'loading' && capacityAt && <NoahCapacityWait until={capacityAt} onCancel={() => {
      toolRequest.current?.abort();
      setResult({ attempt, ownerScope, loaded: { state: 'error', message: t('待機を取り消しました。'), retry: true } });
    }} />}
    {loaded.state === 'loading' && !capacityAt && <p className={styles.quiet}><NoahLoading label={t("相手のサーバーから、道具の一覧を読んでいます…")} /></p>}
    {loaded.state === 'error' && <div className={styles.quiet} role="alert"><p>{loaded.message}</p>{loaded.retry && <button type="button" className={styles.secondary} onClick={() => setAttempt((n) => n + 1)}>{t("読み直す")}</button>}</div>}
    {loaded.state === 'ready' && usable.length === 0 && <p className={styles.quiet}>{t(NOAH_ASK_TEXT.none)}</p>}
    {loaded.state === 'ready' && !only && <>
      {tools.length >= 13 && <label className={base.search}><span className={base.srOnly}>{t(NOAH_ASK_TEXT.filter)}</span><input type="search" value={word} maxLength={80} placeholder={t(NOAH_ASK_TEXT.filter)} onChange={(event) => setWord(event.target.value)} /></label>}
      {shown.length === 0 ? <p className={styles.quiet}>{t(NOAH_ASK_TEXT.noMatch)}</p> : <ul className={styles.tools}>{shown.map((tool) => <li key={tool.name} data-usable={tool.usable || undefined}>
        {tool.usable
          ? <button type="button" className={styles.toolButton} data-tool-name={tool.name} aria-pressed={current?.name === tool.name} onClick={() => setPicked({ name: current?.name === tool.name ? null : tool.name, example: Boolean(starter) })}><ToolRow tool={tool} /></button>
          : <div className={styles.toolRow}><ToolRow tool={tool} /></div>}
        {loaded.state === 'ready' && current?.name === tool.name && <NoahAskForm key={`${current.name}:${current.sha256}:${Boolean(preset)}`} connectionId={connectionId} agentId={agentId} agentName={agentName} ownerScope={ownerScope} host={loaded.host} tool={current}
      titled={false} starter={preset} confirmedHere={confirmedHere} onAsked={onAsked} onChanged={reload} />}
        {current?.name !== tool.name && <details className={styles.toolExplanation}><summary>{t('提供者の説明')}</summary><code>{tool.name}</code><p>{tool.summary}</p></details>}
      </li>)}</ul>}
    </>}
    {loaded.state === 'ready' && only && current && <NoahAskForm key={`${current.name}:${current.sha256}:${Boolean(preset)}`} connectionId={connectionId} agentId={agentId} agentName={agentName} ownerScope={ownerScope} host={loaded.host} tool={current}
      titled={false} starter={preset} confirmedHere={confirmedHere} onAsked={onAsked} onChanged={reload} />}
  </section>;
}

function ToolRow({ tool }: { tool: NoahAskTool }) {
  const {t}=useNoahLocale();

  return <>
    <strong>{t(noahOperationLabel(tool.name))}</strong>

    <span className={styles.marks}>{noahToolMarks(tool).map((mark) => <span key={mark}>{t(mark)}</span>)}</span>

  </>;
}

/** 頼む先を替える時の、送る中身（パッケージを始める時。task 126 の 3.3）。 */
export type NoahAskSubmit = (operation: string, request: { connectionId: string; form: { tool: string; toolSha256: string; input: Record<string, NoahFieldValue>; confirm?: boolean } }) => Promise<{ status: number; error?: string }>;

/** 道具 1 つの入力欄と「頼む」。sendTo を渡すと、/api/noah/ask の代わりに、それで送る（入力欄・確かめ・送り先の表示は同じ）。 */
export function NoahAskForm({ agentId, agentName, connectionId, ownerScope, host, tool, titled, starter, confirmedHere, onAsked, onChanged, sendTo }: {
  agentId?:string; agentName?:string; connectionId: string; ownerScope: string | null; host: string; tool: NoahAskTool; titled: boolean; confirmedHere: Set<string>;
  starter: NoahDetailStarter | null; onAsked: (askId: string) => void; onChanged: () => void; sendTo?: NoahAskSubmit;
}) {
  const {t}=useNoahLocale();

  const id = useId();
  const [policy,setPolicy]=useState<DelegationMode|'loading'|'paused'>(agentId?'loading':'allow');
  const blocked=policy==='loading'||policy==='paused'||policy==='deny';
  // 入力欄の定義は、一覧の先頭 100 個にだけ付いている。それより後ろの道具は、選んだ時に、その 1 つを読む。
  const [formCapacityAt, setFormCapacityAt] = useState<number | null>(null);
  const formRequest = useRef<AbortController | null>(null);
  const [fetched, setFetched] = useState<{ attempt: number; form: UsableForm | null; error: string } | null>(null), [attempt, setAttempt] = useState(0);
  const given = tool.form?.usable ? tool.form : null;
  const form = given ?? (fetched?.attempt === attempt ? fetched.form : null);
  const missing = !given && fetched?.attempt !== attempt;
  useEffect(() => {
    if (!missing) return;
    const controller = new AbortController();
    formRequest.current = controller;
    const done = (next: UsableForm | null, error: string) => { if (!controller.signal.aborted) setFetched({ attempt, form: next, error }); };
    const path = `/api/noah/connect/${connectionId}/tools?${new URLSearchParams({ tool: tool.name }).toString()}`;
    void readTools(path, ownerScope, controller.signal, setFormCapacityAt).then(({ status, body }) => {
      const found = body.tools?.[0];
      if (status === 200 && found && found.sha256 !== tool.sha256) { onChanged(); return; }
      done(status === 200 && found?.form?.usable ? found.form : null, status === 200 ? NOAH_ASK_TEXT.none : body.error ?? NOAH_ASK_TEXT.offline);
    }).catch(() => done(null, NOAH_ASK_TEXT.offline));
    return () => { controller.abort(); formRequest.current = null; setFormCapacityAt(null); };
    // Reload the form only when its identity changes.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionId, ownerScope, tool.name, tool.sha256, attempt, missing]);

  const [values, setValues] = useState<Record<string, NoahFieldValue> | null>(null);
  const [problem, setProblem] = useState<{ field: string; message: string } | null>(null), [confirming, setConfirming] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [capacityAt, setCapacityAt] = useState<number | null>(null);
  const askRequest = useRef<{ controller: AbortController; waiting: boolean } | null>(null);
  useEffect(() => () => askRequest.current?.controller.abort(), [connectionId, ownerScope, tool.sha256]);
  useEffect(() => {
    if (askRequest.current?.waiting) askRequest.current.controller.abort();
  }, [policy]);
  // 漫画のコマの元: 「頼む」の応答にある状態と、終わった後の看板（題と件数）だけ（成果の文は持たない）。本人の印が変わったら使わない。
  const [receipt, setReceipt] = useState<(NonNullable<Parameters<typeof noahPanelRunFromAsk>[0]> & { id: string; ownerScope: string | null; sign?: NoahPanelSign | null }) | null>(null);
  // 受け付けの後の状態は、同じ画面の「仕事」の一覧が読んだ記録から受け取る（この欄からは読みに行かない）。
  const receiptId = receipt?.id;
  useEffect(() => {
    if (!receiptId) return;
    return noahPanelAsksWatch((scope, asks) => {
      const next = scope === ownerScope ? asks.find((ask) => ask.id === receiptId) : undefined;
      if (!next) return;
      const delivery = next.delivery ?? next.result?.delivery, sign = noahPanelSign(next);
      setReceipt((old) => old?.id !== next.id || (old.state === next.state && old.delivery === delivery && old.sign?.title === sign?.title && old.sign?.count === sign?.count) ? old
        : { id: next.id, state: next.state, mode: next.mode, delivery, ownerScope, sign });
    });
  }, [receiptId, ownerScope]);
  // この欄がコマで見せている間は、下の一覧が、同じ仕事の大きい 1 枚を重ねて出さない。
  const heldId = !busy && notice && receipt?.ownerScope === ownerScope ? receipt?.id : undefined;
  useEffect(() => heldId ? noahPanelAskHold(heldId) : undefined, [heldId]);
  // 応答が届かなかった「頼む」は、押し直した時に、同じ操作 ID で送る（同じ依頼が 2 つにならない）。応答が届いたら、次は新しい ID。
  const operation = useRef<{ id: string; body: string } | null>(null);
  const fields = form?.fields ?? [];
  const current = values ?? Object.fromEntries(fields.map((field) => [
    field.name, field.name === starter?.field && field.kind === 'text' ? starter.input : noahFieldInitial(field),
  ]));
  const set = (name: string, value: NoahFieldValue) => {
    if (askRequest.current?.waiting) askRequest.current.controller.abort();
    setValues({ ...current, [name]: value }); setProblem(null); setConfirming(null); setNotice('');
  };
  const confirmKey = `${tool.name}:${tool.sha256}`;

  async function send(input: Record<string, NoahFieldValue>, confirmed: boolean) {
    if (busy || blocked || askRequest.current) return;
    const controller = new AbortController(), pending = { controller, waiting: false };
    askRequest.current = pending;
    setBusy(true); setError(''); setNotice(''); setReceipt(null);
    const request = { connectionId, form: { tool: tool.name, toolSha256: tool.sha256, input, ...(confirmed ? { confirm: true } : {}) } };
    const content = JSON.stringify(request);
    const askId = operation.current?.body === content ? operation.current.id : crypto.randomUUID();
    operation.current = { id: askId, body: content };
    try {
      let status: number, failure: string | undefined, waiting: string | undefined;
      if (sendTo) ({ status, error: failure } = await sendTo(askId, request));
      else {
        // Every preflight retry uses the exact intent, owner and operation ID from this click.
        const payload = JSON.stringify({ id: askId, ...request, screen: noahScreenKind(window.innerWidth) });
        const { status: code, body } = await withNoahCapacityRetry(async () => {
          const response = await fetch('/api/noah/ask', {
            method: 'POST', cache: 'no-store', signal: controller.signal,
            headers: { 'Content-Type': 'application/json', ...(ownerScope ? { [OWNER_SCOPE_HEADER]: ownerScope } : {}) },
            body: payload,
          });
          return { status: response.status, body: await response.json() as ToolsReply & { notice?: string } & Partial<NonNullable<Parameters<typeof noahPanelRunFromAsk>[0]>> };
        }, { ownerScope, signal: controller.signal, onWait: (until) => {
          pending.waiting = until !== null;
          setCapacityAt(until);
        } });
        if (body.ownerScope && body.ownerScope !== ownerScope) throw new Error('Account changed');
        status = code; failure = body.error; waiting = body.notice;
        if (status < 300 && body.state && body.mode) setReceipt({ id: askId, state: body.state, mode: body.mode, delivery: body.delivery, ownerScope });
      }
      controller.signal.throwIfAborted();
      operation.current = null;
      if (status === 202 || status === 200) {
        if (confirmed) confirmedHere.add(confirmKey);
        setConfirming(null); setNotice(waiting ?? '受け付けました。'); onAsked(askId);
        // 成果は、同じ画面の下の「仕事」に届く。頼んだ直後に、そこまで画面を動かす（前は、長い道具の一覧の下まで自分で探す必要があった）。
        if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(() => document.getElementById('noah-agent-work')?.scrollIntoView?.({
          block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        }));
      } else setError(failure ?? NOAH_ASK_TEXT.offline);
    } catch {
      if (!controller.signal.aborted) setError(NOAH_ASK_TEXT.offline);
    } finally {
      askRequest.current = null;
      setCapacityAt(null);
      setBusy(false);
    }
  }
  function submit() {
    if (!form || busy || blocked) return;
    const input = noahFormInput(fields, current), checked = noahFormArgs(form, input);
    if (!checked.ok) { setProblem({ field: checked.field, message: checked.message }); setConfirming(null); return; }
    setProblem(null);
    // 読み取りだけと宣言されていない道具は、最初の 1 回、送らずに、入力の一覧を見せる。
    if (policy==='confirm' || (tool.needsConfirm && !confirmedHere.has(confirmKey))) { setConfirming(checked.args); return; }
    void send(input, tool.needsConfirm);
  }
  function confirm() {
    void send(noahFormInput(fields, current), true);
  }

  if (!form) return <div className={styles.form}>
    {titled && <h3>{t(noahOperationLabel(tool.name))}</h3>}
    {missing && formCapacityAt ? <NoahCapacityWait until={formCapacityAt} onCancel={() => {
      formRequest.current?.abort();
      setFetched({ attempt, form: null, error: t('待機を取り消しました。') });
    }} /> : missing ? <p className={styles.quiet}><NoahLoading/></p> : <div className={styles.quiet} role="alert"><p>{fetched?.error}</p><button type="button" className={styles.secondary} onClick={() => setAttempt((n) => n + 1)}>{t("読み直す")}</button></div>}
  </div>;

  const panelAgent = agentId && agentName ? { id: agentId, name: agentName } : null;
  // 送っている間は「始めた」の 1 コマ（R-eve-work-panels-10）。送り先を替えた時は、始める仕事かどうかを知っている呼び出し側が出す。
  const panelRun = busy && !capacityAt && !sendTo ? noahPanelRunStarted(panelAgent)
    : notice && receipt?.ownerScope === ownerScope ? noahPanelRunFromAsk(receipt, panelAgent) : null;
  const required = fields.filter((field) => field.required), optional = fields.filter((field) => !field.required);
  const field = (item: NoahFormField) => <Field key={item.name} id={`${id}-${item.name}`} field={item} value={current[item.name] ?? ''} error={problem?.field === item.name ? problem.message : ''} onChange={(value) => set(item.name, value)} />;
  // 細かい設定の中に誤りがある時は、開いて見せる。
  const optionalProblem = optional.some((item) => item.name === problem?.field);
  return <form className={styles.form} noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
    {titled && <h3>{t(noahOperationLabel(tool.name))}</h3>}
    {required.map(field)}
    {(optional.length > 0 || form.omitted > 0) && <details className={styles.more} open={optionalProblem || optional.some((item) => item.name === starter?.field) || undefined}>
      <summary>{t(NOAH_ASK_TEXT.more)}（{optional.length}）</summary>
      {optional.map(field)}
      {form.omitted > 0 && <p className={styles.quiet}>{noahAskOmittedText(form.omitted)}</p>}
    </details>}
    {problem && !fields.some((item) => item.name === problem.field) && <p className={styles.fieldError} role="alert">{problem.message}</p>}
    {agentId && <details className={styles.permissionOptions} open={policy==='deny'||policy==='paused'||undefined}><summary>{t('任せる範囲')} · {t(policy==='loading'?'確認中':policy==='confirm'?'確認して実行':policy==='deny'?'任せない':policy==='paused'?'停止中':'任せる')}</summary><NoahDelegationPicker target={agentId} name={agentName??host} action={tool.name} digest={tool.sha256} ownerScope={ownerScope} onMode={setPolicy}/></details>}
    <p className={styles.quiet}>{t('入力の一部と成果は、Noahの仕事履歴に保存されます。')}</p>
    <p data-eye-lock="price" className={styles.quiet}>{t('Noahの中継料は0円。提供元の料金は未確認です。提供元で料金・契約を確認してから実行してください。')}</p>
    {confirming ? <fieldset data-eye-lock="confirm" className={styles.confirmBox}>
      <legend>{t("頼む前の確かめ")}</legend>
      <p>{tool.readOnly?t('入力内容を送り、この操作を実行します。'):t('この操作は、送信先のデータを変更・送信する可能性があります。')}</p>
      <dl>{noahConfirmRows(fields.map(field=>({...field,label:t(noahInputLabel(field.name))})), confirming).map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
      <p data-eye-lock="destination" className={styles.sendsTo}>{t('送信先: {host}',{host})}</p>
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} disabled={busy} onClick={() => setConfirming(null)}>{t(NOAH_ASK_TEXT.cancel)}</button>
        <button type="button" className={styles.primary} disabled={busy||blocked} aria-busy={busy || undefined} onClick={confirm}>{capacityAt ? t('空きを待っています…') : busy ? <NoahLoading compact label={t(NOAH_ASK_TEXT.sending)} /> : t(NOAH_ASK_TEXT.confirm)}</button>
      </div>
    </fieldset> : <>
      <p data-eye-lock="destination" className={styles.sendsTo}>{t('送信先: {host}',{host})}</p>
      <div className={styles.actions}><button type="submit" className={styles.primary} disabled={busy||blocked} aria-busy={busy || undefined}>{capacityAt ? t('空きを待っています…') : busy ? <NoahLoading compact label={t(NOAH_ASK_TEXT.sending)} /> : t(NOAH_ASK_TEXT.submit)}</button></div>
    </>}
    {capacityAt && <NoahCapacityWait until={capacityAt} onCancel={() => {
      if (!askRequest.current?.waiting) return;
      askRequest.current.controller.abort();
      setError('待機を取り消しました。');
    }} />}
    {panelRun && <NoahWorkPanels run={panelRun} sign={busy ? null : receipt?.sign} />}
    {notice && <div className={styles.actions}><output className={styles.notice}>{t(notice)}</output><a className={styles.secondary} href="#noah-agent-work">{t("進捗と成果を見る")}</a></div>}
    <details className={styles.toolExplanation}><summary>{t('提供者の説明')}</summary><code>{tool.name}</code><p>{tool.description||tool.summary}</p></details>
    {error && <div className={styles.reason} role="alert"><p>{t(error)}</p>{error.includes('変わりました') && <button type="button" className={styles.secondary} onClick={onChanged}>{t("道具の一覧を読み直す")}</button>}</div>}
  </form>;
}

/** 入力欄 1 つ。欄の下に、提供者の説明（文字として）と、誤りの文。 */
function Field({ id, field, value, error, onChange }: { id: string; field: NoahFormField; value: NoahFieldValue; error: string; onChange: (value: NoahFieldValue) => void }) {
  const {t}=useNoahLocale();

  const text = typeof value === 'string' ? value : '', picked = Array.isArray(value) ? value : [];
  const describedBy = [field.help ? `${id}-help` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  const common = { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined, 'aria-required': field.required || undefined };
  const choices = field.choices ?? [];
  const toggle = (label: string, selected: boolean, onPress: () => void) => <button key={label} type="button" aria-pressed={selected} onClick={onPress}>{t(noahChoiceLabel(label))}</button>;
  // 選んで答える欄（はい・いいえ、選択肢）は、ボタンの組。それ以外は、打つ欄。
  const group = field.kind === 'boolean' || (field.kind === 'choice' && choices.length <= 7) || (field.kind === 'list' && choices.length > 0);
  let control;
  if (field.kind === 'boolean') control = <>
    {toggle('はい', text === 'true', () => onChange('true'))}{toggle('いいえ', text === 'false', () => onChange('false'))}{!field.required && toggle('指定しない', text === '', () => onChange(''))}
  </>;
  else if (field.kind === 'choice' && choices.length <= 7) control = choices.map((choice) => toggle(String(choice), text === String(choice), () => onChange(text === String(choice) && !field.required ? '' : String(choice))));
  else if (field.kind === 'choice') control = <select {...common} className={styles.control} value={text} onChange={(event) => onChange(event.target.value)}>
    <option value="">{field.required ? t("選んでください") : t("指定しない")}</option>
    {choices.map((choice) => <option key={String(choice)} value={String(choice)}>{t(noahChoiceLabel(String(choice)))}</option>)}
  </select>;
  else if (field.kind === 'list' && choices.length > 0) control = choices.map((choice) => { const label = String(choice), on = picked.includes(label); return toggle(label, on, () => onChange(on ? picked.filter((item) => item !== label) : [...picked, label])); });
  else if (field.kind === 'list') control = <textarea {...common} className={styles.control} rows={Math.min(8, Math.max(2, text.split('\n').length))} value={text} placeholder={t("1 行に 1 つ")} onChange={(event) => onChange(event.target.value)} />;
  else if (field.kind === 'number') control = <input {...common} className={styles.control} type="text" inputMode={field.integer ? 'numeric' : 'decimal'} value={text} onChange={(event) => onChange(event.target.value)} />;
  else if (field.format === 'date' || field.format === 'email' || field.format === 'uri') control = <input {...common} className={styles.control} type={field.format === 'uri' ? 'url' : field.format} value={text} onChange={(event) => onChange(event.target.value)} />;
  else control = <textarea {...common} className={styles.control} rows={Math.min(8, Math.max(1, text.split('\n').length))} value={text} maxLength={field.maxLength} onChange={(event) => onChange(event.target.value)} />;
  const mark = field.required ? <span aria-hidden="true"> *</span> : null;
  const notes = <>
    {field.help && <details id={`${id}-help`} className={styles.help}><summary>{t('提供者の説明')}</summary><p>{field.label} · {field.help}</p></details>}
    {error && <p id={`${id}-error`} className={styles.fieldError} role="alert">{t(error)}</p>}
  </>;
  if (group) return <fieldset className={styles.field} data-field-name={field.name} aria-describedby={describedBy}>
    <legend className={styles.fieldLabel}>{t(noahInputLabel(field.name))}{noahInputLabel(field.name)==='入力内容'?` (${field.name})`:''}{mark}</legend>
    <div className={styles.choices}>{control}</div>
    {notes}
  </fieldset>;
  return <div className={styles.field} data-field-name={field.name}>
    <label htmlFor={id} className={styles.fieldLabel}>{t(noahInputLabel(field.name))}{noahInputLabel(field.name)==='入力内容'?` (${field.name})`:''}{mark}</label>
    {control}
    {notes}
  </div>;
}
