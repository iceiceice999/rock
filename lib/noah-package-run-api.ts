/**
 * パッケージを動かす所（task 126 の 3.3。2026-12-04）。始める・読む・進める・本人が押す・止める。決まった手順は lib/noah-package-run.ts。
 *
 * - 工程ごとの頼みは、Noah の頼む流れ（lib/noah-ask.ts）をそのまま使う。道具は 1 回だけ呼び、呼ぶ前に定義を照らし、読み取りだけでない道具は本人が確かめてから。
 *   送り先は、本人がつないだ（同意した）host だけ。上限・混み具合の決まりも、そのまま当たる。
 * - 1 回のパッケージの実行は Work 1 件（templateId `noah-package-run`）。同じ操作 ID の再送と、同じ本人・同じカードの終わっていない実行は、新しく始めずに、それを返す。
 * - 工程の頼みの ID は、実行・工程・回から決まる（lib/noah-package-run.ts の noahRunAskId）。二重に進めても、相手へは 1 回だけ送る。実行の書き込みは、版を照らす。
 * - 次の工程は、前の頼みが終わった後に、同じ実行の中で続ける（応答の後、NOAH_PACKAGE_RUN_LIMITS.chainMs まで）。それを過ぎた分と、
 *   本人が押した後は、画面または署名済み巡回が同じ Work の版を照合して続ける。
 * - 応答に、接続先の host・本人の ID は入れない。成果の文は、工程の依頼の Work にあり、ここは先頭だけを返す。
 * 仕様: docs/noah/spec-110-shelf.md の 21 章。
 */
import { inspectNoahPackage } from './jev-noah-package.ts';
import { canonicalJson, sha256Hex } from './noah-connect-requirements.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import { createNoahAskService, type NoahAskApiDependencies } from './noah-ask.ts';
import { finishGoneNoahAsk, finishNoahAsk, noahAskRunGone, NOAH_ASK_COLUMNS, NOAH_ASK_END_MESSAGES, type NoahAskRow } from './noah-ask-store.ts';
import { createNoahConnectService, NOAH_CONNECT_MESSAGES } from './noah-connect.ts';
import { noahAllowed } from './noah-flags.ts';
import { noahFormArgs, type NoahToolForm } from './noah-form.ts';
import {
  isNoahPackageRun, noahPackageRun, noahPackageRunWork, noahPackageRunNext, noahRunAfterAttempt, noahRunAskId, noahRunAsked, noahRunExcerpt, noahRunFinished,
  noahRunGiven, noahRunPersonDone, noahRunRefused, noahRunRetry, noahRunSettle, noahRunSwitch, noahRunUnasked, noahRunWait, noahSentLine, noahStepInput,
  noahRunCriteriaValid, NOAH_PACKAGE_RUN_LIMITS, NOAH_PACKAGE_RUN_TEMPLATE, type NoahPackageRun, type NoahRunStep, type NoahRunWait,
} from './noah-package-run.ts';
import { noahShelfOptions, type NoahShelfFlags } from './noah-shelf.ts';
import { createNoahShelfStore } from './noah-shelf-store.ts';
import { noahWorkHref } from './noah-work-view.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { workStore } from './work-store.ts';
import { applyWorkCommand, type WorkJob } from './workflow.ts';
import { isMemorySelection, packageMemory, type NoahMemorySelection } from './noah-package-memory.ts';

export type NoahPackageRunDependencies = NoahAskApiDependencies & {
  shelfFlags: NoahShelfFlags;
  /** 待つ（同じ接続で、道具の一覧を続けて開けない間）。試験は時計を進める。 */
  workerLease?: string;
  sleep?: (ms: number) => Promise<void>;
};

/** 画面に出す文。 */
export const NOAH_PACKAGE_RUN_MESSAGES = {
  closed: '今は、パッケージを始められません。',
  missing: 'パッケージの実行が見つかりません。',
  noPackage: '始められるパッケージが見つかりません。',
  changedRequest: '同じ操作IDの内容は変更できません。',
  needsConnect: 'まだつないでいない Agent があります。先につないでください。',
  wrongStart: '最初の工程の道具と接続が、パッケージと合いません。読み直してください。',
  stale: '内容が更新されました。再読込してください。',
  finished: 'このパッケージの実行は、もう終わっています。',
  notNow: '今は、その操作はできません。',
  noNext: '次の候補がありません。',
  stopped: '止めました。ここまでの成果は残してあります。',
  busy: '同じ Agent へ続けて頼めない間です。少し待って、自動で続けます。',
  memoryChanged: '再利用元が変更または削除されたため、続きの工程を止めました。',
  unusable: 'この道具は、入力欄では使えません。',
  connect: (name: string) => `${name} に、まだつないでいません。つなぐと続きます。`,
  next: (name: string) => `次の候補（${name}）に替えます。`,
};
const M = NOAH_PACKAGE_RUN_MESSAGES;

type RunJob = WorkJob & { noahPackageRun: NoahPackageRun };
type Reply = { status: number; body: Record<string, unknown> };
type Driven = { job: RunJob | null; run?: () => Promise<void>; busyUntil?: number };
type ToolItem = { name: string; summary: string; readOnly: boolean; sha256: string; usable: boolean; needsConfirm: boolean; form: NoahToolForm | null };
const usableForm = (form: NoahToolForm | null | undefined): form is Extract<NoahToolForm, { usable: true }> => !!form && form.usable;
const reply = (status: number, body: Record<string, unknown>): Reply => ({ status, body });
const failed = (status: number, error: string, extra: Record<string, unknown> = {}) => reply(status, { error, ...extra });
const OPEN_RUN = `SELECT 1 FROM work_jobs WHERE user_id=? AND json_extract(payload,'$.templateId')='${NOAH_PACKAGE_RUN_TEMPLATE}'
  AND json_extract(payload,'$.noahPackageRun.packageId')=? AND json_extract(payload,'$.noahPackageRun.state') IN ('running','waiting')`;
const LATEST = (open: boolean) => `SELECT id FROM work_jobs WHERE user_id=? AND json_extract(payload,'$.templateId')='${NOAH_PACKAGE_RUN_TEMPLATE}'
  AND json_extract(payload,'$.noahPackageRun.packageId')=?${open ? " AND json_extract(payload,'$.noahPackageRun.state') IN ('running','waiting')" : ''} ORDER BY updated_at DESC, id DESC LIMIT 1`;
