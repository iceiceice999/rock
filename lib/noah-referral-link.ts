/**
 * 紹介リンク（作業票 402。設計: docs/noah/agent-card-and-referral-20261225.md の 7 章）。
 * - リンクで運ぶのは、紹介の番号だけ。お礼の条件・量・台帳（lib/noah-referral.ts）は、ここでは変えない。
 * - 番号と人を結ぶのは、来た本人が「登録する」を押した時だけ。ここは結ばない。
 * - 投稿したか・いいねしたかを、数えない・調べない・条件にしない。
 * - 数える表に、人の ID・IP・端末の印を入れない。1 人 1 回にする指紋は、番号と並べて書かない。
 * 開いているのは NOAH_REFERRAL_LINK=on で、紹介（NOAH_REFERRAL）も開いている時だけ（lib/noah-referral-server.ts）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import { isLikelyBot, noahLinkStatsDay } from './noah-link-page.ts';
import { withinMinuteLimit } from './noah-link-page-stats.ts';
import type { NoahLinkUse } from './noah-link-use.ts';
import { readNoahReferralCode } from './noah-referral.ts';

/** 数字は候補。変えるのは本人。 */
export const NOAH_REFERRAL_LINK_TERMS = Object.freeze({ cookieDays: 30, opensPerMinute: 600, version: '2026-12-25' });
/** 公式アカウントの投稿の印。お礼は出ない。番号は 10 字なので、重ならない。 */
export const NOAH_REFERRAL_OFFICIAL = 'x';
const COOKIE = 'noah_ref', DAY = 86_400_000;
type Database = Pick<D1Database, 'prepare' | 'batch'>;
export type NoahReferralLinkKind = 'opened' | 'connected' | 'used';
export type NoahReferralLinkCounts = Record<'today' | 'week' | 'month', Record<NoahReferralLinkKind, number>>;
export type NoahReferralLinkView = { consented: boolean; stopped: boolean; counts: NoahReferralLinkCounts; /** 登録の箱に出す番号。出さない時は null。 */ pending: string | null };

/** 値が 1 つで、番号の形の時だけ返す。 */
export const readNoahReferralParam = (value: unknown) => typeof value === 'string' ? readNoahReferralCode(value) : null;

// ---- 出してよい Agent（設計 7.7）----
/** 人が足す、出さない Agent の ID。 */
export const NOAH_REFERRAL_LINK_DENY: readonly string[] = [];
const DENY_JA = /投資|金融|証券|保険|ローン|借入|暗号資産|仮想通貨|健康|医療|診断|薬|サプリ|ダイエット|賭け|ギャンブル|カジノ|出会い|婚活|アダルト|酒|たばこ|武器|選挙|政治/u;
const DENY_EN = /\b(?:invest(?:ing|ment|ments|or|ors)?|trading|stocks?|securities|insurance|loans?|lending|crypto\w*|bitcoin|health\w*|medical|medicines?|drugs?|pharma\w*|supplements?|diet\w*|weight loss|gambl\w*|casinos?|betting|dating|adult|alcohol|tobacco|vap(?:e|ing)|weapons?|elections?|politic\w*)\b/iu;
export function noahReferralLinkAllowed(agent: { id: string; topic: string; name: string; summary: string; summaryJa?: string | null }, deny = NOAH_REFERRAL_LINK_DENY) {
  const text = [agent.name, agent.summary, agent.summaryJa ?? ''].join('\n').normalize('NFKC');
  return agent.topic !== 'money' && !deny.includes(agent.id) && !DENY_JA.test(text) && !DENY_EN.test(text);
}

// ---- Cookie（サーバーの応答だけで付ける。画面のスクリプトからは読めない）----
/** EU の 27 か国・アイスランド・リヒテンシュタイン・ノルウェー・英国・スイスでは付けない（同意の決まりを専門家に確かめるまで）。 */
const NO_COOKIE = new Set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH'.split(' '));
export const noahReferralCookieAllowed = (country: string | null | undefined) => !country || !NO_COOKIE.has(country.toUpperCase());
const country = (request: Request) => request.headers.get('cf-ipcountry') ?? (request as Request & { cf?: { country?: string } }).cf?.country ?? null;
const attributes = 'Path=/; HttpOnly; Secure; SameSite=Lax';
export const noahReferralCookie = (code: string, now: number) =>
  `${COOKIE}=${code}.${noahLinkStatsDay(now).replaceAll('-', '')}; Max-Age=${NOAH_REFERRAL_LINK_TERMS.cookieDays * 86_400}; ${attributes}`;
