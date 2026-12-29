'use client';
/**
 * パッケージを動かす所（task 126 の 3.3）。パッケージの中の画面（components/noah-package-page.tsx）の下に出す。工程を 2 つ以上つなぐカードだけ。
 * - 始める前: カードの工程の Agent に、全部つないであるかを見せる（足りなければ、その Agent の詳細でつなぐ）。そろえば、最初の工程の道具の入力欄
 *   （頼む画面と同じ入力欄・確かめ・送り先の表示。components/noah-ask.tsx の NoahAskForm）。「頼む」で POST /api/noah/package-runs。
 *   サーバーが、役割の順に頼みを回す（lib/noah-package-run-api.ts）。前に始めた実行があれば、その続きを出す。
 * - 始めた後: 工程ごとの進み具合・送った物・成果の先頭と「成果を開く」（工程の依頼の Work。/noah/tasks/<依頼の ID>）。
 *   人が押す所では止まり、押す物を出し、tab の題に「（あなたの番）」を付けて知らせる。
 * - 動いている間は、少しずつ読み直し、前の頼みが終わっていれば「進める」を送る（応答の後に続けてよい時間を過ぎた分）。
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { NoahAskForm, type NoahAskSubmit } from './noah-ask';
import { noahScreenKind, type NoahAskTool } from '@/lib/noah-ask-view';
import { NOAH_PACKAGE_RUN_TEXT as T, NOAH_PACKAGE_TEXT, type NoahShelfCardStep } from '@/lib/noah-shelf-view';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import { NoahPackageAgentIcon } from './noah-package-row';
import { noahPanelRunStarted, noahPanelSignFromText } from '@/lib/noah-work-panels';
import { NoahWorkPanels } from './noah-work-panels';
import styles from './noah-package-row.module.css';

export type NoahPackageRunDetail = { id: string; title: string; steps: NoahShelfCardStep[]; draft?: boolean };
type Wait =
  | { reason: 'connect'; message: string; href: string | null }
  | { reason: 'confirm'; sent: string; summary: string }
  | { reason: 'input'; message: string; connectionId: string | null; tool: string | null }
  | { reason: 'retry'; message: string; next: boolean }
  | { reason: 'busy'; message: string; until: number }
  | { reason: 'person' };
type RunStep = {
  index: number; kind: 'agent' | 'person'; role: string | null; label: string | null; state: keyof typeof T.step;
  agent: { id: string; name: string } | null; tool: string | null; candidate: number;
  attempts: { durationMs?: number | null; state: string; candidate: number; sent: string; error: string | null; href: string | null }[];
  wait: Wait | null; output: { excerpt: string; truncated: boolean; href: string } | null;
};
export type NoahPackageRunView = {
  id: string; revision: number; packageId: string; title: string; state: keyof typeof T.run; current: number; error: string | null;
  inspection?: { passed: boolean; reasons: string[] }; accepted?: boolean; criteria?: string[];
  budget?: { remainingCalls: number | null }; recoveries?: number;
  advance: boolean; stopRequested: boolean; usage: { calls: number; chargeMinor: 0 }; steps: RunStep[];
};
type Connection = { id: string; agentId: string; state: string };
type ConnectReply = { connections?: Connection[]; ownerScope?: string };
type Loaded = { state: 'loading' } | { state: 'error' } | { state: 'ready'; run: NoahPackageRunView | null; connections: Connection[]; ownerScope: string | null };

const finished = (run: NoahPackageRunView) => run.state === 'succeeded' || run.state === 'failed' || run.state === 'stopped';
/** 読み直す間（ミリ秒）。読めなかった時は、間を 2 倍ずつ空け（8 倍まで）、続けて POLL_MISSES 回読めなければ止めて「読み直す」を出す。 */
const POLL_MS = 2_500, CONNECT_POLL_MS = 4_000, POLL_MISSES = 5;

