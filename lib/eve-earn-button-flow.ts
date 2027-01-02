/** 作業票415。本人の紙とボタン。操作は standing の本人確認済みの入口からだけ受け取る。 */
import { NOAH_ACCOUNTS, noahBlueprints, type NoahBlueprint, type NoahBlueprintPlan } from './noah-business.ts';
import { EVE_EARN_SEND_ID, eveEarnAgentId, type EveEarnAgent } from './eve-earn-agent.ts';
import { EVE_GIG_DESIGN, EVE_GIG_PROMISE, type EveButtonMandate } from './eve-earn-mandate.ts';
import { eveEarnActive, eveEarnChoices, eveEarnOwned, eveEarnApprovalRows, eveEarnRevokedRows, type EarnHistory } from './eve-earn-selection.ts';
import { eveCreateOfficial } from './eve-earn-create.ts';
import { eveEarnAnswer, eveEarnMaterial, eveEarnPublication } from './eve-earn-engine.ts';
import { eveInventAsk, eveInventFollow, eveInventMediaResults, eveInventIdeas, eveInventInputs, eveInventPlan, eveInventWaiting, eveInvents, type EveInventAsk } from './eve-earn-invent.ts';
import { eveInventAsksResult } from './eve-invent-result.ts';
import { EVE_EARN_LIMIT } from './eve-earn-plan.ts';
import type { InventIdea } from './eve-invent.ts';
import { eveNeedsPageUrl } from './eve-combination-run.ts';
import type { EveStep } from './eve-combination.ts';
import type { NoahStandingStore } from './noah-standing-store.ts';
import { standingTimeZone } from './noah-standing-contract.ts';
import { eveEarnFiles, type EarnDownload } from './eve-earn-files.ts';

export type EarnButtonTurn = {
  runId: string; stepId: string; label: string; why: string; where: string;
  field: 'affiliateUrl' | 'url' | 'csv' | 'note' | 'result'; material?: string; publication?: true; files?: EarnDownload[];
};
export type EarnButtonView = {
  open: true; state: 'setup' | 'running' | 'stopped'; revision: number | null; reason: string | null;
  sheet: { version: string; work: string; plans: string[]; tasks: string[]; ownerTasks: string[];
    cost: string; stop: string; missing: string[]; mandate: string | null };
  active: { label: string; step: string }[]; turns: EarnButtonTurn[];
  gig?: { sent: number; waiting: number };
  canStop?: true;
  /** 考えた商売。busy: 1 つ動いている（か、順番を待つ）。next: 結果から決めた次の一手。idea がある時だけ、押して始められる。 */
  invent?: { results?: ReturnType<typeof eveInventMediaResults>; busy: boolean; tried: string[]; next?: { runId: string; text: string; idea?: string } };
  approvals?: { runId: string; revision: number; label: string }[];
};
type ButtonStore = Pick<NoahStandingStore, 'earnAgent' | 'stopAgent' | 'purposeReady'>;
export type EarnButtonDeps = {
  createOpen?: boolean;
  db: D1Database;
  store: ButtonStore;
  agent: EveEarnAgent;
  mandate: EveButtonMandate;
  open(owner: string): Promise<boolean>;
  facts(owner: string): Promise<{ reuse: string; accounts: readonly string[] }>;
  history(owner: string, agentId: string): Promise<EarnHistory[]>;
  submit(owner: string, agentId: string, revision: number, runId: string, stepId: string, answer: unknown): Promise<boolean>;
  revokeApproval?(owner: string, agentId: string, revision: number, runId: string, runRevision: number): Promise<boolean>;
  /** 考えた商売の回を 1 つ作る。部品は呼ばない。 */
  invent?(owner: string, agentId: string, revision: number, plan: NoahBlueprint, inputs: Record<string, string>): Promise<boolean>;
  now(): number;
};
type Plan = Pick<NoahBlueprintPlan, 'id' | 'label' | 'model'>;
export function eveButtonPlans(connected: readonly string[], history: EarnHistory[], allowGig = true, createOpen = false) {
  const rows = history.map((h) => h.row);
  const catalog = new Map(noahBlueprints().map((p) => [p.id, p]));
  const active = rows.filter(eveEarnActive).flatMap((row) => {
    const plan = catalog.get(row.blueprintId);
    return plan ? [plan] : [];
  });
  return [...active.filter(p => allowGig || p.model !== 'gig'), ...eveEarnChoices(eveEarnOwned(connected, history), rows, allowGig, eveEarnRevokedRows(history), createOpen)];
}

