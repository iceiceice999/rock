/**
 * 予約投稿（R-eve-sns-extension-03）。自分のアカウントの投稿を、本人が決めた時刻に 1 回だけ出す。
 * 流れ: 下書き → 本人が中身を見て 1 回「予約する」→ 毎分の合図が scheduled を sending に変え、変えられた 1 回だけが送る。
 * 返事が分からない時は unknown にして、送り直さない。つなぎ役に確かめる口があれば、出たかを確かめてから、出ていない物だけを知らせる。
 * 1 時間（候補）より遅れた投稿は出さず、本人に知らせる。出す直前に、任せ方の publish の段を読む（lib/noah-trust-api.ts）。
 * 設定 NOAH_SNS_POSTS が on でない時は、D1 にも相手の会社にも触らない。
 */
import { effectRequiresUserApproval } from './decision/policy.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import type { NoahSnsBudgetDecision } from './noah-sns-broker.ts';
import type { NoahSnsAccountWithToken, NoahSnsAdapter, NoahSnsConfig, NoahSnsFetch, NoahSnsPostConfirm, NoahSnsPostResult, NoahSnsProvider } from './noah-sns-core.ts';
import { noahSnsPostProblem, noahSnsPostSha256, requireNoahSnsPost, NOAH_SNS_POST_CONFIRMATION, NOAH_SNS_POST_LIMITS, NOAH_SNS_POST_UNCHECKED, NOAH_SNS_POST_WAITING, type NoahSnsPostContent, type NoahSnsPostState } from './noah-sns-post-draft.ts';
import type { NoahTrustOutcome, NoahTrustRequestInput } from './noah-trust-api.ts';
import { NoahSnsUnavailable, type NoahSnsAccountRow, type NoahSnsStore } from './noah-sns-store.ts';

export type NoahSnsPost = NoahSnsPostContent & {
  id: string; ownerId: string; state: NoahSnsPostState; snapshotSha256: string; approvalSha256: string | null; approvedAt: number | null;
  externalId: string | null; errorCode: string | null; createdAt: number; updatedAt: number; revision: number;
};
export type NoahSnsPostsDeps = {
  open: boolean;
  db: D1Database | null | undefined;
  accounts: Pick<NoahSnsStore, 'account'>;
  adapters: Partial<Record<NoahSnsProvider, NoahSnsAdapter>>;
  config: NoahSnsConfig;
  fetch: NoahSnsFetch;
  now: () => number;
  /** 暗号を開き、要る時はトークンを更新する（lib/noah-sns-engine.ts の openAccount）。 */
  openAccount(account: NoahSnsAccountRow): Promise<NoahSnsAccountWithToken | null>;
  budget?: (input: { ownerId: string; provider: NoahSnsProvider }) => Promise<NoahSnsBudgetDecision>;
  /** 任せ方（lib/noah-trust-server.ts の noahTrustService）。出す直前に読む。読めない時は出さない。 */
  trust: { request(ownerId: string, input: NoahTrustRequestInput): Promise<NoahTrustOutcome>; consume(ownerId: string, requestId: string): Promise<boolean> };
  /** 出せなかった・分からない事を、本人に知らせる。 */
  notify?: (input: { ownerId: string; postId: string; state: 'failed' | 'unknown'; reason: string }) => Promise<unknown>;
};
type Row = Record<string, unknown>;
const COLUMNS = 'id, owner_id, provider, account_id, body, image_refs, publish_at, local_time, time_zone, state, snapshot_sha256, approval_sha256, approved_at, external_id, error_code, created_at, updated_at, revision';
const ACTIVE = "('scheduled', 'sending')";
const DAY = 86_400_000;
/** そのアカウントから、実際に送った（出た・分からない・送っている）数が、1 日の上限より少ない。引数は usedArgs。 */
const HAS_ROOM = `(SELECT count(*) FROM noah_sns_posts u WHERE u.provider = noah_sns_posts.provider AND u.account_id = noah_sns_posts.account_id
  AND u.state IN ('sending', 'posted', 'unknown') AND u.publish_at > ? AND u.claimed_at > ?) < ?`;
