/**
 * 期間を決めて Agent を貸す（作業票 417 の E5。3.11）。設計の下書き: docs/noah/drafts/agent-market-main-and-support-flow-20261211.md の 8 章・9.4・10 章の問 4。
 *
 * 決まり（問 4 の仮の案。本人の答えで変える）:
 * - 貸すのは、使う権利だけ。直すのは持ち主。名義・公開した包み・入金の先は、動かさない。
 * - 払い方は、月額か、借りた人の入金の割合。ここは条件の控えだけで、お金は動かさない（受け渡しは、まだ作っていない）。
 * - 途中でやめる時は、どちらからでも、30 日前に言う。
 * - また貸しは、できない（貸せるのは、包みの持ち主だけ）。同じ時に貸せるのは、1 人だけ。
 * - 期限が来たら、何もしなくても、使う権利が無くなる（使うたびに、期限を見る）。
 * 開くのは NOAH_AGENT_RENTAL=on の時だけ。既定は閉。閉じている時は D1 に触らない。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';

/** 数字は候補。変えるのは本人。 */
export const NOAH_RENTAL_TERMS = Object.freeze({ daysMin: 30, daysMax: 365, noticeDays: 30, codeDays: 7, monthlyMaxMinor: 10_000_000 });
const DAY = 86_400_000, ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', CODE = /^[0-9A-HJKMNP-TV-Z]{20}$/u;
export const noahRentalOpen = (value: unknown): boolean => value === 'on';

type Database = Pick<D1Database, 'prepare'>;
type Pay = 'monthly' | 'share';
type Row = { id: string; tool_id: string; borrower_id: string | null; pay: Pay; amount: number; days: number; code_until: number | null; started_at: number | null; ends_at: number | null; notice_at: number | null };
/** 条件。monthly の amount は円、share の amount は 1 万分率。 */
export type NoahRentalTerms = { pay: Pay; amount: number; days: number };
export type NoahRentalView = {
  agentRef: string; lender: boolean;
  /** 渡す前の貸し出し（持ち主だけに見せる）。 */
  offer: ({ id: string; codeUntil: number } & NoahRentalTerms) | null;
  /** 今の貸し出し（持ち主と、借りている人だけに見せる）。 */
  rental: ({ id: string; role: 'lender' | 'borrower'; startedAt: number; endsAt: number; notice: boolean } & NoahRentalTerms) | null;
};

const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), byte => ALPHABET[byte & 31]).join('');
/** 空白とハイフンを外し、見間違えやすい字を数字として読む。形が違えば null。 */
export function readNoahRentalCode(value: unknown) {
  if (typeof value !== 'string' || value.length > 60) return null;
  const code = value.toUpperCase().replace(/[\s-]/gu, '').replace(/[IL]/gu, '1').replace(/O/gu, '0');
  return CODE.test(code) ? code : null;
}
const digest = (code: string) => sha256Hex(`noah-rental:${code}`);

function toolRef(value: unknown) {
  if (typeof value !== 'string' || !/^[^\s]{1,280}$/u.test(value)) throw new NoahAgentError('Agent を確かめてください。');
  return value;
}
function readTerms(input: Record<string, unknown>): NoahRentalTerms {
  const { pay, amount, days } = input;
  if (pay !== 'monthly' && pay !== 'share') throw new NoahAgentError('払い方を選んでください。');
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 1 || amount > (pay === 'share' ? 10_000 : NOAH_RENTAL_TERMS.monthlyMaxMinor)) throw new NoahAgentError('額か割合を確かめてください。');
  if (typeof days !== 'number' || !Number.isSafeInteger(days) || days < NOAH_RENTAL_TERMS.daysMin || days > NOAH_RENTAL_TERMS.daysMax) throw new NoahAgentError(`期間は、${NOAH_RENTAL_TERMS.daysMin} 日から ${NOAH_RENTAL_TERMS.daysMax} 日までです。`);
  return { pay, amount, days };
}
const termsOf = (row: Row): NoahRentalTerms => ({ pay: row.pay, amount: row.amount, days: row.days });

/** 公開中の包みの、今の持ち主か。名義の売り買いで持ち主が替わったら、新しい持ち主が貸す側になる。 */
const OWNS = "EXISTS (SELECT 1 FROM sky_tool_packages p WHERE p.tool_id=%T AND p.user_id=%O)";
const owns = (tool: string, owner: string) => OWNS.replace('%T', tool).replace('%O', owner);
/** 有料で公開中か。無料の Agent は、だれでも使えるので、貸す物が無い。 */
const PUBLIC = (tool: string) => `EXISTS (SELECT 1 FROM sky_tool_packages p WHERE p.tool_id=${tool} AND p.status='verified' AND COALESCE(json_extract(p.manifest,'$.pricing.model'),'free')<>'free')`;
const LIVE = '(started_at IS NULL AND closed_at IS NULL AND code_until>?1) OR ends_at>?1';

