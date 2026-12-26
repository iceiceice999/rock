/**
 * 定期便の台帳の入口（task 124）。GET・POST /api/noah/teikibin。仕様: docs/noah/spec-124-teikibin-ledger.md の 8 章。
 *
 * - 利用者: 自分の定期便を読む（締めた月の実数だけ。R14）。申し込む（join）・有料を本人の分から払うかを選ぶ（plan。同意した値段と文面の版を送る）。
 *   台帳が開いていない間（切り替え NOAH_TEIKIBIN が true でない・鍵が無い・要る D1 の表が無い）は、額を返さず、申し込みも有料も受けない（R15）。
 *   審査者は閉でも使える。
 * - 運営（審査者だけ）: 入金と費用・寄与の記録、締めた月の訂正、受け取る人を確かめる・止める、月の締め、払い出しと定期便の記録。
 *   一覧（人ごとの結果・入金と費用・寄与）は、頁に分けて、続きの印（after）で最後まで取れる。
 * - 書き込みの検査は、ほかの Noah の入口と同じ（同じ Origin・本人の印・JSON・本文の大きさ。R16）。
 * - お金は送らない。振込は運営が台帳の外で行い、ここには結果だけを書く。振込の表（export）は、寄港日にだけ出す。
 * - 送る人の表（send）も、寄港日にだけ人の行を出す。「送った」の印（paid）と、戻ってきた振込（returned）は、済んだ事の記録なので、いつでも書ける。
 *   振込の番号は、URL にもログにも入れない（POST の本文だけ）。銀行や決済の会社へつなぐ口は、ここに無い。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import { createNoahPortDay } from './noah-port-day.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import {
  TEIKIBIN_CLAIMS_PER_RUN,
  TEIKIBIN_CONTRIBUTION_KINDS,
  TEIKIBIN_ENTRY_KINDS,
  TEIKIBIN_FORMS,
  TEIKIBIN_LIMITS,
  TEIKIBIN_METHODS,
  TEIKIBIN_ORIGINS,
  TEIKIBIN_SOURCES,
  teikibinAgreedPrice,
  teikibinAmount,
  teikibinBalanceRef,
  teikibinBps,
  teikibinCode,
  teikibinCursor,
  teikibinIdentityKey,
  teikibinMonth,
  teikibinNote,
  teikibinOneOf,
  teikibinPeopleNotice,
  teikibinPersonalJobIncome,
  teikibinPrice,
  teikibinRate,
  teikibinReason,
  teikibinReference,
  teikibinReturnRef,
  teikibinTermsVersion,
  teikibinTransferRef,
  teikibinUnits,
  type NoahTeikibinFlags,
  type TeikibinOrigin,
} from './noah-teikibin.ts';
import { createNoahTeikibinStore, type TeikibinCloseParams, type TeikibinDependencies } from './noah-teikibin-store.ts';

export type TeikibinApiDependencies = TeikibinDependencies & {
  authenticate: (request: Request) => Promise<string>;
  reviewers: string[];
  flags: NoahTeikibinFlags;
  /** 寄港日の種（NOAH_PORT_DAY_SEED）。無い・短い時は、振込の表を出さない。 */
  portDaySeed?: string | null;
};

const HEADERS = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: HEADERS });
const NOT_FOUND = '見つかりません。';

function failure(error: unknown) {
  if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
  if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
  if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインしてください。' }, 401);
  return json({ error: '定期便の台帳を確認できません。少し待ってから再試行してください。' }, 503);
}

/** 入金の元。入金には必ず 1 つ要る。入金でない記録には付けない（R-noah-distribution-04）。 */
function originOf(input: Record<string, unknown>): TeikibinOrigin | null {
  const { kind, origin: value } = input;
  if (kind === 'income') {
    if (teikibinPersonalJobIncome(String(input.source), String(input.reference))) {
      throw new NoahAgentError('本人の名義の仕事の入金は、定期便の元に入れません。売り場の仕事のお金は、その人の物です。', 409);
    }
    const origin = teikibinOneOf(value, TEIKIBIN_ORIGINS, '入金の元（製品の代金・eSIM の利用料・売り買いの手数料）を選んでください。');
    if (input.companyRevenue !== true) throw new NoahAgentError('会社の売上である事を確かめてください。本人の名義の仕事の入金・応援・寄付は入れません。');
    return origin;
  }
  if (value !== undefined && value !== null) throw new NoahAgentError('入金の元は、入金の記録にだけ付けられます。');
  if (input.companyRevenue !== undefined) throw new NoahAgentError('会社の売上の確かめは、入金の記録にだけ付けられます。');
  return null;
}