async function post(url: string, ownerScope: string | null, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(url, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(ownerScope ? { [OWNER_SCOPE_HEADER]: ownerScope } : {}) }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() as Record<string, unknown> };
}

export default function NoahPackageRun({ detail }: { detail: NoahPackageRunDetail }) {
  const { t } = useNoahLocale();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ attempt: number; value: Loaded } | null>(null);
  const [run, setRun] = useState<NoahPackageRunView | null>(null);
  const [fresh, setFresh] = useState(false);
  const [problem, setProblem] = useState('');
  const [misses, setMisses] = useState(0);
  const view: Loaded = loaded?.attempt === attempt ? loaded.value : { state: 'loading' };
  const ownerScope = view.state === 'ready' ? view.ownerScope : null;

  // 本人の、このカードの新しい実行と、つないでいる Agent。
  useEffect(() => {
    let stopped = false;
    void Promise.all([
      fetch(`/api/noah/package-runs?${new URLSearchParams({ package: detail.id })}`, { cache: 'no-store' }).then(async (response) => ({ ok: response.ok, body: await response.json() as { run?: NoahPackageRunView | null; ownerScope?: string } })),
      fetch('/api/noah/connect', { cache: 'no-store' }).then(async (response): Promise<ConnectReply> => (response.ok ? await response.json() as ConnectReply : {})).catch((): ConnectReply => ({})),
    ]).then(([runs, connected]) => {
      if (stopped) return;
      if (!runs.ok) { setLoaded({ attempt, value: { state: 'error' } }); return; }
      setLoaded({ attempt, value: { state: 'ready', run: runs.body.run ?? null, connections: Array.isArray(connected.connections) ? connected.connections : [], ownerScope: runs.body.ownerScope ?? connected.ownerScope ?? null } });
      setRun(runs.body.run ?? null);
    }).catch(() => { if (!stopped) setLoaded({ attempt, value: { state: 'error' } }); });
    return () => { stopped = true; };
  }, [detail.id, attempt]);

  // 動いている間は、少しずつ読み直す。前の頼みが終わっていれば「進める」を送る。つなぐのを待つ間は、つないで戻ってきたかを見る。
  // 読めなかった時（通信が切れた・混んでいる）も止まらず、間を空けて読み直す（1 回の失敗で、次の工程へ進まなくならないように）。
  const current = run && !finished(run) ? run.steps[run.current] : null;
  const stalled = !!run && !finished(run) && misses >= POLL_MISSES;
  const watching = !!run && !stalled && (run.state === 'running' || (run.state === 'waiting' && current?.wait?.reason === 'connect'));
  useEffect(() => {
    if (!run || !watching) return;
    let stopped = false;
    const missed = () => { if (!stopped) setMisses((n) => n + 1); };
    const timer = setTimeout(() => {
      void (async () => {
        const response = await fetch(`/api/noah/package-runs/${run.id}`, { cache: 'no-store' });
        if (!response.ok) { missed(); return; }
        const next = await response.json() as NoahPackageRunView;
        if (stopped) return;
        if (!next.advance) { setMisses(0); setRun(next); return; }
        const moved = await post(`/api/noah/package-runs/${run.id}`, ownerScope, { action: 'advance' });
        if (!stopped) { setMisses(0); setRun((moved.status === 200 ? moved.body : next) as NoahPackageRunView); }
      })().catch(missed);
    }, (run.state === 'running' ? POLL_MS : CONNECT_POLL_MS) * 2 ** Math.min(misses, 3));
    return () => { stopped = true; clearTimeout(timer); };
  }, [run, watching, ownerScope, misses]);

  // 人が押す所で止まった事を、tab の題でも知らせる（画面を裏にしていても気付けるように）。
  const yours = run?.state === 'waiting', turn = t(T.yourTurn);
  useEffect(() => {
    if (!yours || typeof document === 'undefined') return;
    const before = document.title;
    document.title = `${turn} ${before ?? ''}`.trim();
    return () => { document.title = before; };
  }, [yours, turn]);

  async function act(action: string, extra: Record<string, unknown> = {}): Promise<{ status: number; error?: string }> {
    if (!run) return { status: 409 };
    setProblem('');
    try {
      const reply = await post(`/api/noah/package-runs/${run.id}`, ownerScope, { action, revision: run.revision, ...extra });
      const next = (reply.status === 200 ? reply.body : reply.body.run) as NoahPackageRunView | undefined;
      if (next?.id) { setRun(next); setMisses(0); }
      const error = typeof reply.body.error === 'string' ? reply.body.error : undefined;
      if (error) setProblem(error);
      return { status: reply.status, error };
    } catch {
      setProblem(T.unavailable);
      return { status: 503, error: T.unavailable };
    }
  }

  if (view.state !== 'ready') return <section className={styles.runSection} aria-labelledby="noah-package-run">
    <h2 id="noah-package-run" className={styles.stepsTitle}>{t(T.title)}</h2>
    {view.state === 'loading' ? <p className={styles.runNote}>{t(T.loading)}</p>
      : <div className={styles.runNote} role="alert"><p>{t(T.unavailable)}</p><button type="button" className={styles.secondary} onClick={() => setAttempt((n) => n + 1)}>{t(T.reload)}</button></div>}
  </section>;

  return <section className={styles.runSection} aria-labelledby="noah-package-run">
    <h2 id="noah-package-run" className={styles.stepsTitle}>{t(run && !fresh ? T.progress : T.title)}</h2>
    {detail.draft && <p className={styles.runNote}>{t(T.draft)}</p>}
    {run && !fresh
      ? <RunPanel run={run} detail={detail} connections={view.connections} ownerScope={ownerScope} problem={problem} act={act} stalled={stalled} onReload={() => setMisses(0)}
        onAgain={() => { setFresh(true); setProblem(''); setMisses(0); setAttempt((n) => n + 1); }} />
      : <StartPanel detail={detail} connections={view.connections} ownerScope={ownerScope} onStarted={(next) => { setRun(next); setFresh(false); }} onNeeds={() => setAttempt((n) => n + 1)} />}
  </section>;
}

