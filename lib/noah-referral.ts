/**
 * 友だちの紹介と、お礼（W-noah-launch-6。R-noah-launch-04〜06）。設計: docs/services/noah-us-referral.md の 2 章と 4 章。
 * - お礼は計算枠（ニューロン）だけ。お金は動かない。
 * - 渡すのは、紹介された人が eSIM の月額を払い、紹介の後に最初の仕事を 1 つ終えた時だけ。
 * - 渡す相手は、紹介された人と、直接紹介した人の 2 人だけ。さらに前の人には渡さない。
 * - 1 回線で 1 人。同じ人・同じ回線のお礼は 1 回だけ（表の UNIQUE）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { NOAH_REFERRAL_COOKIE_CLEAR, type NoahReferralLink, type NoahReferralLinkView } from './noah-referral-link.ts';
import { jstMonthKey } from './noah-compute-pool-config.ts';
import type { PointsLedger } from './noah-compute-points.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';

/** 数字は候補。変えるのは本人。ここだけに置く。 */
export const NOAH_REFERRAL_TERMS = Object.freeze({
  /** 1 人へ渡すニューロン（候補）。 */
  points: 10_000,
  /** 紹介した 1 人が、1 か月（日本時間）に受け取れる人数（候補。設計書の 2 章）。 */
  monthlyPeople: 20,
  /** 渡したニューロンを使える日数（候補。はじめの計算枠と同じ）。 */
  validDays: 60,
});
/** 1 回の巡回で渡す人数。残りは次の回。 */
const PER_TICK = 20;
const DAY = 86_400_000;
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

type Database = Pick<D1Database, 'prepare' | 'batch'>;
type Bind = string | number | null;

export const newNoahReferralCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(10)), (byte) => ALPHABET[byte & 31]).join('');
/** 空白とハイフンを外し、見間違えやすい字（I・L・O）を数字として読む。形が違えば null。 */
export function readNoahReferralCode(value: unknown) {
  if (typeof value !== 'string' || value.length > 40) return null;
  const code = value.toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  return /^[0-9A-HJKMNP-TV-Z]{10}$/.test(code) ? code : null;
}

/** 紹介された人（l.referred_id）の回線の印。まだお礼に使っていなくて、紹介した人の回線ではない物の、一番古い 1 つ。 */
const LINE = `(SELECT e.profile_digest FROM esim_device_entitlements e WHERE e.owner_user_id=l.referred_id
  AND NOT EXISTS (SELECT 1 FROM noah_referral_rewards u WHERE u.line_digest=e.profile_digest)
  AND NOT EXISTS (SELECT 1 FROM esim_device_entitlements o WHERE o.owner_user_id=l.referrer_id AND o.profile_digest=e.profile_digest)
  ORDER BY e.activated_at,e.profile_digest LIMIT 1)`;
/** 条件: 本物のお金で eSIM の月額を払い（返金した物は数えない）、紹介の後に依頼が 1 つ成功し、回線の印がある。 */
const QUALIFIED = `NOT EXISTS (SELECT 1 FROM noah_referral_rewards w WHERE w.referred_id=l.referred_id)
  AND EXISTS (SELECT 1 FROM noah_akira_lines p JOIN noah_akira_statements s ON s.id=p.statement_id
    WHERE p.realm='live' AND s.realm='live' AND p.owner_id=l.referred_id AND p.kind='plan' AND p.amount_minor>0
      AND (p.reference LIKE 'plan:esim:%' OR p.reference LIKE 'plan:esim-%') AND p.state='paid' AND s.state='paid')
  AND EXISTS (SELECT 1 FROM noah_asks a WHERE a.owner_id=l.referred_id AND a.state='succeeded' AND a.finished_at>=l.linked_at)
  AND ${LINE} IS NOT NULL`;
const REWARD = 'EXISTS(SELECT 1 FROM noah_referral_rewards WHERE id=? AND points>0)';

