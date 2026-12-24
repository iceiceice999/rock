import { automationId, automationStore, type AutomationDb, type AutomationRecord } from './noah-automation-store.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { guardNotices, type GuardNotice } from './noah-scam-guard.ts';
import { workspaceDigest } from './noah-workspace.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';

type Alert = { kind: GuardNotice; at: number; seen: number | null; earlier: { kind: GuardNotice; at: number }[] };
type Pair = { key: string; label: string; expires: number; active: boolean; latest: Alert | null; lastPush: number };
type Row = AutomationRecord<Pair>;
type Entry = { user_id: string; row: Row };
export type GuardPair = Omit<Pair, 'lastPush' | 'label'> & { id: string; check: string; label?: string; expired: boolean };
export type GuardView = { ownerScope: string; code: string; received: GuardPair | null; watching: GuardPair[] };
const reply = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});
const reject = (message = '連絡の設定を読み直してください。', status = 409): never => { throw new NoahAgentError(message, status); };
const pairId = (code: string) => automationId('scam-guard/invite/' + code);
const codeFor = async (user: string) => (await workspaceDigest('scam-guard/recipient/' + user)).slice(0, 32);
const checkFor = async (user: string, key: string) => (await workspaceDigest('scam-guard/check/' + user + '/' + key)).slice(0, 10).toUpperCase();
const unavailable = 'この招待は利用できません。設定を読み直してください。';