/** 始める前: つないでいない Agent があれば、つなぐ所。そろえば、最初の工程の入力欄。 */
function StartPanel({ detail, connections, ownerScope, onStarted, onNeeds }: {
  detail: NoahPackageRunDetail; connections: Connection[]; ownerScope: string | null; onStarted: (run: NoahPackageRunView) => void; onNeeds: () => void;
}) {
  const { t } = useNoahLocale();
  const started = useRef<NoahPackageRunView | null>(null);
  const [criteriaText, setCriteriaText] = useState('');
  const [limit, setLimit] = useState('');
  // 「頼む」を押してから、実行の記録が届くまでの間だけ true（R-eve-work-panels-10）。
  const [starting, setStarting] = useState(false);
  const connectedOf = (agentId: string) => connections.find((item) => item.agentId === agentId && item.state === 'connected') ?? null;
  const agents = detail.steps.filter((step): step is NoahShelfCardStep & { agent: { id: string; name: string } } => step.kind === 'agent' && !!step.agent);
  const missing = agents.filter((step, index) => agents.findIndex((other) => other.agent.id === step.agent.id) === index && !connectedOf(step.agent.id));
  const first = detail.steps[0];
  const connection = first?.agent ? connectedOf(first.agent.id) : null;
  const submit: PackageSubmit = async (operation, request, memory) => {
    if (limit && (!Number.isSafeInteger(Number(limit)) || Number(limit) < 1)) return { status: 400, error: t('回数には1以上の整数を入力してください。') };
    const criteria = criteriaText.split(';').map((item) => item.trim()).filter(Boolean);
    setStarting(true);
    const reply = await post('/api/noah/package-runs', ownerScope, { id: operation, memory,
      ...(criteria.length ? { criteria } : {}), ...(limit ? { maxCalls: Number(limit) } : {}), packageId: detail.id, connectionId: request.connectionId, form: request.form, screen: noahScreenKind(window.innerWidth) }).catch((error: unknown) => { setStarting(false); throw error; });
    const view = (reply.status === 202 || reply.status === 200 ? reply.body : reply.body.run) as NoahPackageRunView | undefined;
    started.current = view?.id ? view : null;
    // 受け付けた時は、この欄ごと記録のコマに替わる。始められなかった時は消す。
    if (!started.current || (reply.status !== 202 && reply.status !== 200)) setStarting(false);
    if (Array.isArray(reply.body.needs)) onNeeds();
    // 始められなかった実行（上限・混雑）は、理由を入力欄の下に出す。実行の記録は、次に開いた時に見える。
    return { status: reply.status, error: typeof reply.body.error === 'string' ? reply.body.error : undefined };
  };
  if (missing.length) return <div className={styles.needs}>
    <p>{t(T.needs)}</p>
    <ul>{missing.map((step) => <li key={step.agent.id}>
      <NoahPackageAgentIcon step={step} />
      <span><strong>{step.agent.name}</strong><code>{step.tool}</code></span>
      <Link className={styles.secondary} href={`/noah/ready/agent?${new URLSearchParams({ id: step.agent.id, tool: step.tool, from: detail.id })}`}>{t(T.connect)}</Link>
    </li>)}</ul>
  </div>;
  if (!connection || !first) return null;
  return <div className={styles.startPanel}>
    <p className={styles.runNote}>{t(T.lead)}</p>
    <details className={styles.runOptions}>
      <summary>{t('完了条件と回数の上限')}</summary>
      <label>{t('完了条件。1行ごとに「;」、同じ成果行に必要な語は「|」で区切る')}<input maxLength={1931} value={criteriaText} onChange={e => setCriteriaText(e.target.value)} /></label>
      <label>{t('やり直しを含む依頼回数の上限')}<input inputMode="numeric" value={limit} maxLength={6} onChange={e => setLimit(e.target.value)} /></label>
    </details>
    <ToolForm packageId={detail.id} connectionId={connection.id} tool={first.tool} ownerScope={ownerScope} submit={submit} onMemorySelected={(item) => setCriteriaText(item.criteria?.join('; ') ?? '')} onDone={() => { if (started.current) onStarted(started.current); }} />
    {starting && <NoahWorkPanels run={noahPanelRunStarted(first.agent)} sign={null} />}
  </div>;
}

