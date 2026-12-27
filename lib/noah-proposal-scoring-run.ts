/**
 * 応募の採点を、Dove のサーバーの流れで進める役（作業票 361・docs/services/noah-proposal-scoring.md）。
 * 流れ: Agent が書いた応募文（出発点）を受ける → やり方の違う案を書く → 機械の門 → 作者を隠す → 2 つの別のモデルが採点 → まとめる → 今までと同じ箱へ 1 件だけ入れる。
 * 決まり:
 * - 合図 1 回で、1 行の 1 段だけ進める。モデルを呼ぶのは、その行の期限を取った 1 人だけ。
 * - 採点できない時（募集を読めない・モデルが足りない・無料の枠に収まらない・途中で失敗）は、出発点の文で今までの道へ戻す。
 * - 新しく書いた案にも、手の門と同じ中身の検査（proposalContentOk）を通す。門（lib/noah-hand-gate.ts）が見たのは、出発点の文だけだから。
 * - 採点が割れた時は、自動で選ばない。本人が上の 3 つから選ぶ。
 * - 募集の文・応募文・採点の理由は、暗号の中だけに置く。ログには、段と理由の印だけを出す。
 */
import { eveCloudModels, isEveCloudBuildModel, type EveCloudBuildModel } from './eve-personal-build.ts';
import { NOAH_CLOUD_MODEL, NOAH_FREE_CLOUD_LIMITS, noahCloudCallNeuronsCap, noahCloudDigest } from './noah-cloud-contract.ts';
import { proposalContentOk } from './noah-hand-gate.ts';
import type { HandExecutor, HandExecutorContext } from './noah-hands-runner.ts';
import { NOAH_HAND_SOURCES, handArgs, type ProposalSendArgs } from './noah-hands.ts';
import {
  PROPOSAL_RUBRIC_V1, ProposalScoringError, aggregate, blindPacket, emptyLedger, expireStale, machineGates, markSent, recordRun, setOutcome, validateSheet,
  type BlindKey, type BlindPacket, type LedgerRow, type MachineGateResult, type ProposalCandidate, type ScoreSheet, type ScoringPosting, type ScoringResult,
} from './noah-proposal-scoring.ts';
import type { NoahProposalScoringStore, ScoringJob } from './noah-proposal-scoring-store.ts';
import type { GigPosting } from './sky-gig-desk.ts';
import { SKY_GIG_OFFERS } from './sky-gig-offers.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';

export const NOAH_PROPOSAL_SCORING_CIPHER_INFO = 'noah-proposal-scoring-v1';
export const NOAH_PROPOSAL_SCORING_LIMITS = Object.freeze({
  /** 出発点を入れた案の数。 */
  candidates: 6, candidatesMin: 3, candidatesMax: 10,
  /** 新しく書く案の長さ（文字）。1024 トークンの返事に収める。 */
  draftMinChars: 200, draftMaxChars: 900,
  /** 1 回の採点に使ってよい、本人の 1 日の無料の枠（候補。上限は ownerDailyNeurons の 2,400）。 */
  runNeurons: 2100,
  /** 量の見積もり（byte）。案 1 つ・採点の決まり文句・案を書く決まり文句（実行器が作る入力を測った 2,815 と 1,020 より少し多く取る）。 */
  draftBytes: 2700, judgeOverheadBytes: 3000, draftOverheadBytes: 1200,
  outputTokens: 1024, triesPerCall: 2,
  leaseMs: 2 * 60_000,
  /** 作ってからこれだけたっても採点が終わらなければ、出発点で今までの道へ戻す。 */
  runMs: 6 * 3_600_000,
  /** 本人が選ぶのを待つ時間。 */
  chooseMs: 72 * 3_600_000,
  choices: 3, sweepRows: 50, outcomeDays: 14, outcomesShown: 30,
});
const L = NOAH_PROPOSAL_SCORING_LIMITS;