export const NOAH_REFERRAL_COOKIE_CLEAR = `${COOKIE}=; Max-Age=0; ${attributes}`;
/** 形が違う・30 日を過ぎた・先の日付の物は、無い物として扱う。day は着いた日（YYYY-MM-DD）。 */
export function readNoahReferralCookie(header: string | null, now: number): { code: string; day: string } | null {
  const raw = (header ?? '').split(';').map(part => part.trim()).find(part => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? '';
  const [, value, y, m, d] = /^(x|[0-9A-Z]{10})\.(\d{4})(\d{2})(\d{2})$/u.exec(raw) ?? [];
  if (!value || (value !== NOAH_REFERRAL_OFFICIAL && readNoahReferralCode(value) !== value)) return null;
  const day = `${y}-${m}-${d}`, age = (Date.parse(noahLinkStatsDay(now)) - Date.parse(day)) / DAY;
  return age >= 0 && age <= NOAH_REFERRAL_LINK_TERMS.cookieDays ? { code: value, day } : null;
}

// ---- 保存 ----
export function createNoahReferralLink(db: Database, clock: () => number = Date.now) {
  const q = (sql: string, ...bind: (string | number | null)[]) => db.prepare(sql).bind(...bind);
  const holderOf = async (code: string) => (await q('SELECT owner_id AS owner FROM noah_referral_codes WHERE code=?', code).first<{ owner: string }>())?.owner ?? null;
  const stopped = async (code: string) => (await q('SELECT 1 AS yes FROM noah_referral_code_stops WHERE code=?', code).first()) !== null;
  const add = (code: string, agentId: string, kind: NoahReferralLinkKind, guard = '', ...bind: string[]) =>
    q(`INSERT INTO noah_referral_link_stats(code,day,agent_id,kind,count) SELECT ?,?,?,?,1 WHERE 1=1 ${guard}
      ON CONFLICT(code,day,agent_id,kind) DO UPDATE SET count=count+1`, code, noahLinkStatsDay(clock()), agentId, kind, ...bind);

  async function counts(code: string | null): Promise<NoahReferralLinkCounts> {
    const now = clock(), day = (back: number) => noahLinkStatsDay(now - back * DAY), empty = () => ({ opened: 0, connected: 0, used: 0 });
    const out: NoahReferralLinkCounts = { today: empty(), week: empty(), month: empty() };
    if (!code) return out;
    const rows = (await q('SELECT day,kind,SUM(count) AS n FROM noah_referral_link_stats WHERE code=? AND day>=? GROUP BY day,kind', code, day(29)).all<{ day: string; kind: NoahReferralLinkKind; n: number }>()).results;
    for (const row of rows) {
      out.month[row.kind] += row.n;
      if (row.day >= day(6)) out.week[row.kind] += row.n;
      if (row.day === day(0)) out.today[row.kind] += row.n;
    }
    return out;
  }

  /** 登録の箱に出す番号。紹介の記録がまだ無く、最初の仕事を終える前で、自分の番号ではない時だけ。 */
  async function pending(owner: string, code: string | null) {
    if (!code || code === NOAH_REFERRAL_OFFICIAL) return null;
    const [holder, off, row] = await Promise.all([holderOf(code), stopped(code), q(`SELECT EXISTS(SELECT 1 FROM noah_referral_links WHERE referred_id=?1) AS linked,
      EXISTS(SELECT 1 FROM noah_asks WHERE owner_id=?1 AND state='succeeded') AS worked`, owner).first<{ linked: number; worked: number }>()]);
    return holder && holder !== owner && !off && row && !row.linked && !row.worked ? code : null;
  }

  return {
    stopped,
    async consent(owner: string) {
      await q(`INSERT INTO noah_referral_link_consents(owner_id,version,agreed_at) VALUES(?,?,?)
        ON CONFLICT(owner_id) DO UPDATE SET version=excluded.version,agreed_at=excluded.agreed_at`, owner, NOAH_REFERRAL_LINK_TERMS.version, clock()).run();
    },
    async view(owner: string, code: string | null, request: Request): Promise<NoahReferralLinkView> {
      // Cookie を付けない国の人は、開いた住所の番号を画面が送る。
      const arrived = readNoahReferralCookie(request.headers.get('cookie'), clock())?.code ?? readNoahReferralParam(new URL(request.url).searchParams.get('r'));
      const [agreed, off, sums, waiting] = await Promise.all([
        q('SELECT version FROM noah_referral_link_consents WHERE owner_id=?', owner).first<{ version: string }>(),
        code ? stopped(code) : false, counts(code), pending(owner, arrived)]);
      return { consented: agreed?.version === NOAH_REFERRAL_LINK_TERMS.version, stopped: off, counts: sums, pending: waiting };
    },
    /** 運営が番号を止める・戻す。知らない番号は 404。 */
    async setStopped(value: unknown, stop: boolean) {
      const code = readNoahReferralCode(value);
      if (!code || !(await holderOf(code))) throw new NoahAgentError('紹介の番号が見つかりません。', 404);
      await (stop ? q('INSERT INTO noah_referral_code_stops(code,stopped_at) VALUES(?,?) ON CONFLICT DO NOTHING', code, clock())
        : q('DELETE FROM noah_referral_code_stops WHERE code=?', code)).run();
      return { code, stopped: await stopped(code) };
    },
    /** 着いた時。cookie は、応答に付ける値（付けない時は null）。shown は、「紹介リンクです」の 1 行を出すか。 */
    async arrive(request: Request, input: { agentId: string; code: string; viewer: string | null }) {
      const now = clock(), none = { shown: false, cookie: null };
      if (isLikelyBot(request.headers.get('user-agent'))) return none;
      const official = input.code === NOAH_REFERRAL_OFFICIAL, held = readNoahReferralCookie(request.headers.get('cookie'), now);
      if (!official) {
        const [holder, off] = await Promise.all([holderOf(input.code), stopped(input.code)]);
        if (!holder || off) return none;
        // 番号の持ち主が自分で開いた分は、数えない・覚えない。
        if (holder === input.viewer) return { shown: true, cookie: null };
      } else if (held && held.code !== NOAH_REFERRAL_OFFICIAL) return none;
      const allowed = noahReferralCookieAllowed(country(request)), again = held?.code === input.code && held.day === noahLinkStatsDay(now);
      if (!again && await withinMinuteLimit(db, `referral:${input.code}`, 'noah-referral:open', NOAH_REFERRAL_LINK_TERMS.opensPerMinute, now)) await add(input.code, input.agentId, 'opened').run();
      return { shown: !official, cookie: allowed ? noahReferralCookie(input.code, now) : null };
    },
    /**
     * つないだ・使われた。番号は Cookie から読む。1 人・1 つの Agent・1 種類につき 1 回。
     * 1 回にする指紋は、番号を入れずに noah_link_page_uses に書く（番号と人を結び付ける行を残さない）。
     */
    async count(request: Request, input: { owner: string; agentId: string; kind: 'connected' | 'used' }) {
      const code = readNoahReferralCookie(request.headers.get('cookie'), clock())?.code;
      if (!code) return false;
      if (code !== NOAH_REFERRAL_OFFICIAL) {
        const [holder, off] = await Promise.all([holderOf(code), stopped(code)]);
        if (!holder || holder === input.owner || off) return false;
      }
      const hash = await sha256Hex(`noah-referral-link:${input.kind}:${input.owner}:${input.agentId}`);
      const [first] = await db.batch([
        add(code, input.agentId, input.kind, 'AND NOT EXISTS (SELECT 1 FROM noah_link_page_uses WHERE use_hash=?)', hash),
        q('INSERT OR IGNORE INTO noah_link_page_uses(use_hash,day) VALUES(?,?)', hash, noahLinkStatsDay(clock())),
      ]);
      return first.meta.changes === 1;
    },
    /** 一覧の Agent（/api/noah/connect と /api/noah/ask）。前にもつないだ・頼んだ事がある人は、初めてではないので数えない。 */
    async first(owner: string, kind: 'connected' | 'used', id: string) {
      const row = await (kind === 'connected'
        ? q(`SELECT c.agent_id AS agentId,NOT EXISTS(SELECT 1 FROM noah_connections o WHERE o.owner_id=c.owner_id AND o.family_key=c.family_key AND o.id<>c.id) AS fresh
            FROM noah_connections c WHERE c.id=? AND c.owner_id=? AND c.state='connected'`, id, owner)
        : q(`SELECT c.agent_id AS agentId,NOT EXISTS(SELECT 1 FROM noah_asks o JOIN noah_connections d ON d.id=o.connection_id WHERE o.owner_id=a.owner_id AND d.family_key=c.family_key AND o.id<>a.id) AS fresh
            FROM noah_asks a JOIN noah_connections c ON c.id=a.connection_id WHERE a.id=? AND a.owner_id=?`, id, owner)).first<{ agentId: string; fresh: number }>();
      return row?.fresh ? row.agentId : null;
    },
    /** 公開した版への依頼（lib/noah-link-use.ts と同じ所から渡される）。 */
    async released(use: NoahLinkUse) {
      return (await q('SELECT tool_id AS agentId FROM sky_tool_packages WHERE manifest_sha256=? LIMIT 1', use.manifestSha256).first<{ agentId: string }>())?.agentId ?? null;
    },
  };
}
export type NoahReferralLink = ReturnType<typeof createNoahReferralLink>;

// ---- 入口 ----
const json = (value: unknown, status = 200, cookie: string | null = null) => Response.json(value, { status, headers: {
  'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff', ...(cookie ? { 'Set-Cookie': cookie } : {}) } });
async function body(request: Request, limit: number) {
  if (request.headers.get('origin') !== new URL(request.url).origin) throw new NoahAgentError('同じNoahから操作してください。', 403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new NoahAgentError('JSONで操作してください。', 415);
  const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, limit))) as Record<string, unknown> | null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new NoahAgentError('操作を確かめてください。');
  return value;
}
function failure(error: unknown) {
  if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
  if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: '操作を確かめてください。' }, 400);
  if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインしてください。' }, 401);
  return json({ error: '紹介を確かめられません。もう一度お試しください。' }, 503);
}