export function createScamGuardApi(deps: {
  db: AutomationDb;
  authenticate: (request: Request) => Promise<string>;
  notify: (guardian: string, source: string) => Promise<void>;
  now?: () => number;
}) {
  const now = deps.now ?? Date.now;
  const store = automationStore<Pair>(deps.db, 'scam-guard', now);
  // 受取側から探す時の id は必ず認証済みの自分から作る。クライアントの送り先指定は受けない。
  async function incoming(id: string): Promise<Entry | null> {
    const hit = await deps.db.prepare("SELECT user_id,payload FROM work_jobs WHERE id=? AND json_extract(payload,'$.templateId')='noah-automation' AND json_extract(payload,'$.noahAutomation.kind')='scam-guard'")
      .bind(id).first<{ user_id: string; payload: string }>();
    return hit ? { user_id: hit.user_id, row: JSON.parse(hit.payload) as Row } : null;
  }
  async function present(user: string, row: Row, mine: boolean): Promise<GuardPair> {
    const { key, label, expires, active, latest } = row.noahAutomation.value;
    return { id: row.id, key, expires, expired: !active && expires <= now(), active, latest, check: mine || active ? await checkFor(user, key) : '', ...(mine ? { label } : {}) };
  }
  async function write({ user_id, row }: Entry, value: Pair | null) {
    // 解除し、同じ宛先に新しく招待した時も、旧画面の許可・通知・解除を通さない。
    const where = " WHERE id=? AND user_id=? AND revision=? AND json_extract(payload,'$.noahAutomation.value.key')=?";
    const args = [row.id, user_id, row.revision, row.noahAutomation.value.key];
    const next = { ...row, revision: row.revision + 1, updatedAt: new Date(now()).toISOString(), noahAutomation: { ...row.noahAutomation, value } };
    const result = value
      ? await deps.db.prepare('UPDATE work_jobs SET payload=?,revision=?,updated_at=?' + where).bind(JSON.stringify(next), next.revision, next.updatedAt, ...args).run()
      : await deps.db.prepare('DELETE FROM work_jobs' + where).bind(...args).run();
    if (result.meta.changes !== 1) reject();
  }

  return async function handle(request: Request) {
    try {
      const user = await deps.authenticate(request);
      const scope = await ownerScopeFor(user), code = await codeFor(user), id = await pairId(code);
      if (request.method === 'GET') {
        const [entry, rows] = await Promise.all([incoming(id), store.list(user)]);
        const view: GuardView = {
          ownerScope: scope, code, received: entry ? await present(entry.user_id, entry.row, false) : null,
          watching: await Promise.all(rows.map(row => present(user, row, true))),
        };
        return reply(view);
      }
      if (request.method !== 'POST') return reply({}, 405);
      if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site') return reply({}, 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== scope) return reply({ error: 'アカウントが変わりました。再読み込みしてください。' }, 409);
      if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply({}, 415);
      const raw = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 1024)));
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return reply({}, 400);
      const body = raw as Record<string, unknown>;
      const only = (...fields: string[]) => {
        if (Object.keys(body).some(k => k !== 'action' && !fields.includes(k))) reject('入力を確認してください。', 400);
      };
      if (body.action === 'invite') {
        only('code', 'label');
        if (typeof body.code !== 'string' || !/^[a-f0-9]{32}$/.test(body.code) || body.code === code ||
            typeof body.label !== 'string' || !/^[\p{L}\p{N}ー ・]{1,20}$/u.test(body.label) || !body.label.trim()) return reply({ error: '相手の受取番号と呼び名を確認してください。' }, 400);
        const target = await pairId(body.code);
        const pair: Pair = { key: crypto.randomUUID(), label: body.label.trim(), active: false, expires: now() + 86400000, latest: null, lastPush: 0 };
        const row = await store.create(user, store.record(target, pair, '詐欺チェックの連絡設定'), 20);
        if (row?.noahAutomation.value.key !== pair.key) reject('招待できません。既存の設定を解除するか、受取番号を確認してください。');
        return reply({ ok: true }, 201);
      }
      if (body.action === 'remove' || body.action === 'seen') {
        only('id', 'key', ...(body.action === 'seen' ? ['at'] : []));
        const row = typeof body.id === 'string' ? await store.get(user, body.id) : null;
        if (!row || row.noahAutomation.value.key !== body.key) return reply({ error: unavailable }, 404);
        const p = row.noahAutomation.value;
        if (body.action === 'remove') await write({ user_id: user, row }, null);
        else {
          if (!p.latest || p.latest.at !== body.at) return reply({ error: '新しい連絡を確認してください。' }, 409);
          await write({ user_id: user, row }, { ...p, latest: { ...p.latest, seen: now(), earlier: [] } });
        }
        return reply({ ok: true });
      }
      if (!['accept', 'leave', 'alert'].includes(String(body.action))) return reply({}, 400);
      only('key', ...(body.action === 'alert' ? ['kind'] : body.action === 'accept' ? ['check'] : []));
      const entry = await incoming(id);
      if (!entry || entry.row.noahAutomation.value.key !== body.key) return reply({ error: unavailable }, 404);
      const p = entry.row.noahAutomation.value;
      if (body.action === 'leave') {
        await write(entry, null);
        return reply({ ok: true });
      }
      if (body.action === 'accept') {
        if (p.active || p.expires <= now() || body.check !== await checkFor(entry.user_id, p.key)) reject(unavailable);
        await write(entry, { ...p, active: true });
        return reply({ ok: true });
      }
      if (body.action !== 'alert' || typeof body.kind !== 'string' || !Object.hasOwn(guardNotices, body.kind)) return reply({}, 400);
      if (!p.active) reject(unavailable);
      const kind = body.kind as GuardNotice, at = Math.max(now(), (p.latest?.at ?? 0) + 1);
      // 試験で未確認の警告を隠さない。連打は束ねるが、テスト直後の本物の警告は通す。
      if (p.latest && !p.latest.seen && (kind === 'test' || (p.latest.kind === kind && at - p.latest.at < 60000))) {
        return reply({ recorded: false, pending: true });
      }
      // 未確認の種類を一つずつ残す。種類は固定なので、連打しても記録は際限なく増えない。
      const earlier = p.latest && !p.latest.seen
        ? [{ kind: p.latest.kind, at: p.latest.at }, ...p.latest.earlier].filter(item => item.kind !== 'test' && item.kind !== kind)
        : [];
      const push = !p.lastPush || at - p.lastPush >= 60000 || (p.latest?.kind === 'test' && kind !== 'test')
        || (kind === 'sent' && !earlier.some(item => item.kind === 'sent') && p.latest?.kind !== 'sent');
      await write(entry, { ...p, latest: { kind, at, seen: null, earlier }, lastPush: push ? at : p.lastPush });
      // 端末通知は空。受信箱の保存と、本人の確認を区別する。
      if (push) {
        const fresh = await store.get(entry.user_id, id);
        if (fresh?.noahAutomation.value.key === p.key && fresh.noahAutomation.value.lastPush === at) {
          try { await deps.notify(entry.user_id, 'guard-' + crypto.randomUUID()); } catch { /* 受信箱に残る */ }
        }
      }
      return reply({ recorded: true });
    } catch (error) {
      if (error instanceof NoahAgentError) return reply({ error: error.status === 413 ? '入力が長すぎます。' : error.message }, error.status);
      if (error instanceof SyntaxError) return reply({}, 400);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return reply({ error: '連絡機能はサインイン後に利用できます。' }, 401);
      return reply({ error: '連絡を確認できません。いつもの番号で直接連絡してください。' }, 503);
    }
  };
}