export function createNoahRentalStore(db: Database, now: () => number = Date.now) {
  const q = (sql: string, ...args: (string | number | null)[]) => db.prepare(sql).bind(...args);
  const changed = async (statement: ReturnType<typeof q>) => ((await statement.run()).meta.changes ?? 0) === 1;

  async function view(viewer: string, agentRef: unknown): Promise<NoahRentalView> {
    const tool = toolRef(agentRef), at = now();
    const [mine, row] = await Promise.all([
      q('SELECT 1 AS yes FROM sky_tool_packages WHERE tool_id=? AND user_id=? LIMIT 1', tool, viewer).first(),
      q(`SELECT * FROM noah_agent_rentals WHERE tool_id=?2 AND (${LIVE}) ORDER BY created_at DESC LIMIT 1`, at, tool).first<Row>(),
    ]);
    const lender = mine !== null, borrower = row?.borrower_id === viewer;
    return {
      agentRef: tool, lender,
      offer: row && row.started_at === null && lender ? { id: row.id, codeUntil: Number(row.code_until), ...termsOf(row) } : null,
      rental: row && row.started_at !== null && row.ends_at !== null && (lender || borrower)
        ? { id: row.id, role: borrower ? 'borrower' : 'lender', startedAt: row.started_at, endsAt: row.ends_at, notice: row.notice_at !== null, ...termsOf(row) } : null,
    };
  }

  const byCode = async (code: string) => q(`SELECT * FROM noah_agent_rentals WHERE code_sha256=? AND code_until>? AND closed_at IS NULL AND ${PUBLIC('noah_agent_rentals.tool_id')}`, await digest(code), now()).first<Row>();
  function code(value: unknown) {
    const read = readNoahRentalCode(value);
    if (!read) throw new NoahAgentError('合言葉を確かめてください。');
    return read;
  }
  const gone = () => new NoahAgentError('この合言葉は使えません。期限が過ぎたか、取り下げられています。', 404);

  return {
    view,
    /** 貸し出しを作る。合言葉は、この答えで 1 回だけ返す。 */
    async offer(owner: string, input: Record<string, unknown>) {
      const tool = toolRef(input.agentRef), terms = readTerms(input), at = now(), secret = newCode();
      const made = await changed(q(`INSERT INTO noah_agent_rentals(id,tool_id,lender_id,pay,amount,days,code_sha256,code_until,created_at)
        SELECT ?2,?3,?4,?5,?6,?7,?8,?9,?1 WHERE ${owns('?3', '?4')} AND ${PUBLIC('?3')}
          AND NOT EXISTS (SELECT 1 FROM noah_agent_rentals WHERE tool_id=?3 AND (${LIVE}))`,
      at, crypto.randomUUID(), tool, owner, terms.pay, terms.amount, terms.days, await digest(secret), at + NOAH_RENTAL_TERMS.codeDays * DAY));
      if (made) return { code: secret, view: await view(owner, tool) };
      const current = await view(owner, tool);
      if (!current.lender) throw new NoahAgentError('貸せるのは、この Agent の持ち主だけです。', 403);
      if (current.offer || current.rental) throw new NoahAgentError('この Agent は、もう貸し出しの途中です。', 409);
      throw new NoahAgentError('有料で公開中の Agent だけを貸せます。無料の Agent は、だれでも使えます。', 409);
    },
    /** まだ渡していない貸し出しを、取り下げる。 */
    async withdraw(owner: string, id: unknown) {
      const row = typeof id === 'string' ? await q('SELECT tool_id FROM noah_agent_rentals WHERE id=?', id).first<{ tool_id: string }>() : null;
      if (!row || !(await changed(q(`UPDATE noah_agent_rentals SET closed_at=?1,code_sha256=NULL,code_until=NULL WHERE id=?2 AND started_at IS NULL AND closed_at IS NULL AND ${owns('noah_agent_rentals.tool_id', '?3')}`, now(), id as string, owner)))) throw new NoahAgentError('取り下げられる貸し出しがありません。', 409);
      return { view: await view(owner, row.tool_id) };
    },
    /** 合言葉を持つ人に、借りる前の条件を見せる。何も書かない。 */
    async look(viewer: string, input: Record<string, unknown>) {
      const row = await byCode(code(input.code));
      if (!row || row.tool_id !== toolRef(input.agentRef)) throw gone();
      if ((await view(viewer, row.tool_id)).lender) throw new NoahAgentError('自分の Agent は借りられません。', 409);
      return { terms: termsOf(row) };
    },
    /** 借りる。同じ合言葉で借りられるのは 1 人だけ。条件は、見た物と同じ時だけ通す。 */
    async accept(viewer: string, input: Record<string, unknown>) {
      const secret = code(input.code), tool = toolRef(input.agentRef), terms = readTerms(input), at = now();
      const taken = await changed(q(`UPDATE noah_agent_rentals SET borrower_id=?1,started_at=?2,ends_at=?2+days*${DAY},code_sha256=NULL,code_until=NULL
        WHERE code_sha256=?3 AND code_until>?2 AND closed_at IS NULL AND tool_id=?4 AND pay=?5 AND amount=?6 AND days=?7 AND lender_id<>?1 AND NOT ${owns('noah_agent_rentals.tool_id', '?1')} AND ${PUBLIC('noah_agent_rentals.tool_id')}`,
      viewer, at, await digest(secret), tool, terms.pay, terms.amount, terms.days));
      if (!taken) throw gone();
      return { view: await view(viewer, tool) };
    },
    /** 途中でやめる。言った日から 30 日後か、元の期限の、早い方で終わる。2 回言っても、早まらない・延びない。 */
    async end(viewer: string, id: unknown) {
      const at = now(), row = typeof id === 'string' ? await q('SELECT tool_id FROM noah_agent_rentals WHERE id=?', id).first<{ tool_id: string }>() : null;
      if (!row || !(await changed(q(`UPDATE noah_agent_rentals SET notice_at=?1,ends_at=MIN(ends_at,?1+${NOAH_RENTAL_TERMS.noticeDays * DAY})
        WHERE id=?2 AND ends_at>?1 AND notice_at IS NULL AND (borrower_id=?3 OR ${owns('noah_agent_rentals.tool_id', '?3')})`, at, id as string, viewer)))) throw new NoahAgentError('終わりにできる貸し出しがありません。', 409);
      return { view: await view(viewer, row.tool_id) };
    },
    /** 今、その人がその Agent を借りているか。使うたびに呼ぶ。 */
    async renting(viewer: string, tool: string) {
      return (await q('SELECT 1 AS yes FROM noah_agent_rentals WHERE borrower_id=? AND tool_id=? AND ends_at>? LIMIT 1', viewer, tool, now()).first()) !== null;
    },
  };
}
export type NoahRentalStore = ReturnType<typeof createNoahRentalStore>;

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' } });

