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
import type { AkiraRules } from './noah-akira-config.ts';
import { AKIRA_LINE_KINDS, akiraMonth, type AkiraLineKind, type AkiraRealm } from './noah-akira.ts';
import {
  AKIRA_LIMITS, akiraLineView, akiraStatementView, createNoahAkiraStore, type AkiraStoreDependencies,
} from './noah-akira-store.ts';

export type AkiraFlags = { open: boolean; realm: AkiraRealm; merchant: string | null };

export type AkiraApiDependencies = Omit<AkiraStoreDependencies, 'realm'> & {
  authenticate: (request: Request) => Promise<string>;
  reviewers: string[];
  flags: AkiraFlags;
};

const HEADERS = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: HEADERS });
const NOT_FOUND = '見つかりません。';

function failure(error: unknown) {
  if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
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

export function createNoahAkiraApi(deps: AkiraApiDependencies) {
  const rules: AkiraRules = deps.rules;
  const store = createNoahAkiraStore({ ...deps, realm: deps.flags.realm });
  const enabled = () => deps.flags.open && !rules.invalid;
  const isOpen = async () => enabled() && (await store.ready());

  async function read(url: URL, owner: string | null, reviewer: boolean) {
    const query = url.searchParams;
    const operator = ['audit', 'ledger', 'statements'].some(key => query.has(key));
    if (operator) {
      if (!reviewer) return json({ error: NOT_FOUND }, 404);
      if (!(await store.ready())) return json({ open: false, ready: false });
      if (query.has('audit')) return json({ open: enabled(), realm: store.realm, audit: await store.audit() });
      if (query.has('ledger')) return json(await store.listMoves(query.get('ledger') ?? '', cursor(query.get('after'))));
      const month = akiraMonth(query.get('statements'));
      const result = await store.listStatements({ month, after: cursor(query.get('after')) });
      return json({ month, statements: result.items.map(row => ({ ...akiraStatementView(row), ownerId: row.owner_id })), next: result.next });
    }
    const open = await isOpen();
    if (!owner) return json({ open, signedIn: false });
    if (!open && !reviewer) return json({ open: false });
    if (!open && !(await store.ready())) return json({ open: false });
    if (query.has('statement')) {
      const found = await store.userStatement(owner, recordId(query.get('statement')));
      return found ? json(found) : json({ error: NOT_FOUND }, 404);
    }
    if (query.has('sales')) return json(await store.sales(owner, akiraMonth(query.get('sales'))));
    return json({
      open, realm: store.realm, merchant: deps.flags.merchant, reviewerPreview: !open,
      limits: { capDefaultMinor: rules.capDefaultMinor, capMaxMinor: rules.capMaxMinor, thresholdMinor: rules.thresholdMinor },
      ...(await store.userView(owner)),
    });
  }

  function lineInput(input: Record<string, unknown>) {
    exactly(input, ['ownerId', 'kind', 'amount', 'reference', 'label', 'month'], ['creatorOwnerId', 'agentRef', 'titleTradeId', 'detail', 'instant']);
    if (typeof input.kind !== 'string' || !AKIRA_LINE_KINDS.includes(input.kind as AkiraLineKind)) {
      throw new NoahAgentError('行の種類を確かめてください。');
    }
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
      return json({ open: true, realm: store.realm, ...(await store.userView(owner)) });
    }
    if (!reviewer) return json({ error: NOT_FOUND }, 404);
    switch (action) {
      case 'line.add': {
        const result = await store.addLine(lineInput(input));
        if (!result.ok) return json({ ok: false, reason: result.reason }, 409);
        return json({
          ok: true, duplicate: result.duplicate, line: akiraLineView(result.line, 'operator'),
          statement: result.statement ? akiraStatementView(result.statement) : null,
        });
      }
      case 'close':
        exactly(input, ['month']);
        return json(await store.closeMonth(akiraMonth(input.month), { actor: owner }));
      case 'collect': {
        exactly(input, ['statement', 'rail'], ['outcome']);
        if (input.rail !== 'akira_test') throw new NoahAgentError('この集金の道は、まだ使えません。', 409);
        const outcome = input.outcome ?? 'succeeded';
        if (outcome !== 'succeeded' && outcome !== 'failed' && outcome !== 'canceled') throw new NoahAgentError('結果を確かめてください。');
        const statementId = recordId(input.statement);
        const statement = await store.statementById(statementId);
        if (!statement) return json({ error: NOT_FOUND }, 404);
        if (statement.collect_minor === 0) {
          const paid = await store.payByBalance(statementId);
          return json({ statement: paid.statement ? akiraStatementView(paid.statement) : null, collection: null });
        }
        const result = await store.simulateCollection(statementId, { outcome });
        return json({
          statement: result.statement ? akiraStatementView(result.statement) : null,
          collection: result.collection ? { id: result.collection.id, state: result.collection.state, amountMinor: result.collection.amount_minor, feeMinor: result.collection.fee_minor } : null,
        });
      }
      case 'statement.void': {
        exactly(input, ['statement', 'reason']);
        if (typeof input.reason !== 'string' || !input.reason.trim()) throw new NoahAgentError('理由を書いてください。');
        const result = await store.voidStatement(recordId(input.statement), { reason: input.reason, actor: owner });
        return json({ statement: result.statement ? akiraStatementView(result.statement) : null });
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