/** POST /api/noah/referral/arrival。本文は { agentId, r } か { agentId, src: 'x' }。サインインは要らない。効かない印は、黙って捨てる。 */
export function createNoahReferralArrivalApi(deps: { link: NoahReferralLink | null; viewer: (request: Request) => Promise<string | null>; allowed: (agentId: string) => Promise<boolean> }) {
  return async (request: Request) => {
    if (!deps.link) return json({ error: '見つかりません。' }, 404);
    if (request.method !== 'POST') return json({ error: '操作を確かめてください。' }, 405);
    try {
      const input = await body(request, 1024), code = input.src === NOAH_REFERRAL_OFFICIAL && input.r === undefined ? NOAH_REFERRAL_OFFICIAL : readNoahReferralParam(input.r);
      if (typeof input.agentId !== 'string' || !input.agentId || input.agentId.length > 400 || !code || !(await deps.allowed(input.agentId))) return json({ shown: false });
      const { shown, cookie } = await deps.link.arrive(request, { agentId: input.agentId, code, viewer: await deps.viewer(request) });
      return json({ shown }, 200, cookie);
    } catch (error) { return failure(error); }
  };
}

/** POST /api/noah/referral/stop（運営だけ）。本文は { code, stop }。番号がだれの物かは返さない。 */
export function createNoahReferralStopApi(deps: { link: NoahReferralLink | null; operator: (request: Request) => Promise<boolean> }) {
  return async (request: Request) => {
    try {
      if (!deps.link || !(await deps.operator(request))) return json({ error: '見つかりません。' }, 404);
      if (request.method === 'GET') return json({ open: true });
      if (request.method !== 'POST') return json({ error: '操作を確かめてください。' }, 405);
      const input = await body(request, 1024);
      if (typeof input.stop !== 'boolean') throw new NoahAgentError('操作を確かめてください。');
      return json(await deps.link.setStopped(input.code, input.stop));
    } catch (error) { return failure(error); }
  };
}
