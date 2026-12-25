// 定期便の台帳（task 124）の試験の台。本番と同じ migration（0055・0071・0102・0110）を、メモリの SQLite に流し、D1 の形（prepare・bind・first・all・run・batch）で包む。
// batch は 1 回 50 文・1 文 100 個の値まで（D1 の上限と同じ）。hooks.failBatch が真を返す batch は、途中で失敗させる（締めの途中で止まった時の試験）。
// options.migrations で流す migration を選べる（表が足りない時の試験）。options.arkChildren で、こどもの Ark を締めの人数に足す（作業票 286）。options.flags で、切り替えの読み方（parseNoahTeikibinFlags の結果）をそのまま渡せる。
import { PORT_DAY_ROWS, PORT_DAY_SEED, PORT_DAY_SQL } from './port-day.mjs';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createNoahTeikibinApi } from '../../../lib/noah-teikibin-api.ts';
import { createNoahTeikibinStore } from '../../../lib/noah-teikibin-store.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../../../lib/owner-intent.ts';

/** 2026-12-05 12:00（日本時間）。今の月は 2026-12。締められるのは 2026-11 まで。 */
export const NOW = Date.UTC(2026, 11, 5, 3);
// 試験だけの鍵（32 文字以上の決まりを満たす、意味の無い値）。
export const KEY = 'teikibin-'.repeat(5);
export const REVIEWER = 'operator-1';

export const TEIKIBIN_MIGRATIONS = ['0055_noah_teikibin.sql', '0071_noah_teikibin_consents.sql', '0102_noah_income_evidence.sql', '0110_noah_teikibin_sent.sql'];

export function teikibinFixture(t, options = {}) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  for (const name of options.migrations ?? TEIKIBIN_MIGRATIONS) {
    sql.exec(readFileSync(new URL(`../../../drizzle/${name}`, import.meta.url), 'utf8').replaceAll('--> statement-breakpoint', ''));
  }
  if (options.portDayTable !== false) sql.exec(PORT_DAY_SQL + (options.portDayRows === false ? '' : PORT_DAY_ROWS));
  const hooks = {};
  const batches = [];
  const db = {
    prepare(query) {
      const statement = {
        query,
        args: [],
        bind(...args) {
          if (args.length > 100) throw Error('D1 binding limit');
          return { ...statement, args };
        },
        async first() { return sql.prepare(query).get(...this.args) ?? null; },
        async all() { return { results: sql.prepare(query).all(...this.args) }; },
        async run() { return { meta: { changes: Number(sql.prepare(query).run(...this.args).changes) } }; },
      };
      return statement;
    },
    async batch(statements) {
      if (statements.length > 50) throw Error('D1 batch limit');
      batches.push(statements.length);
      sql.exec('BEGIN');
      try {
        const results = [];
        for (const [index, statement] of statements.entries()) {
          if (hooks.failBatch?.(batches.length, index)) throw Error('Synthetic batch failure');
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
  let clock = options.now ?? NOW, ids = 0, seed = 7;
  const deps = {
    db,
    now: () => clock,
    uuid: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
    // 決まった並びの乱数（受け取り番号が、試験ごとに同じになる）。
    random: (size) => Uint8Array.from({ length: size }, () => ((seed = (seed * 1103515245 + 12345) % 2147483648) >>> 16) & 255),
    // こどもの Ark（作業票 286）を締めの人数に足すか。渡さない時は、今までどおり閉じている。
    // 寄港日の種。options.portDaySeed: null で、種の無い環境を作る。
    portDaySeed: options.portDaySeed === undefined ? PORT_DAY_SEED : options.portDaySeed,
    ...(options.arkChildren ? { arkChildren: true } : {}),
  };
  const flags = options.flags ?? { open: options.open ?? true, key: options.key === undefined ? KEY : options.key, warnings: [] };
  const api = createNoahTeikibinApi({
    ...deps,
    authenticate: async (request) => {
      const user = request.headers.get('x-test-user');
      if (!user) throw Error('UNAUTHORIZED');
      return user;
    },
    reviewers: [REVIEWER],
    flags,
  });
  /** 入口を呼ぶ。who が null なら未サインイン。headers で、Origin・本人の印・形を上書きできる。 */
  async function call(who, method, query = '', body, headers = {}) {
    const base = { origin: 'https://noah.test', 'content-type': 'application/json' };
    if (who) {
      base['x-test-user'] = who;
      base[OWNER_SCOPE_HEADER] = await ownerScopeFor(who);
    }
    const init = { method, headers: { ...base, ...headers } };
    if (method !== 'GET' && body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
    const response = await api(new Request(`https://noah.test/api/noah/teikibin${query}`, init));
    const type = response.headers.get('content-type') ?? '';
    if (type.includes('json')) return { status: response.status, type, body: await response.json() };
    // 文字に直す時に BOM は消えるので、先頭の 3 byte を別に見せる。
    const bytes = new Uint8Array(await response.arrayBuffer());
    return { status: response.status, type, bom: bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf, body: new TextDecoder().decode(bytes) };
  }
  const post = (who, body, headers) => call(who, 'POST', '', body, headers);
  // 画面と同じく、入金の記録には入金の元（origin）と会社の売上の確かめを添える。元を試す試験は、origin を自分で渡す（undefined を渡せば、付けずに送る）。
  const operator = (body) => post(REVIEWER, ['entry', 'correction'].includes(body.action) && body.kind === 'income' && !('origin' in body) ? { companyRevenue: true, ...body, origin: 'product_price' } : body);
  /** 申し込んで、確かめる。返すのは受け取り番号。 */
  async function member(owner, identity = `0001-${owner}-1234567`) {
    const joined = await post(owner, { action: 'join' });
    const code = joined.body.person.code;
    const verified = await operator({ action: 'verify', code, method: 'bank_account', identity });
    if (verified.status !== 200) throw Error(`verify failed: ${JSON.stringify(verified.body)}`);
    return code;
  }
  /** 締めの下書きを見て、そのまま締める。 */
  async function close(month, params = {}) {
    const p = { form: 'cash', reserve: 0, dividend: 5000, price: null, ...params };
    const query = `?${new URLSearchParams({ preview: month, form: p.form, reserve: String(p.reserve), dividend: String(p.dividend), ...(p.price === null ? {} : { price: String(p.price) }) })}`;
    const preview = await call(REVIEWER, 'GET', query);
    if (preview.status !== 200) return preview;
    return operator({ action: 'close', month, form: p.form, reserveBps: p.reserve, dividendBps: p.dividend, planPrice: p.price, digest: preview.body.digest });
  }
  const store = createNoahTeikibinStore(deps);
  return { sql, db, deps, hooks, batches, flags, call, post, operator, member, close, store, advance: (ms) => { clock += ms; }, goto: (ms) => { clock = ms; } };
}