/** 版に含めるのは約束だけ。登録欄の有無や、選択の結果が変わっても同じ約束。 */
export async function eveButtonPaper(plans: readonly Plan[], missing: string[]) {
  const gig = plans.some((plan) => plan.model === 'gig');
  return buttonPromise(gig, plans.map((p) => p.label), missing);
}
export async function buttonPromise(gig: boolean, plans: string[] = [], missing: string[] = []) {
  const promise = {
    work: 'あなたの登録でできる稼ぎ方を選び、進め、収益が出ないものをやめて次を試します。',
    tasks: ['同時に3つまで選び、毎日、進められる工程を進めます。', '承認された成果と実費を数え、14日と公開10件を目安に続けるかを判断します。'],
    ownerTasks: ['登録・本人確認・規約への同意', '提携や利用の申し込み', '内容を確かめて公開し、結果を返す'],
    cost: '0円から。収益が確定するまでお金を使いません。',
    stop: '「止める」を押すと新しい作業が止まります。すでに公開したものは残ります。',
    mandate: gig ? EVE_GIG_PROMISE : null,
  };
  const text = JSON.stringify(promise);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const version = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return { text, sheet: { ...promise, version, plans, missing } };
}

function turnField(step: EveStep): EarnButtonTurn['field'] {
  if (eveInventAsksResult(step)) return 'result';
  if (step.flow?.outputs?.includes('提携承認または申請結果')) return 'affiliateUrl';
  if (step.flow?.outputs?.includes('成果の CSV')) return 'csv';
  return eveNeedsPageUrl(step) ? 'url' : 'note';
}
const order = (step: string) => /^(?:signup|media):/u.test(step) ? 0 : step === 'apply' ? 1 : step.startsWith('export:') ? 3 : 2;
export function eveButtonProgress(history: EarnHistory[], createOpen = false) {
  const turns: EarnButtonTurn[] = [];
  const active: EarnButtonView['active'] = [];
  const labels = new Map(noahBlueprints().map((p) => [p.id, p.label]));
  const live = history.map((h) => h.row).filter(eveEarnActive);
  for (const { row, run, combination, createKind } of history) {
    if (!eveEarnActive(row)) continue;
    const label = labels.get(row.blueprintId) ?? combination.title;
    if (createKind && (createOpen !== true || eveCreateOfficial() === 'never')) {
      active.push({ label, step: '準備中' });
      continue;
    }
    if (eveInventWaiting(row, live, EVE_EARN_LIMIT)) { active.push({ label, step: '順番を待っています' }); continue; }
    const pending = combination.steps.filter((s) => run.steps[s.id]?.state === 'owner');
    const step = pending[0]?.label ?? (row.state === 'preparing' ? '準備中' : combination.steps.find((s) => run.steps[s.id]?.state !== 'done')?.label);
    active.push({ label, step: step ?? '成果を確認中' });
    for (const s of pending) {
      const current = run.steps[s.id];
      // 本人の返事・材料一式の内部記録・登録値は返さない。公開用に検査を通った本文だけを文字で渡す。
      const material = eveEarnMaterial(current.prepared);
      turns.push({ runId: row.id, stepId: s.id, label: s.label, why: s.reason || current.reason,
        where: NOAH_ACCOUNTS.find((a) => a.id === s.account)?.label ?? label, field: turnField(s),
        ...(typeof material === 'string' && material ? { material } : {}),
        ...(current.outputSha256 && ['site.host', 'publish.blog'].includes(s.capability ?? '') ? { publication: true as const } : {}) });
    }
  }
  turns.sort((a, b) => order(a.stepId) - order(b.stepId));
  return { active, turns };
}
type Picked = { ask: EveInventAsk; idea: InventIdea };
/** 案の中身は、画面から受け取らない。困りごとと鍵から、サーバーがもう一度作る。 */
function inventPicked(body: Record<string, unknown>, now: number): Picked | null {
  const ask = eveInventAsk(body.problem, body.quiet);
  const idea = ask && eveInventIdeas(ask, now).find((i) => i.key === body.key);
  return ask && idea ? { ask, idea } : null;
}
function inventNextPicked(history: readonly EarnHistory[], runId: unknown, now: number): Picked | null {
  const next = eveInventFollow(history, now);
  return next?.idea && next.runId === runId ? { ask: next.ask, idea: next.idea } : null;
}
function inventView(history: readonly EarnHistory[], now: number): NonNullable<EarnButtonView['invent']> {
  const mine = history.filter((h) => eveInvents(h.row.blueprintId)), next = eveInventFollow(history, now);
  const results = eveInventMediaResults(mine);
  return { ...(results.length ? { results } : {}), busy: mine.some((h) => eveEarnActive(h.row)), tried: [...new Set(mine.map((h) => h.row.blueprintId))],
    ...(next ? { next: { runId: next.runId, text: next.text, ...(next.idea ? { idea: next.idea.title } : {}) } } : {}) };
}
export function eveButtonConsents(db: D1Database) {
  return {
    async ready() {
      try { await db.prepare('SELECT sheet_version FROM eve_earn_consents LIMIT 0').all(); return true; }
      catch { return false; }
    },
    async has(owner: string, version: string) {
      return !!await db.prepare('SELECT 1 FROM eve_earn_consents WHERE owner_id = ? AND sheet_version = ?').bind(owner, version).first();
    },
    async agree(owner: string, version: string, text: string, at: number) {
      await db.prepare('INSERT INTO eve_earn_consents (owner_id,sheet_version,sheet,agreed_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING')
        .bind(owner, version, text, at).run();
    },
  };
}