/** /api/noah/rentals。GET ?agent=<Agent の番号>。POST { action: 'offer' | 'withdraw' | 'look' | 'accept' | 'end', … }。閉じている時は 404。 */
export function createNoahRentalApi(deps: { store: NoahRentalStore | null; authenticate: (request: Request) => Promise<string> }) {
  return async (request: Request) => {
    const { store } = deps;
    if (!store) return json({ error: '見つかりません。' }, 404);
    if (request.method !== 'GET' && request.method !== 'POST') return json({ error: '操作を確かめてください。' }, 405);
    try {
      const viewer = await deps.authenticate(request), ownerScope = await ownerScopeFor(viewer), url = new URL(request.url);
      if (request.method === 'GET') return json({ ownerScope, view: await store.view(viewer, url.searchParams.get('agent')) });
      if (request.headers.get('origin') !== url.origin) throw new NoahAgentError('同じNoahから操作してください。', 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) throw new NoahAgentError('アカウントが変わりました。再読込してください。', 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) throw new NoahAgentError('JSONで操作してください。', 415);
      const input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 2048))) as Record<string, unknown> | null;
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new NoahAgentError('操作を確かめてください。');
      switch (input.action) {
        case 'offer': return json({ ownerScope, ...await store.offer(viewer, input) }, 201);
        case 'withdraw': return json({ ownerScope, ...await store.withdraw(viewer, input.id) });
        case 'look': return json({ ownerScope, ...await store.look(viewer, input) });
        case 'accept': return json({ ownerScope, ...await store.accept(viewer, input) });
        case 'end': return json({ ownerScope, ...await store.end(viewer, input.id) });
        default: throw new NoahAgentError('操作を確かめてください。');
      }
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: '操作を確かめてください。' }, 400);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインしてください。' }, 401);
      return json({ error: '貸し出しを確かめられません。もう一度お試しください。' }, 503);
    }
  };
}