/** 道具 1 つの入力欄（相手から、その道具の今の定義を読む）。送る先は submit。 */
type SavedResult = { id: string; revision: number; digest: string; text: string; acceptedAt: string; criteria?: string[] };
type PackageSubmit = (...args: [...Parameters<NoahAskSubmit>, memory?: Omit<SavedResult, 'text' | 'acceptedAt'> & { field: string }]) => ReturnType<NoahAskSubmit>;
function ToolForm({ packageId, connectionId, tool, ownerScope, submit, onMemorySelected, onDone }: { packageId?: string; connectionId: string; tool: string; ownerScope: string | null; submit: PackageSubmit; onMemorySelected: (item: SavedResult) => void; onDone: () => void }) {
  const { t } = useNoahLocale();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ attempt: number; host: string; tool: NoahAskTool | null; error: string } | null>(null);
  const [confirmedHere] = useState(() => new Set<string>());
  const [history, setHistory] = useState<SavedResult[] | null>(null);
  const [selected, setSelected] = useState<SavedResult | null>(null);
  const [error, setError] = useState(false);
  async function loadHistory() {
    if (!packageId || !ownerScope) return;
    setError(false);
    try {
      const response = await fetch('/api/noah/package-runs?' + new URLSearchParams({ package: packageId, memory: 'accepted' }), { cache: 'no-store' });
      const body = await response.json() as { ownerScope?: string; memory?: SavedResult[] };
      if (!response.ok || body.ownerScope !== ownerScope || !Array.isArray(body.memory)) throw Error();
      setHistory(body.memory);
    } catch { setError(true); }
  }
  useEffect(() => {
    let stopped = false;
    void fetch(`/api/noah/connect/${connectionId}/tools?${new URLSearchParams({ tool })}`, { cache: 'no-store' }).then(async (response) => {
      const body = await response.json() as { host?: string; tools?: NoahAskTool[]; error?: string };
      if (stopped) return;
      const found = response.ok ? body.tools?.[0] ?? null : null;
      setLoaded({ attempt, host: body.host ?? '', tool: found?.usable ? found : null, error: body.error ?? T.unavailable });
    }).catch(() => { if (!stopped) setLoaded({ attempt, host: '', tool: null, error: T.unavailable }); });
    return () => { stopped = true; };
  }, [connectionId, tool, attempt]);
  const ready = loaded?.attempt === attempt ? loaded : null;
  if (!ready) return <p className={styles.runNote}>{t(T.loading)}</p>;
  if (!ready.tool) return <div className={styles.runNote} role="alert"><p>{t(ready.error)}</p><button type="button" className={styles.secondary} onClick={() => setAttempt((n) => n + 1)}>{t(T.reload)}</button></div>;
  const fields = ready.tool.form?.usable ? ready.tool.form.fields.filter(field => field.kind === 'text' && !field.format) : [];
  const target = packageId && fields.length === 1 ? fields[0] : null;
  const starter = target && selected ? { host: ready.host, headline: '', summary: '', tool, field: target.name, input: selected.text } : null;
  return <>
    {target && ownerScope && <div className={styles.memory}>
      {!history && <button type="button" className={styles.secondary} onClick={() => { void loadHistory(); }}>{t('受領した成果を選ぶ')}</button>}
      {error && <p role="alert">{t(T.unavailable)}</p>}
      {history?.length === 0 && <p>{t('再利用できる成果はまだありません。')}</p>}
      {history && history.length > 0 && <>
        <p>{t('選ぶと入力欄を置き換えます。送信前に内容を編集できます。')}</p>
        {history.map(item => <button type="button" key={item.id} className={styles.secondary} aria-pressed={selected?.id === item.id}
          onClick={() => { setSelected(item); onMemorySelected(item); }}>{new Date(item.acceptedAt).toLocaleDateString()} · {Array.from(item.text).slice(0, 64).join('')}</button>)}
      </>}
    </div>}
    <NoahAskForm key={selected?.id ?? tool} connectionId={connectionId} ownerScope={ownerScope} host={ready.host} tool={ready.tool} titled={false} starter={starter} confirmedHere={confirmedHere}
      onAsked={onDone} onChanged={() => setAttempt((n) => n + 1)} sendTo={(operation, request) =>
        submit(operation, request, selected && target && request.form.input[target.name] === selected.text
          ? { id: selected.id, revision: selected.revision, digest: selected.digest, field: target.name } : undefined)} />
  </>;
}