/** 決まった項目だけを受ける。required は必ず、optional は有っても無くてもよい。 */
function exactly(value: Record<string, unknown>, required: string[], optional: string[] = []) {
  const keys = Object.keys(value);
  if (!required.every((key) => keys.includes(key)) || !keys.every((key) => key === 'action' || required.includes(key) || optional.includes(key))) {
    throw new NoahAgentError('操作の項目を確認してください。');
  }
}

const id = (value: unknown) => {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(value)) {
    throw new NoahAgentError('記録の ID を確認してください。');
  }
  return value;
};

const closeParams = (value: { form: unknown; reserve: unknown; dividend: unknown; price: unknown }): TeikibinCloseParams => ({
  form: teikibinOneOf(value.form, TEIKIBIN_FORMS, '渡し方は cash か goods です。'),
  reserveBps: teikibinBps(value.reserve, '予備の率'),
  dividendBps: teikibinBps(value.dividend, '本人の分の率'),
  planPriceMinor: teikibinPrice(value.price),
});

/** 検索の文字（?reserve=500 など）を数にする。空は null。 */
const numberParam = (raw: string | null): number | null => {
  if (raw === null || raw === '') return null;
  if (!/^\d{1,10}$/u.test(raw)) throw new NoahAgentError('数を確認してください。');
  return Number(raw);
};

