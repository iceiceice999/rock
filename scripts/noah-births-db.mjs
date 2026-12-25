// 生まれの記録の台帳（作業票 201）の道具が使う、手元の SQLite（D1 と同じ形）。写し（noah-agent-births-backfill.mjs）と点検（noah-genome-check.mjs）が使う。
// 本番の D1 には、つながない。
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function openBirthsDb(path, { readOnly = false } = {}) {
  if (!path || !existsSync(path)) throw new Error('手元の DB の場所を --db=<ファイル> で渡してください。');
  const sql = new DatabaseSync(path, { readOnly });
  if (!sql.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='noah_agent_births'").get()) {
    sql.close();
    throw new Error('台帳の表がありません。先に drizzle/0123_noah_agent_births.sql を当ててください。');
  }
  return { sql, db: d1(sql), close: () => sql.close() };
}
function d1(sql) {
  return {
    prepare(query) {
      const statement = {
        query, args: [],
        bind(...args) { return { ...statement, args }; },
        async first() { return sql.prepare(query).get(...this.args) ?? null; },
        async all() { return { results: sql.prepare(query).all(...this.args) }; },
        async run() { return { meta: { changes: Number(sql.prepare(query).run(...this.args).changes) } }; },
      };
      return statement;
    },
    async batch(statements) {
      sql.exec('BEGIN IMMEDIATE');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        sql.exec('COMMIT');
        return results;
      } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
}