/** 始めた後: 工程ごとの進み具合と、人が押す所。 */
function RunPanel({ run, detail, connections, ownerScope, problem, act, stalled, onReload, onAgain }: {
  run: NoahPackageRunView; detail: NoahPackageRunDetail; connections: Connection[]; ownerScope: string | null; problem: string;
  act: (action: string, extra?: Record<string, unknown>) => Promise<{ status: number; error?: string }>; stalled: boolean; onReload: () => void; onAgain: () => void;
}) {
  const { t } = useNoahLocale();
  const done = finished(run), last = run.steps.at(-1)?.output ?? null;
  // 終わりの 1 枚の看板。成果の文が途中で切れている時は、件数が本当の数と違うかもしれないので、題だけにする。
  const signed = run.state === 'succeeded' && last ? noahPanelSignFromText({ text: last.excerpt, truncated: last.truncated }) : null;
  const sign = signed && last?.truncated ? { title: signed.title } : signed;
  return <div className={styles.runPanel} data-noah-package-run={run.state}>
    <output className={styles.runState} data-state={run.state}>{t(T.run[run.state])}</output>
    {run.inspection && <output className={styles.runNote}>{t(run.accepted ? '成果を受領しました。'
      : run.inspection.passed ? '工程と保存した成果の照合が済みました。内容を確認してから受領してください。'
        : run.inspection.reasons.includes('criteria_not_met') ? '指定した文言が最後の成果にありません。' : '保存した成果を確認できませんでした。')}</output>}
    {run.criteria?.map((term, i) => <p key={i} className={styles.runNote}>{t('必要な文言')}「{term}」</p>)}
    <NoahWorkPanels run={run} sign={sign} />
    <ol className={styles.steps}>{run.steps.map((step) => <RunStepItem key={step.index} step={step} run={run} detail={detail} connections={connections} ownerScope={ownerScope} act={act} />)}</ol>
    {run.state === 'failed' && run.error && <p className={styles.runError} role="alert">{run.error}</p>}
    {problem && <p className={styles.runError} role="alert">{t(problem)}</p>}
    {stalled && <div className={styles.runNote} role="alert"><p>{t(T.stalled)}</p><button type="button" className={styles.secondary} onClick={onReload}>{t(T.reload)}</button></div>}
    <p className={styles.runNote}>{t(T.usage(run.usage.calls))}</p>
    {run.budget && run.budget.remainingCalls !== null && <p className={styles.runNote}>{t('残りの依頼回数')} {run.budget.remainingCalls}</p>}
    {Boolean(run.recoveries) && <p className={styles.runNote}>{t('巡回で引き継いだ回数')} {run.recoveries}</p>}
    {!done && <p className={styles.runNote}>{t(T.leave)}</p>}
    <div className={styles.detailActions}>
      {run.state === 'succeeded' && last && <Link className={styles.start} href={last.href}>{t(T.final)}</Link>}
      {run.state === 'succeeded' && run.inspection?.passed && !run.accepted &&
        <button type="button" className={styles.secondary} onClick={() => { void act('accept'); }}>{t('成果を受領する')}</button>}
      {done ? <button type="button" className={styles.secondary} onClick={onAgain}>{t(T.again)}</button>
        : <button type="button" className={styles.secondary} disabled={run.stopRequested} onClick={() => { void act('stop'); }}>{t(T.stop)}</button>}
    </div>
  </div>;
}

