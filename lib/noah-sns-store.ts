/**
 * SNS の拡張の保存（task 231 の手順 3）。表は drizzle/0076_noah_sns.sql。
 * 表がまだ無い時（本番で移行を当てる前）は、読む関数は「空」を返し、書く関数は 503 setup-required を返す。例外を外に出さない。
 * ルールと承認の更新は revision を比べる（違えば 409）。トークンの暗号の中身は、ここで開かない（本体が開く）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { NOAH_SNS_LIMITS } from './noah-sns-core.ts';
import type { NoahSnsAccount, NoahSnsApproval, NoahSnsProvider, NoahSnsRule, NoahSnsRuleSpec, NoahSnsRuleState, NoahSnsEventKind } from './noah-sns-core.ts';

export class NoahSnsUnavailable extends NoahAgentError {
  code = 'setup-required';
  constructor() { super('SNS の自動の返事は準備中です。', 503); }
}
const missing = (error: unknown) => error instanceof Error && /no such table: noah_sns_/u.test(error.message);
async function read<T>(work: () => Promise<T>, empty: T): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) return empty; throw error; }
}
async function write<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) { if (missing(error)) throw new NoahSnsUnavailable(); throw error; }
}

export type NoahSnsEventStatus = 'received' | 'no_account' | 'no_rule' | 'skipped' | 'sending' | 'sent' | 'inbox' | 'notified' | 'failed';
/** 処理を取ってから、この時間は、ほかの処理が取り直さない。 */
const CLAIM_MS = 5 * 60_000;
/** 上限に当たって、消さずに待たせている理由（待ちの行は status が received のまま、skip_reason に理由を持つ）。 */
export type NoahSnsHoldReason = 'daily' | 'quota' | 'budget' | 'trust-wait';
const LIMIT_HOLDS = "('daily', 'quota', 'budget')";
/**
 * 本人が止めた（全部を止める・ルールを止める・外す）時に、待っていた行を終わりにする。暗号で置いた本文も消す。
 * 行は記録に残す。もう公開の返事を送れた行は「送った」のまま、残りを送らなかった理由を残す（本体の finish と同じ）。最初の ? は、終えた時刻。
 */
const END_WAITING = `UPDATE noah_sns_events SET status = CASE WHEN reply_external_id IS NULL THEN 'skipped' ELSE 'sent' END,
  skip_reason = CASE WHEN reply_external_id IS NULL THEN 'account-off' END, error_code = CASE WHEN reply_external_id IS NULL THEN error_code ELSE 'account-off' END,
  processed_at = ?, pending_cipher = NULL WHERE status = 'received'`;
/** 記録の 1 件。受け取った文（他の人の本文）は持たない。 */
export type NoahSnsEventRecord = {
  id: string; ownerId: string; provider: NoahSnsProvider; accountId: string; eventKey: string; kind: NoahSnsEventKind;
  actorId: string; targetRef: string; occurredAt: number; receivedAt: number; processedAt: number | null; ruleId: string | null;
  status: NoahSnsEventStatus; skipReason: string | null; sentReplyText: string | null; sentDmText: string | null;
  replyExternalId: string | null; dmExternalId: string | null; inboxRef: string | null; errorCode: string | null;
};
export type NoahSnsAccountRow = NoahSnsAccount & { tokenCipher: string | null };
type Row = Record<string, unknown>;
/** その出来事（別名 e）の、いちばん新しい任せ方の行が、まだ答えを待っているか。出来事の番号は source_ref に入っている（lib/noah-sns-trust.ts）。 */
const UNANSWERED = `EXISTS (SELECT 1 FROM noah_trust_requests r JOIN noah_trust_settings s ON s.owner_id = r.owner_id AND s.category = r.category AND s.level = 'ask'
  WHERE r.owner_id = e.owner_id AND r.state = 'waiting' AND r.source = ? AND r.source_ref = e.id AND r.expires_at > ?
    AND NOT EXISTS (SELECT 1 FROM noah_trust_requests n WHERE n.owner_id = r.owner_id AND n.source = r.source AND n.source_ref = r.source_ref AND n.rowid > r.rowid)
    AND NOT EXISTS (SELECT 1 FROM noah_sns_rules u WHERE u.owner_id = e.owner_id AND u.provider = e.provider AND u.account_id = e.account_id AND u.updated_at > r.created_at AND u.updated_at > e.claimed_at))`;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' ? v : v === null || v === undefined ? null : Number(v));
const json = <T>(v: unknown, fallback: T): T => { try { return typeof v === 'string' ? JSON.parse(v) as T : fallback; } catch { return fallback; } };