/** 案のやり方。この順に使う。instruction はモデルへ渡す文（英語）。 */
export const PROPOSAL_APPROACHES: readonly { id: string; instruction: string }[] = [
  { id: 'sample-first', instruction: 'Open with what a small sample of the finished work would contain.' },
  { id: 'question-first', instruction: 'Open with the one question whose answer matters most for the work.' },
  { id: 'plan-first', instruction: 'Open with the order in which the work will be done.' },
  { id: 'risk-first', instruction: 'Open with what happens if the result does not fit the request.' },
  { id: 'short', instruction: 'Write the shortest proposal that still answers the posting.' },
  { id: 'price-first', instruction: 'Open with the price and exactly what the client receives for it.' },
  { id: 'checklist', instruction: 'Answer each request in the posting one by one.' },
  { id: 'result-first', instruction: 'Open with how the client will use the finished work.' },
  { id: 'check-first', instruction: 'Open with how the work is checked before delivery.' },
];

export type ScoringModels = { author: EveCloudBuildModel; judges: [EveCloudBuildModel, EveCloudBuildModel] };
/** 書くモデルと、別の採点者 2 つ。そろわない時は null（採点しない）。 */
export function scoringModels(author: unknown, available: readonly unknown[]): ScoringModels | null {
  const writer = author ?? NOAH_CLOUD_MODEL;
  if (!isEveCloudBuildModel(writer) || !available.includes(writer)) return null;
  const [first, second] = eveCloudModels.filter((model) => model !== writer && available.includes(model));
  return first && second ? { author: writer, judges: [first, second] } : null;
}

const bytes = (text: string) => new TextEncoder().encode(text).length;
const callCap = (inputBytes: number, model: EveCloudBuildModel) =>
  (inputBytes > NOAH_FREE_CLOUD_LIMITS.modelInputBytes ? Infinity : noahCloudCallNeuronsCap(inputBytes, L.outputTokens, model));
/**
 * 無料の枠に収まる案の数（出発点を入れて 3〜10）。収まらなければ null。
 * 実行器は、1 回ごとに jobNeurons の空きを求める。だから、最後の一番高い 1 回の前に、その空きが残る事も見る（採点者は、安い順に呼ぶ）。
 * remaining は、本人の今日の枠の残り（省くと、まだ使っていない時の 2,400）。
 */
export function scoringPlan(input: { posting: ScoringPosting; baselineText: string; models: ScoringModels; maxCandidates?: number; remaining?: number }): number | null {
  const remaining = input.remaining ?? NOAH_FREE_CLOUD_LIMITS.ownerDailyNeurons;
  const posting = bytes(`${input.posting.title}${input.posting.body}${input.posting.terms ?? ''}`), baseline = bytes(input.baselineText);
  const draft = callCap(L.draftOverheadBytes + posting + baseline, input.models.author);
  for (let count = Math.min(input.maxCandidates ?? L.candidates, L.candidatesMax); count >= L.candidatesMin; count -= 1) {
    const judges = input.models.judges.map((model) => callCap(L.judgeOverheadBytes + posting + baseline + (count - 1) * L.draftBytes, model));
    const calls = [draft, ...judges], total = (count - 1) * draft + judges[0] + judges[1];
    if (calls.every((cap) => cap <= NOAH_FREE_CLOUD_LIMITS.jobNeurons) && total <= Math.min(L.runNeurons, remaining)
      && total - Math.max(...judges) + NOAH_FREE_CLOUD_LIMITS.jobNeurons <= remaining) return count;
  }
  return null;
}

