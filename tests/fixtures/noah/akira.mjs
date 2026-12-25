// アキラ決済（task 211）の試験の台。表の下書き docs/contracts/noah-akira-v1.sql を、メモリの SQLite に流し、D1 の形（prepare・bind・first・all・run・batch）で包む。
// batch は 1 回 50 文・1 文 100 個の値まで（D1 の上限と同じ）。hooks.failBatch が真を返す batch は、途中で失敗させる。
// options.tables = false で、表の無い DB を作る（閉の試験）。options.rules・options.realm・options.flags で設定を変える。
// 売り場（task 222）は options.market（NOAH_MARKET_RULES の JSON）と options.agentFacts（Agent の外の記録の偽物）。
// options.support（応援。作業票 284）は { open, pool }。
// options.portDaySeed で、寄港日の種を変える（null は種が無い環境）。options.portDayTable = false で、控えの表が無い環境。options.onCapReached は、後払いの上限の知らせの口。
// options.titleControl = true で、売り買いの終わりに運用の権限を渡す（task 223 の段 2。包みなどの表は、試験が自分で作る）。
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createNoahAkiraApi } from '../../../lib/noah-akira-api.ts';
import { createNoahAkiraStore } from '../../../lib/noah-akira-store.ts';
import { akiraRulesForTest, parseAkiraRules } from '../../../lib/noah-akira-config.ts';
import { parseNoahMarketRules } from '../../../lib/noah-market-config.ts';
import { PORT_DAY_ROWS, PORT_DAY_SEED, PORT_DAY_SQL } from './port-day.mjs';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../../../lib/owner-intent.ts';

/** 2026-12-05 12:00（日本時間）。今の月は 2026-12。締められるのは 2026-11 まで。 */
export const NOW = Date.UTC(2026, 11, 5, 3);
export const REVIEWER = 'operator-1';
export const AKIRA_SQL = readFileSync(new URL('../../../docs/contracts/noah-akira-v1.sql', import.meta.url), 'utf8');

/** P4・P5 の見本の設定（作者の分を見るため、会社の率 0・決済の実費は作者）。 */
export const SAMPLE_RULES = JSON.stringify({ takeBps: 0, pspBearer: 'creator' });

export function akiraFixture(t, options = {}) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  if (options.tables !== false) sql.exec(AKIRA_SQL.replaceAll('--> statement-breakpoint', ''));
  if (options.portDayTable !== false) sql.exec(PORT_DAY_SQL + (options.portDayRows === false ? '' : PORT_DAY_ROWS));
  const hooks = {};
  const batches = [];
  const wrap = (query, args = []) => ({
    query,
    args,
    bind(...values) {
      if (values.length > 100) throw Error('D1 binding limit');
      return wrap(query, values);
    },
    async first() { return sql.prepare(query).get(...args) ?? null; },
    async all() { return { results: sql.prepare(query).all(...args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(query).run(...args).changes) } }; },
  });
  const db = {
    prepare: (query) => wrap(query),
    async batch(statements) {
      if (statements.length > 50) throw Error('D1 batch limit');
      batches.push(statements.length);
      sql.exec('BEGIN');
      try {
        const results = [];
        for (const [index, statement] of statements.entries()) {
          if (hooks.failBatch?.(batches.length, index, statement.query)) throw Error('Synthetic batch failure');
          results.push(await statement.run());
        }
        sql.exec('COMMIT');
        return results;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
  };
  let clock = options.now ?? NOW, ids = 0;
  // options.testRules は、昔の率（10%・3%・買い手払い）の計算を確かめる時だけ使う（設定では変えられない）。
  const rules = options.testRules ? akiraRulesForTest(options.testRules) : parseAkiraRules(options.rules);
  const realm = options.realm ?? 'test';
  const deps = {
    db,
    now: () => clock,
    rules,
    ...(options.onCapReached ? { onCapReached: options.onCapReached } : {}),
    // 寄港日の種。options.portDaySeed: null で、種の無い環境を作る。
    portDaySeed: options.portDaySeed === undefined ? PORT_DAY_SEED : options.portDaySeed,
    uuid: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
  };
  const flags = options.flags ?? { open: options.open ?? true, realm, merchant: null };
  const api = createNoahAkiraApi({
    ...deps,
    authenticate: async (request) => {
      const user = request.headers.get('x-test-user');
      if (!user) throw Error('UNAUTHORIZED');
      return user;
    },
    reviewers: [REVIEWER],
    flags,
    stripe: options.stripe ?? null,
    market: parseNoahMarketRules(options.market),
    agentFacts: options.agentFacts ?? null,
    titleControl: options.titleControl === true,
    ...(options.support ? { support: options.support } : {}),
  });
  async function call(who, method, query = '', body, headers = {}) {
    const base = { origin: 'https://noah.test', 'content-type': 'application/json' };
    if (who) {
      base['x-test-user'] = who;
      base[OWNER_SCOPE_HEADER] = await ownerScopeFor(who);
    }
    const init = { method, headers: { ...base, ...headers } };
    if (method !== 'GET' && body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
    const response = await api(new Request(`https://noah.test/api/noah/akira${query}`, init));
    return { status: response.status, body: await response.json() };
  }
  const post = (who, body, headers) => call(who, 'POST', '', body, headers);
  const operator = (body) => post(REVIEWER, body);
  const store = createNoahAkiraStore({ ...deps, realm });
  /** 支払い方法を、試験の中だけで直接書く（登録の入口は task 213）。 */
  function method(owner, label = 'Visa 4242') {
    const at = clock;
    sql.prepare(`INSERT INTO noah_akira_people (realm, owner_id, offset_opt, monthly_cap_minor, payer_ref, method_ref, method_label, payer_terms, payer_agreed_at, created_at, updated_at)
      VALUES (?, ?, 1, 0, 'cus_test_1', 'pm_test_1', ?, 'akira-payer-2', ?, ?, ?)
      ON CONFLICT(realm, owner_id) DO UPDATE SET payer_ref='cus_test_1', method_ref='pm_test_1', method_label=excluded.method_label, payer_terms='akira-payer-2', payer_agreed_at=excluded.payer_agreed_at`)
      .run(realm, owner, label, at, at, at);
  }
  /** 全部の口の残高（posted だけ）。 */
  function balances() {
    const rows = sql.prepare(`SELECT account, SUM(delta) AS balance FROM (
      SELECT m.to_account AS account, m.amount_minor AS delta FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id WHERE e.state='posted'
      UNION ALL SELECT m.from_account, -m.amount_minor FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id WHERE e.state='posted'
    ) GROUP BY account`).all();
    return Object.fromEntries(rows.map(row => [row.account, Number(row.balance)]));
  }
  return { sql, db, deps, hooks, batches, flags, rules, call, post, operator, store, method, balances, advance: (ms) => { clock += ms; } };
}