const fields = {
  'button-start': ['sheetVersion', 'timeZone', 'agreed'],
  'button-stop': ['revision'],
  'button-resume': ['revision'],
  'button-answer': ['revision', 'runId', 'stepId', 'answer'],
  'button-revoke': ['revision', 'runId', 'runRevision'],
  'button-invent': ['revision', 'problem', 'quiet', 'key'],
  'button-invent-next': ['revision', 'runId'],
};
export function createEveButtonFlow(deps: EarnButtonDeps) {
  const { store, agent, mandate } = deps;
  const now = () => deps.now();
  const consents = eveButtonConsents(deps.db);
  const available = async (owner: string) => {
    try {
      return !!owner && await deps.open(owner) && await store.purposeReady() && await consents.ready();
    } catch { return false; }
  };
  async function snapshot(owner: string) {
    const id = await eveEarnAgentId(owner);
    const row = await store.earnAgent(owner, id);
    const facts = await deps.facts(owner);
    const history = row && !row.own && facts.reuse === 'ok' ? await deps.history(owner, row.agentId) : [];
    const handsOpen = await mandate.open(owner).catch(() => false);
    const plans = eveButtonPlans(facts.accounts, history, handsOpen, deps.createOpen);
    const heldGig = !handsOpen && history.some(h => h.row.blueprintId.startsWith('gig:') && eveEarnActive(h.row));
    const gig = heldGig || plans.some((p) => p.model === 'gig');
    const { text, sheet } = await buttonPromise(gig, plans.map(p => p.label), gig && handsOpen ? await mandate.missing(owner) : []);
    const agreed = await consents.has(owner, sheet.version);
    const status = gig && handsOpen && row && !row.own ? await mandate.status(owner, row.agentId) : null;
    return { row, plans, facts, history, gig, handsOpen, status, text, sheet, agreed };
  }
  async function view(owner: string): Promise<EarnButtonView | null> {
    if (!await available(owner)) return null;
    const { row, facts, history, gig, status, sheet, agreed } = await snapshot(owner);
    const stopped = row?.own || facts.reuse !== 'ok' || row?.state !== 'on' || (gig && !status?.active);
    const bound = row?.button ? await agent.buttonStatus(owner, row.agentId) : null;
    const state = !agreed || !row?.button || (bound && bound.version !== sheet.version) ? 'setup'
      : stopped || !bound || (gig && bound.until !== status?.until) ? 'stopped' : 'running';
    const reason = row?.own ? 'この運転は別の依頼に使われています。'
      : facts.reuse !== 'ok' ? '登録情報の再利用が止まっています。'
      : gig && row && !status?.active ? '委任状がありません。再開すると、もう1か月任せます。'
      : row?.reason === 'stopped' ? 'あなたの操作で止まっています。' : '続けるには確認が必要です。';
    const progress = state === 'running' ? eveButtonProgress(history, deps.createOpen) : { active: [], turns: [] };
    for (const turn of progress.turns) {
      const files = await eveEarnFiles(history.find((h) => h.row.id === turn.runId), turn.stepId);
      if (files.length) turn.files = files;
    }
    return { open: true, sheet, state, revision: row?.revision ?? null, reason: state === 'stopped' ? reason : null,
      ...progress,
      ...(state === 'running' ? { approvals: eveEarnApprovalRows(history).map(h => ({ runId: h.row.id, revision: h.row.revision, label: h.combination.title })) } : {}),
      ...(state === 'running' && deps.invent ? { invent: inventView(history, now()) } : {}),
      ...(state === 'stopped' && row?.state === 'on' && row.button && !row.own ? { canStop: true as const } : {}),
      ...(status ? { gig: { sent: status.sent, waiting: status.waiting } } : {}) };
  }
  async function act(owner: string, body: Record<string, unknown>): Promise<string | null> {
    if (typeof body.op !== 'string' || !Object.hasOwn(fields, body.op) || typeof body.sendId !== 'string' ||
        !EVE_EARN_SEND_ID.test(body.sendId)) return null;
    const op = body.op as keyof typeof fields;
    const keys = ['action', 'op', 'sendId', ...fields[op]];
    if (Object.keys(body).some((key) => !keys.includes(key))) return null;
    if (op === 'button-start' ? (!standingTimeZone(body.timeZone) || typeof body.sheetVersion !== 'string')
      : (!Number.isSafeInteger(body.revision) || Number(body.revision) < 1)) return null;
    if (!await available(owner)) return null;
    if (op === 'button-stop') {
      const row = await store.earnAgent(owner, await eveEarnAgentId(owner));
      if (!row?.button || row.own) return 'other';
      if (row.revision !== body.revision) return row.reason === 'stopped' ? 'same' : 'changed';
      if ((await agent.buttonStatus(owner, row.agentId))?.gig && !await mandate.revoke(owner, row.agentId, true)) return 'hands';
      return await store.stopAgent(owner, row.agentId, row.revision, now()) ? 'stopped' : 'changed';
    }
    const { row, facts, history, plans, gig, handsOpen, status, text, sheet, agreed } = await snapshot(owner);
    if (facts.reuse !== 'ok') return 'consent';
    if (op === 'button-revoke') {
      if (!agreed || !row?.button || row.own || row.state !== 'on' || row.revision !== body.revision || (gig && !status?.active)) return 'changed';
      if (typeof body.runId !== 'string' || !Number.isSafeInteger(body.runRevision) || !deps.revokeApproval) return 'invalid';
      const latest = eveEarnApprovalRows(history).find(h => h.row.id === body.runId && h.row.revision === body.runRevision);
      if (!latest) return 'changed';
      return await deps.revokeApproval(owner, row.agentId, row.revision, latest.row.id, latest.row.revision) ? 'revoked' : 'changed';
    }
    if (op === 'button-answer') {
      if (row?.own) return 'other';
      if (!agreed || !row?.button || row.state !== 'on' || row.revision !== body.revision || (gig && !status?.active)) return 'changed';
      const { runId, stepId } = body;
      if (typeof runId !== 'string' || typeof stepId !== 'string') return 'invalid';
      const item = history.find((h) => h.row.id === runId && eveEarnActive(h.row) && h.run.steps[stepId]?.state === 'owner');
      const step = item?.combination.steps.find((s) => s.id === stepId);
      if (!step) return 'invalid';
      try {
        const answer = eveEarnAnswer(step, body.answer);
        return await deps.submit(owner, row.agentId, row.revision, runId, stepId, answer) ? 'submitted' : 'changed';
      } catch { return 'invalid'; }
    }
    if (op === 'button-invent' || op === 'button-invent-next') {
      if (row?.own) return 'other';
      if (!agreed || !row?.button || row.state !== 'on' || row.revision !== body.revision || (gig && !status?.active)) return 'changed';
      if (!deps.invent) return 'invalid';
      const picked = op === 'button-invent' ? inventPicked(body, now()) : inventNextPicked(history, body.runId, now());
      const plan = picked && eveInventPlan(picked.idea);
      if (!picked || !plan) return 'invalid';
      if (history.some((h) => eveInvents(h.row.blueprintId) && eveEarnActive(h.row))) return 'invent-busy';
      return await deps.invent(owner, row.agentId, row.revision, plan, eveInventInputs(picked.ask, picked.idea)) ? 'invented' : 'changed';
    }
    if (op === 'button-start') {
      if (sheet.version !== body.sheetVersion) return 'changed';
      if (body.agreed !== true) return 'agree';
      if (agreed && row?.reason === 'stopped') return 'paused';
    } else if (!agreed || !row?.button || row.revision !== body.revision) return 'changed';
    if (!plans.length) return 'none';
    if (gig && sheet.missing.length) return 'register';
    if (gig && (!handsOpen || !await mandate.permitted(owner))) return 'hands';
    if (row?.own) return 'other';
    return agent.button(owner, { sendId: body.sendId, revision: row?.revision, timeZone: body.timeZone,
      version: sheet.version, gig, design: gig ? EVE_GIG_DESIGN : undefined, target: plans[0].id, resume: op === 'button-resume',
      agree: async () => { if (!agreed) await consents.agree(owner, sheet.version, text, now()); },
      mandate,
    });
  }
  async function publication(owner: string, revision: number, runId: string, stepId: string) {
    if (!await available(owner)) return null;
    const { row, facts, history, gig, status, sheet, agreed } = await snapshot(owner);
    if (!agreed || !row?.button || row.own || row.revision !== revision || row.state !== 'on'
      || facts.reuse !== 'ok' || (gig && !status?.active)) return null;
    const bound = await agent.buttonStatus(owner, row.agentId);
    if (!bound || bound.version !== sheet.version || (gig && bound.until !== status?.until)) return null;
    const item = history.find(h => h.row.ownerId === owner && h.row.agentId === row.agentId && h.row.id === runId);
    if (!item) return null;
    const result = await eveEarnPublication(item, stepId);
    if (!result || !await available(owner)) return null;
    const after = await snapshot(owner);
    return after.row?.state === 'on' && after.row.revision === revision && after.facts.reuse === 'ok'
      && after.agreed && after.sheet.version === sheet.version && (!gig || after.status?.active)
      && after.history.some(h => h.row.id === runId && h.row.revision === item.row.revision && !h.approvalRevoked) ? result : null;
  }
  return { available, view, act, publication };
}

export type EveButtonFlow = ReturnType<typeof createEveButtonFlow>;