function accountOf(row: Row): NoahSnsAccountRow {
  return {
    ownerId: str(row.owner_id), provider: str(row.provider) as NoahSnsProvider, accountId: str(row.account_id), username: str(row.username),
    status: str(row.status) as NoahSnsAccount['status'], sending: str(row.sending) === 'off' ? 'off' : 'on', selfTest: Number(row.self_test) === 1,
    scopes: json<string[]>(row.scopes, []), consentVersion: str(row.consent_version), tokenExpiresAt: num(row.token_expires_at),
    lastPollAt: num(row.last_poll_at), errorCode: (row.error_code as string | null) ?? null, createdAt: Number(row.created_at), revision: Number(row.revision),
    tokenCipher: (row.token_cipher as string | null) ?? null,
  };
}
function ruleOf(row: Row): NoahSnsRule {
  return {
    id: str(row.id), ownerId: str(row.owner_id), provider: str(row.provider) as NoahSnsProvider, accountId: str(row.account_id),
    spec: json<NoahSnsRuleSpec>(row.spec_json, null as unknown as NoahSnsRuleSpec), state: str(row.state) as NoahSnsRuleState,
    pauseReason: (row.pause_reason as string | null) ?? null, snapshotSha256: str(row.snapshot_sha256),
    approval: json<NoahSnsApproval | null>(row.approval_json, null), sentCount: Number(row.sent_count), createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at), revision: Number(row.revision),
  };
}
function eventOf(row: Row): NoahSnsEventRecord {
  return {
    id: str(row.id), ownerId: str(row.owner_id), provider: str(row.provider) as NoahSnsProvider, accountId: str(row.account_id), eventKey: str(row.event_key),
    kind: str(row.kind) as NoahSnsEventKind, actorId: str(row.actor_id), targetRef: str(row.target_ref), occurredAt: Number(row.occurred_at),
    receivedAt: Number(row.received_at), processedAt: num(row.processed_at), ruleId: (row.rule_id as string | null) ?? null,
    status: str(row.status) as NoahSnsEventStatus, skipReason: (row.skip_reason as string | null) ?? null,
    sentReplyText: (row.sent_reply_text as string | null) ?? null, sentDmText: (row.sent_dm_text as string | null) ?? null,
    replyExternalId: (row.reply_external_id as string | null) ?? null, dmExternalId: (row.dm_external_id as string | null) ?? null,
    inboxRef: (row.inbox_ref as string | null) ?? null, errorCode: (row.error_code as string | null) ?? null,
  };
}
/** 公開の返事はもう出て、DM だけが相手の会社の上限で待っている行。送った物として数える。 */
const HALF_SENT = "(status = 'received' AND reply_external_id IS NOT NULL)";
/** 送った時刻。待っている行は processed_at を持てない（表の CHECK）ので、待ちの時刻（claimed_at。返事が出た時刻より後になる）を使う。 */
const SENT_AT = 'coalesce(processed_at, claimed_at)';
const EVENT_COLUMNS = 'id, owner_id, provider, account_id, event_key, kind, actor_id, target_ref, occurred_at, received_at, processed_at, rule_id, status, skip_reason, sent_reply_text, sent_dm_text, reply_external_id, dm_external_id, inbox_ref, error_code';
const ACCOUNT_COLUMNS = 'owner_id, provider, account_id, username, token_cipher, token_expires_at, scopes, consent_version, status, sending, self_test, last_poll_at, error_code, created_at, revision';
const RULE_COLUMNS = 'id, owner_id, provider, account_id, spec_json, state, pause_reason, snapshot_sha256, approval_json, sent_count, created_at, updated_at, revision';
const conflict = () => new NoahAgentError('他の所で変わりました。読み直してから、もう一度してください。', 409);
const all = async (statement: D1PreparedStatement) => ((await statement.all<Row>()).results ?? []) as Row[];

