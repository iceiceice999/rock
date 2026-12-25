// 負の台帳の試験の台。本番と同じ migration（0103）を、メモリの SQLite に流し、D1 の形（prepare・bind・all・run・batch）で包む。
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export const PAIN_SQL = readFileSync(new URL('../../../drizzle/0103_noah_pain_records.sql', import.meta.url), 'utf8');

/** queries に、実行した文が順に入る。hooks.fail が真を返す文は失敗させる。options.table: false で、表をまだ足していない DB になる。 */
export function painDatabase(t, options = {}) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  if (options.table !== false) sql.exec(PAIN_SQL.replaceAll('--> statement-breakpoint', ''));
  const queries = [], hooks = {};
  const execute = (query, act) => {
    queries.push(query);
    if (hooks.fail?.(query)) throw Error('Synthetic D1 failure');
    return act(sql.prepare(query));
  };
  const db = {
    prepare(query) {
      const statement = {
        args: [],
        bind(...args) {
          if (args.length > 100) throw Error('D1 binding limit');
          return { ...statement, args };
        },
        async all() { return { results: execute(query, (row) => row.all(...this.args)).map((row) => ({ ...row })) }; },
        async run() { return { meta: { changes: Number(execute(query, (row) => row.run(...this.args)).changes) } }; },
      };
      return statement;
    },
    async batch(statements) {
      if (statements.length > 50) throw Error('D1 batch limit');
      sql.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        sql.exec('COMMIT');
        return results;
      } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  const count = () => sql.prepare('SELECT count(*) AS n FROM noah_pain_records').get().n;
  return { sql, db, queries, hooks, count };
}
