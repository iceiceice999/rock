/**
 * 「仕事・配給」の入口（GET・POST /api/noah/work-share。docs/services/noah-work-share.md）。
 *
 * - 参加者: 仕事に参加する（一度に引き受ける確認の件数を決める）・やめる・割り当てられた確認に答える。自分の確認と自分の貢献だけを読む。
 *   切り替え NOAH_WORK_SHARE が閉の間は、運営（審査者）だけが使える。端末の計算は、みんなの計算に登録した端末が引き受ける。
 * - 運営（審査者だけ）: 営業の Agent（公開の募集を読む → 条件を確かめる → 下書き）。応募と送信はしない。
 *   受けた仕事を記録して工程に分け、端末の計算をみんなの計算へ送る・検収・会社が決める問い・納品の記録・取消。
 *   受けて参加者に分けるのは、会社で受けてよい根拠（lib/noah-business.ts の NOAH_COMPANY_BASIS。task 156）がある売り場だけ。
 * - 書き込みの検査は、ほかの Noah の入口と同じ（同じ Origin・本人の印・JSON・本文の大きさ）。
 * - お金は動かさない。配給への反映は作らない。台帳の行の単価は未定（NULL）。計算枠の精算は、みんなの計算の台帳が持つ。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { NOAH_COMPANY_BASIS, type NoahMoneyBasis } from './noah-business.ts';
import { POOL_JOB_CONSENT } from './noah-compute-pool-store.ts';
import { poolWorkload } from './noah-compute-pool-workloads.ts';
import { EVE_WORKLOAD } from './noah-eve-agent-program.ts';
import { GigDeskError, postingFromLaneDetail, type GigPosting, type LaneRequestDetail } from './sky-gig-desk.ts';
import {
  CoconalaPageError,
  COCONALA_BOARD_URL,
  postingFromCoconalaPage,
  postingFromCoconalaText,
  readCoconalaBoard,
  readCoconalaRequest,
} from './noah-coconala-pages.ts';
import {
  WorkShareError,
  capacitySnapshot,
  deliveryLedger,
  draftWork,
  isWorkScope,
  mergeLotResults,
  pickPostingsToRead,
  planWorkOrder,
  reviewWork,
  summarizeLedger,
  verifiedLot,
  workJobRequestId,
  type WorkPlan,
  type WorkPoolCapacity,
} from './noah-work-share.ts';
import { createNoahWorkShareStore } from './noah-work-share-store.ts';
import { WORK_LIMITS, WORK_SHARE_CONSENT, workMemberCode } from './noah-work-share-view.ts';

/** 1 回の操作の間だけ使う、みんなの計算への送り口（今ある入口 /api/noah/shared-compute/pool と同じ確かめ方を通す）。 */
export type WorkPoolSession = {
  /** 受け付けているか・依頼する人の計算枠の残り・1 つの塊の値段・1 つの塊に要る端末の数（今動いている人数は台帳から数える）。 */
  pool: Omit<WorkPoolCapacity, 'providers'>;
  submit(requestId: string, lots: readonly { agents: string[]; source: string }[]): Promise<{ jobId: string }>;
  cancel(jobId: string): Promise<void>;
};

export type WorkShareApiDependencies = {
  db: Pick<D1Database, 'prepare' | 'batch'>;
  now: () => number;
  authenticate: (request: Request) => Promise<string>;
  reviewers: string[];
  /** 切り替え NOAH_WORK_SHARE。閉の間は、参加者の操作を受けない（運営は使える）。 */
  open: boolean;
  company: { name: string };
  /** みんなの計算の群（NOAH_COMPUTE_POOL_COHORT。既定 main）。閉の時は null。 */
  poolCohort: string | null;
  compute: (request: Request) => Promise<WorkPoolSession>;
  /** 会社で受けてよい根拠の表（試験用）。省くと lib/noah-business.ts の NOAH_COMPANY_BASIS を使う。 */
  basis?: Readonly<Record<string, NoahMoneyBasis>>;
  /** 公開の募集の頁を 1 回ずつ読む口。無い時は、貼り付けた頁・文面だけで確かめる。 */
  readPage?: ((url: string) => Promise<string>) | null;
};