/** 募集から、採点に使う所だけを移す。依頼者の名前や URL は入れない。 */
export function scoringPosting(posting: GigPosting): ScoringPosting | null {
  if (!posting.title.trim() || !posting.body.trim()) return null;
  const yen = (value: number | null) => (value === null ? '?' : String(value));
  const terms = [
    ...(posting.budgetMinYen === null && posting.budgetMaxYen === null ? [] : [`予算 ${yen(posting.budgetMinYen)}〜${yen(posting.budgetMaxYen)} 円`]),
    ...(posting.closesOn ? [`締切 ${posting.closesOn}`] : []), ...(posting.deliveryOn ? [`納品 ${posting.deliveryOn}`] : []),
  ].join('・');
  return { title: posting.title, body: posting.body, ...(terms ? { terms } : {}) };
}

/** 途中の中身（暗号にして置く物の全部）。 */
type Payload = {
  args: ProposalSendArgs; posting: ScoringPosting; models: ScoringModels; count: number;
  drafts: ProposalCandidate[]; tries: Record<string, number>; sheets: ScoreSheet[];
  blind?: { candidates: ProposalCandidate[]; packet: BlindPacket; key: BlindKey; machine: Record<string, MachineGateResult[]> };
  /** 箱へ入れる案。null は出発点（今までの道）。決めた後は変えない（途中で落ちても、同じ案を入れる）。 */
  decision?: { candidate: string | null };
  /** 任せ方を聞かずに通した応募（lib/noah-hands-runner.ts の ownerSends）。比べ終わった後も、必ず本人の一覧に入れる。 */
  ownerSends?: true;
};
export type ScoringNoticeCode = 'hands:proposal' | 'hands:choose' | 'hands:nochoice';
export type ProposalScoringRunDeps = {
  /** 続けて任せるを人で限っている時だけ渡る（作業票 412 の D7）。開いていない人の採点は、モデルも箱も使わずに終える。 */
  allows?: (ownerId: string) => Promise<boolean>;
  store: NoahProposalScoringStore;
  cipher: NoahSnsCipher;
  /** 今までの道（createProposalDispatchExecutor）。箱へ入れるのは、いつもこの役。 */
  dispatch: HandExecutor;
  /** クラウドの実行器（noahCloudRuntime）。 */
  runtime: (body: Record<string, unknown>) => Promise<Response>;
  readPosting: (source: string, posting: string) => Promise<GigPosting | null>;
  /** 自分用 Agent が使うモデル（plan.model）。 */
  authorModel: (ownerId: string, agentId: string) => Promise<unknown>;
  notice: (ownerId: string, agentId: string, code: ScoringNoticeCode, key: string) => Promise<unknown>;
  /** 送らずに閉じた事を、Agent へ伝える。 */
  failed: (job: ScoringJob) => Promise<unknown>;
  now: () => number;
  uuid?: () => string;
  seed?: () => string;
  offerFloorYen?: (offer: string) => number | null;
  /** 案の数の上（省くと 6）。 */
  maxCandidates?: number;
  log?: (line: Record<string, unknown>) => void;
};
const aad = (callId: string) => `scoring:${callId}`;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const randomSeed = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
const defaultFloor = (offer: string) => SKY_GIG_OFFERS.find((o) => o.id === offer)?.floorYen ?? null;