export function createNoahReferralStore(db: Database, ledger: Pick<PointsLedger, 'awardStatements'>, terms = NOAH_REFERRAL_TERMS) {
  const q = (sql: string, ...bind: Bind[]) => db.prepare(sql).bind(...bind);
  const codeOf = async (owner: string) =>
    (await q('SELECT code FROM noah_referral_codes WHERE owner_id=?', owner).first<{ code: string }>())?.code ?? null;
  const linkOf = (owner: string) =>
    q('SELECT l.referrer_id AS referrer,c.code FROM noah_referral_links l JOIN noah_referral_codes c ON c.owner_id=l.referrer_id WHERE l.referred_id=?', owner)
      .first<{ referrer: string; code: string }>();

  async function view(owner: string) {
    const [code, link, counts] = await Promise.all([codeOf(owner), linkOf(owner),
      q(`SELECT (SELECT COUNT(*) FROM noah_referral_links WHERE referrer_id=?1) AS people,
        (SELECT COUNT(*) FROM noah_referral_rewards WHERE owner_id=?1 AND side='referrer') AS settled,
        (SELECT COUNT(*) FROM noah_referral_rewards WHERE owner_id=?1 AND side='referrer' AND points>0) AS rewarded`, owner)
        .first<{ people: number; settled: number; rewarded: number }>()]);
    return { code, linked: link !== null, waiting: (counts?.people ?? 0) - (counts?.settled ?? 0), rewarded: counts?.rewarded ?? 0 };
  }

  /** 1 人に 1 つの番号。もうあれば、同じ番号を返す。 */
  async function issue(owner: string, now: number) {
    for (let attempt = 0; attempt < 3; attempt++) {
      await q('INSERT INTO noah_referral_codes(owner_id,code,created_at) VALUES(?,?,?) ON CONFLICT DO NOTHING', owner, newNoahReferralCode(), now).run();
      const code = await codeOf(owner);
      if (code) return code;
    }
    throw new NoahAgentError('紹介の番号を出せません。もう一度お試しください。', 503);
  }

  /** 紹介された人と番号を結ぶ。1 人につき最初の 1 回だけ。もう仕事を終えた人と、自分が紹介した人の番号は結べない。 */
  async function claim(owner: string, value: unknown, now: number) {
    const code = readNoahReferralCode(value);
    if (!code) throw new NoahAgentError('紹介の番号を確かめてください。');
    await q(`INSERT INTO noah_referral_links(referred_id,referrer_id,linked_at)
      SELECT ?1,c.owner_id,?2 FROM noah_referral_codes c WHERE c.code=?3 AND c.owner_id<>?1
        AND NOT EXISTS (SELECT 1 FROM noah_referral_links b WHERE b.referred_id=c.owner_id AND b.referrer_id=?1)
        AND NOT EXISTS (SELECT 1 FROM noah_asks a WHERE a.owner_id=?1 AND a.state='succeeded')
      ON CONFLICT DO NOTHING`, owner, now, code).run();
    const link = await linkOf(owner);
    if (link?.code === code) return;
    if (link) throw new NoahAgentError('紹介の番号は、もう登録してあります。後から変えられません。', 409);
    const holder = await q('SELECT owner_id AS owner FROM noah_referral_codes WHERE code=?', code).first<{ owner: string }>();
    if (!holder) throw new NoahAgentError('紹介の番号が見つかりません。', 404);
    if (holder.owner === owner) throw new NoahAgentError('自分の番号は登録できません。', 409);
    throw new NoahAgentError('紹介の番号は、最初の仕事を終える前の人だけが登録できます。', 409);
  }

  /** 1 人分のお礼を、1 つの batch で書く。途中で切れたら全部戻る。2 回呼んでも 1 回。 */
  async function reward(referred: string, referrer: string, now: number) {
    const [mine, theirs] = [crypto.randomUUID(), crypto.randomUUID()];
    const month = jstMonthKey(now), expiresAt = now + terms.validDays * DAY;
    const [first] = await db.batch([
      q(`INSERT INTO noah_referral_rewards(id,referred_id,side,owner_id,line_digest,month,points,created_at)
        SELECT ?,l.referred_id,'referred',l.referred_id,${LINE},?,?,? FROM noah_referral_links l
        WHERE l.referred_id=? AND ${QUALIFIED} ON CONFLICT DO NOTHING`, mine, month, terms.points, now, referred),
      ...ledger.awardStatements({ id: mine, owner: await ownerScopeFor(referred), amount: terms.points, ref: `referral:${mine}`, expiresAt, now },
        { sql: REWARD, bind: [mine] }),
      q(`INSERT INTO noah_referral_rewards(id,referred_id,side,owner_id,line_digest,month,points,created_at)
        SELECT ?,l.referred_id,'referrer',l.referrer_id,NULL,?,
          CASE WHEN (SELECT COUNT(*) FROM noah_referral_rewards c WHERE c.owner_id=l.referrer_id AND c.side='referrer' AND c.month=? AND c.points>0)<? THEN ? ELSE 0 END,?
        FROM noah_referral_links l WHERE l.referred_id=? AND ${REWARD} ON CONFLICT DO NOTHING`,
      theirs, month, month, terms.monthlyPeople, terms.points, now, referred, mine),
      ...ledger.awardStatements({ id: theirs, owner: await ownerScopeFor(referrer), amount: terms.points, ref: `referral:${theirs}`, expiresAt, now },
        { sql: REWARD, bind: [theirs] }),
    ]);
    return first.meta.changes === 1;
  }

  /** 条件を満たした人に渡す。渡した人数を返す。1 人の失敗で、ほかの人を止めない。 */
  async function settle(now: number, limit = PER_TICK) {
    const due = (await q(`SELECT l.referred_id AS referred,l.referrer_id AS referrer FROM noah_referral_links l
      WHERE ${QUALIFIED} ORDER BY l.linked_at,l.referred_id LIMIT ?`, limit).all<{ referred: string; referrer: string }>()).results;
    let granted = 0;
    for (const row of due) {
      try { if (await reward(row.referred, row.referrer, now)) granted++; } catch { /* 次の回が、同じ人をもう一度見る。 */ }
    }
    return granted;
  }

  return { view, issue, claim, settle };
}
export type NoahReferralStore = ReturnType<typeof createNoahReferralStore>;
export type NoahReferralView =
  | { open: false }
  | ({ open: true; ownerScope: string; terms: { points: number; monthlyPeople: number; validDays: number }; /** 紹介リンク（作業票 402）。閉じている時は、鍵ごと無い。 */ link?: NoahReferralLinkView } & Awaited<ReturnType<NoahReferralStore['view']>>);

