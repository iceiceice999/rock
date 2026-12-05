'use client';
import { NoahText } from '@/components/noah-locale';


import { useMemo, useState } from 'react';
import { connectDevice, deviceToken } from '@/lib/device';
import { connectMcp, executeApprovedMcpTool, listMcpConnections, prepareMcpTool } from '@/lib/mcp-hub';
import {
  APP_NAME,
  LOCAL_SERVER_ID,
  TOOL_NAMES,
  cancelConfirmation,
  composeRecord,
  validQueueName,
} from '@/toolkits/noah-print-queue/record.mjs';
import styles from './noah-project-detail.module.css';
import plain from './noah-detail-plain.module.css';
import overview from './noah-detail-overview.module.css';
import own from './noah-print-queue-recovery.module.css';

type Job = { id: number; condition: string; status: string | null; reasons: string[] };
type Diagnosis = {
  queue: string;
  state: string;
  accepting: boolean | null;
  reasons: string[];
  message: string | null;
  rejectReason: string | null;
  model: string | null;
  connection: string | null;
  jobs: Job[];
  findings: string[];
  nextSteps: string[];
  actions: { resume: boolean; accept: boolean; cancelCandidates: number[]; testPrint: boolean };
  diagnosisId: string;
  platform: string;
  platformVerified: boolean;
};
type QueueSummary = { queue: string; state: string; accepting: boolean | null; jobs: number; needsRepair: boolean };
type ToolResult = {
  status: string;
  writes: string;
  message?: string;
  diagnosis?: Diagnosis;
  before?: Diagnosis;
  after?: Diagnosis;
  environment?: { platform: string; platformVerified?: boolean; os?: string | null; cups?: string | null };
  queues?: QueueSummary[];
  applied?: string[];
  canceled?: number[];
  title?: string;
  jobId?: number;
  outputArrival?: string;
  commands?: string[][];
};
type StepName = 'list' | 'diagnose' | 'repair' | 'cancel' | 'test-print';
type Step = { name: StepName; at: string; result: ToolResult; consent?: string };
type Pending = { kind: 'repair' | 'test-print' | 'cancel'; tool: string; args: Record<string, unknown>; token: string; lines: string[] };
type Arrival = 'not-confirmed' | 'confirmed-by-person' | 'reported-missing';

const STATE_TEXT: Record<string, string> = { idle: '待機中', processing: '印刷中', stopped: '止まっている', unknown: '読めない' };
const CONDITION_TEXT: Record<string, string> = {
  'waiting-for-queue': 'キューの停止で待っている',
  held: '保留',
  processing: '印刷中',
  'stopped-with-errors': '誤りで止まった',
  pending: '順番待ち',
};

const OUTCOME_TEXT: Record<string, string> = {
  'repaired-and-verified': '直り、試し印刷も確かめた',
  'repaired-awaiting-output-confirmation': '直った（紙が出たかの答え待ち）',
  'repaired-not-verified': '直ったが、確かめは済んでいない',
  'not-repaired': '直っていない',
};
const STEP_TEXT: Record<string, string> = { list: '一覧', diagnose: '診断', repair: '直す', cancel: '仕事を消す', 'test-print': '試し印刷' };
// Every status the agent's tools return (toolkits/noah-print-queue/recovery.mjs), in words.
const STATUS_TEXT: Record<string, string> = {
  listed: '読んだ',
  diagnosed: '診断した',
  repaired: '直った',
  'not-repaired': '直らなかった',
  'nothing-selected': '選んだ操作が無い',
  'nothing-to-repair': '直す所が無い',
  'state-changed': '診断の後に状態が変わったため止めた',
  'permission-denied': '権限が無いため止めた',
  'command-failed': 'CUPS の命令が失敗した',
  'result-unverified': '結果を読み戻せなかった',
  printed: '送り終えた（紙は本人が確かめる）',
  'still-queued': 'まだ順番を待っている',
  'queue-stopped-again': 'キューがまた止まった',
  'queue-not-ready': 'キューが止まっているため送らなかった',
  'print-rejected': 'CUPS が受け付けなかった',
  aborted: '途中で止まった',
  canceled: '取り消された',
  'not-canceled': '消えずに残った',
  'invalid-jobs': '消す仕事が選ばれていない',
  'confirmation-required': '確認の文が無いため止めた',
  'job-not-found': '診断に無い仕事のため止めた',
  'invalid-queue': 'キューの名前が正しくない',
};