function RunStepItem({ step, run, detail, connections, ownerScope, act }: {
  step: RunStep; run: NoahPackageRunView; detail: NoahPackageRunDetail; connections: Connection[]; ownerScope: string | null;
  act: (action: string, extra?: Record<string, unknown>) => Promise<{ status: number; error?: string }>;
}) {
  const { t } = useNoahLocale();
  const latest = step.attempts.at(-1), here = step.index === run.current && !finished(run);
  const view = detail.steps[step.index];
  return <li className={styles.step} data-state={step.state} aria-current={here ? 'step' : undefined}>
    <div className={styles.stepHead}>
      <span className={styles.stepNumber}>{t(NOAH_PACKAGE_TEXT.stepLabel(step.index + 1))}</span>
      <span className={styles.stepRole}>{step.role ? t(step.role) : step.label ?? ''}</span>
      <span className={styles.runBadge} data-state={step.state}>{t(T.step[step.state])}</span>
    </div>
    <div className={styles.stepAgent}>
      <NoahPackageAgentIcon step={{ ...view, agent: step.agent } as NoahShelfCardStep} />
      <span><strong>{step.agent?.name ?? t(NOAH_PACKAGE_TEXT.person)}</strong>{step.agent && step.tool && <code>{step.tool}</code>}</span>
    </div>
    {step.candidate > 0 && step.agent && <p className={styles.runNote}>{t(T.switched(step.agent.name))}</p>}
    {latest?.sent && <dl className={styles.stepFacts}><div><dt>{t(T.sent)}</dt><dd>{latest.sent}</dd></div></dl>}
    {latest?.durationMs != null && <p className={styles.runNote}>{t('直近の処理時間')} {(latest.durationMs / 1000).toFixed(1)} {t('秒')}</p>}
    {step.attempts.length > 1 && <p className={styles.runNote}>{t(T.attempts(step.attempts.length))}</p>}
    {step.state === 'failed' && latest?.error && <p className={styles.runError}>{latest.error}</p>}
    {step.output && <div className={styles.runOutput}>
      <p>{step.output.excerpt}{step.output.truncated ? '…' : ''}</p>
      <Link className={styles.secondary} href={step.output.href}>{t(T.open)}</Link>
    </div>}
    {here && step.wait && <WaitPanel step={step} wait={step.wait} connections={connections} ownerScope={ownerScope} act={act} />}
  </li>;
}

