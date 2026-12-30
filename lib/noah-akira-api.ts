/**
 * アキラ決済の入口（task 211）。GET・POST /api/noah/akira。仕様: docs/noah/akira-payment-design.md の 10 章。
 *
 * - 閉（flags.open が偽・設定が壊れている・要る表が無い）の間、利用者の GET は { open: false }、POST は 404（R27）。審査者は、閉でも GET を使える。
 * - 運営の操作は、審査者だけ。審査者でない人には 404（R28）。
 * - 書き込みの検査は、定期便の入口と同じ（同じ Origin・本人の印・JSON・本文 4 KiB まで。R31）。
 * - この作業票では、集金は試験用の決済会社（akira_test）だけ。本物の決済会社への通信は task 213。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { AKIRA_MAX_AMOUNT_MINOR, type AkiraRules } from './noah-akira-config.ts';
import { AKIRA_CHARGE_CLOSED, AKIRA_LINE_KINDS, akiraAgentRef, akiraAssertChargeable, akiraMonth, type AkiraLineKind, type AkiraRealm } from './noah-akira.ts';
import { createNoahAkiraCollect, type NoahAkiraCollect } from './noah-akira-collect.ts';
import { createNoahAkiraTitle } from './noah-akira-title.ts';
import { noahLineageCreators } from './noah-lineage-creators.ts';
import type { AkiraProvider } from './noah-akira-provider.ts';
import { createNoahAkiraPayout } from './noah-akira-payout.ts';
import { akiraEsimPlanKey, akiraEsimPlanLine, createNoahAkiraLines, type AkiraTeikibinPort } from './noah-akira-lines.ts';
import { parseNoahMarketRules, type NoahMarketRules } from './noah-market-config.ts';
import { createNoahTitleMarket, noahHandover, type NoahAgentFactsPort } from './noah-title-market.ts';
import { createNoahMarketPartyReader } from './noah-market-related-parties.ts';
import { createNoahTitleCare } from './noah-title-care.ts';
import { noahTitleLock } from './noah-title-lock.ts';
import { createNoahAkiraInstant } from './noah-akira-instant.ts';
import { akiraPayments } from './sky-akira-payments.ts';
import { skyCommerceStore } from './sky-commerce-store.ts';
import { noahTitleDoneHook } from './noah-title-control.ts';
import { createNoahSupportStore } from './noah-support-store.ts';
import { createNoahSupporterStore } from './noah-supporter-store.ts';
import type { PoolConfig } from './noah-compute-pool-config.ts';
import {
  AKIRA_LIMITS, akiraLineView, createNoahAkiraStore, type AkiraStoreDependencies,
} from './noah-akira-store.ts';

export type AkiraFlags = { open: boolean; realm: AkiraRealm; merchant: string | null };

export type AkiraApiDependencies = Omit<AkiraStoreDependencies, 'realm'> & {
  authenticate: (request: Request) => Promise<string>;
  reviewers: string[];
  flags: AkiraFlags;
  /** 決済の会社（task 213。型は lib/noah-akira-provider.ts。鍵の名前 stripe は前からの呼び名）。鍵が無い・形が違う時は null（決済の操作は 409）。 */
  stripe?: AkiraProvider | null;
  teikibin?: AkiraTeikibinPort;
  /** 売り場の設定（task 222。環境の値 NOAH_MARKET_RULES）。無い時は閉。 */
  market?: NoahMarketRules;
  /** Agent の外の記録（棚・遺伝子の記録・外の入金・会社が回すか）。無い時は、全部「満たさない」と読む。 */
  agentFacts?: NoahAgentFactsPort | null;
  /** 名義の売り買いの終わりに、運用の権限を買った人へ渡す（task 223 の段 2）。本番は真。包みなどの表が無い試験の台では偽。 */
  titleControl?: boolean;
  /** 応援（作業票 284）。open は NOAH_SUPPORT=on の時だけ真。pool は、お礼のニューロンを渡す計算枠の設定（閉の時は null。お礼は開くまで待つ）。 */
  support?: { open: boolean; pool: PoolConfig | null };
};

const HEADERS = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: HEADERS });
const NOT_FOUND = '見つかりません。';

function failure(error: unknown) {
  if (error instanceof NoahAgentError) {
    const checks = (error as { checks?: unknown }).checks;
    return json(checks ? { error: error.message, checks } : { error: error.message }, error.status);
  }
  if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
  if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインしてください。' }, 401);
  return json({ error: 'お金の記録を確認できません。少し待ってから再試行してください。' }, 503);
}