/** つなぐ所（その Agent の詳細。パッケージの中から来た事を添える）。 */
export const noahPackageAgentHref = (familyId: string, tool: string, packageId: string) => `/noah/ready/agent?${new URLSearchParams({ id: familyId, tool, from: packageId }).toString()}`;

/** 画面に出す形。接続先の host・本人の ID・照合の hash は入れない。 */
function waitView(wait: NoahRunWait | null, step: NoahRunStep, packageId: string) {
  if (!wait) return null;
  const candidate = step.candidates[step.candidate];
  if (wait.reason === 'connect') return { reason: wait.reason, message: wait.message, href: candidate ? noahPackageAgentHref(candidate.familyId, candidate.tool, packageId) : null };
  if (wait.reason === 'confirm') return { reason: wait.reason, sent: wait.sent, summary: wait.summary };
  if (wait.reason === 'input') return { reason: wait.reason, message: wait.message, connectionId: wait.connectionId, tool: candidate?.tool ?? null };
  if (wait.reason === 'retry') return { reason: wait.reason, message: wait.message, next: step.candidate + 1 < step.candidates.length };
  if (wait.reason === 'busy') return { reason: wait.reason, message: wait.message, until: wait.until };
  return { reason: wait.reason };
}
const reservations = (run: NoahPackageRun) => run.steps.reduce((sum, step) => sum + step.attempts.filter(item => item.askId).length, 0);
const exhausted = (run: NoahPackageRun, at: number) => (run.maxCalls !== undefined && reservations(run) >= run.maxCalls)
  || (run.deadline !== undefined && at >= run.deadline);
const budgetMessage = '依頼の回数または期限の上限に達しました。ここまでの成果は残してあります。';
export function noahPackageRunView(job: RunJob, advance: boolean) {
  const run = job.noahPackageRun;
  return {
    id: job.id, revision: job.revision, packageId: run.packageId, packageRevision: run.packageRevision, title: run.title, state: run.state, current: run.current,
    accepted: job.status === 'completed', reusedFrom: run.memory?.id,
    trace: run.trace ?? [], recoveries: run.queue?.claims ?? 0,
    budget: { maxCalls: run.maxCalls ?? null, deadline: run.deadline ?? null, externalCharge: 'unreported',
      remainingCalls: run.maxCalls === undefined ? null : Math.max(0, run.maxCalls - reservations(run)) },
    inspection: run.inspection, criteria: run.criteria,
    error: run.error, startedAt: run.startedAt, finishedAt: run.finishedAt, stopRequested: run.stopRequested,
    /** 画面が「進める」を送ってよい（前の頼みが終わった・次の頼みを用意できる）。 */
    advance,
    /** 利用明細: 相手の道具を呼んだ回数（受け付けた頼みの数）と、費用（相手のサーバーの道具は、今は全部 0）。 */
    usage: { calls: run.steps.reduce((sum, step) => sum + step.attempts.filter((item) => item.askId !== null).length, 0), chargeMinor: 0 },
    steps: run.steps.map((step, index) => {
      const candidate = step.candidates[step.candidate] ?? null;
      return {
        index, kind: step.kind, role: step.role, label: step.label, state: step.state, pick: step.pick,
        agent: candidate ? { id: candidate.familyId, name: candidate.name } : null, tool: candidate?.tool ?? step.label,
        candidate: step.candidate, candidates: step.candidates.map((item) => ({ id: item.familyId, name: item.name, tool: item.tool })),
        attempts: step.attempts.map((item) => ({ at: item.at, completedAt: item.completedAt, confirmed: item.confirmed,
          durationMs: item.completedAt === undefined ? null : Math.max(0, item.completedAt - item.at), toolCalls: item.toolCalls, state: item.state, candidate: item.candidate, sent: item.sent, error: item.error, href: item.askId ? noahWorkHref(item.askId) : null })),
        wait: waitView(step.wait, step, run.packageId),
        output: step.output ? { excerpt: step.output.excerpt, truncated: step.output.truncated, href: noahWorkHref(step.output.askId) } : null,
      };
    }),
  };
}