export type NoahProposalScoringRun = ReturnType<typeof createNoahProposalScoringRun>;
export function createNoahProposalScoringRun(deps: ProposalScoringRunDeps) {
  const { store } = deps;
  const uuid = deps.uuid ?? (() => crypto.randomUUID()), seed = deps.seed ?? randomSeed, floor = deps.offerFloorYen ?? defaultFloor;
  const log = deps.log ?? ((line: Record<string, unknown>) => console.info(JSON.stringify({ event: 'noah-proposal-scoring', ...line })));
  const seal = (ownerId: string, callId: string, data: Payload) => deps.cipher.seal(ownerId, aad(callId), data);
  const open = (job: ScoringJob) => deps.cipher.open<Payload>(job.ownerId, aad(job.callId), job.payloadCipher).catch(() => null);
  const notify = (job: ScoringJob, code: ScoringNoticeCode) => deps.notice(job.ownerId, job.agentId, code, `${code}:${job.callId}`).catch(() => log({ stage: 'notice', outcome: 'error' }));

  // ---------------- 始める（手の実行する役） ----------------
  async function prepare(ctx: HandExecutorContext, args: ProposalSendArgs): Promise<Payload | string> {
    if (await store.busy(ctx.ownerId)) return 'busy';
    const usage = await deps.runtime({ action: 'owner-usage', owner: await noahCloudDigest(ctx.ownerId) });
    const { used, limit } = (usage.ok ? await usage.json() : {}) as { used?: unknown; limit?: unknown };
    if (typeof used !== 'number' || typeof limit !== 'number') return 'usage';
    const listed = await deps.runtime({ action: 'eve-models' });
    const available = listed.ok ? (await listed.json() as { models?: unknown }).models : null;
    const models = scoringModels(await deps.authorModel(ctx.ownerId, ctx.agentId), Array.isArray(available) ? available : []);
    if (!models) return 'models';
    const read = await deps.readPosting(args.source, args.posting), posting = read && scoringPosting(read);
    if (!posting) return 'posting';
    const count = scoringPlan({ posting, baselineText: args.text, models, maxCandidates: deps.maxCandidates, remaining: limit - used });
    return count === null ? 'budget' : { args, posting, models, count, drafts: [], tries: {}, sheets: [], ...(ctx.ownerSends ? { ownerSends: true as const } : {}) };
  }
  const executor: HandExecutor = async (ctx, raw) => {
    const args = raw as ProposalSendArgs;
    const plan = await prepare(ctx, args).catch(() => 'error');
    if (typeof plan !== 'string' && await store.add(ctx.callId, args.source, args.posting, await seal(ctx.ownerId, ctx.callId, plan), deps.now())
      // 書けたのに返事だけが失われた時は、行があるかを見る（出発点と、選んだ案の両方を進めない）。
      .catch(() => store.exists(ctx.callId).catch(() => false))) {
      log({ stage: 'start', outcome: 'drafting', candidates: plan.count });
      return { state: 'pending', summary: '応募文の案を比べています。結果は後で届きます。' };
    }
    log({ stage: 'start', outcome: 'baseline', reason: typeof plan === 'string' ? plan : 'store' });
    return deps.dispatch(ctx, raw);
  };

  // ---------------- 閉じる・箱へ入れる ----------------
  async function fail(job: ScoringJob, lease: number | null, reason: string, code?: ScoringNoticeCode) {
    if (code) await notify(job, code);
    if (await store.fail(job, lease, deps.now())) await deps.failed(job).catch(() => log({ stage: 'event', outcome: 'error' }));
    log({ stage: 'end', outcome: 'failed', reason });
  }
  const resultOf = (data: Payload): ScoringResult => aggregate({ packet: data.blind!.packet, key: data.blind!.key, sheets: data.sheets, rubric: PROPOSAL_RUBRIC_V1, machine: data.blind!.machine });

  /** 決めた案を、今までの箱へ 1 回だけ入れる。途中で落ちて 2 回目に来た時は、箱を見て続きだけをする。 */
  async function deliver(job: ScoringJob, lease: number, data: Payload) {
    const now = deps.now(), chosen = data.decision!.candidate;
    const baseline = chosen === null;
    const candidate = baseline ? { text: data.args.text } : data.blind!.candidates.find((c) => c.id === chosen)!;
    const args = handArgs('earn.proposal.send', { ...data.args, text: candidate.text }) as ProposalSendArgs | null;
    let box = await store.boxed(job.callId);
    if (!box) {
      if (!args || !proposalContentOk(args, day(now), floor) || machineGates(candidate, data.posting, { allowedPhrases: [] }).some((gate) => !gate.ok)) return fail(job, lease, 'content', 'hands:nochoice');
      const out = await deps.dispatch({ ownerId: job.ownerId, agentId: job.agentId, callId: job.callId, destination: job.source, level: 'none', now, today: day(now), ...(data.ownerSends ? { ownerSends: true as const } : {}) }, args);
      box = await store.boxed(job.callId);
      if (!box) return fail(job, lease, out.state === 'pending' ? 'box' : 'refused');
    }
    const row: LedgerRow | null = baseline ? null : recordRun(emptyLedger(), {
      result: resultOf(data), date: day(now), venue: job.source, postingRef: job.posting, category: Array.from(data.args.offer).slice(0, 60).join(''), chosen,
    }).rows[0];
    if (box.waitsOwner && await store.live(job.callId, now)) await notify(job, 'hands:proposal');
    await store.finish(job, lease, row, deps.now());
    log({ stage: 'end', outcome: baseline ? 'baseline' : 'chosen' });
  }
  /** 案を決めて、箱へ入れる。決めた事を先に置く。置く同じ文で、委任状とブレーキをもう 1 回見る。 */
  async function decide(job: ScoringJob, lease: number, data: Payload, candidate: string | null, reason?: string) {
    const next = { ...data, decision: { candidate } }, now = deps.now();
    if (reason) log({ stage: 'fallback', outcome: 'baseline', reason });
    if (await store.save(job.callId, lease, { state: job.state, payloadCipher: await seal(job.ownerId, job.callId, next), next: lease, now, live: true })) return deliver(job, lease, next);
    return fail(job, lease, 'stopped');
  }

  // ---------------- 1 段ずつ ----------------
  /** モデルを 1 回呼ぶ。'quota' は、無料の枠で断られた時。null は、そのほかの失敗。 */
  async function ask(job: ScoringJob, body: Record<string, unknown>): Promise<Record<string, unknown> | 'quota' | null> {
    try {
      const response = await deps.runtime({ ...body, owner: await noahCloudDigest(job.ownerId), id: uuid() });
      if (response.ok) { const value = await response.json(); return value && typeof value === 'object' ? value as Record<string, unknown> : null; }
      await response.body?.cancel();
      return response.status === 429 ? 'quota' : null;
    } catch { return null; }
  }
  const keep = async (job: ScoringJob, lease: number, data: Payload, state: ScoringJob['state'], next: number | null = null) =>
    store.save(job.callId, lease, { state, payloadCipher: await seal(job.ownerId, job.callId, data), next, now: deps.now() });
  /** 呼ぶ前に、呼んだ数を置く（呼んでいる間に落ちても、同じモデルを何度も呼ばない）。 */
  const counted = async (job: ScoringJob, lease: number, data: Payload, key: string) => {
    data.tries[key] = (data.tries[key] ?? 0) + 1;
    return keep(job, lease, data, job.state, lease);
  };

  const nextDraft = (data: Payload) => PROPOSAL_APPROACHES.slice(0, data.count - 1).map((approach, index) => ({ id: `draft-${index + 1}`, approach }))
    .find(({ id }) => !data.drafts.some((d) => d.id === id) && (data.tries[id] ?? 0) < L.triesPerCall);
  async function draft(job: ScoringJob, lease: number, data: Payload) {
    const slot = nextDraft(data);
    if (slot) {
      if (!await counted(job, lease, data, slot.id)) return;
      const { priceYen, dueOn, text: baselineText } = data.args;
      const reply = await ask(job, {
        action: 'proposal-draft', model: data.models.author, posting: data.posting, approach: slot.approach.id,
        instruction: `${slot.approach.instruction} The price is ${priceYen} yen and the delivery date is ${dueOn}.`, baselineText,
      });
      if (reply === 'quota') return decide(job, lease, data, null, 'quota');
      const text = typeof reply?.text === 'string' ? reply.text.trim() : '', chars = Array.from(text).length;
      const ok = chars >= L.draftMinChars && chars <= L.draftMaxChars && proposalContentOk({ ...data.args, text }, day(deps.now()), floor);
      if (ok) data.drafts.push({ id: slot.id, approach: slot.approach.id, author: data.models.author, text });
      log({ stage: 'draft', outcome: ok ? 'ok' : 'error' });
      if (nextDraft(data)) return void await keep(job, lease, data, 'drafting');
    }
    // 案がそろった。門を通し、作者を隠した 1 つの包みを、1 回だけ作る。
    if (!data.drafts.length) return decide(job, lease, data, null, 'drafts');
    const candidates: ProposalCandidate[] = [{ id: 'baseline', approach: 'baseline', author: data.models.author, baseline: true, text: data.args.text }, ...data.drafts];
    const machine = Object.fromEntries(candidates.map((c) => [c.id, machineGates(c, data.posting, { allowedPhrases: [] })]));
    if (Object.values(machine).every((gates) => gates.some((gate) => !gate.ok))) return fail(job, lease, 'gates', 'hands:nochoice');
    const blind = { candidates, machine, ...blindPacket({ runId: job.callId, posting: data.posting, candidates, rubric: PROPOSAL_RUBRIC_V1, seed: seed() }) };
    await keep(job, lease, { ...data, drafts: [], blind }, 'judging');
  }

  async function judge(job: ScoringJob, lease: number, data: Payload) {
    const { packet } = data.blind!;
    // 安い採点者から呼ぶ。高い方を先に呼ぶと、後の 1 回の空き（jobNeurons）が本人の 1 日の枠に残らない。
    const left = [...data.models.judges].sort((a, b) => callCap(10_000, a) - callCap(10_000, b)).find((model) => !data.sheets.some((sheet) => sheet.judge === model));
    if (left) {
      if ((data.tries[left] ?? 0) >= L.triesPerCall) return decide(job, lease, data, null, 'judge');
      if (!await counted(job, lease, data, left)) return;
      const reply = await ask(job, { action: 'proposal-judge', model: left, packet });
      if (reply === 'quota') return decide(job, lease, data, null, 'quota');
      const sheet = reply && { runId: job.callId, judge: left, ranking: reply.ranking, scores: reply.scores } as ScoreSheet;
      let ok = false;
      try { if (sheet) { validateSheet(packet, sheet); ok = true; } } catch { /* 形の合わない採点表は、受け取らない */ }
      log({ stage: 'judge', outcome: ok ? 'ok' : 'error' });
      if (ok) data.sheets.push(sheet!);
      else if (data.tries[left] >= L.triesPerCall) return decide(job, lease, data, null, 'judge');
      return void await keep(job, lease, data, 'judging');
    }
    const result = resultOf(data);
    if (result.winner === null) return fail(job, lease, 'gates', 'hands:nochoice');
    if (!result.split) return decide(job, lease, data, result.winner);
    await notify(job, 'hands:choose');
    await keep(job, lease, data, 'choosing');
    log({ stage: 'end', outcome: 'choosing' });
  }

  async function advance(now: number) {
    const next = await store.next(now);
    if (!next) return;
    const { job } = next, lease = now + L.leaseMs;
    const live = next.live && (!deps.allows || await deps.allows(job.ownerId));
    // 本人が期限の近くで選んだ物も入れ終えられるように、少し長く待ってから閉じる。
    if (!live && await store.boxed(job.callId)) {
      // 箱へ入れた直後に落ち、その間に送り終えた物。もう送らないが、台帳には残す。
      if (!await store.claim(job, lease, now, false)) return;
      const data = await open(job);
      return data?.decision ? deliver(job, lease, data) : fail(job, lease, 'stopped');
    }
    if (!live || now - job.createdAt >= L.chooseMs + L.runMs) return fail(job, null, live ? 'expired' : 'stopped');
    if (!await store.claim(job, lease, now)) return;
    const data = await open(job);
    if (!data) return fail(job, lease, 'key');
    if (data.decision) return deliver(job, lease, data);
    if (now - job.createdAt >= L.runMs) return decide(job, lease, data, null, 'late');
    return job.state === 'drafting' ? draft(job, lease, data) : judge(job, lease, data);
  }

  /** 合図 1 回分。1 行の 1 段と、期限の見回り。片方が落ちても、もう片方は動かす。 */
  async function step(now = deps.now()): Promise<void> {
    const part = async (stage: string, work: () => Promise<unknown>) => { try { await work(); } catch { log({ stage, outcome: 'error' }); } };
    await part('choices', async () => { for (const job of await store.deadChoices(now - L.chooseMs, now, L.sweepRows)) await fail(job, null, 'choice'); });
    await part('sent', () => store.sent(markSent, L.sweepRows));
    const iso = new Date(now).toISOString();
    await part('stale', () => store.stale((ledger) => expireStale(ledger, iso, L.outcomeDays), new Date(now - L.outcomeDays * 86_400_000).toISOString(), L.sweepRows));
    await part('step', () => advance(now));
  }

  // ---------------- 本人の画面と操作 ----------------
  /** 割れた時に見せる、上の 3 つ（門を通った案だけ）。 */
  const top = (data: Payload, result: ScoringResult) => result.table.filter((row) => row.gateFailures.length === 0).slice(0, L.choices)
    .map((row) => ({ label: row.label, candidateId: row.candidateId, text: data.blind!.candidates.find((c) => c.id === row.candidateId)!.text }));
  async function choices(ownerId: string, agentId: string) {
    const now = deps.now(), out: { callId: string; venue: string; options: { label: string; text: string }[] }[] = [];
    for (const job of await store.choosing(ownerId, agentId, now - L.chooseMs, now)) {
      const data = await open(job);
      if (data) out.push({ callId: job.callId, venue: NOAH_HAND_SOURCES[job.source]?.label ?? job.source, options: top(data, resultOf(data)).map(({ label, text }) => ({ label, text })) });
    }
    return out;
  }
  /** 本人が選ぶ。none: 選ぶのを待っている行が無い。label: 見せていないラベル。 */
  async function choose(ownerId: string, agentId: string, callId: string, label: string): Promise<'ok' | 'none' | 'label'> {
    const now = deps.now(), lease = now + L.leaseMs;
    const [job] = await store.choosing(ownerId, agentId, now - L.chooseMs, now, callId);
    const data = job && await open(job);
    if (!data) return 'none';
    const chosen = top(data, resultOf(data)).find((option) => option.label === label);
    if (!chosen) return 'label';
    const next = { ...data, decision: { candidate: chosen.candidateId } };
    if (!await store.choose(callId, await seal(ownerId, callId, next), lease, now)) return 'none';
    // 選んだ事は、もう置いた。箱へ入れる途中で落ちても、次の合図が同じ案で続ける。
    await deliver({ ...job, state: 'judging' }, lease, next).catch(() => log({ stage: 'choose', outcome: 'retry' }));
    return 'ok';
  }
  /** 本人が結果を入れる。not-allowed: 送る前か、戻せない向き。 */
  async function outcome(ownerId: string, agentId: string, callId: string, result: 'replied' | 'hired' | 'none'): Promise<'ok' | 'none' | 'not-allowed'> {
    try {
      const done = await store.outcome(ownerId, agentId, callId, (ledger) => setOutcome(ledger, callId, result, new Date(deps.now()).toISOString()));
      return done === 'conflict' ? 'not-allowed' : done;
    } catch (error) { if (error instanceof ProposalScoringError && ['NOT_SENT', 'OUTCOME_ORDER'].includes(error.code)) return 'not-allowed'; throw error; }
  }
  return {
    executor, step, choices, choose, outcome,
    outcomes: (ownerId: string, agentId: string) => store.outcomes(ownerId, agentId, L.outcomesShown),
    /** 応募が「送った」になった時（lib/noah-hands-dispatch.ts の noahHandDispatchSettled から）。台帳に行が無い応募では、何もしない。 */
    markSent: async (callId: string) => { await store.sent(markSent, 1, callId); },
  };
}