const HEADERS = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: HEADERS });
const NOT_FOUND = '見つかりません。';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const digestPattern = /^[0-9a-f]{64}$/u;
/** みんなの計算が「今動いている」と数える間（あちらの画面の数え方と同じ 5 分）。 */
const ACTIVE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 20;

function failure(error: unknown) {
  if (error instanceof WorkShareError || error instanceof NoahAgentError) return json({ error: error.message }, error.status);
  if (error instanceof CoconalaPageError) return json({ error: error.message }, 422);
  if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
  // 今ある部品（募集の判定・人の確認の配り方）が入力を断った時は、その理由をそのまま返す。
  if (error instanceof GigDeskError) return json({ error: error.message }, 400);
  if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインしてください。' }, 401);
  if (error instanceof Error && error.message === 'ORIGIN') return json({ error: '同じNoahから操作してください。' }, 403);
  return json({ error: '仕事と配給の記録を確認できません。少し待ってから再試行してください。' }, 503);
}

/** 決まった項目だけを受ける。 */
function exactly(value: Record<string, unknown>, required: string[], optional: string[] = []) {
  const keys = Object.keys(value);
  if (!required.every((key) => keys.includes(key)) || !keys.every((key) => key === 'action' || required.includes(key) || optional.includes(key)))
    throw new WorkShareError('INPUT_KEYS', '操作の項目を確認してください。');
}

const integerIn = (value: unknown, min: number, max: number, label: string) => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max)
    throw new WorkShareError('INPUT_NUMBER', `${label}を${min}〜${max}の整数で指定してください。`);
  return value;
};
const textIn = (value: unknown, min: number, max: number, label: string) => {
  if (typeof value !== 'string' || value.trim().length < min || value.length > max)
    throw new WorkShareError('INPUT_TEXT', `${label}を${min}〜${max}文字で書いてください。`);
  return value;
};
const orderIdOf = (value: unknown) => {
  if (typeof value !== 'string' || !uuidPattern.test(value)) throw new WorkShareError('INPUT_ORDER', '受けた仕事のIDを確認してください。');
  return value;
};
const revisionOf = (value: unknown) => integerIn(value, 1, 1_000_000, '版');

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** 日本時間の今日（募集の締切と納品日は日本の日付で書かれている）。 */
const todayInJapan = (now: number) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);

/** 運営の画面から戻ってきた募集（下書きの時にサーバーが返した形）を、もう一度確かめて使う。 */
export function readPostingInput(value: unknown): GigPosting {
  const posting = value as Partial<GigPosting> | null;
  const nullableText = (item: unknown, max: number) => item === null || (typeof item === 'string' && item.length <= max);
  const nullableAmount = (item: unknown) => item === null || (Number.isSafeInteger(item) && (item as number) >= 0);
  const nullableDate = (item: unknown) => item === null || (typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(item));
  if (
    !posting || typeof posting !== 'object' ||
    typeof posting.id !== 'string' || !/^coconala_[1-9][0-9]{0,11}$/u.test(posting.id) || posting.channel !== 'coconala' ||
    !(posting.url === null || (typeof posting.url === 'string' && posting.url === `${COCONALA_BOARD_URL}/${posting.id.slice('coconala_'.length)}`)) ||
    typeof posting.title !== 'string' || posting.title.trim().length < 2 || posting.title.length > 200 ||
    !nullableText(posting.category, 120) || typeof posting.body !== 'string' || posting.body.length > 12_000 ||
    !nullableAmount(posting.budgetMinYen) || !nullableAmount(posting.budgetMaxYen) || !nullableDate(posting.closesOn) || !nullableDate(posting.deliveryOn) ||
    !(posting.applicants === null || (Number.isSafeInteger(posting.applicants) && (posting.applicants as number) >= 0)) || typeof posting.clientRequiresNda !== 'boolean'
  ) throw new WorkShareError('INPUT_POSTING', '募集の内容を読み直してください（下書きを作り直してから受けてください）。');
  return {
    id: posting.id, channel: 'coconala', url: posting.url, title: posting.title, category: posting.category ?? null, body: posting.body,
    budgetMinYen: posting.budgetMinYen ?? null, budgetMaxYen: posting.budgetMaxYen ?? null, closesOn: posting.closesOn ?? null,
    deliveryOn: posting.deliveryOn ?? null, applicants: posting.applicants ?? null, clientRequiresNda: posting.clientRequiresNda,
  };
}