/** 人が押す所・待つ所（その工程の下に出す）。 */
function WaitPanel({ step, wait, connections, ownerScope, act }: {
  step: RunStep; wait: Wait; connections: Connection[]; ownerScope: string | null;
  act: (action: string, extra?: Record<string, unknown>) => Promise<{ status: number; error?: string }>;
}) {
  const { t } = useNoahLocale();
  const [busy, setBusy] = useState(false);
  const press = (action: string) => async () => { if (busy) return; setBusy(true); try { await act(action); } finally { setBusy(false); } };
  const button = (action: string, label: string, primary = false) => <button type="button" className={primary ? styles.start : styles.secondary} disabled={busy} aria-busy={busy || undefined} onClick={() => { void press(action)(); }}>{t(label)}</button>;
  if (wait.reason === 'busy') return <p className={styles.waitPanel} aria-live="polite">{t(wait.message)}</p>;
  if (wait.reason === 'connect') return <div className={styles.waitPanel} aria-live="polite"><p>{t(wait.message)}</p>{wait.href && <Link className={styles.start} href={wait.href}>{t(T.connect)}</Link>}</div>;
  if (wait.reason === 'person') return <div className={styles.waitPanel} aria-live="polite">{button('done', T.done, true)}</div>;
  if (wait.reason === 'retry') return <div className={styles.waitPanel} aria-live="polite"><p>{t(wait.message)}</p><div className={styles.detailActions}>
    {button('retry', T.retry, true)}{wait.next && button('next', T.next)}
  </div></div>;
  if (wait.reason === 'confirm') return <div className={styles.waitPanel} aria-live="polite">
    <p>{t(T.confirmLead)}</p>
    <dl className={styles.stepFacts}><div><dt>{t(T.willSend)}</dt><dd>{wait.sent}</dd></div></dl>
    {wait.summary && <p className={styles.runNote}>{wait.summary}</p>}
    <div className={styles.detailActions}>{button('confirm', T.confirm, true)}</div>
  </div>;
  // 送る物を、本人が入れる（その候補の道具の、今の定義の入力欄）。
  const connectionId = wait.connectionId ?? connections.find((item) => item.agentId === step.agent?.id && item.state === 'connected')?.id ?? null;
  const submit: NoahAskSubmit = async (_operation, request) => act('input', { input: request.form.input, toolSha256: request.form.toolSha256, ...(request.form.confirm ? { confirm: true } : {}) });
  return <div className={styles.waitPanel} aria-live="polite">
    <p>{t(wait.message)}</p>
    {connectionId && wait.tool && <ToolForm connectionId={connectionId} tool={wait.tool} ownerScope={ownerScope} submit={submit} onMemorySelected={() => undefined} onDone={() => undefined} />}
  </div>;
}