/** The record's step status in words; a deleted job reads as done by the person. */
export function stepStatusText(name: string, status: string | null | undefined) {
  if (name === 'cancel' && status === 'canceled') return '消した';
  return (status && STATUS_TEXT[status]) ?? status ?? '—';
}

// A stable callback ref: React calls it when the element appears, not on every render.
function focusOnMount(node: HTMLElement | null) {
  node?.focus();
}

function stateLine(value: { state?: string; accepting?: boolean | null; jobs?: unknown[] } | null | undefined) {
  if (!value) return '—';
  const accepting = value.accepting === false ? '受付が閉じている' : value.accepting ? '受付が開いている' : '受付は読めない';
  return `${STATE_TEXT[value.state ?? 'unknown'] ?? value.state}・${accepting}・仕事 ${value.jobs?.length ?? 0} 件`;
}

function versionLine(environment: unknown) {
  const facts = (environment ?? {}) as { os?: string | null; cups?: string | null };
  return [facts.os, facts.cups ? `CUPS ${facts.cups}` : null].filter(Boolean).join('・') || '読めない';
}

function readResult(value: unknown): ToolResult {
  const structured = (value as { structuredContent?: unknown } | null)?.structuredContent;
  if (!structured || typeof structured !== 'object' || Array.isArray(structured) || typeof (structured as ToolResult).status !== 'string')
    throw new Error('印刷キューの復旧から、読める答えが返りませんでした。');
  return structured as ToolResult;
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : '操作を完了できませんでした。';
}

/**
 * The Noah side of the print-queue recovery agent. Reading (list, diagnose)
 * runs on one click. Changing anything (repair, test page, deleting jobs)
 * shows exactly what will happen and runs once only after "承認して実行".
 */