function exactly(value: Record<string, unknown>, required: string[], optional: string[] = []) {
  const keys = Object.keys(value);
  if (!required.every(key => keys.includes(key)) || !keys.every(key => key === 'action' || required.includes(key) || optional.includes(key))) {
    throw new NoahAgentError('操作の項目を確認してください。');
  }
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
function recordId(value: unknown) {
  if (typeof value !== 'string' || !ID.test(value)) throw new NoahAgentError('記録の ID を確認してください。');
  return value;
}

function cursor(value: string | null) {
  if (value === null || value === '') return undefined;
  if (value.length > 200) throw new NoahAgentError('続きの印を確認してください。');
  return value;
}

function summarize(result: unknown) {
  if (!result || typeof result !== 'object') return null;
  const value = result as { needs?: string; statement?: { id: string; state: string } | null; collection?: { id: string; state: string } | null };
  if (value.needs) return { needs: value.needs };
  return {
    statement: value.statement ? { id: value.statement.id, state: value.statement.state } : null,
    collection: value.collection ? { id: value.collection.id, state: value.collection.state } : null,
  };
}

function payoutView(row: { id: string; state: string; attempt: number; amount_minor: number; cost_share_minor: number; net_minor: number; rail: string }) {
  return { id: row.id, state: row.state, attempt: row.attempt, rail: row.rail, amountMinor: row.amount_minor, costShareMinor: row.cost_share_minor, netMinor: row.net_minor };
}

export function createNoahAkiraApi(deps: AkiraApiDependencies) {
  const rules: AkiraRules = deps.rules;
  const marketRules = deps.market ?? parseNoahMarketRules(undefined);
  const careOpen = () => rules.titleOpen && marketRules.careOpen && !marketRules.invalid;
  const done = deps.titleControl ? noahTitleDoneHook(deps.db, () => deps.now(), careOpen, deps.uuid) : null;
  const store = createNoahAkiraStore({ ...deps, realm: deps.flags.realm, settingOpen: deps.flags.open, onTitleDone: done?.hook ?? null });
  done?.bind(store);
  const care = createNoahTitleCare(store, { db: deps.db, now: () => deps.now(), uuid: deps.uuid, open: careOpen });
  const enabled = () => deps.flags.open && !rules.invalid;
  const isOpen = async () => enabled() && (await store.ready());
  // 途中で止まった買い切りの片付け（task 219 の手順 6）。設定が stripe_card の、試験の帳簿だけ。
  const instantOpen = rules.instantRail === 'stripe_card' && deps.flags.realm === 'test';
  const collect: NoahAkiraCollect | null = deps.stripe ? createNoahAkiraCollect(store, deps.stripe, () => deps.now(), {
    sweepInstant: instantOpen ? (limit) => {
      const orders = skyCommerceStore(deps.db), provider = deps.stripe as AkiraProvider;
      return createNoahAkiraInstant({ store, provider, now: () => deps.now(), refundLine: (lineId, actor) => (collect as NoahAkiraCollect).refund(lineId, actor) })
        .sweep(limit, { read: (id) => orders.order(id), akira: akiraPayments(orders) });
    } : null,
  }) : null;
  // 売り場は、titleOpen と marketOpen の両方が真で、設定が正しく、表がある時だけ開く（task 222 の最初の行）。
  const marketConfigured = () => rules.titleOpen && marketRules.marketOpen && !marketRules.invalid;
  let marketSheet: ((agentRef: string) => Promise<Record<string, unknown> | null>) | null = null;
  const partyReader = createNoahMarketPartyReader(deps.db, deps.flags.realm);
  const title = createNoahAkiraTitle(store, {
    db: deps.db, now: () => deps.now(), uuid: deps.uuid, refund: collect ? (lineId, actor) => collect.refund(lineId, actor) : undefined,
    sheet: marketConfigured() ? (agentRef) => (marketSheet ? marketSheet(agentRef) : Promise.resolve(null)) : null,
    partyReader,
    // 遺伝子の作者を、親と子を結ぶ表から引く（task 290）。表がまだ無い DB では、祖先がいない（全部タンク）と読む。
    lineage: noahLineageCreators(deps.db),
  });
  const market = createNoahTitleMarket(store, title, {
    db: deps.db, now: () => deps.now(), uuid: deps.uuid, facts: deps.agentFacts ?? null, partyReader,
    lock: noahTitleLock(deps.db, { realm: deps.flags.realm, titleOpen: rules.titleOpen && !rules.invalid, market: marketRules, now: () => deps.now() }),
  });
  marketSheet = async (agentRef) => ((await market.ready()) ? market.sheet(agentRef) : null);
  // 一般の人に見せる試算の評価額（task 274 の 1.3）。売り場が閉じていても、この設定だけで開く。
  const worthOpen = async () => rules.titleOpen && marketRules.worthPublic && !marketRules.invalid && (await isOpen()) && (await market.ready());
  const marketOpen = async () => marketConfigured() && (await market.ready());
  const payout = createNoahAkiraPayout(store, { db: deps.db, now: () => deps.now(), uuid: deps.uuid, stripe: deps.stripe ?? null });
  const lines = createNoahAkiraLines(store, { db: deps.db, now: () => deps.now(), teikibin: deps.teikibin ?? null });
  const titleOpen = () => rules.titleOpen;
  const support = createNoahSupportStore(store, { db: deps.db, now: () => deps.now(), facts: deps.agentFacts ?? null, pool: deps.support?.pool ?? null });
  // 応援は、NOAH_SUPPORT=on で、アキラ決済も開いていて、表がある時だけ開く。閉の時は、入口が 404（画面は何も出さない）。
  const supportOpen = async () => deps.support?.open === true && enabled() && (await support.ready());
  // 応援した人に開く物（W-company-capital-4）。読めない時は null（基本の範囲のまま。応援は今までどおり使える）。
  const supporter = createNoahSupporterStore({ db: deps.db, realm: store.realm, now: () => deps.now(), creatorOf: support.creatorOf });
  async function supportSummary(agentRef: unknown, owner: string | null) {
    if (owner) await support.settle();
    return {
      ...(await support.summary(agentRef, owner)), supporter: await supporter.view(agentRef, owner).catch(() => null),
      ownerScope: owner ? await ownerScopeFor(owner) : null,
    };
  }
  const needCollect = () => {
    if (!collect) throw new NoahAgentError('決済の接続設定が完了していません。', 409);
    return collect;
  };
  /**
   * 応援の返金の、行 1 つ分（W-noah-fees-5）。カードへ戻す分がある行は、今ある返金の道（決済の会社で返してから、帳簿に書く）を使う。
   * 試験用の決済会社で集めた行と、残高だけで払った行は、帳簿だけ。もう返金した行は、何もしないで同じ答え。
   */
  async function refundSupportLine(lineId: string, actor: string) {
    const plan = await store.refundPlan(lineId);
    if (plan?.paid && plan.line.state === 'paid' && plan.paid.rail !== 'akira_test' && plan.paid.row.cardPartMinor > 0) return needCollect().refund(lineId, actor);
    return store.refundLine(lineId, actor);
  }
  /** 上の返金を、今できるかを、何も書かずに確かめる。できない時は 409 で理由を出す。 */
  async function checkSupportRefund(lineId: string) {
    const plan = await store.refundPlan(lineId);
    if (!plan?.paid || plan.line.state !== 'paid') throw new NoahAgentError('この支払いは返金できません。', 409);
    if (plan.paid.rail === 'akira_test' || plan.paid.row.cardPartMinor === 0) return;
    needCollect();
    if (!plan.collection?.provider_ref) throw new NoahAgentError('決済の番号がまだ無いため、返金できません。集金の結果を確かめてください。', 409);
  }
  const supportRefundPort = { check: checkSupportRefund, refund: refundSupportLine };
  /** J19 は、応援が開いている時か、合わない数がある時だけ出す（応援を使っていない時の監査の答えは変えない）。 */
  async function supportAudit() {
    const J19 = await support.auditJ19();
    return J19 > 0 || await supportOpen() ? { J19 } : {};
  }

  async function read(url: URL, owner: string | null, reviewer: boolean) {
    const query = url.searchParams;
    const operator = ['audit', 'ledger', 'statements', 'trades', 'payouts', 'export', 'marketWatch'].some(key => query.has(key));
    if (operator) {
      if (!reviewer) return json({ error: NOT_FOUND }, 404);
      if (!(await store.ready())) return json({ open: false, ready: false });
      if (query.has('audit')) return json({ open: enabled(), realm: store.realm, audit: { ...(await store.audit()), J17: await lines.auditJ17(), J18: await payout.auditJ18(), ...(await supportAudit()) }, ownerScope: await ownerScopeFor(owner as string) });
      if (query.has('payouts')) return json(await payout.list(query.get('payouts'), cursor(query.get('after')) ?? ''));
      if (query.has('export')) {
        const csv = await payout.exportCsv(query.get('export'));
        // 試験用の帳簿の表は、file の名前でも分かるようにする（本物の帳簿の返事は変えない）。
        const named: Record<string, string> = store.realm === 'live' ? {} : { 'Content-Disposition': `attachment; filename="akira-bank-TEST-ONLY-${akiraMonth(query.get('export'))}.csv"` };
        return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store', ...named } });
      }
      if (query.has('ledger')) return json(await store.listMoves(query.get('ledger') ?? '', cursor(query.get('after'))));
      if (query.has('trades')) return json(await title.active(cursor(query.get('after'))));
      if (query.has('marketWatch')) return (await market.ready()) ? json(await market.watch()) : json({ drops: [], shifts: [], overlaps: [] });
      const month = akiraMonth(query.get('statements'));
      const result = await store.listStatements({ month, after: cursor(query.get('after')) });
      const routes = await store.originalMerchantRoutes(result.items);
      return json({ month, statements: result.items.map(row => ({
        ...store.statementView(row), ownerId: row.owner_id, originalMerchantRoute: routes.get(row.id) ?? null,
      })), next: result.next });
    }
    const open = await isOpen();
    // 売り場（task 222）。一覧と箱は、サインインしていない人も読める。閉の時は 404。
    if (query.has('market') || query.has('marketBox')) {
      if (!open || !(await marketOpen())) return json({ error: NOT_FOUND }, 404);
      if (query.has('market')) return json(await market.market(query.get('market')));
      return json({ ...(await market.box(query.get('marketBox'), owner)), ownerScope: owner ? await ownerScopeFor(owner) : null });
    }
    if (query.has('worth')) {
      const worth = (await worthOpen()) ? await market.worth(query.get('worth')) : null;
      // 試しの決済の数は、本物の実績に見えないように印を付ける。
      return worth ? json({ worth, trial: deps.flags.realm !== 'live' }) : json({ error: NOT_FOUND }, 404);
    }
    if (query.has('support')) {
      if (!(await supportOpen())) return json({ error: NOT_FOUND }, 404);
      return json(await supportSummary(query.get('support'), owner));
    }
    if (!owner) return json({ open, signedIn: false });
    if (!open && !reviewer) return json({ open: false });
    if (!open && !(await store.ready())) return json({ open: false });
    if (query.has('akira_setup') && collect) {
      const sessionId = query.get('akira_setup') ?? '';
      if (deps.stripe?.acceptsSetupRef(sessionId)) await collect.finishMethod(owner, sessionId).catch(() => false);
    }
    if (query.has('statement')) {
      if (collect) await collect.refreshStatement(recordId(query.get('statement'))).catch(() => null);
      const found = await store.userStatement(owner, recordId(query.get('statement')));
      return found ? json(found) : json({ error: NOT_FOUND }, 404);
    }
    // 買う前に見せる、払い方の内訳（読むだけ。task 219 の手順 7）。
    if (query.has('quote')) {
      const amount = /^\d{1,9}$/u.test(query.get('quote') ?? '') ? Number(query.get('quote')) : 0;
      if (!open || !instantOpen) return json({ error: NOT_FOUND }, 404);
      if (amount < 1) throw new NoahAgentError('額を確かめてください。', 400);
      return json(await store.quote(owner, amount));
    }
    if (query.has('sales')) return json(await store.sales(owner, akiraMonth(query.get('sales'))));
    if (query.has('titleQuote')) {
      if (!titleOpen()) return json({ error: NOT_FOUND }, 404);
      // 開いている時は、上限を超えた額も渡して 409 で断る。閉じている間の運営の下見は、今までどおり 400。
      const amount = (key: string) => {
        const value = /^\d{1,15}$/u.test(query.get(key) ?? '') ? Number(query.get(key)) : null;
        return value !== null && !open && value > AKIRA_MAX_AMOUNT_MINOR ? null : value;
      };
      return json({ quote: await title.quote(owner, { agentRef: query.get('titleQuote'), priceMinor: amount('price'), depositMinor: amount('deposit') }) });
    }
    if (query.has('care')) {
      if (!titleOpen() || !(await care.ready())) return json({ error: NOT_FOUND }, 404);
      return json(await care.view(owner, query.get('care')));
    }
    if (query.has('trade')) {
      if (!titleOpen() && !reviewer) return json({ error: NOT_FOUND }, 404);
      return json(await title.view(query.get('trade'), owner, reviewer));
    }
    return json({
      open, realm: store.realm, merchant: deps.flags.merchant, reviewerPreview: !open,
      ...(instantOpen ? { instantRail: rules.instantRail } : {}),
      payoutOpen: rules.payoutOpen, portDayOnly: rules.portDayOnly,
      // 次の寄港日。知らせる時（開く 72 時間前）より前は { announced: false } だけで、日を返さない。
      ...(deps.flags.open && rules.portDayOnly ? { portDay: await store.portDay.notice(deps.now()) } : {}),
      // 画面の文に入れる数は、全部ここから読む（画面の file に数字を書かない。task 215 の手順 1）。
      limits: {
        capDefaultMinor: rules.capDefaultMinor, capMaxMinor: rules.capMaxMinor, thresholdMinor: rules.thresholdMinor,
        minChargeMinor: rules.minChargeMinor, graceDays: rules.graceDays, payoutMinMinor: rules.payoutMinMinor,
        payerTerms: rules.payerTerms, payoutTerms: rules.payoutTerms, payoutStripeMonthlyMinor: rules.payoutStripeMonthlyMinor,
        payoutStripePerPayoutMinor: rules.payoutStripePerPayoutMinor, payoutStripeBps: rules.payoutStripeBps,
        payoutBankFeeMinor: rules.payoutBankFeeMinor, bankFromMinor: rules.bankFromMinor, brokerFeeBps: rules.brokerFeeBps, brokerFeeMinMinor: rules.brokerFeeMinMinor,
        brokerFeeTiers: rules.brokerFeeTiers, brokerFeePayer: rules.brokerFeePayer,
      },
      ...(await userView(owner)),
      titleOpen: titleOpen(),
      careOpen: titleOpen() && careOpen() && (await care.ready()),
      ...(titleOpen() ? await title.mine(owner) : {}),
      ownerScope: await ownerScopeFor(owner),
    });
  }

  /** 利用者の数に、払い出しの実数（task 214 の手順 4・11）を入れる。 */
  async function userView(owner: string) {
    const base = await store.userView(owner);
    return { ...base, me: { ...base.me, payoutQuote: await payout.payoutQuote(owner) }, payouts: await payout.mine(owner) };
  }

  /**
   * 作者のいない買い切り（代金の全部が会社に入る）は、会社が作って回す Agent の代金だけ（R-noah-fees-02 の「完成した製品の代金」）。
   * 名前の言葉ではなく、Agent の番号で見分ける。番号の無い行と、会社が回していない Agent の行は断る。
   */
  async function assertProductLine(input: Record<string, unknown>) {
    if (input.kind !== 'purchase' || input.creatorOwnerId != null) return;
    const agentRef = typeof input.agentRef === 'string' ? akiraAgentRef(input.agentRef.trim()) : '';
    const product = agentRef && deps.agentFacts ? (await deps.agentFacts.agent(agentRef)).companyRun === true : false;
    if (!product) throw new NoahAgentError(AKIRA_CHARGE_CLOSED, 409);
  }

  function lineInput(input: Record<string, unknown>) {
    exactly(input, ['ownerId', 'kind', 'amount', 'reference', 'label', 'month'], ['creatorOwnerId', 'agentRef', 'titleTradeId', 'detail', 'instant']);
    if (typeof input.kind !== 'string' || !AKIRA_LINE_KINDS.includes(input.kind as AkiraLineKind)) {
      throw new NoahAgentError('行の種類を確かめてください。');
    }
    // 本物の仲介の手数料は、名義の売り買い（lib/noah-akira-title.ts）が帳簿へ直接書く。手では足せない。
    if (input.kind === 'broker_fee') throw new NoahAgentError('仲介の手数料は、名義の売り買いからだけ足せます。', 409);
    akiraAssertChargeable(input.kind as AkiraLineKind, input.creatorOwnerId);
    return {
      ownerId: input.ownerId as string, kind: input.kind as AkiraLineKind, amountMinor: input.amount as number,
      reference: input.reference as string, label: input.label as string, month: input.month as string,
      creatorOwnerId: (input.creatorOwnerId ?? null) as string | null, agentRef: (input.agentRef ?? null) as string | null,
      titleTradeId: (input.titleTradeId ?? null) as string | null,
      detail: (input.detail ?? {}) as Record<string, unknown>, instant: input.instant as boolean | undefined,
    };
  }

  async function write(input: Record<string, unknown>, owner: string, reviewer: boolean) {
    if (!(await isOpen())) return json({ error: NOT_FOUND }, 404);
    const action = input.action;
    if (action === 'settings') {
      exactly(input, [], ['offset', 'capMinor', 'payoutMinMinor']);
      await store.saveSettings(owner, {
        ...(input.offset === undefined ? {} : { offset: input.offset as boolean }),
        ...(input.capMinor === undefined ? {} : { capMinor: input.capMinor as number }),
        ...(input.payoutMinMinor === undefined ? {} : { payoutMinMinor: input.payoutMinMinor as number | null }),
      });
      return json({ open: true, realm: store.realm, ...(await userView(owner)) });
    }
    if (action === 'method.start') {
      exactly(input, ['agreed', 'terms', 'capMinor']);
      return json(await needCollect().startMethod(owner, { agreed: input.agreed, terms: input.terms, capMinor: input.capMinor, ownerScope: await ownerScopeFor(owner) }));
    }
    if (action === 'method.agree') {
      // 同意の文が新しくなった時の、同意し直し。カードは登録し直さない。
      exactly(input, ['agreed', 'terms']);
      if (input.agreed !== true) throw new NoahAgentError('同意の印を確かめてください。');
      await store.agreePayer(owner, input.terms);
      return json({ open: true, realm: store.realm, ...(await userView(owner)) });
    }
    if (action === 'method.remove') {
      exactly(input, []);
      await store.clearMethod(owner);
      return json({ open: true, realm: store.realm, ...(await userView(owner)) });
    }
    if (action === 'payout.agree') {
      exactly(input, ['agreed', 'terms']);
      if (input.agreed !== true) throw new NoahAgentError('同意の印を確かめてください。');
      await store.agreePayout(owner, input.terms);
      return json({ open: true, realm: store.realm, ...(await userView(owner)) });
    }
    if (action === 'payout.disagree') {
      exactly(input, []);
      await store.disagreePayout(owner);
      return json({ open: true, realm: store.realm, ...(await userView(owner)) });
    }
    if (typeof action === 'string' && action.startsWith('title.') && !['title.record', 'title.resolve'].includes(action) && !(reviewer && action === 'title.freeze' && !titleOpen())) {
      if (!titleOpen()) return json({ error: NOT_FOUND }, 404);
      const marketAction = ['title.list', 'title.unlist', 'title.buy', 'title.want', 'title.want.cancel', 'title.want.accept', 'title.want.decline'].includes(action);
      if (marketAction) return marketWrite(action, input, owner);
      if (action === 'title.care') {
        // 手入れの選び方（task 223 の段 2）。「自分でする」は、careOpen が偽でも選べる。
        if (!(await care.ready())) return json({ error: NOT_FOUND }, 404);
        exactly(input, ['agentRef', 'mode', 'capMinor']);
        return json({ care: await care.set(owner, { agentRef: input.agentRef, mode: input.mode, capMinor: input.capMinor }) });
      }
      if (action === 'title.offer') {
        // 売り場が開いている時は、売りに出せる条件を先に見る（task 222 の 2.2）。閉の間は、task 217 のまま、条件を見ない。
        const withMarket = await marketOpen();
        exactly(input, ['agentRef', 'priceMinor', 'depositMinor', 'terms'], withMarket ? ['handover'] : []);
        if (withMarket) {
          const check = await market.eligible(input.agentRef);
          if (check.owner === owner && !check.ok) return json({ error: '売りに出せる条件に、まだ届いていません。', checks: check.checks }, 409);
        }
        const offered = await title.offer(owner, input as { agentRef: unknown; priceMinor: unknown; depositMinor: unknown; terms: unknown },
          withMarket && input.handover !== undefined ? { handover: noahHandover(input.handover) } : {});
        if (withMarket) await market.close(offered.agent_ref, 'trade');
        return json({ trade: await title.view(offered.id, owner) });
      }
      const allowed = ['title.agree', 'title.deposit.sent', 'title.deposit.received', 'title.balance.sent', 'title.balance.received', 'title.cancel', 'title.freeze'];
      if (!allowed.includes(action)) throw new NoahAgentError('対応しない操作です。');
      if (action === 'title.agree') exactly(input, ['trade', 'factsDigest', 'terms']);
      else exactly(input, ['trade']);
      const done = await title.act(owner, action as Parameters<typeof title.act>[1], input as { trade: unknown; factsDigest?: unknown; terms?: unknown }, reviewer);
      return json({ trade: await title.view(done.id, owner, reviewer) });
    }
    // support.refund は運営の操作（下の switch）。審査者でない人には、ほかの運営の操作と同じ 404。
    if (typeof action === 'string' && action.startsWith('support.') && action !== 'support.settle' && action !== 'support.refund') {
      if (!(await supportOpen())) return json({ error: NOT_FOUND }, 404);
      if (action === 'support.create') {
        // surcharge: 決済の実費を上乗せで払うか（W-noah-fees-5）。total: 画面が、押す前に見せた合計。古い画面（どちらも送らない）は、今までと同じ。
        exactly(input, ['request', 'agentRef', 'amount'], ['surcharge', 'total']);
        const created = await support.create(owner, { request: input.request, agentRef: input.agentRef, amount: input.amount, surcharge: input.surcharge, total: input.total });
        return json({ support: await support.view(created.support), duplicate: created.duplicate, summary: await supportSummary(created.support.family_key, owner) });
      }
      if (action === 'support.cancel') {
        exactly(input, ['support']);
        const cancelled = await support.cancel(owner, { support: input.support });
        return json({ support: await support.view(cancelled.support), duplicate: cancelled.duplicate, summary: await supportSummary(cancelled.support.family_key, owner) });
      }
      if (action === 'support.summary') {
        exactly(input, ['agentRef']);
        return json(await supportSummary(input.agentRef, owner));
      }
      if (action === 'support.perks') {
        exactly(input, ['agentRef', 'monthlyRequest', 'nameListed']);
        const agentRef = await supporter.setPerks(owner, { agentRef: input.agentRef, monthlyRequest: input.monthlyRequest, nameListed: input.nameListed });
        return json({ summary: await supportSummary(agentRef, owner) });
      }
      if (action === 'support.request') {
        exactly(input, ['request', 'agentRef', 'body']);
        const sent = await supporter.request(owner, { request: input.request, agentRef: input.agentRef, body: input.body });
        return json({ duplicate: sent.duplicate, summary: await supportSummary(sent.agentRef, owner) });
      }
      if (action === 'support.name') {
        exactly(input, ['agentRef', 'name']);
        return json({ summary: await supportSummary(await supporter.setName(owner, { agentRef: input.agentRef, name: input.name }), owner) });
      }
      throw new NoahAgentError('対応しない操作です。');
    }
    if (action === 'pay') {
      exactly(input, ['statement'], ['method']);
      return json(await needCollect().payNow(owner, recordId(input.statement), { method: input.method, ownerScope: await ownerScopeFor(owner) }));
    }
    if (action === 'pay.cancel') {
      exactly(input, ['statement']);
      return json({ result: summarize(await needCollect().cancelPay(owner, recordId(input.statement))) });
    }
    if (!reviewer) return json({ error: NOT_FOUND }, 404);
    switch (action) {
      case 'line.add': {
        const line = lineInput(input);
        await assertProductLine(input);
        // eSIM の月額は、plan.accrue と同じ 1 つの道で書く。契約の日に集め、寄港日を待たず、後払いの上限に入れない（W-noah-port-day-7）。
        const result = line.kind === 'plan'
          ? await lines.accruePlan({ ownerId: line.ownerId, month: line.month, amountMinor: line.amountMinor, label: line.label, ...akiraEsimPlanLine(input) })
          : await store.addLine(line);
        if (!result.ok) return json({ ok: false, reason: result.reason }, 409);
        return json({
          ok: true, duplicate: result.duplicate, line: akiraLineView(result.line, 'operator'),
          statement: result.statement ? store.statementView(result.statement) : null,
        });
      }
      case 'support.settle':
        // 運営の側から、請求が済んだ応援のお礼を渡す（月の請求の後に回す）。
        exactly(input, []);
        if (!(await supportOpen())) return json({ error: NOT_FOUND }, 404);
        return json(await support.settle());
      case 'support.refund': {
        // 運営の返金（W-noah-fees-5）。応援の行と、その上乗せの行を返す。寄港日を待たない。応援が閉じている時は、今までと同じ 404。
        if (!(await supportOpen())) return json({ error: NOT_FOUND }, 404);
        exactly(input, ['support', 'reason']);
        if (typeof input.reason !== 'string' || !input.reason.trim()) throw new NoahAgentError('理由を書いてください。');
        const refunded = await support.refund({ support: input.support, actor: owner }, supportRefundPort);
        return json({ support: await support.view(refunded.support), duplicate: refunded.duplicate, refundedMinor: refunded.refundedMinor, feeMinor: refunded.feeMinor });
      }
      case 'close':
        exactly(input, ['month']);
        return json(await store.closeMonth(akiraMonth(input.month), { actor: owner }));
      case 'collect': {
        exactly(input, ['statement', 'rail'], ['outcome']);
        if (input.rail === 'stripe_card') {
          exactly(input, ['statement', 'rail']);
          return json({ result: summarize(await needCollect().collectByOperator(recordId(input.statement))) });
        }
        if (input.rail !== 'akira_test') throw new NoahAgentError('この集金の道は、まだ使えません。', 409);
        const outcome = input.outcome ?? 'succeeded';
        if (outcome !== 'succeeded' && outcome !== 'failed' && outcome !== 'canceled') throw new NoahAgentError('結果を確かめてください。');
        const statementId = recordId(input.statement);
        const statement = await store.statementById(statementId);
        if (!statement) return json({ error: NOT_FOUND }, 404);
        if (statement.collect_minor === 0) {
          const paid = await store.payByBalance(statementId);
          return json({ statement: paid.statement ? store.statementView(paid.statement) : null, collection: null });
        }
        const result = await store.simulateCollection(statementId, { outcome });
        return json({
          statement: result.statement ? store.statementView(result.statement) : null,
          collection: result.collection ? { id: result.collection.id, state: result.collection.state, amountMinor: result.collection.amount_minor, feeMinor: result.collection.fee_minor } : null,
        });
      }
      case 'care.charge': {
        // Eve が任された手入れで使った分（task 223 の段 2）。運営・Eve の側だけ。
        // 使った分の請求なので、2026-12-21 の決定で使わない（R-noah-fees-02）。形と閉の確かめは残し、行は作らない。
        if (!careOpen() || !(await care.ready())) return json({ error: NOT_FOUND }, 404);
        exactly(input, ['agentRef', 'amount', 'label', 'reference', 'note']);
        // 作者のいない agent_usage（代金の全部が会社に入る）なので、いつも断る。
        akiraAssertChargeable('agent_usage', null);
        return json(await care.charge({ agentRef: input.agentRef, amount: input.amount, label: input.label, reference: input.reference, note: input.note }));
      }
      case 'title.record': {
        exactly(input, ['agentRef', 'ownerId', 'cause', 'note']);
        const holder = await title.record({ agentRef: input.agentRef as string, ownerId: input.ownerId as string, cause: input.cause as 'operator' | 'claim', note: input.note as string, actor: owner });
        return json({ agentRef: input.agentRef, owner: holder });
      }
      case 'title.freeze': {
        exactly(input, ['trade']);
        const frozen = await title.act(owner, 'title.freeze', { trade: input.trade }, true);
        return json({ trade: { id: frozen.id, state: frozen.state } });
      }
      case 'title.resolve': {
        exactly(input, ['trade', 'to', 'reason'], ['refundFee']);
        const resolved = await title.resolve(owner, input as { trade: unknown; to: unknown; refundFee?: unknown; reason: unknown });
        return json({ trade: { id: resolved.id, state: resolved.state } });
      }
      case 'plan.accrue':
        exactly(input, ['ownerId', 'planKey', 'month', 'amount', 'label', 'consent']);
        return json(await lines.accruePlan({ ownerId: input.ownerId, planKey: akiraEsimPlanKey(input.planKey), month: input.month, amountMinor: input.amount, label: input.label, consent: input.consent as { terms?: unknown; agreedAt?: unknown } | null }));
      case 'usage.add':
        exactly(input, ['ownerId', 'kind', 'day', 'used', 'label'], ['agentRef', 'creatorOwnerId', 'detail']);
        // 会社へのクラウド代（cloud_usage）は、2026-12-21 の決定で使わない（R-noah-fees-02）。作った人へ渡る agent_usage は通す。
        if (input.kind === 'cloud_usage') akiraAssertChargeable('cloud_usage', null);
        return json(await lines.accrueUsage({ ownerId: input.ownerId, kind: input.kind, day: input.day, usedMinor: input.used, label: input.label, agentRef: input.agentRef, creatorOwnerId: input.creatorOwnerId, detail: input.detail }));
      case 'credit.teikibin':
        exactly(input, ['month']);
        return json(await lines.creditTeikibin(input.month, owner));
      case 'credit':
        exactly(input, ['ownerId', 'entryId', 'note']);
        return json(await lines.creditCreatorShare({ ownerId: input.ownerId, entryId: input.entryId, note: input.note, actor: owner }));
      case 'payout.preview':
        exactly(input, ['month'], ['after']);
        return json(await payout.payoutPreview(input.month, typeof input.after === 'string' ? input.after : ''));
      case 'payout.run':
        exactly(input, ['month'], ['after']);
        return json(await payout.payoutRun(input.month, { actor: owner, after: typeof input.after === 'string' ? input.after : '' }));
      case 'payout.send':
        exactly(input, ['payout']);
        return json({ payout: payoutView(await payout.payoutSend(input.payout, { actor: owner })) });
      case 'payout.check': {
        exactly(input, ['payout']);
        const checked = await payout.payoutCheck(input.payout, { actor: owner });
        return json({ payout: payoutView(checked.payout), needsReview: checked.needsReview });
      }
      case 'payout.paid':
        exactly(input, ['payout', 'ref', 'feeMinor']);
        return json({ payout: payoutView(await payout.payoutPaid(input.payout, { ref: input.ref, feeMinor: input.feeMinor, actor: owner })) });
      case 'payout.fail': {
        exactly(input, ['payout', 'reason']);
        if (typeof input.reason !== 'string' || !input.reason.trim()) throw new NoahAgentError('理由を書いてください。');
        return json({ payout: payoutView(await payout.payoutFail(input.payout, { reason: input.reason, actor: owner })) });
      }
      case 'payout.retry':
        exactly(input, ['payout']);
        return json({ payout: payoutView(await payout.payoutRetry(input.payout, { actor: owner })) });
      case 'payout.hold':
      case 'payout.unhold':
        exactly(input, ['payout']);
        return json({ payout: payoutView(await payout.payoutHold(input.payout, action === 'payout.hold')) });
      case 'payout.manual':
        exactly(input, ['ownerId', 'manual']);
        return json(await payout.setManual(input.ownerId, input.manual));
      case 'payout.fee':
        exactly(input, ['month', 'actualMinor', 'note']);
        return json(await payout.payoutFee({ month: input.month, actualMinor: input.actualMinor, note: input.note, actor: owner }));
      case 'reconcile':
        exactly(input, ['month']);
        return json(await payout.reconcile(input.month));
      case 'collect.due':
        exactly(input, []);
        return json(await needCollect().collectDue());
      case 'refund': {
        exactly(input, ['line', 'reason']);
        if (typeof input.reason !== 'string' || !input.reason.trim()) throw new NoahAgentError('理由を書いてください。');
        // 応援の行と、その上乗せの行は、どちらの番号でも、2 つを 1 つのまとまりで返す（support.refund と同じ道）。
        const pair = typeof input.line === 'string' && ID.test(input.line) ? await support.refundByLine(input.line, owner, supportRefundPort) : null;
        if (pair) {
          const line = (await store.refundPlan(input.line as string))?.line;
          return json({ line: line ? akiraLineView(line, 'operator') : null, duplicate: pair.duplicate, refundedMinor: pair.refundedMinor, feeMinor: pair.feeMinor });
        }
        const result = await needCollect().refund(recordId(input.line), owner);
        return json({ line: akiraLineView(result.line, 'operator'), duplicate: result.duplicate });
      }
      case 'statement.void': {
        exactly(input, ['statement', 'reason']);
        if (typeof input.reason !== 'string' || !input.reason.trim()) throw new NoahAgentError('理由を書いてください。');
        const result = await store.voidStatement(recordId(input.statement), { reason: input.reason, actor: owner });
        return json({ statement: result.statement ? store.statementView(result.statement) : null });
      }
      case 'adjust': {
        exactly(input, ['from', 'to', 'amountMinor', 'reference', 'note']);
        const entry = await store.adjust({
          from: input.from as string, to: input.to as string, amountMinor: input.amountMinor as number,
          reference: input.reference as string, note: input.note as string, actor: owner,
        });
        return json({ entry: { id: entry.id, kind: entry.kind, reference: entry.reference, state: entry.state, totalMinor: entry.total_minor } });
      }
      default:
        throw new NoahAgentError('対応しない操作です。');
    }
  }

  /** 売り場の操作（task 222 の 2.4・2.5）。閉の間は 404。 */
  async function marketWrite(action: string, input: Record<string, unknown>, owner: string) {
    if (!(await marketOpen())) return json({ error: NOT_FOUND }, 404);
    switch (action) {
      case 'title.list':
        exactly(input, ['agentRef', 'mode', 'handover'], ['askMinor', 'depositMinor']);
        return json({ box: await market.list(owner, input as Parameters<typeof market.list>[1]) });
      case 'title.unlist':
        exactly(input, ['agentRef']);
        return json({ box: await market.unlist(owner, { agentRef: input.agentRef }) });
      case 'title.buy': {
        exactly(input, ['agentRef']);
        const tradeId = await market.buy(owner, { agentRef: input.agentRef });
        return json({ trade: await title.view(tradeId, owner) });
      }
      case 'title.want':
        exactly(input, ['agentRef', 'priceMinor']);
        return json({ box: await market.want(owner, { agentRef: input.agentRef, priceMinor: input.priceMinor }) });
      case 'title.want.cancel':
        exactly(input, ['want']);
        return json({ box: await market.wantCancel(owner, { want: input.want }) });
      case 'title.want.accept': {
        exactly(input, ['want', 'depositMinor']);
        const result = await market.wantAccept(owner, { want: input.want, depositMinor: input.depositMinor });
        return json({ box: result.box, trade: result.tradeId ? await title.view(result.tradeId, owner) : null });
      }
      case 'title.want.decline':
        exactly(input, ['want']);
        return json({ box: (await market.wantDecline(owner, { want: input.want })).box });
      default:
        throw new NoahAgentError('対応しない操作です。');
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
      const reviewer = !!owner && deps.reviewers.includes(owner);
      const url = new URL(request.url);
      if (request.method === 'GET') return await read(url, owner, reviewer);
      if (!owner) return json({ error: 'サインインしてください。' }, 401);
      if (request.headers.get('origin') !== url.origin) return json({ error: '同じNoahから操作してください。' }, 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== await ownerScopeFor(owner)) return json({ error: 'アカウントが変わりました。再読込してください。' }, 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで操作してください。' }, 415);
      let bytes: Uint8Array;
      try {
        bytes = await boundedNoahBody(request, AKIRA_LIMITS.body);
      } catch (error) {
        if (error instanceof NoahAgentError && error.status === 413) throw new NoahAgentError('送信内容が大きすぎます（4 KiB まで）。', 413);
        throw error;
      }
      const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (!input || typeof input !== 'object' || Array.isArray(input) || typeof (input as { action?: unknown }).action !== 'string') {
        throw new NoahAgentError('入力形式を確認してください。');
      }
      return await write(input as Record<string, unknown>, owner, reviewer);
    } catch (error) {
      return failure(error);
    }
  };
}