const json = (value: unknown, status = 200, cookie: string | null = null) => Response.json(value, { status, headers: {
  ...(cookie ? { 'Set-Cookie': cookie } : {}), 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' } });

/** GET: 自分の番号と人数（人の名前や番号は返さない）。POST { action: 'issue' } と { action: 'claim', code }。
 * 紹介リンク（作業票 402）が開いている時だけ、{ action: 'consent' }（決まりの紙に同意して、番号を作る）と { action: 'dismiss' }（「しない」）も受ける。閉じている時は { open: false }。 */
export function createNoahReferralApi(deps: { store: NoahReferralStore | null; authenticate: (request: Request) => Promise<string>; link?: NoahReferralLink | null; clock?: () => number }) {
  const now = deps.clock ?? Date.now;
  return async (request: Request) => {
    const { store, link } = deps;
    // 「登録する」は、成功しても失敗しても、覚えた番号を消す。「しない」も消す。
    let cookie: string | null = null;
    if (!store) return request.method === 'GET' ? json({ open: false }) : json({ error: '友だちの紹介は、まだ始まっていません。' }, 404);
    if (request.method !== 'GET' && request.method !== 'POST') return json({ error: '操作を確かめてください。' }, 405);
    try {
      const owner = await deps.authenticate(request), ownerScope = await ownerScopeFor(owner);
      if (request.method === 'POST') {
        if (request.headers.get('origin') !== new URL(request.url).origin) throw new NoahAgentError('同じNoahから操作してください。', 403);
        if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) throw new NoahAgentError('アカウントが変わりました。再読込してください。', 409);
        if (!request.headers.get('content-type')?.startsWith('application/json')) throw new NoahAgentError('JSONで操作してください。', 415);
        const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 1024))) as Record<string, unknown> | null;
        if (body?.action === 'issue') await store.issue(owner, now());
        else if (body?.action === 'claim') {
          if (link) {
            cookie = NOAH_REFERRAL_COOKIE_CLEAR;
            const code = readNoahReferralCode(body.code);
            if (code && await link.stopped(code)) throw new NoahAgentError('この紹介の番号は、今は使えません。', 409);
          }
          await store.claim(owner, body.code, now());
        } else if (link && body?.action === 'consent') {
          await store.issue(owner, now());
          await link.consent(owner);
        } else if (link && body?.action === 'dismiss') cookie = NOAH_REFERRAL_COOKIE_CLEAR;
        else throw new NoahAgentError('操作を確かめてください。');
      }
      const { points, monthlyPeople, validDays } = NOAH_REFERRAL_TERMS;
      const view = await store.view(owner), linkView = link ? await link.view(owner, view.code, request) : null;
      // 消した番号は、この返事でも出さない。
      return json({ open: true, ownerScope, terms: { points, monthlyPeople, validDays }, ...view, ...(linkView ? { link: cookie ? { ...linkView, pending: null } : linkView } : {}) } satisfies NoahReferralView, 200, cookie);
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status, cookie);
      if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: '操作を確かめてください。' }, 400);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインしてください。' }, 401);
      return json({ error: '紹介を確かめられません。もう一度お試しください。' }, 503);
    }
  };
}