export function createNoahPackageRunService(deps: NoahPackageRunDependencies) {
  const { db, flags } = deps, now = deps.now ?? Date.now, jobs = workStore(db);
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); }));
  const memory = packageMemory(db);
  const asks = createNoahAskService(deps), connections = createNoahConnectService(deps);
  const shelf = createNoahShelfStore({ db, now, chains: deps.shelfFlags.chains });
  const prepare = (sql: string, ...args: (string | number | null)[]) => db.prepare(sql).bind(...args);

  const load = async (owner: string, id: string): Promise<RunJob | null> => { const job = await jobs.get(owner, id); return isNoahPackageRun(job) ? job : null; };
  const inspectSaved = async (owner: string, run: NoahPackageRun) => {
    const evidence = [];
    for (const step of run.steps) {
      if (!step.output) continue;
      const row = await askRow(owner, step.output.askId);
      if (!row || row.finished_at === null) continue;
      const saved = (await jobs.get(owner, row.work_id))?.noahRemote;
      if (saved?.state !== 'returned' || !saved.result?.text) continue;
      const text = saved.result.text;
      evidence.push({ askId: step.output.askId, state: row.state, text, textSha256: await sha256Hex(text) });
    }
    return { ...inspectNoahPackage(run, evidence), at: now() };
  };
  /** 実行を書く（読んだ時の版の時だけ）。書けなければ null（別の操作が先に進めた）。 */
  const save = async (owner: string, job: RunJob, run: NoahPackageRun): Promise<RunJob | null> => {
    if (run === job.noahPackageRun) return job;
    if (job.status !== 'active') return null;
    if (!deps.workerLease && run.queue && (run.queue.expires ?? 0) <= now()) {
      run = { ...run, queue: { claims: run.queue.claims, due: run.queue.due } };
    }
    if (deps.workerLease && (job.noahPackageRun.queue?.lease !== deps.workerLease || (job.noahPackageRun.queue.expires ?? 0) <= now())) return null;
    if (run.state === 'succeeded') {
      const inspection = await inspectSaved(owner, run);
      run = { ...run, inspection };
      if (!inspection.passed) run = { ...run, state: 'failed', error: '保存した成果と完了条件が一致しません。工程ごとの成果を確認してください。' };
    }
    const next = noahPackageRunNext(job, run, now()) as RunJob;
    return (await jobs.update(owner, next, job.revision)) ? next : null;
  };
  const askRow = (owner: string, id: string) => prepare(`SELECT ${NOAH_ASK_COLUMNS} FROM noah_asks WHERE id=? AND owner_id=?`, id, owner).first<NoahAskRow>();
  const connectionOf = async (owner: string, familyId: string) => (await prepare(`SELECT id FROM noah_connections WHERE owner_id=? AND family_key=? AND place='provider'
    AND state='connected' AND disconnected_at IS NULL ORDER BY updated_at DESC, id LIMIT 1`, owner, familyId).first<{ id: string }>())?.id ?? null;
  const resultText = async (owner: string, row: NoahAskRow) => (await jobs.get(owner, row.work_id))?.noahRemote?.result?.text ?? '';
  /** 系列の道具が全部、読み取りだけと宣言されているか（最初の工程は、本人が入力欄で見た定義で頼むので、ここで決める）。 */
  const familyReadOnly = async (familyId: string) => (await prepare(`SELECT k.read_only FROM noah_intake_families f JOIN noah_intake_checks k ON k.candidate_id=f.representative_id
    WHERE f.id=?`, familyId).first<{ read_only: number | null }>())?.read_only === 1;
  const runOf = async (owner: string, packageId: string, open: boolean) => {
    const row = await prepare(LATEST(open), owner, packageId).first<{ id: string }>();
    return row ? load(owner, row.id) : null;
  };

  /** 画面の形。進んでいる頼みが終わっていれば、「進める」を送ってよい印を付ける。 */
  async function present(owner: string, job: RunJob) {
    const run = job.noahPackageRun, step = run.steps[run.current], last = step?.attempts.at(-1);
    let advance = false;
    if (run.state === 'running' && step) {
      if (last?.state === 'running' && last.askId) {
        const row = await askRow(owner, last.askId);
        advance = !row || row.finished_at !== null || noahAskRunGone(row, now());
      } else advance = !(step.wait?.reason === 'busy' && step.wait.until > now());
    } else if (run.state === 'waiting' && step?.wait?.reason === 'connect' && step.candidates[step.candidate]) {
      advance = !!(await connectionOf(owner, step.candidates[step.candidate].familyId));
    }
    return noahPackageRunView(job, job.status === 'active' && advance && (run.queue?.expires ?? 0) <= now());
  }

  /** 前の工程の成果の文（正本は、その依頼の Work）。本人がやった工程・成果が無い時は空。 */
  async function previousText(owner: string, run: NoahPackageRun): Promise<string | null> {
    const previous = run.steps[run.current - 1]?.output;
    if (!previous) return '';
    const row = await askRow(owner, previous.askId);
    if (!row || row.state !== 'succeeded' || row.finished_at === null) return null;
    const text = await resultText(owner, row);
    const { excerpt, truncated } = noahRunExcerpt(text);
    if (!text.trim() || excerpt !== previous.excerpt || truncated !== previous.truncated ||
      (previous.textSha256 ? await sha256Hex(text) !== previous.textSha256 : truncated)) return null;
    return text;
  }

  /**
   * 頼む（工程の頼みの ID を実行に書いてから、Noah の頼む流れで受け付ける）。受け付けたら、相手へ 1 回呼ぶ run を返す。
   * 受け付けられなかった（上限・混雑・閉じている・接続が使えない）時は、その頼みを取り消して、少し待つか、つなぐのを待つ。
   */
  async function ask(owner: string, reviewer: boolean, job: RunJob, request: {
    connectionId: string; tool: string; toolSha256: string; input: Record<string, unknown>; sent: string; readOnly: boolean; confirm: boolean;
  }): Promise<Driven | 'again'> {
    const run = job.noahPackageRun, step = run.steps[run.current];
    if (exhausted(run, now())) return { job: await save(owner, job, noahRunSettle(run, now(), 'failed', budgetMessage)) };
    if (run.memory && !(await memory.resolve(owner, run.packageId, run.memory, run.input))) {
      return { job: await save(owner, job, noahRunSettle(run, now(), 'failed', M.memoryChanged)) };
    }
    const askId = await noahRunAskId(job.id, run.current, step.attempts.length + 1);
    const claimed = await save(owner, job, noahRunAsked(run, now(), { askId, readOnly: request.readOnly, sent: request.sent, confirmed: request.confirm }));
    if (!claimed) return 'again';
    let accepted: Reply & { run?: () => Promise<void> };
    try {
      accepted = await asks.ask(owner, reviewer, { id: askId, connectionId: request.connectionId, tool: request.tool, toolSha256: request.toolSha256, input: request.input, confirm: request.confirm, screen: null }, { id: claimed.id, revision: claimed.revision, readOnly: request.readOnly });
    } catch (error) {
      // 使えない接続は NoahAgentError（404・409）。それ以外の失敗も、ここで受けて、少し待つ（同じ所を回り続けない）。
      accepted = error instanceof NoahAgentError ? failed(error.status, error.message) : failed(503, M.notNow);
    }
    if ((accepted.status === 202 || accepted.status === 200) && !accepted.body.error) return { job: claimed, run: accepted.run };
    // 受け付けられなかった（依頼の行は無い。相手へは送っていない）。
    const latest = await load(owner, job.id);
    if (!latest) return { job: null };
    if (latest.revision !== claimed.revision || latest.noahPackageRun.stopRequested) return { job: latest };
    const back = noahRunUnasked(latest.noahPackageRun, askId);
    const message = typeof accepted.body.error === 'string' ? accepted.body.error : M.notNow;
    const candidate = step.candidates[step.candidate];
    // 接続が使えない（切られた・条件が変わった）時は、つなぎ直すのを待つ。上限・混雑・閉じている時は、少し待って続ける。
    const unusable = accepted.status === 404 || (accepted.status === 409 && [NOAH_CONNECT_MESSAGES.notConnected, NOAH_CONNECT_MESSAGES.reconsent, NOAH_CONNECT_MESSAGES.unusable,
      NOAH_CONNECT_MESSAGES.withdrawn, NOAH_CONNECT_MESSAGES.missing].includes(message));
    if (accepted.status === 403) return { job: await save(owner, latest, noahRunWait(back, { reason: 'retry', candidate: step.candidate, message })) };
    if (accepted.status === 409 && !unusable && !request.confirm && message.includes('毎回の確認')) {
      return { job: await save(owner, latest, noahRunWait(back, { reason: 'confirm', candidate: step.candidate,
        connectionId: request.connectionId, toolSha256: request.toolSha256, input: request.input, sent: request.sent, summary: message })) };
    }
    const wait: NoahRunWait = unusable
      ? { reason: 'connect', candidate: step.candidate, message: `${message} ${M.connect(candidate?.name ?? '')}` }
      : { reason: 'busy', until: now() + NOAH_PACKAGE_RUN_LIMITS.crowdedMs, message };
    const saved = await save(owner, latest, noahRunWait(back, wait));
    return { job: saved ?? latest, ...(wait.reason === 'busy' ? { busyUntil: wait.until } : {}) };
  }

  /** 次の頼みを用意する（相手へ握手して、道具の今の定義を読む）。人が押す所なら、そこで止める。 */
  async function prepareStep(owner: string, reviewer: boolean, job: RunJob): Promise<Driven | 'again'> {
    const run = job.noahPackageRun, step = run.steps[run.current], at = now();
    const settle = async (next: NoahPackageRun, extra: Partial<Driven> = {}): Promise<Driven | 'again'> => { const saved = await save(owner, job, next); return saved ? { job: saved, ...extra } : 'again'; };
    if (step.kind === 'person') return settle(noahRunWait(run, { reason: 'person' }));
    if (exhausted(run, now())) return settle(noahRunSettle(run, at, 'failed', budgetMessage));
    const previous = await previousText(owner, run);
    if (previous === null) return settle(noahRunSettle(run, at, 'failed', '前の工程の成果が変わったため送信を止めました。'));
    const candidate = step.candidates[step.candidate];
    const connectionId = await connectionOf(owner, candidate.familyId);
    if (!connectionId) return settle(noahRunWait(run, { reason: 'connect', candidate: step.candidate, message: M.connect(candidate.name) }));
    let listed: Reply;
    try {
      listed = await connections.tools(owner, reviewer, connectionId, candidate.tool);
    } catch (error) {
      if (!(error instanceof NoahAgentError)) throw error;
      // 取り下げられた Agent は、次の候補へ。それ以外（切られた・条件が変わった）は、つなぎ直すのを待つ。
      if (error.message === NOAH_CONNECT_MESSAGES.withdrawn) return settle(noahRunRefused(run, at, error.message, 'agent'));
      return settle(noahRunWait(run, { reason: 'connect', candidate: step.candidate, message: `${error.message} ${M.connect(candidate.name)}` }));
    }
    if (listed.status === 429) {
      const until = at + NOAH_PACKAGE_RUN_LIMITS.busyMs;
      return settle(noahRunWait(run, { reason: 'busy', until, message: M.busy }), { busyUntil: until });
    }
    if (listed.status === 503) {
      const until = at + NOAH_PACKAGE_RUN_LIMITS.crowdedMs;
      return settle(noahRunWait(run, { reason: 'busy', until, message: typeof listed.body.error === 'string' ? listed.body.error : M.notNow }), { busyUntil: until });
    }
    const error = typeof listed.body.error === 'string' ? listed.body.error : M.unusable;
    if (listed.status !== 200) return settle(noahRunRefused(run, at, error, listed.status === 404 || listed.status === 409 ? 'agent' : 'transient'));
    const item = (listed.body.tools as ToolItem[] | undefined)?.[0];
    const form = item?.usable && usableForm(item.form) ? item.form : null;
    if (!item || !form) return settle(noahRunRefused(run, at, M.unusable, 'agent'));
    // 送る物: 本人が入れた物 → 本人が最初の工程に入れた物 → 前の工程の成果（決まった取り出し方）。
    const given = step.given ? noahFormArgs(form, step.given) : null;
    const built = step.given ? (given?.ok ? { ok: true as const, input: step.given, sent: noahSentLine(step.given) } : { ok: false as const, message: `${given?.ok === false ? given.message : ''} 送る物を入れ直してください。`.trim() })
      : run.current === 0 && step.candidate === 0 ? { ok: true as const, input: run.input, sent: noahSentLine(run.input) }
      : run.current === 0 ? noahStepInput(form, { kind: 'person', input: run.input })
      : noahStepInput(form, { kind: 'previous', text: previous });
    if (!built.ok) return settle(noahRunWait(run, { reason: 'input', candidate: step.candidate, connectionId, message: built.message }));
    // 読み取りだけと宣言していない道具の最初の 1 回は、本人が中身（送る物）を確かめて押す。
    if (item.needsConfirm) {
      return settle(noahRunWait(run, { reason: 'confirm', candidate: step.candidate, connectionId, toolSha256: item.sha256, input: built.input, sent: built.sent, summary: item.summary }));
    }
    return ask(owner, reviewer, job, { connectionId, tool: candidate.tool, toolSha256: item.sha256, input: built.input, sent: built.sent, readOnly: item.readOnly, confirm: false });
  }

  /**
   * 進める（何回呼んでも、同じ頼みは 1 回だけ）。終わった頼みの成果か理由を書き、次の頼みを用意する。
   * until を過ぎていたら、相手へ握手しない（応答の後に続けてよい時間の外。画面か、次の呼び出しが続ける）。
   * 返す run は、今すぐ回してよい頼み（相手へ 1 回呼ぶ）。
   */
  async function advance(owner: string, reviewer: boolean, id: string, until?: number): Promise<Driven> {
    for (let round = 0; round < NOAH_PACKAGE_RUN_LIMITS.rounds; round++) {
      const job = await load(owner, id);
      if (!job) return { job: null };
      const run = job.noahPackageRun;
      if (job.status !== 'active' || noahRunFinished(run)) return { job };
      if (deps.workerLease && (run.queue?.lease !== deps.workerLease || (run.queue.expires ?? 0) <= now())) return { job };
      if (!deps.workerLease && (run.queue?.expires ?? 0) > now() && !run.stopRequested) return { job };
      const step = run.steps[run.current], last = step.attempts.at(-1);
      if (last?.state === 'running' && last.askId) {
        const row = await askRow(owner, last.askId);
        if (!row) {
          // A concurrent request may still be inserting the ask. Never replay a missing write.
          if (!run.stopRequested && now() < last.at + NOAH_PACKAGE_RUN_LIMITS.queuedMs) return { job };
          await save(owner, job, noahRunAfterAttempt(run, now(), {
            askId: last.askId,
            state: run.stopRequested ? 'stopped' : 'unknown', error: '依頼の受付を確認できません。', sent: true,
          }));
          continue;
        }
        if (row.finished_at === null) {
          const at = now();
          // 実行の場が無くなった頼み・始まらなかった頼みは、巡回の後始末と同じ決まりで終える（取り直して呼び直さない）。
          if (noahAskRunGone(row, at)) { await finishGoneNoahAsk(deps, row); continue; }
          if (row.state === 'queued' && at - row.created_at > NOAH_PACKAGE_RUN_LIMITS.queuedMs) {
            await finishNoahAsk(deps, row, 'failed', { state: 'failed', error: NOAH_ASK_END_MESSAGES.notStarted }, { only: 'queued' });
            continue;
          }
          return { job };
        }
        // 相手へ送ったか（tool_calls）も渡す。読み取りだけでない道具は、送った後の失敗を自動で頼み直さない（本人が決める）。
        const text = row.state === 'succeeded' ? await resultText(owner, row) : '';
        const outcome = row.state === 'succeeded' ? { state: 'succeeded' as const, ...noahRunExcerpt(text), textSha256: await sha256Hex(text) }
          : { state: row.state === 'unknown' ? 'unknown' as const : row.state === 'stopped' ? 'stopped' as const : 'failed' as const, error: row.error, sent: row.tool_calls > 0 };
        const observed = { ...run, steps: run.steps.map(s => s === step ? { ...s,
          attempts: [...s.attempts.slice(0, -1), { ...last, toolCalls: row.tool_calls }] } : s) };
        await save(owner, job, noahRunAfterAttempt(observed, row.finished_at, { ...outcome, askId: last.askId }));
        continue;
      }
      if (run.stopRequested) { await save(owner, job, noahRunSettle(run, now(), 'stopped', M.stopped)); continue; }
      // つなぐのを待っていた候補に、本人がつないだら、続ける（つなぐのは Agent の詳細の画面で、ここでは押さない）。
      if (step.state === 'waiting' && step.wait?.reason === 'connect' && step.candidates[step.candidate]
        && await connectionOf(owner, step.candidates[step.candidate].familyId)) { await save(owner, job, noahRunRetry(run)); continue; }
      if (step.state === 'waiting') return { job };
      if (step.wait?.reason === 'busy' && step.wait.until > now()) return { job, busyUntil: step.wait.until };
      if (until !== undefined && now() > until) return { job };
      const prepared = await prepareStep(owner, reviewer, job);
      if (prepared !== 'again') return prepared;
    }
    return { job: await load(owner, id) };
  }

  /** 応答の後に続ける: 頼みを 1 回ずつ回し、終わったら次を用意する。until を過ぎたら、画面に任せる。 */
  async function drive(owner: string, reviewer: boolean, id: string, until: number, first?: () => Promise<void>): Promise<void> {
    if (first) await first();
    for (let round = 0; round < NOAH_PACKAGE_RUN_LIMITS.rounds; round++) {
      const next = await advance(owner, reviewer, id, until);
      if (next.run) { await next.run(); continue; }
      if (next.busyUntil !== undefined && next.busyUntil <= until) { await sleep(Math.max(0, next.busyUntil - now())); continue; }
      return;
    }
  }

  /** `POST /api/noah/package-runs`。本人が入力欄で見た最初の工程の定義と、入れた物で始める。 */
  async function start(owner: string, reviewer: boolean, input: {
    id: string; packageId: string; memory?: NoahMemorySelection; criteria?: string[]; maxCalls?: number; deadline?: number; connectionId: string; tool: string; toolSha256: string; input: Record<string, unknown>; confirm: boolean; screen: 'narrow' | 'wide' | null;
  }): Promise<Reply & { run?: () => Promise<void> }> {
    // 同じ操作 ID の再送は、今の状態で答える（もう 1 回は始めない）。別の本人の ID も、同じ文で断る。
    const requestDigest = await sha256Hex(canonicalJson({ packageId: input.packageId, connectionId: input.connectionId,
      tool: input.tool, toolSha256: input.toolSha256, args: input.input, criteria: input.criteria,
      memory: input.memory, confirm: input.confirm, maxCalls: input.maxCalls, deadline: input.deadline }));
    const replay = async (job: RunJob | null) => job && job.noahPackageRun.packageId === input.packageId &&
      (job.noahPackageRun.requestDigest ? job.noahPackageRun.requestDigest === requestDigest :
        !input.memory && !input.criteria && !input.deadline && !input.maxCalls && canonicalJson(job.noahPackageRun.input) === canonicalJson(input.input))
      ? reply(200, await present(owner, job)) : failed(409, M.changedRequest);
    const same = await prepare('SELECT user_id FROM work_jobs WHERE id=?', input.id).first<{ user_id: string }>();
    if (same) {
      const job = same.user_id === owner ? await load(owner, input.id) : null;
      return replay(job);
    }
    if (!noahAllowed(flags, 'ask', reviewer)) return failed(503, M.closed);
    if (input.memory) {
      const resolved = await memory.resolve(owner, input.packageId, input.memory, input.input);
      if (!resolved) return failed(409, '再利用する成果を読み直してください。');
      input = { ...input, input: resolved };
    }
    const options = noahShelfOptions(deps.shelfFlags, { reviewer, deviceOnline: false, recommendations: false });
    if (!options.visible || !noahAllowed(flags, 'list', reviewer)) return failed(404, M.noPackage);
    const card = await shelf.runnable(input.packageId, reviewer);
    if (!card) return failed(404, M.noPackage);
    const { pkg, steps } = card, first = pkg.steps[0].ref;
    if (first.kind !== 'family' || first.tool !== input.tool) return failed(409, M.wrongStart);
    // 前提: カードの工程の Agent に、全部つないである事（足りなければ、つなぐ所を返す）。次の候補は、前提にしない。
    const needs: { step: number; agent: { id: string; name: string } | null; tool: string; href: string }[] = [];
    for (const [index, step] of pkg.steps.entries()) {
      if (step.ref.kind !== 'family') continue;
      const connected = await connectionOf(owner, step.ref.familyId);
      if (!connected) needs.push({ step: index, agent: steps[index].agent, tool: step.ref.tool, href: noahPackageAgentHref(step.ref.familyId, step.ref.tool, pkg.id) });
      else if (index === 0 && connected !== input.connectionId) return failed(409, M.wrongStart);
    }
    if (needs.length) return failed(409, M.needsConnect, { needs });
    // 同じ本人・同じカードの、終わっていない実行があれば、それを開く（二度押しで、もう 1 つ始めない）。
    const open = await runOf(owner, pkg.id, true);
    if (open) return reply(200, { ...(await present(owner, open)), opened: true });

    const at = now();
    const fresh = noahPackageRun({
      packageId: pkg.id, packageRevision: pkg.revision, title: pkg.title, input: input.input,
      steps: pkg.steps.map((step, index) => {
        const view = steps[index], ref = step.ref;
        if (ref.kind !== 'family') return { kind: 'person' as const, role: view.role, label: ref.kind === 'owner' ? ref.label : view.tool, pick: null, candidates: [] };
        return {
          kind: 'agent' as const, role: view.role, label: null, pick: view.sends.from === 'previous' ? view.sends.pick : null,
          candidates: [{ familyId: ref.familyId, tool: ref.tool, name: view.agent?.name ?? ref.familyId },
            ...(step.alternates ?? []).map((item, n) => ({ familyId: item.familyId, tool: item.tool, name: view.alternates?.[n]?.name ?? item.familyId }))],
        };
      }),
    }, at);
    if (input.deadline !== undefined && input.deadline <= at) return failed(409, budgetMessage);
    fresh.memory = input.memory;
    fresh.requestDigest = requestDigest;
    fresh.maxCalls = input.maxCalls;
    fresh.deadline = input.deadline;
    fresh.trace = [{ at, revision: 1, step: 0, candidate: 0, attempt: 1, state: 'running', reason: input.confirm ? 'confirmed' : 'dispatch' }];
    if (input.criteria) fresh.criteria = input.criteria;
    const askId = await noahRunAskId(input.id, 0, 1);
    const asked = noahRunAsked(fresh, at, { askId, confirmed: input.confirm, readOnly: await familyReadOnly(first.familyId), sent: noahSentLine(input.input) });
    const job = noahPackageRunWork(input.id, asked, at);
    const inserted = await prepare(`INSERT INTO work_jobs (id,user_id,payload,revision,updated_at) SELECT ?,?,?,?,? WHERE NOT EXISTS (${OPEN_RUN}) ON CONFLICT(id) DO NOTHING`,
      job.id, owner, JSON.stringify(job), job.revision, job.updatedAt, owner, pkg.id).run();
    if (inserted.meta.changes !== 1) {
      // 同時に、同じ操作 ID か、同じカードの実行が先に入った。
      const again = await load(owner, input.id);
      if (again) return replay(again);
      const other = await runOf(owner, pkg.id, true);
      return other ? reply(200, { ...(await present(owner, other)), opened: true }) : failed(409, M.changedRequest);
    }
    if (fresh.memory && !(await memory.resolve(owner, fresh.packageId, fresh.memory, fresh.input))) {
      const ended = await save(owner, job as RunJob, noahRunSettle(noahRunUnasked(asked, askId), now(), 'failed', M.memoryChanged));
      return failed(409, M.memoryChanged, { run: await present(owner, ended ?? job as RunJob) });
    }
    // 最初の工程の頼み（本人が入力欄で見た定義と、入れた物。読み取りだけでない道具は、本人の確かめの印と一緒に）。
    let accepted: Reply & { run?: () => Promise<void> };
    try {
      accepted = await asks.ask(owner, reviewer, { id: askId, connectionId: input.connectionId, tool: input.tool, toolSha256: input.toolSha256, input: input.input, confirm: input.confirm, screen: input.screen }, { id: job.id, revision: job.revision, readOnly: asked.steps[0].attempts[0].readOnly });
    } catch (error) {
      accepted = error instanceof NoahAgentError ? failed(error.status, error.message) : failed(503, M.notNow);
    }
    const saved = (await load(owner, job.id)) ?? (job as RunJob);
    if ((accepted.status === 202 || accepted.status === 200) && !accepted.body.error) return { status: 202, body: await present(owner, saved), run: accepted.run };
    // 受け付けられなかった（上限・混雑・切り替え・定義が変わった）: この実行は、始めずに終える。もう一度「始める」で、新しく始められる。
    const message = typeof accepted.body.error === 'string' ? accepted.body.error : M.notNow;
    if (saved.revision !== job.revision || saved.noahPackageRun.stopRequested) return failed(409, M.stale, { run: await present(owner, saved) });
    // 1 台で同時に動かせる数に来た時だけは、終えずに、2 つ目からの工程と同じく、少し待って頼み直す（同じ文を、待つ理由として出す）。
    if (accepted.body.waiting === true) {
      const held = await save(owner, saved, noahRunWait(noahRunUnasked(saved.noahPackageRun, askId), { reason: 'busy', until: now() + NOAH_PACKAGE_RUN_LIMITS.crowdedMs, message }));
      if (held) return { status: 202, body: await present(owner, held) };
    }
    const ended = await save(owner, saved, noahRunSettle(noahRunUnasked(saved.noahPackageRun, askId), now(), 'failed', message));
    return failed(accepted.status >= 400 ? accepted.status : 409, message, { run: await present(owner, ended ?? saved) });
  }

  /** `POST /api/noah/package-runs/[id]`。進める（advance）と、本人が押す所（confirm・input・retry・next・done・stop）。 */
  async function act(owner: string, reviewer: boolean, id: string, action: {
    action: 'accept' | 'advance' | 'confirm' | 'input' | 'retry' | 'next' | 'done' | 'stop'; revision: number | null; input?: Record<string, unknown>; toolSha256?: string; confirm?: boolean;
  }): Promise<Reply & { run?: () => Promise<void> }> {
    const job = await load(owner, id);
    if (!job) return failed(404, M.missing);
    if (action.action === 'advance') {
      const next = await advance(owner, reviewer, id, now() + NOAH_PACKAGE_RUN_LIMITS.chainMs);
      return { ...reply(200, await present(owner, next.job ?? job)), ...(next.run ? { run: next.run } : {}) };
    }
    if (action.revision !== job.revision) return failed(409, M.stale, { run: await present(owner, job) });
    const run = job.noahPackageRun, step = run.steps[run.current], wait = step?.wait;
    if (action.action === 'accept') {
      if (job.status !== 'review' || run.state !== 'succeeded' || !run.inspection?.passed) return failed(409, M.notNow);
      if (!(await inspectSaved(owner, run)).passed) return failed(409, '保存した成果が変わったため受領できません。');
      const accepted = applyWorkCommand(job, { id: crypto.randomUUID(), action: 'complete', note: '本人が成果を受領' },
        job.revision, new Date(now()).toISOString(), 'noah-package') as RunJob;
      return await jobs.update(owner, accepted, job.revision) ? reply(200, await present(owner, accepted)) : failed(409, M.stale);
    }
    if (job.status !== 'active' || noahRunFinished(run)) return failed(409, M.finished, { run: await present(owner, job) });
    const refused = async () => failed(409, M.notNow, { run: await present(owner, job) });
    const answer = async (driven: Driven | 'again') => {
      if (driven === 'again') return failed(409, M.stale, { run: await present(owner, (await load(owner, id)) ?? job) });
      return { ...reply(200, await present(owner, driven.job ?? job)), ...(driven.run ? { run: driven.run } : {}) };
    };
    if (action.action === 'stop') {
      const last = step?.attempts.at(-1);
      if (last?.state === 'running' && last.askId) {
        // 進んでいる頼みは、止める事を頼む（相手で実行が始まっていれば止められない。届いた成果は、採らない）。止まったら、この実行も止まる。
        const saved = await save(owner, job, { ...run, stopRequested: true });
        if (!saved) return failed(409, M.stale, { run: await present(owner, (await load(owner, id)) ?? job) });
        const row = await askRow(owner, last.askId);
        if (row && row.finished_at === null) await asks.stop(owner, last.askId, row.revision);
        return answer(await advance(owner, reviewer, id, now()));
      }
      const saved = await save(owner, job, noahRunSettle(run, now(), 'stopped', M.stopped));
      return saved ? reply(200, await present(owner, saved)) : failed(409, M.stale, { run: await present(owner, (await load(owner, id)) ?? job) });
    }
    if (action.action === 'confirm') {
      if (wait?.reason !== 'confirm') return refused();
      const candidate = step.candidates[step.candidate];
      return answer(await ask(owner, reviewer, job, { connectionId: wait.connectionId, tool: candidate.tool, toolSha256: wait.toolSha256, input: wait.input, sent: wait.sent, readOnly: false, confirm: true }));
    }
    if (action.action === 'input') {
      if (wait?.reason !== 'input' || !action.input || !action.toolSha256) return refused();
      const candidate = step.candidates[step.candidate];
      const connectionId = wait.connectionId ?? (await connectionOf(owner, candidate.familyId));
      if (!connectionId) return answer(await save(owner, job, noahRunWait(run, { reason: 'connect', candidate: step.candidate, message: M.connect(candidate.name) })).then((saved) => (saved ? { job: saved } : 'again' as const)));
      const given = await save(owner, job, noahRunGiven(run, action.input));
      if (!given) return failed(409, M.stale, { run: await present(owner, (await load(owner, id)) ?? job) });
      // 本人が入力欄で見た定義（toolSha256）で頼む。読み取りだけでない道具は、本人の確かめの印と一緒に。
      return answer(await ask(owner, reviewer, given, { connectionId, tool: candidate.tool, toolSha256: action.toolSha256, input: action.input, sent: noahSentLine(action.input), readOnly: false, confirm: action.confirm === true }));
    }
    if (action.action === 'retry') {
      if (wait?.reason !== 'retry') return refused();
      const saved = await save(owner, job, noahRunRetry(run));
      return saved ? answer(await advance(owner, reviewer, id, now() + NOAH_PACKAGE_RUN_LIMITS.chainMs)) : failed(409, M.stale, { run: await present(owner, (await load(owner, id)) ?? job) });
    }
    if (action.action === 'next') {
      if (!wait || wait.reason === 'person' || wait.reason === 'busy' || step.candidate + 1 >= step.candidates.length) return failed(409, M.noNext, { run: await present(owner, job) });
      const saved = await save(owner, job, noahRunSwitch(run, now(), M.next(step.candidates[step.candidate + 1].name)));
      return saved ? answer(await advance(owner, reviewer, id, now() + NOAH_PACKAGE_RUN_LIMITS.chainMs)) : failed(409, M.stale, { run: await present(owner, (await load(owner, id)) ?? job) });
    }
    // done: 本人がやる工程を済ませた。
    if (wait?.reason !== 'person') return refused();
    const saved = await save(owner, job, noahRunPersonDone(run, now()));
    return saved ? answer(await advance(owner, reviewer, id, now() + NOAH_PACKAGE_RUN_LIMITS.chainMs)) : failed(409, M.stale, { run: await present(owner, (await load(owner, id)) ?? job) });
  }

  async function get(owner: string, id: string): Promise<Reply> {
    const job = await load(owner, id);
    return job ? reply(200, await present(owner, job)) : failed(404, M.missing);
  }
  /** そのカードの、本人の新しい実行（パッケージの中の画面が、続きを出す）。無ければ run は null。 */
  async function latest(owner: string, packageId: string): Promise<Reply> {
    const job = await runOf(owner, packageId, false);
    return reply(200, { run: job ? await present(owner, job) : null });
  }

  return { start, act, get, latest, advance, drive };
}

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX64 = /^[a-f0-9]{64}$/;
const TOOL_NAME = /^[A-Za-z0-9_.:/-]{1,128}$/;
const PACKAGE_ID = /^pkg:[a-z0-9][a-z0-9-]{1,62}$/u;
const ACTIONS = ['accept', 'advance', 'confirm', 'input', 'retry', 'next', 'done', 'stop'] as const;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
/** 本文の大きさ（入力欄の値は 12,000 bytes まで。lib/noah-form.ts）。 */
const BODY_BYTES = 16_000;