/** 下書きの元（保存した公開頁の HTML・コピーした文面・lane runner の JSON）を、判定に使う形にする。 */
function postingFromSource(value: unknown): GigPosting {
  const source = value as Record<string, unknown> | null;
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new WorkShareError('INPUT_SOURCE', '募集の頁・文面を指定してください。');
  if (source.kind === 'page') {
    exactly(source, ['kind', 'html', 'url']);
    return postingFromCoconalaPage(readCoconalaRequest(textIn(source.html, 20, 3_000_000, '募集の頁'), textIn(source.url, 10, 200, 'URL')));
  }
  if (source.kind === 'text') {
    exactly(source, ['kind', 'text', 'url']);
    return postingFromCoconalaText({ text: textIn(source.text, 10, 40_000, '募集の文面'), url: textIn(source.url, 10, 200, 'URL') });
  }
  if (source.kind === 'lane') {
    exactly(source, ['kind', 'detail']);
    return postingFromLaneDetail(source.detail as LaneRequestDetail);
  }
  throw new WorkShareError('INPUT_SOURCE', '募集の頁（page）・文面（text）・lane runner の JSON（lane）のどれかを指定してください。');
}

/**
 * 今あるみんなの計算の入口（createComputePoolApi）を、同じ人のまま呼ぶ送り口を作る。
 * 本人の認証・委任の版・依頼の同意・計算枠・依頼の上限・配り方・検収は、全部あちらの入口が持つ（ここで作り直さない）。
 * replication は、1 つの塊に要る持ち主の違う端末の数（lib/noah-compute-pool-config.ts の設定）。
 */
export function createWorkSharePool(handler: (request: Request) => Promise<Response>, settings: { replication: number }) {
  // Eve の工程の 1 ロットの値段は、入力の大きさによらず決まっている（lib/noah-compute-pool-workloads.ts）。
  const lotCost = poolWorkload(EVE_WORKLOAD).cost(null);
  return async (request: Request): Promise<WorkPoolSession> => {
    const url = new URL('/api/noah/shared-compute/pool', request.url);
    const call = async (body: Record<string, unknown> | null) => {
      const headers = new Headers(request.headers);
      headers.delete('content-length');
      headers.set('content-type', 'application/json');
      const response = await handler(new Request(url, { method: body ? 'POST' : 'GET', headers, ...(body ? { body: JSON.stringify(body) } : {}) }));
      const data = (await response.json()) as Record<string, unknown>;
      if (!response.ok) throw new WorkShareError('COMPUTE', typeof data.error === 'string' ? `みんなの計算: ${data.error}` : 'みんなの計算へ送れませんでした。', response.status);
      return data;
    };
    const status = await call(null);
    const points = (status.points as { total?: unknown } | undefined)?.total;
    return {
      pool: {
        open: status.open === true && status.accepting === true,
        points: typeof points === 'number' && Number.isSafeInteger(points) && points > 0 ? points : 0,
        lotCost,
        replication: settings.replication,
      },
      async submit(requestId, lots) {
        const data = await call({ action: 'submit', requestId, workload: EVE_WORKLOAD, lots, consentVersion: POOL_JOB_CONSENT, acceptThirdParty: true });
        if (typeof data.jobId !== 'string') throw new WorkShareError('COMPUTE', 'みんなの計算の依頼番号を受け取れませんでした。', 502);
        return { jobId: data.jobId };
      },
      async cancel(jobId) {
        await call({ action: 'cancel', jobId });
      },
    };
  };
}