export default function NoahPrintQueueRecovery() {
  const [connected, setConnected] = useState(false);
  const [version, setVersion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [queues, setQueues] = useState<QueueSummary[]>([]);
  const [queue, setQueue] = useState('');
  const [diagnosis, setDiagnosis] = useState<Diagnosis | null>(null);
  const [environment, setEnvironment] = useState<ToolResult['environment'] | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [resume, setResume] = useState(false);
  const [accept, setAccept] = useState(false);
  const [cancelIds, setCancelIds] = useState<number[]>([]);
  const [cancelUnderstood, setCancelUnderstood] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [printed, setPrinted] = useState<ToolResult | null>(null);
  const [arrival, setArrival] = useState<Arrival>('not-confirmed');

  const recordQueue = diagnosis?.queue ?? queue;
  const record = useMemo(() => {
    if (!recordQueue || !steps.length) return null;
    return composeRecord({
      queue: recordQueue,
      environment: environment ?? { platform: diagnosis?.platform ?? 'unknown' },
      steps,
      outputArrival: arrival,
      notes: ['Noah の詳細から、Sky MCP 接続を通して本人の PC の CUPS で行った記録です。'],
    });
  }, [recordQueue, steps, environment, diagnosis, arrival]);

  function addStep(name: StepName, result: ToolResult, consent?: string) {
    setSteps((current) => [...current, { name, at: new Date().toISOString(), result, ...(consent ? { consent } : {}) }]);
  }

  async function readOnly(tool: string, args: Record<string, unknown>) {
    const approval = await prepareMcpTool(LOCAL_SERVER_ID, tool, args);
    return readResult(await executeApprovedMcpTool(LOCAL_SERVER_ID, tool, args, approval.approvalToken));
  }

  function showDiagnosis(next: Diagnosis) {
    setDiagnosis(next);
    setResume(next.actions.resume);
    setAccept(next.actions.accept);
    setCancelIds([]);
    setCancelUnderstood(false);
  }

  async function guarded(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  async function servers() {
    try {
      return await listMcpConnections();
    } catch (reason) {
      // A key from before the connector restarted is refused once; connect again.
      if ((reason as { code?: string }).code !== 'Unauthorized') throw reason;
      await connectDevice();
      return listMcpConnections();
    }
  }

  const connect = () =>
    guarded(async () => {
      if (!deviceToken()) await connectDevice();
      const server = (await servers()).find((item) => item.id === LOCAL_SERVER_ID);
      if (!server) throw new Error(`「${APP_NAME}」が見つかりません。下の手順 2 で起動してから、もう一度押してください。`);
      const passport = server.state === 'connected' && server.passport ? server.passport : await connectMcp(LOCAL_SERVER_ID);
      setVersion(passport.server.version);
      setConnected(true);
      const listed = await readOnly(TOOL_NAMES.list, {});
      addStep('list', listed, 'read-only');
      if (listed.status !== 'listed') throw new Error(listed.message ?? '印刷キューを読めませんでした。');
      setQueues(listed.queues ?? []);
      const first = listed.queues?.find((item) => item.needsRepair) ?? listed.queues?.[0];
      if (first) setQueue(first.queue);
    });

  const diagnose = () =>
    guarded(async () => {
      if (!validQueueName(queue)) throw new Error('診断する印刷キューを選んでください。');
      setPending(null);
      setPrinted(null);
      const result = await readOnly(TOOL_NAMES.diagnose, { queue });
      addStep('diagnose', result, 'read-only');
      if (result.status !== 'diagnosed' || !result.diagnosis) throw new Error(result.message ?? '診断できませんでした。');
      setEnvironment(result.environment ?? null);
      showDiagnosis(result.diagnosis);
    });

  const prepare = (kind: Pending['kind']) =>
    guarded(async () => {
      if (!diagnosis) return;
      // Act on the queue that was diagnosed, even if another one is selected now.
      const target = diagnosis.queue;
      let tool = '';
      let args: Record<string, unknown> = {};
      let lines: string[] = [];
      if (kind === 'repair') {
        const doResume = resume && diagnosis.actions.resume;
        const doAccept = accept && diagnosis.actions.accept;
        if (!doResume && !doAccept) throw new Error('直す操作を選んでください。');
        tool = TOOL_NAMES.repair;
        args = { queue: target, diagnosisId: diagnosis.diagnosisId, resume: doResume, accept: doAccept };
        lines = [
          ...(doResume ? [`「${target}」のキューを再開します（cupsenable）。`] : []),
          ...(doAccept ? [`「${target}」の受付を再開します（cupsaccept）。`] : []),
          ...(doResume && diagnosis.jobs.length ? [`再開すると、残っている ${diagnosis.jobs.length} 件の仕事が印刷されます。`] : []),
          '仕事は消しません。直した後に状態を読み戻します。',
        ];
      } else if (kind === 'test-print') {
        tool = TOOL_NAMES.testPrint;
        args = { queue: target };
        lines = [`「${target}」で、英数字だけの試しのページを 1 枚印刷します。紙とインクを使います。`, 'CUPS が送り終えるまで最大 40 秒待ちます。'];
      } else {
        const ids = [...cancelIds].sort((a, b) => a - b);
        if (!ids.length || !cancelUnderstood) throw new Error('消す仕事を選び、戻せない事を確かめてください。');
        tool = TOOL_NAMES.cancel;
        args = { queue: target, diagnosisId: diagnosis.diagnosisId, jobIds: ids, confirmation: cancelConfirmation(target, ids) };
        lines = [`仕事 ${ids.join('・')} を消します。消した仕事は戻せません。`, `確認の文: ${String(args.confirmation)}`];
      }
      const approval = await prepareMcpTool(LOCAL_SERVER_ID, tool, args);
      setPending({ kind, tool, args, token: approval.approvalToken, lines });
    });

  const approve = () =>
    guarded(async () => {
      const current = pending;
      if (!current) return;
      setPending(null);
      const result = readResult(await executeApprovedMcpTool(LOCAL_SERVER_ID, current.tool, current.args, current.token));
      addStep(current.kind, result, `本人が「承認して実行」を押した（${current.lines[0]}）`);
      if (result.after) showDiagnosis(result.after);
      if (current.kind === 'test-print') {
        setPrinted(result);
        setArrival('not-confirmed');
      }
      setNotice(result.message ?? result.status);
    });

  function saveRecord() {
    if (!record) return;
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(record, null, 2)}\n`], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `noah-print-queue-${recordQueue}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  return (
    <section className={styles.connection} aria-label="印刷キューの復旧" aria-busy={busy}>
      {!connected && (
        <>
          <h2>PC につなぐ</h2>
          <p>この Agent は、印刷機をつないだ PC の CUPS を、その PC の中で直します。印刷機をつないだ PC のブラウザで、この画面を開いてください（スマホからは PC の CUPS に届きません）。</p>
          <ol className={plain.steps}>
            <li>
              <strong>「Sky MCP 接続」を起動する</strong>
              <span>
                下の配布パックを開き、Mac は「Sky MCP接続.command」、Linux は <code className={own.code}>node sky-mcp-connector/server.mjs</code> を動かします。
              </span>
            </li>
            <li>
              <strong>「印刷キューの復旧」を起動する</strong>
              <span>同じパックの中で、Mac は「Noah 印刷キュー.command」、Linux は <code className={own.code}>node noah-print-queue/app.mjs</code> を動かします。</span>
            </li>
            <li>
              <strong>下の「このPCを接続」を押す</strong>
              <span>Noah へのサインインが要ります。ブラウザがこの PC への接続を尋ねたら許可します。</span>
            </li>
          </ol>
          <div className={own.actions}>
            <a className={`${overview.starterAction} ${own.download}`} href="/toolkits/sky-mcp-connector.zip" download>
              配布パックを保存する（sky-mcp-connector.zip）
            </a>
            <button type="button" className={styles.primary} disabled={busy} onClick={() => void connect()}>
              {busy ? '接続しています…' : 'このPCを接続'}
            </button>
          </div>
        </>
      )}

      {connected && (
        <>
          <h2>印刷キューを選ぶ</h2>
          <p className={styles.muted}>接続中: {APP_NAME} {version}</p>
          {queues.length ? (
            <fieldset className={own.choices}>
              <legend>この PC の印刷キュー</legend>
              {queues.map((item) => (
                <label key={item.queue} className={own.choice}>
                  <input type="radio" name="noah-print-queue" value={item.queue} checked={queue === item.queue} onChange={() => setQueue(item.queue)} />
                  <span>
                    {item.queue}（{STATE_TEXT[item.state] ?? item.state}・受付{item.accepting === false ? 'が閉じている' : item.accepting ? 'が開いている' : 'は読めない'}・仕事 {item.jobs} 件）
                  </span>
                </label>
              ))}
            </fieldset>
          ) : (
            <p>この PC に印刷キューが見つかりませんでした。</p>
          )}
          <p>
            <button type="button" className={styles.primary} disabled={busy || !queue} onClick={() => void diagnose()}>
              {busy ? '読んでいます…' : '診断する（書き換えません）'}
            </button>
          </p>
        </>
      )}

      {diagnosis && (
        <section className={plain.section} aria-label="診断の結果" aria-live="polite">
          <h2>診断の結果</h2>
          <dl className={`${styles.jobFacts} ${own.facts}`}>
            <div>
              <dt>キュー</dt>
              <dd>
                {diagnosis.queue}（{STATE_TEXT[diagnosis.state] ?? diagnosis.state}）
              </dd>
            </div>
            <div>
              <dt><NoahText text={"受付"} /></dt>
              <dd>{diagnosis.accepting === false ? '閉じている' : diagnosis.accepting ? '開いている' : '読めない'}</dd>
            </div>
            <div>
              <dt>機種</dt>
              <dd>{diagnosis.model ?? '読めない'}</dd>
            </div>
            <div>
              <dt>つながり方</dt>
              <dd>{diagnosis.connection ?? '読めない'}</dd>
            </div>
          </dl>
          <ul className={own.list}>
            {diagnosis.findings.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {diagnosis.jobs.length > 0 && (
            <ul className={own.list} aria-label="残っている印刷の仕事">
              {diagnosis.jobs.map((job) => (
                <li key={job.id}>
                  仕事 {job.id}: {CONDITION_TEXT[job.condition] ?? job.condition}
                  {job.status ? `（${job.status}）` : ''}
                </li>
              ))}
            </ul>
          )}
          <h3 className={own.subhead}>次にする事</h3>
          <ol className={own.numbered}>
            {diagnosis.nextSteps.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
          {!diagnosis.platformVerified && <p className={styles.muted}>この OS（{diagnosis.platform}）での直す操作は、まだ受入を済ませていません。結果は読み戻した状態で判断します。</p>}

          {(diagnosis.actions.resume || diagnosis.actions.accept) && (
            <fieldset className={own.choices}>
              <legend>直す（仕事は消しません）</legend>
              {diagnosis.actions.resume && (
                <label className={own.choice}>
                  <input type="checkbox" checked={resume} onChange={(event) => setResume(event.target.checked)} /> キューを再開する
                </label>
              )}
              {diagnosis.actions.accept && (
                <label className={own.choice}>
                  <input type="checkbox" checked={accept} onChange={(event) => setAccept(event.target.checked)} /> 受付を再開する
                </label>
              )}
              <button type="button" className={styles.primary} disabled={busy || Boolean(pending)} onClick={() => void prepare('repair')}>
                直す内容を確かめる
              </button>
            </fieldset>
          )}

          {diagnosis.actions.testPrint && (
            <div className={own.actions}>
              <button type="button" className={`${overview.starterAction} ${own.secondary}`} disabled={busy || Boolean(pending)} onClick={() => void prepare('test-print')}>
                試し印刷の内容を確かめる
              </button>
            </div>
          )}

          {diagnosis.jobs.length > 0 && (
            <details className={own.disclosure}>
              <summary>印刷の仕事を消す（戻せません）</summary>
              <p>消すのは、要らない仕事だけにしてください。消した仕事は戻せません。</p>
              {diagnosis.jobs.map((job) => (
                <label key={job.id} className={own.choice}>
                  <input
                    type="checkbox"
                    checked={cancelIds.includes(job.id)}
                    onChange={(event) =>
                      setCancelIds((current) => (event.target.checked ? [...current, job.id] : current.filter((id) => id !== job.id)))
                    }
                  />
                  仕事 {job.id}
                </label>
              ))}
              <label className={own.choice}>
                <input type="checkbox" checked={cancelUnderstood} onChange={(event) => setCancelUnderstood(event.target.checked)} />
                選んだ仕事を消すと戻せない事を確かめました
              </label>
              <button
                type="button"
                className={`${overview.starterAction} ${own.secondary}`}
                disabled={busy || Boolean(pending) || !cancelIds.length || !cancelUnderstood}
                onClick={() => void prepare('cancel')}
              >
                消す内容を確かめる
              </button>
            </details>
          )}
        </section>
      )}

      {pending && (
        <fieldset ref={focusOnMount} tabIndex={-1} className={`${overview.confirmation} ${own.confirm}`}>
          <legend>この操作を 1 回だけ実行します</legend>
          {pending.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <p>承認の有効期限は 5 分です。</p>
          <div className={overview.confirmationActions}>
            <button type="button" onClick={() => setPending(null)} disabled={busy}>
              <NoahText text={"やめる"} />
            </button>
            <button type="button" className={styles.primary} onClick={() => void approve()} disabled={busy}>
              承認して実行
            </button>
          </div>
        </fieldset>
      )}

      {notice && <output className={styles.actionNote}>{notice}</output>}

      {printed?.status === 'printed' && (
        <fieldset className={own.choices}>
          <legend>紙が出ましたか？（{printed.title}）</legend>
          <div className={own.actions}>
            <button type="button" className={styles.primary} onClick={() => setArrival('confirmed-by-person')} aria-pressed={arrival === 'confirmed-by-person'}>
              出た
            </button>
            <button type="button" className={`${overview.starterAction} ${own.secondary}`} onClick={() => setArrival('reported-missing')} aria-pressed={arrival === 'reported-missing'}>
              出ていない
            </button>
          </div>
          {arrival === 'confirmed-by-person' && <p>「出た」と答えました。下の記録に残りました。</p>}
          {arrival === 'reported-missing' && <p>CUPS は送り終えていますが、紙が出ていません。印刷機の電源・用紙・接続を確かめて、もう一度診断してください。</p>}
        </fieldset>
      )}

      {error && (
        <div className={styles.error} role="alert">
          <p>{error}</p>
        </div>
      )}

      {record && (
        <details className={own.disclosure}>
          <summary>記録（機種・版・手順・前と後の状態）</summary>
          <dl className={`${styles.jobFacts} ${own.facts}`}>
            <div>
              <dt>結果</dt>
              <dd>{OUTCOME_TEXT[record.outcome] ?? record.outcome}</dd>
            </div>
            <div>
              <dt>機種</dt>
              <dd>
                {record.device.model ?? '読めない'}（{record.device.connection ?? '—'}）
              </dd>
            </div>
            <div>
              <dt>版</dt>
              <dd>{versionLine(record.environment)}</dd>
            </div>
            <div>
              <dt>前 → 後</dt>
              <dd>
                {stateLine(record.before)} → {stateLine(record.after)}
              </dd>
            </div>
          </dl>
          <ol className={own.numbered} aria-label="記録した手順">
            {record.steps.map((step, index) => (
              <li key={`${step.at}-${index}`}>
                {STEP_TEXT[step.name] ?? step.name}: {stepStatusText(step.name, step.status)}
              </li>
            ))}
          </ol>
          <details className={own.innerDisclosure}>
            <summary>記録の中身（JSON）</summary>
            <pre className={own.record}>{JSON.stringify(record, null, 2)}</pre>
          </details>
          <div className={own.actions}>
            <button type="button" className={`${overview.starterAction} ${own.secondary}`} onClick={saveRecord}>
              記録を保存する
            </button>
          </div>
        </details>
      )}
    </section>
  );
}