export function createNoahTeikibinApi(deps: TeikibinApiDependencies) {
  const store = createNoahTeikibinStore(deps);
  const now = () => deps.now();
  const portDay = createNoahPortDay({ seed: deps.portDaySeed, db: deps.db });
  /** 台帳が開いているか: 切り替えが true で鍵が有効（deps.flags.open）、かつ要る D1 の表がある。切り替えが閉なら、表は読まない。 */
  const ledgerOpen = async () => deps.flags.open && (await store.tablesReady());

  async function read(url: URL, owner: string | null, reviewer: boolean, ownerScope: string | null) {
    const query = url.searchParams;
    const operator = ['state', 'month', 'preview', 'people', 'payouts', 'export', 'entries', 'contributions', 'send'].some((key) => query.has(key));
    if (operator) {
      if (!reviewer) return json({ error: NOT_FOUND }, 404);
      if (query.has('export')) {
        const month = teikibinMonth(query.get('export'), now());
        // 会社から外へ出るお金は、寄港日にだけ出す（R-noah-port-day-03）。済んだ振込の記録（paid）は、いつでも書ける。
        // 設定（NOAH_TEIKIBIN）が閉じていて、種か表がまだ無い環境では、今までどおり出す。
        const gated = deps.flags.open || (await portDay.state()) === 'ready';
        const closed = gated ? await portDay.closedReason(now(), '振込の表は、寄港日に出します。') : null;
        if (closed) throw new NoahAgentError(closed.message, closed.status);
        return new Response(await store.exportCsv(month, { owner: owner as string, open: deps.flags.open }), {
          status: 200,
          headers: { ...HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="noah-teikibin-${month}.csv"` },
        });
      }
      if (query.has('send')) {
        // 送る人の表（?send=YYYY-MM&after=受け取り番号）。人の行（だれにいくら）は、寄港日の中だけ（R-noah-port-day-03）。
        // 寄港日の外・種が無い・寄港日の表がまだ無い時は、人の行を出さずに、「寄港日に出す」の文を返す。知らせる前は、文にも日を入れない。
        const month = teikibinMonth(query.get('send'), now());
        const after = query.get('after') ?? '';
        const closed = await portDay.closedReason(now(), '送る人の表は、寄港日に出します。');
        return json({
          ...(await store.sendTable(month, after === '' ? '' : teikibinCode(after), closed === null, { owner: owner as string, open: deps.flags.open })),
          portDay: closed ? { open: false, message: closed.message } : { open: true, message: '' },
          ownerScope,
        });
      }
      if (query.has('preview')) {
        const month = teikibinMonth(query.get('preview'), now());
        const params = closeParams({
          form: query.get('form') ?? 'cash',
          reserve: numberParam(query.get('reserve')) ?? 0,
          dividend: numberParam(query.get('dividend')) ?? 0,
          price: numberParam(query.get('price')),
        });
        return json({ ...(await store.preview(month, params)), ownerScope });
      }
      // 頁の続き: ?entries=YYYY-MM&after=… ・ ?contributions=YYYY-MM&after=…（after は前の頁の next）。
      if (query.has('entries')) {
        const month = teikibinMonth(query.get('entries'), now());
        return json({ month, ...(await store.entriesPage(month, teikibinCursor(query.get('after')))), ownerScope });
      }
      if (query.has('contributions')) {
        const month = teikibinMonth(query.get('contributions'), now());
        return json({ month, ...(await store.contributionsPage(month, teikibinCursor(query.get('after')))), ownerScope });
      }
      if (query.has('month')) return json({ ...(await store.monthDetail(teikibinMonth(query.get('month'), now()))), ownerScope });
      if (query.has('payouts')) {
        // ?payouts=YYYY-MM&after=受け取り番号（前の頁の next）。totals は、その月の全部の行の件数と総額。
        const month = teikibinMonth(query.get('payouts'), now());
        const after = query.get('after') ?? '';
        return json({ month, ...(await store.payouts(month, after === '' ? '' : teikibinCode(after))), ownerScope });
      }
      if (query.has('people')) {
        const after = query.get('after') ?? '';
        return json({ ...(await store.people(after === '' ? '' : teikibinCode(after))), ownerScope });
      }
      const target = numberParam(query.get('target')) ?? 0;
      const missingTables = await store.missingTables();
      const overview = await store.overview(Math.min(target, 100_000_000));
      // 人数の上限に近づいた時だけ、知らせを 1 行足す（W-noah-distribution-4）。届いていない間は、返事は今までと同じ。
      const peopleNotice = teikibinPeopleNotice(overview.people.verified);
      return json({
        ...overview,
        open: await ledgerOpen(),
        keyReady: deps.flags.key !== null,
        missingTables,
        warnings: [
          ...deps.flags.warnings,
          // 入金の元の表（0102）だけが無い時は、利用者の頁は止まらない。運営の画面が、当てる事を 1 行で知らせる。
          ...(!(await store.tablesReady())
            ? [`要る D1 の表がありません（${missingTables.join('、')}）。migration を当てるまで、利用者には閉じたままにします。`]
            : []),
          ...(peopleNotice ? [peopleNotice] : []),
        ],
        ownerScope,
      });
    }
    const open = await ledgerOpen();
    if (!owner) return json({ open, signedIn: false });
    if (!open && !reviewer) return json({ open: false, signedIn: true, ownerScope });
    return json({ open: true, reviewerPreview: !open, signedIn: true, ...(await store.userView(owner)), ownerScope });
  }

  async function write(input: Record<string, unknown>, owner: string, reviewer: boolean) {
    const action = input.action;
    if (action === 'join' || action === 'plan') {
      const open = await ledgerOpen();
      if (!open && !reviewer) return json({ error: NOT_FOUND }, 404);
      if (action === 'join') {
        exactly(input, []);
        await store.join(owner);
      } else {
        // 画面は、同意の時に見せた値段（priceMinor）と文面の版（termsVersion）を送る。どちらも、今の物と違えば断る。
        exactly(input, ['optIn'], ['priceMinor', 'termsVersion']);
        if (typeof input.optIn !== 'boolean') throw new NoahAgentError('有料を選ぶかどうかを確認してください。');
        await store.setPlan(owner, input.optIn, {
          ...(input.priceMinor === undefined ? {} : { priceMinor: teikibinAgreedPrice(input.priceMinor) }),
          ...(input.termsVersion === undefined ? {} : { termsVersion: teikibinTermsVersion(input.termsVersion) }),
        });
      }
      return json({ open: true, reviewerPreview: !open, signedIn: true, ...(await store.userView(owner)) });
    }
    if (!reviewer) return json({ error: NOT_FOUND }, 404);
    switch (action) {
      case 'entry': {
        exactly(input, ['month', 'kind', 'amount', 'source', 'reference'], ['note', 'origin', 'companyRevenue']);
        return json({
          entry: await store.addEntry(owner, {
            month: teikibinMonth(input.month, now()),
            kind: teikibinOneOf(input.kind, TEIKIBIN_ENTRY_KINDS, '記録の種類を確認してください。'),
            amount: teikibinAmount(input.amount),
            source: teikibinOneOf(input.source, TEIKIBIN_SOURCES, '出どころを確認してください。'),
            origin: originOf(input),
            reference: teikibinReference(input.reference),
            note: teikibinNote(input.note),
          }),
        });
      }
      case 'void-entry':
        exactly(input, ['id', 'reason']);
        return json({ entry: await store.voidEntry(owner, id(input.id), teikibinReason(input.reason)) });
      case 'correction': {
        // 締めた月の記録の訂正（R19）。month は反映する月。承認した人は、この操作をした審査者。
        exactly(input, ['originalId', 'month', 'kind', 'amount', 'source', 'reference', 'reason'], ['note', 'origin', 'companyRevenue']);
        return json({
          entry: await store.addCorrection(owner, {
            originalId: id(input.originalId),
            month: teikibinMonth(input.month, now()),
            kind: teikibinOneOf(input.kind, TEIKIBIN_ENTRY_KINDS, '記録の種類を確認してください。'),
            amount: teikibinAmount(input.amount),
            source: teikibinOneOf(input.source, TEIKIBIN_SOURCES, '出どころを確認してください。'),
            origin: originOf(input),
            reference: teikibinReference(input.reference),
            note: teikibinNote(input.note),
            reason: teikibinReason(input.reason),
          }),
        });
      }
      case 'contribution':
        exactly(input, ['month', 'code', 'kind', 'units', 'rate', 'reference']);
        return json({
          contribution: await store.addContribution(owner, {
            month: teikibinMonth(input.month, now()),
            code: teikibinCode(input.code),
            kind: teikibinOneOf(input.kind, TEIKIBIN_CONTRIBUTION_KINDS, '寄与の種類を確認してください。'),
            units: teikibinUnits(input.units),
            rate: teikibinRate(input.rate),
            reference: teikibinReference(input.reference),
          }),
        });
      case 'void-contribution':
        exactly(input, ['id', 'reason']);
        return json({ contribution: await store.voidContribution(owner, id(input.id), teikibinReason(input.reason)) });
      case 'verify': {
        exactly(input, ['code', 'method', 'identity']);
        if (!deps.flags.key) throw new NoahAgentError('受け取る人を確かめる鍵（NOAH_TEIKIBIN_KEY）が設定されていません。', 503);
        const method = teikibinOneOf(input.method, TEIKIBIN_METHODS, '確かめ方を確認してください。');
        // 生の値は、ここで HMAC にして捨てる。台帳にも応答にも残さない。
        const key = await teikibinIdentityKey(deps.flags.key, method, input.identity);
        return json({ person: await store.verify(owner, teikibinCode(input.code), method, key) });
      }
      case 'revoke':
        exactly(input, ['code', 'reason']);
        return json({ person: await store.revoke(owner, teikibinCode(input.code), teikibinReason(input.reason)) });
      case 'close': {
        exactly(input, ['month', 'form', 'reserveBps', 'dividendBps', 'planPrice', 'digest']);
        if (typeof input.digest !== 'string' || !/^[0-9a-f]{64}$/u.test(input.digest)) throw new NoahAgentError('下書きをもう一度見てください。');
        const params = closeParams({ form: input.form, reserve: input.reserveBps, dividend: input.dividendBps, price: input.planPrice });
        return json({ month: await store.close(owner, teikibinMonth(input.month, now()), params, input.digest) });
      }
      case 'paid': {
        // 「送った」の印。済んだ振込の記録なので、寄港日の外でも書ける（お金は、もう出ている）。
        exactly(input, ['month', 'code', 'payoutRef']);
        // 受け取り残高の番号は、下の 3 つの道（印の表が無い時・新しい決まり・前の決まりの送り直し）のどれでも使えない。
        if (teikibinBalanceRef(input.payoutRef)) throw new NoahAgentError('この番号は使えません。', 400);
        const month = teikibinMonth(input.month, now()), code = teikibinCode(input.code);
        // 印の表（0144）が無い間は、番号の検査も今までどおり（今ある口の返事を変えない）。
        if (!(await store.sentReady())) return json({ line: await store.markPaid(owner, month, code, teikibinReference(input.payoutRef)) });
        let payoutRef: string;
        try {
          payoutRef = teikibinTransferRef(input.payoutRef);
        } catch (error) {
          // 印の表が入る前に、前の決まりの番号で振込済みにした行を、同じ番号でもう一度送られた時は、今の行をそのまま返す（新しく書く物は無い）。
          const same = typeof input.payoutRef === 'string' ? await store.paidAs(month, code, input.payoutRef.normalize('NFKC').trim()) : null;
          if (same) return json({ line: same });
          throw error;
        }
        return json({ line: await store.markPaid(owner, month, code, payoutRef, deps.flags.open) });
      }
      case 'claim': {
        // 銀行で送る前に置く「送る予定」。お金を送る前の段なので、送る人の表と同じく、寄港日の中だけ（R-noah-port-day-03）。
        exactly(input, ['month'], ['codes']);
        const month = teikibinMonth(input.month, now());
        let codes: string[] | null = null;
        if (input.codes !== undefined) {
          if (!Array.isArray(input.codes) || !input.codes.length || input.codes.length > TEIKIBIN_CLAIMS_PER_RUN) {
            throw new NoahAgentError(`受け取り番号は、1 回に 1〜${TEIKIBIN_CLAIMS_PER_RUN} 人までです。`);
          }
          codes = [...new Set(input.codes.map((code) => teikibinCode(code)))];
        }
        const closed = await portDay.closedReason(now(), '送る予定は、寄港日に置きます。');
        if (closed) throw new NoahAgentError(closed.message, closed.status);
        const result = await store.claim(owner, month, codes);
        const said = result.claimed.length ? `${result.claimed.length} 人を、あなたの送る予定にしました。` : '新しく送る予定にした人は、いません。';
        return json({ ...result, message: [said, ...result.refused.map((row) => `${row.code}: ${row.reason}`)].join(' ') });
      }
      case 'unclaim': {
        // 送らなかった人の予定を終わらせる。お金は動かないので、寄港日の外でも書ける。
        exactly(input, ['month', 'code']);
        const result = await store.unclaim(owner, teikibinMonth(input.month, now()), teikibinCode(input.code));
        return json({ ...result, message: result.ended ? '送る予定を終わらせました。' : result.line.payoutState === 'paid' ? 'この人は、もう振込済みです。予定は変えていません。' : 'この人に、あなたの送る予定は、もうありません。' });
      }
      case 'returned':
        // 戻ってきた振込を「送れていない」に戻す。payoutRef は、送った時の振込の番号（今の印の番号と同じ時だけ戻す）。
        // returnRef は、戻ってきた入金の番号（銀行の明細の番号）。銀行の戻りを見てから戻すための証拠なので、無ければ断る。
        exactly(input, ['month', 'code', 'payoutRef', 'returnRef']);
        return json(
          await store.markReturned(owner, teikibinMonth(input.month, now()), teikibinCode(input.code), teikibinReference(input.payoutRef), teikibinReturnRef(input.returnRef)),
        );
      case 'hold':
      case 'release':
        exactly(input, ['month', 'code']);
        return json({ line: await store.setHold(teikibinMonth(input.month, now()), teikibinCode(input.code), action === 'hold') });
      case 'goods':
        exactly(input, ['month', 'code', 'assignmentRef']);
        return json({
          line: await store.assignGoods(owner, teikibinMonth(input.month, now()), teikibinCode(input.code), teikibinReference(input.assignmentRef)),
        });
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
      const ownerScope = owner ? await ownerScopeFor(owner) : null;
      if (request.method === 'GET') return await read(url, owner, reviewer, ownerScope);
      if (!owner) return json({ error: 'サインインしてください。' }, 401);
      if (request.headers.get('origin') !== url.origin) return json({ error: '同じNoahから操作してください。' }, 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) return json({ error: 'アカウントが変わりました。再読込してください。' }, 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで操作してください。' }, 415);
      let bytes: Uint8Array;
      try {
        bytes = await boundedNoahBody(request, TEIKIBIN_LIMITS.body);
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