/** 本体が使う保存の形（試験では偽物に替えられる）。 */
export type NoahSnsStore = ReturnType<typeof createNoahSnsStore>;
export function createNoahSnsStore(deps: { db: D1Database | null | undefined; now?: () => number }) {
  const clock = deps.now ?? Date.now;
  const db = () => { if (!deps.db) throw new NoahSnsUnavailable(); return deps.db; };
  const readDb = () => deps.db ?? null;
  /** ルールを変える文と、動いていないルールの待ちを終える文を、続けて 1 つにまとめて流す。変えられなければ（revision の違いなど）false。 */
  const changeRule = async (id: string, change: (d: D1Database) => D1PreparedStatement) => {
    const d = db();
    const [changed] = await d.batch([change(d),
      d.prepare(`${END_WAITING} AND rule_id = ? AND NOT EXISTS (SELECT 1 FROM noah_sns_rules r WHERE r.id = ? AND r.state = 'approved')`).bind(clock(), id, id)]);
    return (changed?.meta?.changes ?? 0) > 0;
  };
  /** 送信の on・off を変えるアカウントの、待っていた行を終える文（変える前に流す）。 */
  const endSwitched = (d: D1Database, sending: 'on' | 'off', ownerId: string, one?: { provider: string; accountId: string; revision?: number }) =>
    d.prepare(`${END_WAITING} AND owner_id = ?${one ? ' AND provider = ? AND account_id = ?' : ''} AND EXISTS (SELECT 1 FROM noah_sns_accounts a
      WHERE a.owner_id = noah_sns_events.owner_id AND a.provider = noah_sns_events.provider AND a.account_id = noah_sns_events.account_id AND a.status <> 'revoked' AND a.sending <> ?${one?.revision ? ' AND a.revision = ?' : ''})`)
      .bind(clock(), ownerId, ...(one ? [one.provider, one.accountId] : []), sending, ...(one?.revision ? [one.revision] : []));
  const api = {
    /** 表と D1 があるか（無ければ画面は「準備中」）。 */
    async available(): Promise<boolean> {
      const d = readDb();
      if (!d) return false;
      return read(async () => { await d.prepare('SELECT 1 FROM noah_sns_rules LIMIT 1').first(); await d.prepare('SELECT 1 FROM noah_sns_accounts LIMIT 1').first(); await d.prepare('SELECT 1 FROM noah_sns_events LIMIT 1').first(); return true; }, false);
    },
    // ---------------- アカウント ----------------
    async listAccounts(ownerId: string): Promise<NoahSnsAccountRow[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT ${ACCOUNT_COLUMNS} FROM noah_sns_accounts WHERE owner_id = ? AND status <> 'revoked' ORDER BY created_at`).bind(ownerId))).map(accountOf), []);
    },
    async account(ownerId: string, provider: string, accountId: string): Promise<NoahSnsAccountRow | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const row = await d.prepare(`SELECT ${ACCOUNT_COLUMNS} FROM noah_sns_accounts WHERE owner_id = ? AND provider = ? AND account_id = ?`).bind(ownerId, provider, accountId).first<Row>(); return row ? accountOf(row) : null; }, null);
    },
    /** 知らせの持ち主を引く（外していない物だけ）。 */
    async accountByExternal(provider: string, accountId: string): Promise<NoahSnsAccountRow | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const row = await d.prepare(`SELECT ${ACCOUNT_COLUMNS} FROM noah_sns_accounts WHERE provider = ? AND account_id = ? AND status <> 'revoked'`).bind(provider, accountId).first<Row>(); return row ? accountOf(row) : null; }, null);
    },
    /**
     * つなぐ（同じ本人の同じアカウントは上書き。別の本人がつないでいるアカウントは 409）。
     * 外した物（revoked）をつなぎ直した時だけ、送信を on に戻す。外した時にルールは全部 stopped なので、本人がルールを動かすまで送らない。
     * その時は created_at も、つなぎ直した時刻にする。予約投稿は、これより前の承認では出さない（lib/noah-sns-posts.ts の authorize）。
     * 外していない物は、本人が止めた off のまま。
     */
    async connectAccount(input: { ownerId: string; provider: NoahSnsProvider; accountId: string; username: string; tokenCipher: string; tokenExpiresAt: number | null; scopes: string[]; consentVersion: string }): Promise<NoahSnsAccountRow> {
      return write(async () => {
        const d = db(), now = clock();
        const other = await d.prepare(`SELECT owner_id FROM noah_sns_accounts WHERE provider = ? AND account_id = ? AND status <> 'revoked' AND owner_id <> ?`).bind(input.provider, input.accountId, input.ownerId).first<Row>();
        if (other) throw new NoahAgentError('このアカウントは、別の Noah の利用者がつないでいます。', 409);
        await d.prepare(`INSERT INTO noah_sns_accounts (owner_id, provider, account_id, username, token_cipher, token_expires_at, scopes, consent_version, status, sending, self_test, last_poll_at, error_code, created_at, revision)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 'on', 0, NULL, NULL, ?, 1)
          ON CONFLICT(owner_id, provider, account_id) DO UPDATE SET username = excluded.username, token_cipher = excluded.token_cipher, token_expires_at = excluded.token_expires_at,
            scopes = excluded.scopes, consent_version = excluded.consent_version, status = 'active', error_code = NULL,
            sending = CASE WHEN noah_sns_accounts.status = 'revoked' THEN 'on' ELSE noah_sns_accounts.sending END,
            created_at = CASE WHEN noah_sns_accounts.status = 'revoked' THEN excluded.created_at ELSE noah_sns_accounts.created_at END, revision = noah_sns_accounts.revision + 1`)
          .bind(input.ownerId, input.provider, input.accountId, input.username.slice(0, 120), input.tokenCipher, input.tokenExpiresAt, JSON.stringify(input.scopes.slice(0, 20)), input.consentVersion, now).run();
        const row = await d.prepare(`SELECT ${ACCOUNT_COLUMNS} FROM noah_sns_accounts WHERE owner_id = ? AND provider = ? AND account_id = ?`).bind(input.ownerId, input.provider, input.accountId).first<Row>();
        return accountOf(row!);
      });
    },
    /** 送るかどうか・自分で試す・状態・失敗の符号・最後に読みに行った時刻。revision を渡した時は比べる。 */
    async updateAccount(ownerId: string, provider: string, accountId: string, patch: { sending?: 'on' | 'off'; selfTest?: boolean; status?: 'active' | 'error'; errorCode?: string | null; lastPollAt?: number }, revision?: number): Promise<boolean> {
      return write(async () => {
        const sets: string[] = [], args: unknown[] = [];
        if (patch.sending) { sets.push('sending = ?'); args.push(patch.sending); }
        if (patch.selfTest !== undefined) { sets.push('self_test = ?'); args.push(patch.selfTest ? 1 : 0); }
        if (patch.status) { sets.push('status = ?'); args.push(patch.status); }
        if (patch.errorCode !== undefined) { sets.push('error_code = ?'); args.push(patch.errorCode ? patch.errorCode.slice(0, 60) : null); }
        if (patch.lastPollAt !== undefined) { sets.push('last_poll_at = ?'); args.push(patch.lastPollAt); }
        if (!sets.length) return false;
        const touchesUser = patch.sending !== undefined || patch.selfTest !== undefined;
        if (touchesUser) sets.push('revision = revision + 1');
        const d = db();
        const update = d.prepare(`UPDATE noah_sns_accounts SET ${sets.join(', ')} WHERE owner_id = ? AND provider = ? AND account_id = ? AND status <> 'revoked'${revision ? ' AND revision = ?' : ''}`)
          .bind(...args, ownerId, provider, accountId, ...(revision ? [revision] : []));
        const results = await d.batch([...(patch.sending ? [endSwitched(d, patch.sending, ownerId, { provider, accountId, revision })] : []), update]);
        const changes = results.at(-1)?.meta?.changes ?? 0;
        if (revision && !changes) throw conflict();
        return changes > 0;
      });
    },
    /**
     * 全部を止める（本人のすべてのアカウントの送信を止める）。また動かす時は on。
     * 止めた時に待っていた分と、止めている間に来た分は、どちらも終わりにする（また動かしても送らない）。
     */
    async setSendingAll(ownerId: string, sending: 'on' | 'off'): Promise<number> {
      return write(async () => {
        const d = db();
        const [, changed] = await d.batch([endSwitched(d, sending, ownerId),
          d.prepare(`UPDATE noah_sns_accounts SET sending = ?, revision = revision + 1 WHERE owner_id = ? AND status <> 'revoked' AND sending <> ?`).bind(sending, ownerId, sending)]);
        return changed?.meta?.changes ?? 0;
      });
    },
    /** 外す: トークンを消し、そのアカウントのルールを全部 stopped にし（承認も消す）、待っていた行を終わりにする。 */
    async disconnect(ownerId: string, provider: string, accountId: string): Promise<boolean> {
      return write(async () => {
        const d = db(), now = clock();
        const [account] = await d.batch([
          d.prepare(`UPDATE noah_sns_accounts SET status = 'revoked', token_cipher = NULL, token_expires_at = NULL, sending = 'off', revision = revision + 1 WHERE owner_id = ? AND provider = ? AND account_id = ? AND status <> 'revoked'`).bind(ownerId, provider, accountId),
          d.prepare(`UPDATE noah_sns_rules SET state = 'stopped', approval_json = NULL, pause_reason = 'disconnected', updated_at = ?, revision = revision + 1 WHERE owner_id = ? AND provider = ? AND account_id = ? AND state <> 'stopped'`).bind(now, ownerId, provider, accountId),
          d.prepare(`${END_WAITING} AND owner_id = ? AND provider = ? AND account_id = ?`).bind(now, ownerId, provider, accountId),
        ]);
        return (account?.meta?.changes ?? 0) > 0;
      });
    },
    /** トークンの暗号を入れ替える（更新した時）。 */
    async replaceToken(ownerId: string, provider: string, accountId: string, tokenCipher: string, tokenExpiresAt: number | null, previousCipher?: string, scopes?: string[], revision?: number) {
      return write(async () => {
        const sets = ['token_cipher = ?', 'token_expires_at = ?'], args: unknown[] = [tokenCipher, tokenExpiresAt];
        if (scopes) { sets.push('scopes = ?', 'revision = revision + 1'); args.push(JSON.stringify(scopes.slice(0, 20))); }
        const where = ["owner_id = ?", "provider = ?", "account_id = ?", "status <> 'revoked'"];
        args.push(ownerId, provider, accountId);
        if (previousCipher !== undefined) { where.push('token_cipher = ?'); args.push(previousCipher); }
        if (revision !== undefined) { where.push('revision = ?'); args.push(revision); }
        return (await db().prepare(`UPDATE noah_sns_accounts SET ${sets.join(', ')} WHERE ${where.join(' AND ')}`).bind(...args).run()).meta.changes > 0;
      });
    },
    /** Long-lived grants are renewed even when there are no incoming events. */
    async accountsToRenew(provider: NoahSnsProvider, now: number, until: number): Promise<NoahSnsAccountRow[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT ${ACCOUNT_COLUMNS} FROM noah_sns_accounts
        WHERE provider = ? AND status = 'active' AND sending = 'on' AND token_cipher IS NOT NULL
          AND token_expires_at > ? AND token_expires_at <= ? ORDER BY token_expires_at, account_id LIMIT 20`)
        .bind(provider, now, until))).map(accountOf), []);
    },
    /** 読みに行く物: 動いていて、送信を止めていない、コメントのきっかけの承認済みのルールがあるアカウント。 */
    async accountsToPoll(provider: string, lastPollBefore: number, limit = 10): Promise<NoahSnsAccountRow[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT ${ACCOUNT_COLUMNS.split(', ').map((c) => `a.${c}`).join(', ')} FROM noah_sns_accounts a
        WHERE a.provider = ? AND a.status = 'active' AND a.sending = 'on' AND (a.last_poll_at IS NULL OR a.last_poll_at <= ?)
          AND EXISTS (SELECT 1 FROM noah_sns_rules r WHERE r.owner_id = a.owner_id AND r.provider = a.provider AND r.account_id = a.account_id AND r.state = 'approved' AND r.spec_json LIKE '%"comment"%')
        ORDER BY a.last_poll_at IS NOT NULL, a.last_poll_at LIMIT ?`).bind(provider, lastPollBefore, limit))).map(accountOf), []);
    },
    async claimPoll(account: NoahSnsAccount, before: number, now: number): Promise<boolean> {
      return write(async () => (await db().prepare(`UPDATE noah_sns_accounts SET last_poll_at = ?
        WHERE owner_id = ? AND provider = ? AND account_id = ? AND revision = ? AND status = 'active' AND sending = 'on'
          AND (last_poll_at IS NULL OR last_poll_at <= ?)`)
        .bind(now, account.ownerId, account.provider, account.accountId, account.revision, before).run()).meta.changes > 0);
    },
    // ---------------- ルール ----------------
    async listRules(ownerId: string): Promise<NoahSnsRule[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT ${RULE_COLUMNS} FROM noah_sns_rules WHERE owner_id = ? ORDER BY created_at, id`).bind(ownerId))).map(ruleOf), []);
    },
    async rule(ownerId: string, id: string): Promise<NoahSnsRule | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const row = await d.prepare(`SELECT ${RULE_COLUMNS} FROM noah_sns_rules WHERE owner_id = ? AND id = ?`).bind(ownerId, id).first<Row>(); return row ? ruleOf(row) : null; }, null);
    },
    /** そのアカウントの承認済みのルール（作った順）。 */
    async approvedRules(ownerId: string, provider: string, accountId: string): Promise<NoahSnsRule[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT ${RULE_COLUMNS} FROM noah_sns_rules WHERE owner_id = ? AND provider = ? AND account_id = ? AND state = 'approved' ORDER BY created_at, id`).bind(ownerId, provider, accountId))).map(ruleOf), []);
    },
    async createRule(input: { id: string; ownerId: string; provider: NoahSnsProvider; accountId: string; spec: NoahSnsRuleSpec; snapshotSha256: string }): Promise<NoahSnsRule> {
      return write(async () => {
        const now = clock(), d = db();
        const count = await d.prepare('SELECT count(*) AS total FROM noah_sns_rules WHERE owner_id = ?').bind(input.ownerId).first<{ total: number }>();
        if ((count?.total ?? 0) >= 50) throw new NoahAgentError('ルールは 50 個までです。使わないルールを消してください。', 409);
        await d.prepare(`INSERT INTO noah_sns_rules (${RULE_COLUMNS}) VALUES (?, ?, ?, ?, ?, 'draft', NULL, ?, NULL, 0, ?, ?, 1)`)
          .bind(input.id, input.ownerId, input.provider, input.accountId, JSON.stringify(input.spec), input.snapshotSha256, now, now).run();
        return (await api.rule(input.ownerId, input.id))!;
      });
    },
    /** 直す: 下書きに戻り、承認が消える。 */
    async editRule(ownerId: string, id: string, revision: number, input: { provider: NoahSnsProvider; accountId: string; spec: NoahSnsRuleSpec; snapshotSha256: string }): Promise<NoahSnsRule> {
      return write(async () => {
        const changed = await changeRule(id, (d) => d.prepare(`UPDATE noah_sns_rules SET provider = ?, account_id = ?, spec_json = ?, snapshot_sha256 = ?, state = 'draft', approval_json = NULL, pause_reason = NULL, updated_at = ?, revision = revision + 1 WHERE owner_id = ? AND id = ? AND revision = ?`)
          .bind(input.provider, input.accountId, JSON.stringify(input.spec), input.snapshotSha256, clock(), ownerId, id, revision));
        if (!changed) throw conflict();
        return (await api.rule(ownerId, id))!;
      });
    },
    /**
     * 状態と承認を変える（approve・pause・resume・stop・renew）。止めた時は、そのルールの待ちを終わりにする。
     * 動いていない所から動かした時は、承認に startedAt を書く（本体は、それより前に受けた物を送らない）。続ける（renew）時は、前の時刻のまま。
     */
    async setRuleState(ownerId: string, id: string, revision: number, patch: { state: NoahSnsRuleState; approval?: NoahSnsApproval | null; pauseReason?: string | null }): Promise<NoahSnsRule> {
      return write(async () => {
        const sets = ['state = ?', 'updated_at = ?', 'revision = revision + 1'], args: unknown[] = [patch.state, clock()];
        const approval = patch.approval ? JSON.stringify(patch.approval) : null;
        if (patch.state === 'approved') {
          sets.push(`approval_json = json_set(${patch.approval === undefined ? 'approval_json' : '?'}, '$.startedAt', CASE WHEN state = 'approved' THEN coalesce(json_extract(approval_json, '$.startedAt'), 0) ELSE ? END)`);
          args.push(...(patch.approval === undefined ? [] : [approval]), clock());
        } else if (patch.approval !== undefined) { sets.push('approval_json = ?'); args.push(approval); }
        if (patch.pauseReason !== undefined) { sets.push('pause_reason = ?'); args.push(patch.pauseReason); }
        if (!await changeRule(id, (d) => d.prepare(`UPDATE noah_sns_rules SET ${sets.join(', ')} WHERE owner_id = ? AND id = ? AND revision = ?`).bind(...args, ownerId, id, revision))) throw conflict();
        return (await api.rule(ownerId, id))!;
      });
    },
    async deleteRule(ownerId: string, id: string, revision: number): Promise<void> {
      return write(async () => {
        if (!await changeRule(id, (d) => d.prepare('DELETE FROM noah_sns_rules WHERE owner_id = ? AND id = ? AND revision = ?').bind(ownerId, id, revision))) throw conflict();
      });
    },
    /** 本体が止める（同じ失敗が続いた・期限が過ぎた）。本人の revision を比べず、今の状態が approved の時だけ変える。 */
    async systemSetRule(id: string, state: 'paused' | 'expired', reason: string): Promise<boolean> {
      return write(() => changeRule(id, (d) => d.prepare(`UPDATE noah_sns_rules SET state = ?, pause_reason = ?, updated_at = ?, revision = revision + 1 WHERE id = ? AND state = 'approved'`).bind(state, reason.slice(0, 80), clock(), id)));
    },
    async bumpSent(id: string): Promise<void> {
      await write(async () => db().prepare('UPDATE noah_sns_rules SET sent_count = sent_count + 1 WHERE id = ?').bind(id).run());
    },
    // ---------------- 出来事 ----------------
    /** 入れる。(provider, event_key) がもうあれば false（そこで終わる）。 */
    async insertEvent(input: { id: string; ownerId: string; provider: NoahSnsProvider; accountId: string; eventKey: string; kind: NoahSnsEventKind; actorId: string; targetRef: string; occurredAt: number; pendingCipher: string }): Promise<boolean> {
      return write(async () => (await db().prepare(`INSERT INTO noah_sns_events (id, owner_id, provider, account_id, event_key, kind, actor_id, target_ref, occurred_at, received_at, status, pending_cipher)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'received', ?) ON CONFLICT(provider, event_key) DO NOTHING`)
        .bind(input.id, input.ownerId, input.provider, input.accountId, input.eventKey.slice(0, 300), input.kind, input.actorId.slice(0, 200), input.targetRef.slice(0, 300), input.occurredAt, clock(), input.pendingCipher).run()).meta.changes > 0);
    },
    /** 待っていた行は、取った時に理由を retry にする（上限で待っている行に数えない）。処理を取る（取れた 1 つだけが送る。5 分たっても終わらない取り方は、取り直せる）。 */
    async claimEvent(id: string): Promise<{ record: NoahSnsEventRecord; pendingCipher: string | null; claimedAt: number } | null> {
      return write(async () => {
        const now = clock();
        const result = await db().prepare(`UPDATE noah_sns_events SET claimed_at = ?, skip_reason = CASE WHEN skip_reason IS NULL THEN NULL ELSE 'retry' END WHERE id = ? AND status = 'received' AND (claimed_at IS NULL OR claimed_at <= ?)`).bind(now, id, now - CLAIM_MS).run();
        if (!result.meta.changes) return null;
        const row = await db().prepare(`SELECT ${EVENT_COLUMNS}, pending_cipher FROM noah_sns_events WHERE id = ?`).bind(id).first<Row>();
        return row ? { record: eventOf(row), pendingCipher: (row.pending_cipher as string | null) ?? null, claimedAt: now } : null;
      });
    },
    /**
     * 送る所の印を書く（送る前）。processed_at は、そのルールの今までの印より必ず大きい値にする（D1 は 1 文ずつ順に動くので、印の順が決まる）。
     * 印を書いた後に earlierSends で数えるので、ほぼ同時の 2 つの出来事は、後に印を書いた方が必ず先の印を見る。
     */
    async markSending(id: string, ruleId: string): Promise<{ mark: number } | null> {
      return write(async () => {
        const now = clock();
        const result = await db().prepare(`UPDATE noah_sns_events SET status = 'sending', rule_id = ?, skip_reason = NULL, pending_cipher = NULL,
            processed_at = max(?, (SELECT coalesce(max(e.processed_at), 0) + 1 FROM noah_sns_events e WHERE e.rule_id = ? AND e.status IN ('sending', 'sent')))
          WHERE id = ? AND status = 'received'`).bind(ruleId, now, ruleId, id).run();
        if (!result.meta.changes) return null;
        const row = await db().prepare('SELECT processed_at FROM noah_sns_events WHERE id = ?').bind(id).first<Row>();
        return { mark: Number(row?.processed_at) };
      });
    },
    /** 自分より先の印（sending・sent）と、もう返事が出た行（DM だけを待つ行も）の数。同じ人は actorId と since（間隔の始まり）、1 日の上限は since（日の始まり）で数える。 */
    async earlierSends(input: { ruleId: string; id: string; mark: number; since: number; actorId?: string }): Promise<number> {
      return write(async () => Number((await db().prepare(`SELECT count(*) AS total FROM noah_sns_events WHERE rule_id = ? AND id <> ? AND (status IN ('sending', 'sent') OR ${HALF_SENT})
          AND ${SENT_AT} >= ? AND (processed_at < ? OR (processed_at = ? AND id < ?) OR reply_external_id IS NOT NULL)${input.actorId !== undefined ? ' AND actor_id = ?' : ''}`)
        .bind(input.ruleId, input.id, input.since, input.mark, input.mark, input.id, ...(input.actorId !== undefined ? [input.actorId] : [])).first<{ total: number }>())?.total ?? 0));
    },
    /** sending のまま止まった行（10 分）を failed（stuck）にする。 */
    async failStuck(markedBefore: number): Promise<number> {
      const d = readDb(); if (!d) return 0;
      return read(async () => (await d.prepare(`UPDATE noah_sns_events SET status = 'failed', error_code = 'stuck' WHERE status = 'sending' AND processed_at <= ?`).bind(markedBefore).run()).meta.changes, 0);
    },
    /** 終える（pending_cipher を消す）。送る所の印を書いた行は、印の順（processed_at）を変えない。 */
    async finishEvent(id: string, patch: { status: Exclude<NoahSnsEventStatus, 'received' | 'sending'>; ruleId?: string | null; skipReason?: string | null; sentReplyText?: string | null; sentDmText?: string | null; replyExternalId?: string | null; dmExternalId?: string | null; inboxRef?: string | null; errorCode?: string | null }): Promise<void> {
      await write(async () => db().prepare(`UPDATE noah_sns_events SET status = ?, processed_at = CASE WHEN status = 'sending' THEN processed_at ELSE ? END, rule_id = ?, skip_reason = ?, sent_reply_text = ?, sent_dm_text = ?, reply_external_id = ?, dm_external_id = ?, inbox_ref = ?, error_code = ?, pending_cipher = NULL WHERE id = ? AND status IN ('received', 'sending')`)
        .bind(patch.status, clock(), patch.ruleId ?? null, patch.skipReason?.slice(0, 40) ?? null, patch.sentReplyText ?? null, patch.sentDmText ?? null, patch.replyExternalId?.slice(0, 200) ?? null, patch.dmExternalId?.slice(0, 200) ?? null, patch.inboxRef?.slice(0, 200) ?? null, patch.errorCode?.slice(0, 60) ?? null, id).run());
    },
    /**
     * 待たせる（上限に当たった・本人の許可を待つ）。送っていない分を残し、retryAt を過ぎたら、受けた順に取り直せる。
     * claimed_at に次の時刻を入れるので、それまでは claimEvent も dueEvents も取らない。
     * 処理の間に、本人がルールを止めた・送信を止めた・外した時（revision が違う時）は、待たせずに false を返す。
     * 返事はもう出て、DM だけが残る行は、待つ間も、送った 1 回として上限に数える（HALF_SENT・SENT_AT）。
     * 自分が取った印（claimedAt。送る所の印を書いた後は mark）のままの時だけ書く。遅れた処理が、ほかの処理が送っている物を「待っている」に戻すと、2 通になるため。
     */
    async holdEvent(id: string, patch: { reason: NoahSnsHoldReason; ruleId: string; ruleRevision: number; accountRevision: number; claimedAt: number; mark: number | null; retryAt: number; pendingCipher: string; sentReplyText?: string | null; replyExternalId?: string | null }): Promise<boolean> {
      return write(async () => (await db().prepare(`UPDATE noah_sns_events SET status = 'received', processed_at = NULL, rule_id = ?, skip_reason = ?, claimed_at = ?, pending_cipher = ?, sent_reply_text = ?, reply_external_id = ? WHERE id = ? AND ${patch.mark === null ? "status = 'received' AND claimed_at = ?" : "status = 'sending' AND processed_at = ?"}
          AND EXISTS (SELECT 1 FROM noah_sns_rules r WHERE r.id = ? AND r.revision = ?)
          AND EXISTS (SELECT 1 FROM noah_sns_accounts a WHERE a.owner_id = noah_sns_events.owner_id AND a.provider = noah_sns_events.provider AND a.account_id = noah_sns_events.account_id AND a.revision = ?)`)
        .bind(patch.ruleId, patch.reason, patch.retryAt - CLAIM_MS, patch.pendingCipher, patch.sentReplyText ?? null, patch.replyExternalId?.slice(0, 200) ?? null, id, patch.mark ?? patch.claimedAt, patch.ruleId, patch.ruleRevision, patch.accountRevision).run()).meta.changes > 0);
    },
    /**
     * 外の会社の上限が続いている間、同じアカウントの上限の待ちを、1 つの文でまとめて先へ延ばす（1 件ずつ見に行かない）。
     * 受けた文を外せていないかもしれない行は、受けてから 24 時間より先へは延ばさない（その時刻に本体が見て、終えるか、外して待たせる）。
     * 24 時間より先の時刻を持つ行は、もう文を外してある（本体が、外せない物の時刻を 24 時間までにしている）。
     */
    async deferLimited(provider: string, accountId: string, retryAt: number): Promise<number> {
      const next = retryAt - CLAIM_MS, textFor = NOAH_SNS_LIMITS.pendingTtlMs - CLAIM_MS;
      return write(async () => (await db().prepare(`UPDATE noah_sns_events SET claimed_at = CASE WHEN claimed_at > received_at + ? THEN ? ELSE min(?, received_at + ?) END
        WHERE provider = ? AND account_id = ? AND status = 'received' AND skip_reason IN ('quota', 'budget') AND claimed_at < ? AND claimed_at <> received_at + ?`)
        .bind(textFor, next, next, textFor, provider, accountId, next, textFor).run()).meta.changes);
    },
    /** そのアカウントが、外の会社の上限で待っている間の、次に試す時刻。待っていなければ null。 */
    async limitedUntil(provider: string, accountId: string): Promise<{ at: number; reason: 'quota' | 'budget' } | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => {
        const row = await d.prepare(`SELECT claimed_at, skip_reason FROM noah_sns_events WHERE provider = ? AND account_id = ? AND status = 'received' AND skip_reason IN ('quota', 'budget') AND claimed_at > ? ORDER BY claimed_at DESC LIMIT 1`)
          .bind(provider, accountId, clock() - CLAIM_MS).first<Row>();
        return row ? { at: Number(row.claimed_at) + CLAIM_MS, reason: row.skip_reason === 'budget' ? 'budget' as const : 'quota' as const } : null;
      }, null);
    },
    /** 上限に当たって、まだ返していない人の数。 */
    async waitingPeople(ownerId: string): Promise<number> {
      const d = readDb(); if (!d) return 0;
      return read(async () => Number((await d.prepare(`SELECT count(*) AS total FROM (SELECT DISTINCT provider, account_id, actor_id FROM noah_sns_events WHERE owner_id = ? AND status = 'received' AND skip_reason IN ${LIMIT_HOLDS})`).bind(ownerId).first<{ total: number }>())?.total ?? 0), 0);
    },
    /**
     * 合図で処理する、今取れる物。アカウントごとに 1 件ずつ順番に取る（1 人の待ちが、ほかの人の返事を止めない）。同じ順番の中では、まだ試していない物が先。
     * アカウントの中は、受けた順。許可の待ち（と、途中で止まった物）は別の列にして、前に見た時刻の順に回す（待ちが多くても、全部を見に行ける）。
     * trustSource（任せ方の表の source）を渡すと、本人の答えがまだの出来事を外す。答えが出た・期限が過ぎた・段を「たずねる」から変えた・待った後にルールが変わった出来事は返す。
     */
    async dueEvents(receivedBefore: number, limit: number, trustSource?: string): Promise<string[]> {
      const d = readDb(); if (!d) return [];
      const now = clock();
      const find = async (source?: string) => (await all(d.prepare(`WITH due AS (
          SELECT id, provider, account_id, received_at, skip_reason IS NOT NULL AS tried, coalesce(skip_reason IN ('trust-wait', 'retry'), 0) AS asking,
            CASE WHEN skip_reason IN ('trust-wait', 'retry') THEN claimed_at ELSE received_at END AS place
          FROM noah_sns_events AS e WHERE status = 'received' AND received_at <= ? AND (claimed_at IS NULL OR claimed_at <= ?)${source ? ` AND NOT (${UNANSWERED})` : ''})
        SELECT id FROM (SELECT *, row_number() OVER (PARTITION BY provider, account_id, asking ORDER BY place, received_at, id) AS turn FROM due)
        ORDER BY turn, asking, tried, received_at, id LIMIT ?`).bind(receivedBefore, now - CLAIM_MS, ...(source ? [source, now] : []), limit))).map((row) => str(row.id));
      return read(async () => {
        // 任せ方の表がまだ無い時は、外さずに返す（任せ方の側が読めないので、送られずに待つ）。
        try { return await find(trustSource); } catch (error) { if (trustSource && error instanceof Error && /no such table: noah_trust_/u.test(error.message)) return find(); throw error; }
      }, []);
    },
    /**
     * 24 時間たった、処理の前の出来事の本文を消す（その出来事は「飛ばした（期限）」にする）。
     * 上限で待っている物は、受けた文を外してあるので、heldBefore まで残す（文を外せない物は、本体が 24 時間で終える）。
     */
    async purgePending(receivedBefore: number, heldBefore = receivedBefore): Promise<number> {
      const d = readDb(); if (!d) return 0;
      return read(async () => (await d.prepare(`UPDATE noah_sns_events SET status = 'skipped', skip_reason = 'expired', processed_at = ?, pending_cipher = NULL WHERE status = 'received' AND (received_at <= ? OR (received_at <= ? AND skip_reason IS NULL))`).bind(clock(), heldBefore, receivedBefore).run()).meta.changes, 0);
    },
    async sentSince(ruleId: string, since: number): Promise<number> {
      const d = readDb(); if (!d) return 0;
      return read(async () => Number((await d.prepare(`SELECT count(*) AS total FROM noah_sns_events WHERE rule_id = ? AND (status = 'sent' OR ${HALF_SENT}) AND ${SENT_AT} >= ?`).bind(ruleId, since).first<{ total: number }>())?.total ?? 0), 0);
    },
    async lastSentToActor(ruleId: string, actorId: string): Promise<number | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => num((await d.prepare(`SELECT max(${SENT_AT}) AS at FROM noah_sns_events WHERE rule_id = ? AND actor_id = ? AND (status = 'sent' OR ${HALF_SENT})`).bind(ruleId, actorId).first<Row>())?.at ?? null), null);
    },
    /** そのルールの、最後の送信の結果（送れた・失敗した）を新しい順に。 */
    async recentOutcomes(ruleId: string, limit: number): Promise<{ status: NoahSnsEventStatus; errorCode: string | null }[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT status, error_code FROM noah_sns_events WHERE rule_id = ? AND status IN ('sent', 'failed') ORDER BY processed_at DESC, id DESC LIMIT ?`).bind(ruleId, limit))).map((row) => ({ status: str(row.status) as NoahSnsEventStatus, errorCode: (row.error_code as string | null) ?? null })), []);
    },
    async listEvents(ownerId: string, limit = 50, before?: number): Promise<NoahSnsEventRecord[]> {
      const d = readDb(); if (!d) return [];
      return read(async () => (await all(d.prepare(`SELECT ${EVENT_COLUMNS} FROM noah_sns_events WHERE owner_id = ?${before ? ' AND received_at < ?' : ''} ORDER BY received_at DESC, id DESC LIMIT ?`).bind(ownerId, ...(before ? [before] : []), Math.min(Math.max(limit, 1), 100)))).map(eventOf), []);
    },
    async event(ownerId: string, id: string): Promise<NoahSnsEventRecord | null> {
      const d = readDb(); if (!d) return null;
      return read(async () => { const row = await d.prepare(`SELECT ${EVENT_COLUMNS} FROM noah_sns_events WHERE owner_id = ? AND id = ?`).bind(ownerId, id).first<Row>(); return row ? eventOf(row) : null; }, null);
    },
    /** 今日（日本の日付）送った数（ルールごと）。画面の一覧に出す。 */
    async sentTodayByRule(ownerId: string, since: number): Promise<Record<string, number>> {
      const d = readDb(); if (!d) return {};
      return read(async () => Object.fromEntries((await all(d.prepare(`SELECT rule_id, count(*) AS total FROM noah_sns_events WHERE owner_id = ? AND (status = 'sent' OR ${HALF_SENT}) AND ${SENT_AT} >= ? AND rule_id IS NOT NULL GROUP BY rule_id`).bind(ownerId, since))).map((row) => [str(row.rule_id), Number(row.total)])), {});
    },
    // ---------------- モデルの枠 ----------------
    /** 1 回分を取る。1 人の上限と全体の上限を、同じ文の中で数える（同時に来ても超えない）。取れなければ false。 */
    async reserveModel(day: string, ownerId: string, max: { mine: number; total: number }): Promise<boolean> {
      return write(async () => (await db().prepare(`INSERT INTO noah_sns_model_usage (day, owner_id, calls) SELECT ?, ?, 1
          WHERE (SELECT coalesce(sum(calls), 0) FROM noah_sns_model_usage WHERE day = ?) < ? AND (SELECT coalesce(sum(calls), 0) FROM noah_sns_model_usage WHERE day = ? AND owner_id = ?) < ?
          ON CONFLICT(day, owner_id) DO UPDATE SET calls = calls + 1`).bind(day, ownerId, day, max.total, day, ownerId, max.mine).run()).meta.changes > 0);
    },
  };
  return api;
}

/** 日本の日付（YYYY-MM-DD）と、その日の始まり（ミリ秒）。 */
export function noahSnsTokyoDay(ms: number): { day: string; start: number } {
  const shifted = ms + 9 * 3_600_000, startShifted = shifted - (((shifted % 86_400_000) + 86_400_000) % 86_400_000);
  return { day: new Date(startShifted).toISOString().slice(0, 10), start: startShifted - 9 * 3_600_000 };
}