function failure(error: unknown) {
  if (error instanceof NoahAgentError) return json({ error: error.status === 413 ? '送信内容が大きすぎます。' : error.message }, error.status);
  if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: '保存先を開けませんでした。もう一度お試しください。' }, 401);
  return json({ error: 'パッケージの実行を確かめられません。少し待ってから再試行してください。' }, 503);
}

/**
 * パッケージの実行の入口。collection は `/api/noah/package-runs`、item は `/api/noah/package-runs/[id]`。
 * どれも、サインイン済みの本人だけ。書き込みは、同じ Noah の画面から（Origin）、始めた時と同じ account で（ownerScope）、JSON で。
 * 応答を返した後に、次の工程まで同じ実行の中で続ける（waitUntil。預ける先が無い時は、その場で終える）。
 */
export function createNoahPackageRunApi(deps: NoahPackageRunDependencies) {
  const service = createNoahPackageRunService(deps), now = deps.now ?? Date.now;
  type Context = { owner: string; reviewer: boolean; url: URL };
  const later = async (work: Promise<unknown>) => { const quiet = work.catch(() => undefined); if (deps.waitUntil) deps.waitUntil(quiet); else await quiet; };
  const respond = async (request: Request, methods: string[], handle: (context: Context) => Promise<Reply | Response>) => {
    try {
      if (!methods.includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      const owner = await deps.authenticate(request), url = new URL(request.url), ownerScope = await ownerScopeFor(owner);
      if (request.method !== 'GET') {
        if (request.headers.get('origin') !== url.origin) return json({ error: '同じNoahから操作してください。' }, 403);
        if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) return json({ error: 'アカウントが変わりました。再読込してください。' }, 409);
        if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで操作してください。' }, 415);
      }
      const result = await handle({ owner, reviewer: deps.reviewers.includes(owner), url });
      return result instanceof Response ? result : json({ ...result.body, ownerScope }, result.status);
    } catch (error) {
      return failure(error);
    }
  };
  const body = async (request: Request) => {
    const bytes = await boundedNoahBody(request, BODY_BYTES);
    let value: unknown;
    try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw new NoahAgentError('入力形式を確認してください。'); }
    if (!record(value)) throw new NoahAgentError('入力形式を確認してください。');
    return value;
  };
  /** 応答の後に、次の工程まで続ける。 */
  const continued = (owner: string, reviewer: boolean, id: string, first?: () => Promise<void>) => later(service.drive(owner, reviewer, id, now() + NOAH_PACKAGE_RUN_LIMITS.chainMs, first));

  return {
    collection: (request: Request) => respond(request, ['GET', 'POST'], async ({ owner, reviewer, url }) => {
      if (request.method === 'GET') {
        const packageId = url.searchParams.get('package');
        if (packageId === null || !PACKAGE_ID.test(packageId)) return json({ run: null });
        if (url.searchParams.get('memory') === 'accepted') return reply(200, { memory: await packageMemory(deps.db).list(owner, packageId) });
        return service.latest(owner, packageId);
      }
      const value = await body(request), form = value.form;
      if (Object.keys(value).some((key) => !['id', 'packageId', 'connectionId', 'form', 'screen', 'criteria', 'maxCalls', 'deadline', 'memory'].includes(key)) || typeof value.id !== 'string' || !UUID.test(value.id)
        || typeof value.packageId !== 'string' || !PACKAGE_ID.test(value.packageId) || typeof value.connectionId !== 'string' || !UUID.test(value.connectionId) || !record(form)
        || Object.keys(form).some((key) => !['tool', 'toolSha256', 'input', 'confirm'].includes(key))
        || typeof form.tool !== 'string' || !TOOL_NAME.test(form.tool) || typeof form.toolSha256 !== 'string' || !HEX64.test(form.toolSha256) || !record(form.input)
        || (form.confirm !== undefined && form.confirm !== true)) throw new NoahAgentError('操作ID・パッケージ・接続・道具・入力を確認してください。');
      for (const limit of [value.maxCalls, value.deadline]) {
        if (limit !== undefined && (!Number.isSafeInteger(limit) || Number(limit) < 1)) throw new NoahAgentError('上限を確認してください。');
      }
      if (value.criteria !== undefined && !noahRunCriteriaValid(value.criteria)) throw new NoahAgentError('完了条件を確認してください。');
      if (value.memory !== undefined && !isMemorySelection(value.memory)) throw new NoahAgentError('再利用する成果を確認してください。');
      const started = await service.start(owner, reviewer, {
        memory: value.memory,
        maxCalls: value.maxCalls as number | undefined, deadline: value.deadline as number | undefined,
        criteria: Array.isArray(value.criteria) ? value.criteria.map(item => item.trim()) : undefined,
        id: value.id, packageId: value.packageId, connectionId: value.connectionId, tool: form.tool, toolSha256: form.toolSha256, input: form.input, confirm: form.confirm === true,
        screen: value.screen === 'narrow' || value.screen === 'wide' ? value.screen : null,
      });
      if (started.run) await continued(owner, reviewer, value.id, started.run);
      // 続けた分を返す（試験と、預ける先が無い時は、ここで終わっている）。
      if (started.status === 202 && !deps.waitUntil) return service.get(owner, value.id).then((now) => ({ ...now, status: 202 }));
      return started;
    }),
    item: (request: Request, id: string) => respond(request, ['GET', 'POST'], async ({ owner, reviewer }) => {
      if (!UUID.test(id)) return json({ error: M.missing }, 404);
      if (request.method === 'GET') return service.get(owner, id);
      const value = await body(request);
      const action = value.action;
      if (typeof action !== 'string' || !(ACTIONS as readonly string[]).includes(action)
        || Object.keys(value).some((key) => !['action', 'revision', 'input', 'toolSha256', 'confirm'].includes(key))
        || (action !== 'advance' && (!Number.isSafeInteger(value.revision) || Number(value.revision) < 1))
        || (value.input !== undefined && !record(value.input)) || (value.toolSha256 !== undefined && (typeof value.toolSha256 !== 'string' || !HEX64.test(value.toolSha256)))
        || (value.confirm !== undefined && value.confirm !== true)) throw new NoahAgentError('操作と版を確認してください。');
      const result = await service.act(owner, reviewer, id, {
        action: action as (typeof ACTIONS)[number], revision: action === 'advance' ? null : Number(value.revision),
        ...(record(value.input) ? { input: value.input } : {}), ...(typeof value.toolSha256 === 'string' ? { toolSha256: value.toolSha256 } : {}), confirm: value.confirm === true,
      });
      if (result.run) await continued(owner, reviewer, id, result.run);
      if (result.run && !deps.waitUntil) return service.get(owner, id);
      return result;
    }),
  };
}