/** publish_at は索引で絞るため（送るのは、遅くても時刻の 1 時間と少し後まで）。 */
const usedArgs = (now: number) => [now - DAY - 2 * NOAH_SNS_POST_LIMITS.lateMs, now - DAY, NOAH_SNS_POST_LIMITS.perAccountDay];
/** 送った結果。hold は、何も送らずに予約へ戻す（任せ方の許可を待つ時など）。 */
type Outcome = NoahSnsPostResult | { hold: true; code: string | null };
const nullable = <T>(value: unknown) => (value ?? null) as T | null;
function postOf(row: Row): NoahSnsPost {
  let imageRefs: string[] = [];
  try { imageRefs = JSON.parse(String(row.image_refs)) as string[]; } catch { /* 読めない時は、指紋が合わないので出さない。 */ }
  return {
    id: String(row.id), ownerId: String(row.owner_id), provider: row.provider as NoahSnsProvider, accountId: String(row.account_id), body: String(row.body), imageRefs,
    publishAt: Number(row.publish_at), localTime: String(row.local_time), timeZone: String(row.time_zone), state: row.state as NoahSnsPostState,
    snapshotSha256: String(row.snapshot_sha256), approvalSha256: nullable<string>(row.approval_sha256), approvedAt: nullable<number>(row.approved_at),
    externalId: nullable<string>(row.external_id), errorCode: nullable<string>(row.error_code), createdAt: Number(row.created_at), updatedAt: Number(row.updated_at), revision: Number(row.revision),
  };
}
const conflict = () => new NoahAgentError('他の所で変わりました。読み直してから、もう一度してください。', 409);