export function createNoahWorkShareApi(deps: WorkShareApiDependencies) {
  const store = createNoahWorkShareStore(deps.db);
  const now = () => deps.now();
  const basisTable = deps.basis ?? NOAH_COMPANY_BASIS;

  /** 売り場で受けた仕事を、会社で受けて参加者に分けてよい根拠（task 156。無い時は null）。 */
  const companyBasis = (channel: string) => basisTable[`account:${channel}`] ?? null;

  /** 今動いている端末の持ち主（依頼する人を除く）。数え方は、みんなの計算の画面と同じ（止めていない端末が 5 分以内に仕事を聞いた）。 */
  async function providers(operator: string) {
    if (!deps.poolCohort) return 0;
    const row = await deps.db.prepare(`SELECT count(DISTINCT h.owner_scope) AS n FROM noah_compute_pool_hosts h
      JOIN noah_compute_devices d ON d.id = h.device_id
      WHERE h.cohort = ? AND d.revoked_at IS NULL AND h.last_claim_at > ? AND h.owner_scope <> ?`)
      .bind(deps.poolCohort, now() - ACTIVE_MS, operator).first<{ n: number }>();
    return row?.n ?? 0;
  }

  /** 受注の前の空き容量の入力（参加者の人の空きと、みんなの計算の今の様子）。 */
  async function capacityInput(session: WorkPoolSession, scope: string) {
    return store.capacity(scope, { ...session.pool, providers: await providers(scope) });
  }

  async function memberView(scope: string) {
    const [member, tasks, ledger] = await Promise.all([store.member(scope), store.memberTasks(scope, now()), store.memberLedger(scope)]);
    return {
      member: member && member.left_at === null
        ? { humanCapacity: member.human_capacity, joinedAt: member.joined_at, consentCurrent: member.consent_version === WORK_SHARE_CONSENT }
        : null,
      devices: await store.devices(scope, deps.poolCohort),
      tasks,
      ledger,
      totals: summarizeLedger(ledger.map((row) => ({ kind: row.kind, member: scope, units: row.units }))).totals,
    };
  }

  /** 運営が見る、受けた仕事の一覧（進み具合と、仕事ごとの台帳）。 */
  async function operatorView(session: WorkPoolSession, scope: string) {
    const capacity = capacitySnapshot(await capacityInput(session, scope));
    const orders = [];
    for (const item of await store.recentOrders(20)) {
      const { row, plan } = await store.order(item.id);
      const lots = await store.lotStates(item.id, now());
      const ledger = await store.orderLedger(item.id);
      // 検収の前の仕事は、今の進み具合（何が足りないか・会社が決める問い）を出す。
      const review = row.state === 'accepted' ? reviewWork(plan, lots, await store.answers(item.id), await store.decisions(item.id)) : null;
      orders.push({
        review: review ? { passed: review.passed, reasons: review.reasons, split: review.human.split, waiting: review.human.waitingTasks } : null,
        id: row.id, state: row.state, revision: row.revision, title: row.title, orderRef: row.order_ref, channel: row.channel,
        offerName: plan.offer.name, postingUrl: plan.posting.url, acceptedAt: row.accepted_at, reviewedAt: row.reviewed_at,
        deliveredAt: row.delivered_at, cancelledAt: row.cancelled_at, cancelReason: row.cancel_reason, outputDigest: row.output_digest,
        input: plan.input, capacity: plan.capacity, conditions: plan.conditions,
        lots: lots.map((lot) => ({
          lot: lot.lot, attempt: lot.attempt, status: lot.status, verified: verifiedLot(lot), verifiedBy: lot.verifiedBy,
          devices: lot.runs.map((run) => run.deviceId.slice(0, 8)),
        })),
        tasks: { total: item.tasks, answered: item.answered },
        questions: plan.human.items.map((question) => ({ taskId: `${plan.orderId}:${question.itemId}`, question: question.question, options: question.options, pass: question.pass })),
        ledger: ledger.map((line) => ({ reference: line.reference, kind: line.kind, member: workMemberCode(line.member_scope), device: line.device_id?.slice(0, 8) ?? null, units: line.units, rate: line.unit_rate_minor })),
        totals: summarizeLedger(ledger.map((line) => ({ kind: line.kind, member: line.member_scope, units: line.units }))).totals,
      });
    }
    const basis = companyBasis('coconala');
    return {
      capacity,
      pool: { open: session.pool.open, points: session.pool.points, lotCost: session.pool.lotCost, replication: session.pool.replication },
      basis: { channel: 'coconala', text: basis?.text ?? null, source: basis?.source ?? null },
      orders, search: !!deps.readPage, company: deps.company.name,
    };
  }

  async function read(request: Request, url: URL, owner: string | null, reviewer: boolean) {
    if (!owner) return json({ open: deps.open, signedIn: false });
    const scope = await ownerScopeFor(owner);
    if (url.searchParams.has('output')) {
      if (!reviewer) return json({ error: NOT_FOUND }, 404);
      const { plan } = await store.order(orderIdOf(url.searchParams.get('output')));
      const merged = mergeLotResults(plan, await store.lotStates(plan.orderId, now()));
      if (!merged) return json({ error: '端末の計算がまだ全部そろっていません。' }, 409);
      return new Response(merged.csv, {
        status: 200,
        headers: { ...HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="noah-work-${plan.orderId.slice(0, 8)}.csv"` },
      });
    }
    if (!deps.open && !reviewer) return json({ open: false, signedIn: true, ownerScope: scope });
    return json({
      open: true, reviewerPreview: !deps.open, signedIn: true, reviewer, ownerScope: scope, consentVersion: WORK_SHARE_CONSENT,
      ...(await memberView(scope)),
      ...(reviewer ? { operator: await operatorView(await deps.compute(request), scope) } : {}),
    });
  }

  /** 受け付けている時だけ、みんなの計算への送り口を開く。 */
  async function poolSession(request: Request) {
    const session = await deps.compute(request);
    if (!session.pool.open) throw new WorkShareError('COMPUTE_CLOSED', 'みんなの計算が依頼を受け付けていません（NOAH_COMPUTE_POOL）。', 409);
    return session;
  }

  /**
   * 1 件の仕事の塊のうち、まだ送っていない・その回の依頼で通らなかった物を、みんなの計算の 1 件の依頼にまとめて送る。
   * 前の回で送った塊が入る時は、次の回の依頼番号にする（前の回の依頼は、期限切れ・取消のまま残る。通った塊は送り直さない）。
   */
  async function sendLots(session: WorkPoolSession, plan: WorkPlan) {
    const lots = await store.lotStates(plan.orderId, now());
    const pending = lots.filter((lot) => lot.status === 'missing' || lot.status === 'failed' || lot.status === 'cancelled');
    if (!pending.length) return { sent: 0, errors: [] as string[] };
    const sources = await store.lotSources(plan.orderId);
    const lost = pending.filter((lot) => !sources.has(lot.lot)).map((lot) => lot.lot);
    if (lost.length) return { sent: 0, errors: [`塊 ${lost.join('・')} の入力が残っていません。取り消して、受け直してください。`] };
    let requestId = pending[0].requestId;
    if (pending.some((lot) => lot.jobId !== null) || new Set(pending.map((lot) => lot.requestId)).size > 1) {
      const attempt = Math.max(...lots.map((lot) => lot.attempt)) + 1;
      if (attempt > MAX_ATTEMPTS) return { sent: 0, errors: [`送り直しは ${MAX_ATTEMPTS} 回までです。取り消して、受け直してください。`] };
      requestId = await workJobRequestId(plan.orderId, attempt);
      await store.nextAttempt(plan.orderId, pending.map((lot) => ({ lot: lot.lot, attempt: lot.attempt })), attempt, requestId);
    }
    const batch = pending.map((lot, seq) => ({ lot: lot.lot, seq, recipe: { agents: [...plan.device.agents], source: sources.get(lot.lot)! } }));
    try {
      const { jobId } = await session.submit(requestId, batch.map((item) => item.recipe));
      await store.setLotsJob(plan.orderId, requestId, jobId, batch.map(({ lot, seq }) => ({ lot, seq })));
      return { sent: batch.length, errors: [] as string[] };
    } catch (error) {
      return { sent: 0, errors: [error instanceof Error ? error.message : 'みんなの計算へ送れませんでした。'] };
    }
  }

  async function write(request: Request, input: Record<string, unknown>, scope: string, reviewer: boolean) {
    const action = input.action;
    if (action === 'join' || action === 'leave' || action === 'answer') {
      if (!deps.open && !reviewer) return json({ error: NOT_FOUND }, 404);
      if (action === 'join') {
        exactly(input, ['humanCapacity', 'consentVersion']);
        if (input.consentVersion !== WORK_SHARE_CONSENT) throw new WorkShareError('CONSENT', '参加の条件を読んで、同意してください。', 403);
        await store.join(scope, integerIn(input.humanCapacity, 0, WORK_LIMITS.humanCapacity, '人の確認の件数'), now());
      } else if (action === 'leave') {
        exactly(input, []);
        await store.leave(scope, now());
      } else {
        exactly(input, ['taskId', 'option']);
        const taskId = textIn(input.taskId, 3, 120, '確認の番号');
        const option = textIn(input.option, 1, 80, '答え');
        const task = await store.task(scope, taskId);
        if (!task) return json({ error: NOT_FOUND }, 404);
        const { plan } = await store.order(task.order_id);
        const item = plan.human.items.find((value) => value.itemId === task.item_id);
        if (!item?.options.includes(option)) throw new WorkShareError('ANSWER_OPTION', '選択肢から選んでください。');
        if (!mergeLotResults(plan, await store.lotStates(plan.orderId, now())))
          throw new WorkShareError('ANSWER_MATERIAL', '材料の準備中です。端末の計算が終わると答えられます。', 409);
        await store.answer(scope, taskId, option, now());
      }
      return json({ open: true, reviewerPreview: !deps.open, signedIn: true, reviewer, ownerScope: scope, consentVersion: WORK_SHARE_CONSENT, ...(await memberView(scope)) });
    }
    if (!reviewer) return json({ error: NOT_FOUND }, 404);
    const today = todayInJapan(now());
    switch (action) {
      case 'search': {
        exactly(input, [], ['seen']);
        if (!deps.readPage) throw new WorkShareError('SEARCH_OFF', '公開の募集を読む設定がありません（NOAH_WORK_SHARE_PUBLIC_READ）。募集の頁か文面を貼り付けて確かめてください。', 409);
        const seen = Array.isArray(input.seen) ? input.seen.filter((id): id is string => typeof id === 'string' && /^[1-9][0-9]{0,11}$/u.test(id)).slice(0, 200) : [];
        const cards = readCoconalaBoard(await deps.readPage(COCONALA_BOARD_URL));
        const capacity = await capacityInput(await deps.compute(request), scope);
        const results = [];
        for (const card of pickPostingsToRead(cards, seen)) {
          try {
            const posting = postingFromCoconalaPage(readCoconalaRequest(await deps.readPage(card.url), card.url));
            results.push({ requestId: card.requestId, draft: draftWork({ posting, today, company: deps.company, capacity }) });
          } catch (error) {
            results.push({ requestId: card.requestId, error: error instanceof Error ? error.message : '募集を読めませんでした。' });
          }
        }
        return json({ scanned: cards.length, open: cards.filter((card) => card.open).length, results, applyAllowed: false, sendAllowed: false });
      }
      case 'draft': {
        exactly(input, ['source']);
        const posting = postingFromSource(input.source);
        return json({ draft: draftWork({ posting, today, company: deps.company, capacity: await capacityInput(await deps.compute(request), scope) }) });
      }
      case 'accept': {
        exactly(input, ['posting', 'orderRef', 'answers', 'csv', 'questions'], ['finder']);
        const answers = input.answers as Record<string, unknown> | null;
        if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw new WorkShareError('INPUT_ANSWERS', '依頼者の答えを確かめてください。');
        exactly(answers, ['ai', 'split', 'inputPublic']);
        const posting = readPostingInput(input.posting);
        // 売り場で受けた仕事を、外の人（参加者）に分けるのは、売り場の決まりの文で確かめた時だけ（task 156。根拠の無い稼ぎ方を会社で受けない）。
        if (!companyBasis(posting.channel))
          throw new WorkShareError('ORDER_BASIS', 'この売り場で受けた仕事を参加者に分けてよい根拠（売り場の規約の文）が、まだありません。task 156 で規約の文を確かめてから受けます。', 409);
        const finder = input.finder === undefined || input.finder === '' ? null : input.finder;
        if (finder !== null && (!isWorkScope(finder) || !(await store.isMember(finder))))
          throw new WorkShareError('INPUT_FINDER', '案件を見つけた人の確認コードは、仕事に参加している人の物にしてください。');
        const session = await poolSession(request);
        const orderId = crypto.randomUUID();
        const { plan, lots } = await planWorkOrder({
          orderId, orderRef: textIn(input.orderRef, 3, 60, '売り場の取引番号'), posting, today, now: now(),
          answers: { ai: answers.ai === true, split: answers.split === true, inputPublic: answers.inputPublic === true },
          csv: textIn(input.csv, 1, WORK_LIMITS.inputBytes, '依頼のCSV'), questions: input.questions,
          capacity: await capacityInput(session, scope), acceptedBy: scope, foundBy: finder as string | null,
        });
        await store.insertOrder(plan, await workJobRequestId(orderId, 1), lots.map((lot) => ({ lot: lot.lot, source: lot.recipe.source })));
        const sent = await sendLots(session, plan);
        return json({ orderId, lots: lots.length, sent: sent.sent, errors: sent.errors, tasks: plan.assignments.length, operator: await operatorView(session, scope) });
      }
      case 'resend': {
        exactly(input, ['orderId']);
        const { row, plan } = await store.order(orderIdOf(input.orderId));
        if (row.state !== 'accepted') throw new WorkShareError('ORDER_STATE', '検収の前の仕事だけ、送り直せます。', 409);
        const session = await poolSession(request);
        const sent = await sendLots(session, plan);
        return json({ ...sent, operator: await operatorView(session, scope) });
      }
      case 'decide': {
        exactly(input, ['orderId', 'taskId', 'option']);
        const { row, plan } = await store.order(orderIdOf(input.orderId));
        const taskId = textIn(input.taskId, 3, 120, '問いの番号');
        const item = plan.human.items.find((value) => `${plan.orderId}:${value.itemId}` === taskId);
        if (!item || row.state !== 'accepted') throw new WorkShareError('DECIDE_TASK', '検収の前の仕事の問いだけ決められます。', 409);
        if (!item.options.includes(textIn(input.option, 1, 80, '答え'))) throw new WorkShareError('DECIDE_OPTION', '選択肢から選んでください。');
        const review = reviewWork(plan, await store.lotStates(plan.orderId, now()), await store.answers(plan.orderId), await store.decisions(plan.orderId));
        // 決められるのは、その問い自身の答えが割れた時と、答えがそろわない時だけ。
        if (!review.human.split.includes(taskId) && !review.human.waitingTasks.includes(taskId))
          throw new WorkShareError('DECIDE_DECIDED', '多数決で決まった問いは変えられません。', 409);
        await store.decide(plan.orderId, taskId, input.option as string, scope, now());
        return json({ operator: await operatorView(await deps.compute(request), scope) });
      }
      case 'review': {
        exactly(input, ['orderId', 'revision']);
        const { row, plan } = await store.order(orderIdOf(input.orderId));
        const revision = revisionOf(input.revision);
        if (row.state !== 'accepted' || row.revision !== revision) throw new WorkShareError('ORDER_CHANGED', '受けた仕事の状態が変わりました。読み直してください。', 409);
        const lots = await store.lotStates(plan.orderId, now());
        const review = reviewWork(plan, lots, await store.answers(plan.orderId), await store.decisions(plan.orderId));
        // 検証を通った塊の入力は、もう要らないので消す（送り直しに要るのは、まだ通っていない塊だけ）。
        await store.clearSources(plan.orderId, lots.filter(verifiedLot).map((lot) => lot.lot));
        if (review.passed && review.output) await store.markReviewed(plan.orderId, revision, scope, await sha256Hex(review.output.csv), now());
        return json({
          review: { passed: review.passed, reasons: review.reasons, lots: review.lots, human: review.human, outputRows: review.output?.rows ?? null },
          operator: await operatorView(await deps.compute(request), scope),
        });
      }
      case 'deliver': {
        exactly(input, ['orderId', 'revision', 'outputDigest', 'delivered']);
        if (input.delivered !== true) throw new WorkShareError('DELIVER_CONFIRM', '売り場で正式に納品した事を確かめてください。', 409);
        const { row, plan } = await store.order(orderIdOf(input.orderId));
        const revision = revisionOf(input.revision);
        if (row.state !== 'reviewed' || row.revision !== revision) throw new WorkShareError('ORDER_CHANGED', '検収に合格した仕事だけ、納品を記録できます。', 409);
        const review = reviewWork(plan, await store.lotStates(plan.orderId, now()), await store.answers(plan.orderId), await store.decisions(plan.orderId));
        const digest = review.output ? await sha256Hex(review.output.csv) : null;
        if (typeof input.outputDigest !== 'string' || !digestPattern.test(input.outputDigest) || input.outputDigest !== row.output_digest || digest !== row.output_digest)
          throw new WorkShareError('DELIVER_DIGEST', '検収した納品物と、納品した物が一致しません。', 409);
        const rows = deliveryLedger(plan, review, row.reviewed_by!);
        await store.deliver(plan.orderId, revision, scope, rows, now());
        return json({ recorded: rows.length, operator: await operatorView(await deps.compute(request), scope) });
      }
      case 'cancel': {
        exactly(input, ['orderId', 'revision', 'reason']);
        const { row, plan } = await store.order(orderIdOf(input.orderId));
        const revision = revisionOf(input.revision);
        if (!['accepted', 'reviewed'].includes(row.state) || row.revision !== revision) throw new WorkShareError('ORDER_CHANGED', '受けた仕事の状態が変わりました。読み直してください。', 409);
        const reason = textIn(input.reason, 2, 200, '取り消す理由').trim();
        const session = await deps.compute(request);
        // 取り消しは、受け付けを止めている時でもできる（今ある入口の cancel を、同じ人で呼ぶ）。終わった塊の分はあちらが払い、残りは返す。
        const open = [...new Set((await store.lotStates(plan.orderId, now())).filter((lot) => lot.status === 'open').map((lot) => lot.jobId!))];
        for (const jobId of open) await session.cancel(jobId);
        // 取り消しても、検証を通った計算と、多数側の答え（採用した単位）は台帳に残す（採用後の取り消しで作業の記録を消さない）。
        const review = reviewWork(plan, await store.lotStates(plan.orderId, now()), await store.answers(plan.orderId), await store.decisions(plan.orderId));
        await store.cancel(plan.orderId, revision, scope, reason, review.adopted, now());
        return json({ recorded: review.adopted.length, operator: await operatorView(session, scope) });
      }
      default:
        throw new WorkShareError('INPUT_ACTION', '対応しない操作です。');
    }
  }

  return async (request: Request) => {
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      let owner: string | null = null;
      try {
        owner = await deps.authenticate(request);
      } catch (error) {
        if (!(error instanceof Error && error.message === 'UNAUTHORIZED')) throw error;
      }
      // ブラウザだけの仮の本人では、参加も台帳も使えない（みんなの計算と同じ決まり）。
      if (owner?.startsWith('noah-browser:')) owner = null;
      const reviewer = !!owner && deps.reviewers.includes(owner);
      const url = new URL(request.url);
      if (request.method === 'GET') return await read(request, url, owner, reviewer);
      if (!owner) return json({ error: 'サインインしてください。' }, 401);
      const scope = await ownerScopeFor(owner);
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: '同じNoahから操作してください。' }, 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== scope) return json({ error: 'アカウントが変わりました。再読込してください。' }, 409);
      if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return json({ error: 'JSONで操作してください。' }, 415);
      let bytes: Uint8Array;
      try {
        bytes = await boundedNoahBody(request, reviewer ? WORK_LIMITS.body : WORK_LIMITS.participantBody);
      } catch (error) {
        if (error instanceof NoahAgentError && error.status === 413) throw new WorkShareError('INPUT_SIZE', '送信内容が大きすぎます。', 413);
        throw error;
      }
      const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (!input || typeof input !== 'object' || Array.isArray(input) || typeof (input as { action?: unknown }).action !== 'string')
        throw new WorkShareError('INPUT_SHAPE', '入力形式を確認してください。');
      return await write(request, input as Record<string, unknown>, scope, reviewer);
    } catch (error) {
      return failure(error);
    }
  };
}