export function createNoahSnsPosts(deps: NoahSnsPostsDeps) {
  const L = NOAH_SNS_POST_LIMITS;
  async function withDb<T>(work: (db: D1Database) => Promise<T>): Promise<T> {
    if (!deps.open || !deps.db) throw new NoahSnsUnavailable();
    try { return await work(deps.db); } catch (error) { if (error instanceof Error && /no such table: noah_sns_/u.test(error.message)) throw new NoahSnsUnavailable(); throw error; }
  }
  const one = async (db: D1Database, ownerId: string, id: string) => {
    const row = await db.prepare(`SELECT ${COLUMNS} FROM noah_sns_posts WHERE owner_id = ? AND id = ?`).bind(ownerId, id).first<Row>();
    return row ? postOf(row) : null;
  };
  const required = async (db: D1Database, ownerId: string, id: string) => {
    const post = await one(db, ownerId, id);
    if (!post) throw new NoahAgentError('予約が見つかりません。', 404);
    return post;
  };
  /** 投稿できるつなぎ役か。鍵か審査がまだの物・公式の文書で確かめていない物は、理由を出して断る。 */
  function posting(provider: NoahSnsProvider) {
    const adapter = deps.adapters[provider];
    if (!adapter?.post?.checkedOn) throw new NoahAgentError(NOAH_SNS_POST_UNCHECKED, 503);
    if (!adapter.ready(deps.config).ok) throw new NoahAgentError(NOAH_SNS_POST_WAITING, 503);
    return { adapter, post: adapter.post };
  }
  async function usableAccount(ownerId: string, content: Pick<NoahSnsPostContent, 'provider' | 'accountId'>) {
    const { post } = posting(content.provider);
    const account = await deps.accounts.account(ownerId, content.provider, content.accountId);
    if (!account || account.status !== 'active' || account.sending !== 'on' || !account.scopes.includes(post.scope)) throw new NoahAgentError('アカウントをつなぎ直すか、送信を動かしてください。', 409);
    return account;
  }
  const check = (input: Record<string, unknown>) => requireNoahSnsPost(input, posting(input.provider as NoahSnsProvider).post, deps.now());

  /** 下書きを作る。id は画面が作る（同じ id を 2 回送っても 1 件）。 */
  const create = (ownerId: string, id: string, input: Record<string, unknown>) => withDb(async (db) => {
    const content = check(input), sha = await noahSnsPostSha256(content), now = deps.now();
    await usableAccount(ownerId, content);
    const inserted = await db.prepare(`INSERT INTO noah_sns_posts (${COLUMNS})
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, NULL, NULL, NULL, NULL, ?, ?, 1
      WHERE (SELECT count(*) FROM noah_sns_posts WHERE owner_id = ? AND state IN ('draft', 'scheduled', 'sending')) < ? ON CONFLICT(id) DO NOTHING`)
      .bind(id, ownerId, content.provider, content.accountId, content.body, JSON.stringify(content.imageRefs), content.publishAt, content.localTime, content.timeZone, sha, now, now, ownerId, L.active).run();
    const saved = await one(db, ownerId, id);
    if (!inserted.meta.changes && saved?.snapshotSha256 !== sha) throw saved ? conflict() : new NoahAgentError('予約と下書きは、合わせて 50 件までです。', 409);
    return saved!;
  });
  /** 直す。予約済みの物も下書きに戻り、承認が消える。送り始めた物は直せない。 */
  const edit = (ownerId: string, id: string, revision: number, input: Record<string, unknown>) => withDb(async (db) => {
    const content = check(input), sha = await noahSnsPostSha256(content);
    await usableAccount(ownerId, content);
    const result = await db.prepare(`UPDATE noah_sns_posts SET provider = ?, account_id = ?, body = ?, image_refs = ?, publish_at = ?, local_time = ?, time_zone = ?, snapshot_sha256 = ?,
      state = 'draft', approval_sha256 = NULL, approved_at = NULL, updated_at = ?, revision = revision + 1 WHERE owner_id = ? AND id = ? AND revision = ? AND state IN ('draft', 'scheduled')`)
      .bind(content.provider, content.accountId, content.body, JSON.stringify(content.imageRefs), content.publishAt, content.localTime, content.timeZone, sha, deps.now(), ownerId, id, revision).run();
    if (!result.meta.changes) throw conflict();
    return required(db, ownerId, id);
  });
  /**
   * 本人が、見えている中身を 1 回承認する。指紋が今の中身と違えば 409。
   * 1 日の上限は、出す時刻で数える（前後 24 時間）。確かめと書き込みが 1 つの文なので、同時に押しても超えない。
   */
  const schedule = (ownerId: string, id: string, revision: number, snapshotSha256: unknown, confirmation: unknown) => withDb(async (db) => {
    const post = await required(db, ownerId, id), sha = await noahSnsPostSha256(post);
    if (confirmation !== NOAH_SNS_POST_CONFIRMATION || snapshotSha256 !== sha || post.snapshotSha256 !== sha) throw new NoahAgentError('中身が変わりました。読み直して、確かめてください。', 409);
    // もう一度押した時（返事が届かなかった時）は、同じ予約を返す。
    if (post.state === 'scheduled' && post.approvalSha256 === sha) return post;
    if (post.state !== 'draft' || post.revision !== revision) throw conflict();
    check(post);
    await usableAccount(ownerId, post);
    const now = deps.now();
    const result = await db.prepare(`UPDATE noah_sns_posts SET state = 'scheduled', approval_sha256 = ?, approved_at = ?, error_code = NULL, updated_at = ?, revision = revision + 1
      WHERE owner_id = ? AND id = ? AND revision = ? AND state = 'draft' AND snapshot_sha256 = ?
        AND (SELECT count(*) FROM noah_sns_posts p WHERE p.provider = ? AND p.account_id = ? AND p.state IN ('scheduled', 'sending', 'posted', 'unknown') AND p.publish_at > ? AND p.publish_at < ?) < ?`)
      .bind(sha, now, now, ownerId, id, revision, sha, post.provider, post.accountId, post.publishAt - DAY, post.publishAt + DAY, L.perAccountDay).run();
    const saved = await required(db, ownerId, id);
    if (!result.meta.changes) {
      if (saved.state === 'scheduled' && saved.approvalSha256 === sha) return saved;
      throw saved.revision !== revision ? conflict() : new NoahAgentError('1 つのアカウントの予約は、前後 24 時間で 10 件までです。', 409);
    }
    return saved;
  });
  /** 取り消す。送り始めた物は取り消せない（取り消せた物は、必ず 0 件）。 */
  const cancel = (ownerId: string, id: string, revision: number) => withDb(async (db) => {
    const result = await db.prepare(`UPDATE noah_sns_posts SET state = 'cancelled', approval_sha256 = NULL, approved_at = NULL, updated_at = ?, revision = revision + 1
      WHERE owner_id = ? AND id = ? AND revision = ? AND state IN ('draft', 'scheduled')`).bind(deps.now(), ownerId, id, revision).run();
    const post = await required(db, ownerId, id);
    if (!result.meta.changes && post.state !== 'cancelled') throw post.state === 'draft' || post.state === 'scheduled' ? conflict() : new NoahAgentError('もう送り始めているので、取り消せません。', 409);
    return post;
  });
  /** アカウントを外した時: 予約済みの物を下書きに戻し、承認を消す。つなぎ直した後は、本人がもう一度「予約する」を押すまで出ない。 */
  const release = (ownerId: string, provider: NoahSnsProvider, accountId: string) => withDb(async (db) => (await db.prepare(`UPDATE noah_sns_posts SET state = 'draft', approval_sha256 = NULL, approved_at = NULL, updated_at = ?, revision = revision + 1
    WHERE owner_id = ? AND provider = ? AND account_id = ? AND state = 'scheduled'`).bind(deps.now(), ownerId, provider, accountId).run()).meta.changes);
  /** 設定が閉じている間に外した・つなぎ直した予約は、release を通っていない。読む時に下書きへ戻し、「予約済み」と見せない。 */
  const releaseStale = (db: D1Database, ownerId: string) => db.prepare(`UPDATE noah_sns_posts SET state = 'draft', approval_sha256 = NULL, approved_at = NULL, updated_at = ?, revision = revision + 1
    WHERE owner_id = ? AND state = 'scheduled' AND EXISTS (SELECT 1 FROM noah_sns_accounts a WHERE a.owner_id = noah_sns_posts.owner_id AND a.provider = noah_sns_posts.provider
      AND a.account_id = noah_sns_posts.account_id AND (a.status = 'revoked' OR a.created_at > noah_sns_posts.approved_at))`).bind(deps.now(), ownerId).run();
  const list = (ownerId: string) => withDb(async (db) => {
    await releaseStale(db, ownerId);
    return ((await db.prepare(`SELECT ${COLUMNS} FROM noah_sns_posts WHERE owner_id = ?
    ORDER BY state IN ${ACTIVE} DESC, state = 'draft' DESC, publish_at DESC, id LIMIT 60`).bind(ownerId).all<Row>()).results ?? []).map(postOf);
  });

  /** 送る直前の確かめ。承認した中身・本人・アカウントが、全部今と同じ時だけ通る。 */
  async function authorize(post: NoahSnsPost, account: NoahSnsAccountRow | null, adapter: NoahSnsAdapter, budget: NoahSnsBudgetDecision | undefined): Promise<string | null> {
    if (!effectRequiresUserApproval('external-write')) return 'authorize';
    const sha = await noahSnsPostSha256(post);
    if (!post.approvalSha256 || !post.approvedAt || post.approvalSha256 !== sha || post.snapshotSha256 !== sha) return 'approval';
    if (!adapter.post?.checkedOn || adapter.provider !== post.provider || !adapter.ready(deps.config).ok) return 'setup-required';
    if (!account || account.ownerId !== post.ownerId || account.provider !== post.provider || account.accountId !== post.accountId || account.status !== 'active'
      || account.sending !== 'on' || !account.scopes.includes(adapter.post.scope)) return 'account-off';
    // 外してつなぎ直す前の承認では出さない。release が動かなかった時（設定が閉じていた間に外した時など）も、ここで止まる。
    if (post.approvedAt < account.createdAt) return 'approval';
    if (post.imageRefs.length > adapter.post.maxImages || noahSnsPostProblem(post.body, adapter.post)) return 'guard';
    return adapter.capabilities.pricing !== 'free' && budget?.ok !== true ? 'budget' : null;
  }
  /** 任せ方の publish の段。null なら出してよい。閉じている時（screen-only）は、画面の「予約する」を許可として扱う。 */
  async function trustStop(post: NoahSnsPost, target: string): Promise<{ hold: true; code: string | null } | 'trust' | null> {
    try {
      // 予約し直した物は、別の動きとして聞き直す。
      const outcome = await deps.trust.request(post.ownerId, { category: 'publish', source: 'sns-post', sourceRef: post.id, actionKey: `sns-post:${post.id}:${post.approvedAt}`, target });
      if (outcome.decision === 'trust' || outcome.decision === 'tell') return null;
      if (outcome.decision !== 'ask') return 'trust';
      if (!('request' in outcome)) return null;
      if (outcome.request.state !== 'approved') return { hold: true, code: 'trust-wait' };
      return await deps.trust.consume(post.ownerId, outcome.request.id) ? null : 'trust';
    } catch { return { hold: true, code: null }; }
  }
  async function deliver(post: NoahSnsPost): Promise<Outcome> {
    const stop = (code: string): NoahSnsPostResult => ({ ok: false, status: 409, code, delivered: 'no' });
    const adapter = deps.adapters[post.provider];
    if (!adapter?.post) return stop('setup-required');
    const row = await deps.accounts.account(post.ownerId, post.provider, post.accountId);
    // 予算の枠は、ほかの確かめが全部通った後で取る。
    const early = await authorize(post, row, adapter, { ok: true });
    if (early) return stop(early);
    const opened = await deps.openAccount(row!);
    if (!opened) return stop('token-unavailable');
    const trust = await trustStop(post, adapter.label);
    if (trust) return typeof trust === 'string' ? stop(trust) : trust;
    const budget = adapter.capabilities.pricing === 'free' ? undefined : await deps.budget?.({ ownerId: post.ownerId, provider: post.provider }).catch(() => undefined);
    // トークンの更新の間に、外した・止めた・つなぎ直した物は出さない。
    const current = await deps.accounts.account(post.ownerId, post.provider, post.accountId);
    const late = current?.revision === row!.revision ? await authorize(post, current, adapter, budget) : 'account-off';
    if (late) return stop(late);
    if (deps.now() - post.publishAt > L.lateMs) return stop('late');
    try { return await adapter.post.send({ account: opened, text: post.body }, { fetch: deps.fetch }); } catch { return { ok: false, status: 0, code: 'network', delivered: 'unknown' }; }
  }
  /** 知らせに失敗しても、投稿の状態と、ほかの投稿は変えない（状態と理由は、一覧に残る）。 */
  async function tell(post: Pick<NoahSnsPost, 'ownerId' | 'id'>, state: 'failed' | 'unknown', reason: string) {
    try { await deps.notify?.({ ownerId: post.ownerId, postId: post.id, state, reason }); } catch { /* 一覧で見える。 */ }
  }

  async function runProvider(db: D1Database, provider: NoahSnsProvider): Promise<number> {
    const now = deps.now(); let posted = 0;
    // 許可を待っている物（error_code つき）は後ろへ回し、ほかの人の投稿を待たせない。
    const due = ((await db.prepare(`SELECT id FROM noah_sns_posts WHERE state = 'scheduled' AND provider = ? AND publish_at <= ? AND publish_at >= ? AND ${HAS_ROOM}
      ORDER BY error_code IS NOT NULL, CASE WHEN error_code IS NULL THEN publish_at ELSE updated_at END, id LIMIT ?`)
      .bind(provider, now, now - L.lateMs, ...usedArgs(now), L.tickPerProvider).all<{ id: string }>()).results ?? []);
    for (const { id } of due) {
      // 相手が遅い時は、残りを次の合図に回す。毎分の合図の、ほかの仕事を待たせない。
      if (deps.now() - now >= L.tickMs) break;
      // scheduled を sending に変えられた 1 回だけが送る。取り消し・直しと同時なら、先に着いた方だけが通る。
      // 1 日の上限は、実際に送った時刻でもう一度数える（遅れて出た分も入る）。同じ文の中で数えるので、合図が重なっても超えない。空くまで予約のまま待ち、1 時間を過ぎたら出さない。
      const claimAt = deps.now();
      const claimed = await db.prepare(`UPDATE noah_sns_posts SET state = 'sending', claimed_at = ?, updated_at = ?, revision = revision + 1
        WHERE id = ? AND state = 'scheduled' AND publish_at <= ? AND ${HAS_ROOM} RETURNING ${COLUMNS}`).bind(claimAt, claimAt, id, claimAt, ...usedArgs(claimAt)).first<Row>();
      if (!claimed) continue;
      const post = postOf(claimed);
      let result: Outcome;
      try { result = await deliver(post); } catch { result = { ok: false, status: 0, code: 'internal', delivered: 'no' }; }
      if ('hold' in result) {
        // 何も送っていない。中身は同じなので、版も元に戻す（開いている画面から、そのまま取り消せる）。
        await db.prepare(`UPDATE noah_sns_posts SET state = 'scheduled', claimed_at = NULL, error_code = ?, updated_at = ?, revision = revision - 1 WHERE id = ? AND state = 'sending' AND revision = ?`).bind(result.code, deps.now(), id, post.revision).run();
        continue;
      }
      const state = result.ok ? 'posted' : result.delivered === 'no' ? 'failed' : 'unknown';
      // 確かめる口があるつなぎ役では、確かめてから知らせる。
      const code = result.ok ? null : state === 'unknown' && deps.adapters[provider]?.post?.confirm ? 'checking' : result.code.slice(0, 60);
      await db.prepare(`UPDATE noah_sns_posts SET state = ?, external_id = ?, error_code = ?, updated_at = ?, revision = revision + 1 WHERE id = ? AND state = 'sending' AND revision = ?`)
        .bind(state, result.ok ? result.externalId.slice(0, 200) : null, code, deps.now(), id, post.revision).run();
      if (result.ok) posted += 1; else if (code !== 'checking') await tell(post, state === 'failed' ? 'failed' : 'unknown', result.code);
    }
    return posted;
  }
  /** 返事が分からなかった投稿が出たかを、つなぎ役の口で確かめる（読むだけ。送り直さない）。出ていない物だけを知らせる。 */
  async function confirmProvider(db: D1Database, provider: NoahSnsProvider, now: number): Promise<void> {
    const mouth = deps.adapters[provider]?.post;
    if (!mouth?.confirm) return;
    const rows = (await db.prepare(`SELECT ${COLUMNS}, claimed_at FROM noah_sns_posts WHERE state = 'unknown' AND error_code = 'checking' AND provider = ? AND updated_at < ? ORDER BY updated_at, id LIMIT ?`)
      .bind(provider, now, L.tickPerProvider).all<Row>()).results ?? [];
    for (const row of rows) {
      if (deps.now() - now >= L.tickMs) break;
      const post = postOf(row);
      let found: NoahSnsPostConfirm = null;
      try {
        const account = await deps.accounts.account(post.ownerId, provider, post.accountId), opened = account?.status === 'active' ? await deps.openAccount(account) : null;
        if (opened) found = await mouth.confirm({ account: opened, text: post.body, since: Number(row.claimed_at) }, { fetch: deps.fetch });
      } catch { /* まだ分からない。次の合図で、もう一度確かめる。 */ }
      if (!found || (found.posted && !found.externalId)) { await db.prepare(`UPDATE noah_sns_posts SET updated_at = ? WHERE id = ? AND state = 'unknown'`).bind(deps.now(), post.id).run(); continue; }
      const saved = await db.prepare(`UPDATE noah_sns_posts SET state = ?, external_id = ?, error_code = ?, updated_at = ?, revision = revision + 1 WHERE id = ? AND state = 'unknown' AND error_code = 'checking' AND revision = ?`)
        .bind(found.posted ? 'posted' : 'failed', found.posted ? found.externalId.slice(0, 200) : null, found.posted ? null : 'not-posted', deps.now(), post.id, post.revision).run();
      if (saved.meta.changes && !found.posted) await tell(post, 'failed', 'not-posted');
    }
  }
  /** 毎分の合図から呼ぶ。閉じている時は、何にも触らない。 */
  async function tick(): Promise<{ disabled: true } | { posted: number; late: number; unknown: number }> {
    if (!deps.open || !deps.db) return { disabled: true };
    const db = deps.db, now = deps.now();
    // 途中で切れた物は、出たかどうか分からない。送り直さない。
    const checkable = Object.values(deps.adapters).filter((adapter) => typeof adapter?.post?.confirm === 'function').map((adapter) => adapter!.provider);
    const stuck = (await db.prepare(`UPDATE noah_sns_posts SET state = 'unknown', error_code = CASE WHEN provider IN (${checkable.map(() => '?').join(', ')}) THEN 'checking' ELSE 'stuck' END, updated_at = ?, revision = revision + 1 WHERE id IN (SELECT id FROM noah_sns_posts WHERE state = 'sending' AND claimed_at <= ? LIMIT ?) AND state = 'sending' RETURNING id, owner_id, error_code`)
      .bind(...checkable, now, now - L.stuckMs, L.sweep).all<Row>()).results ?? [];
    // 確かめる時間を過ぎても分からない物は、本人に確かめてもらう。
    const unconfirmed = (await db.prepare(`UPDATE noah_sns_posts SET error_code = 'unconfirmed', updated_at = ?, revision = revision + 1 WHERE id IN (SELECT id FROM noah_sns_posts WHERE state = 'unknown' AND error_code = 'checking' AND claimed_at <= ? LIMIT ?) AND error_code = 'checking' RETURNING id, owner_id`)
      .bind(now, now - L.confirmMs, L.sweep).all<Row>()).results ?? [];
    const late = (await db.prepare(`UPDATE noah_sns_posts SET state = 'failed', error_code = CASE WHEN error_code = 'trust-wait' THEN 'trust' ELSE 'late' END, updated_at = ?, revision = revision + 1 WHERE id IN (SELECT id FROM noah_sns_posts WHERE state = 'scheduled' AND publish_at < ? LIMIT ?) AND state = 'scheduled' RETURNING id, owner_id, error_code`)
      .bind(now, now - L.lateMs, L.sweep).all<Row>()).results ?? [];
    // SNS ごとに分ける。1 つが遅い・止まっている時も、ほかは進む。
    const providers = Object.values(deps.adapters).filter((adapter) => adapter?.post).map((adapter) => adapter!.provider);
    const counts = await Promise.all(providers.map(async (provider) => {
      const posted = await runProvider(db, provider).catch(() => 0);
      await confirmProvider(db, provider, now).catch(() => undefined);
      return posted;
    }));
    // 知らせは送った後。遅れの知らせが、時刻どおりの投稿を待たせない。
    for (const row of stuck) if (row.error_code === 'stuck') await tell({ id: String(row.id), ownerId: String(row.owner_id) }, 'unknown', 'stuck');
    for (const row of unconfirmed) await tell({ id: String(row.id), ownerId: String(row.owner_id) }, 'unknown', 'unconfirmed');
    for (const row of late) await tell({ id: String(row.id), ownerId: String(row.owner_id) }, 'failed', String(row.error_code));
    return { posted: counts.reduce((sum, count) => sum + count, 0), late: late.length, unknown: stuck.length };
  }
  return { create, edit, schedule, cancel, release, list, tick };
}
export type NoahSnsPosts = ReturnType<typeof createNoahSnsPosts>;
