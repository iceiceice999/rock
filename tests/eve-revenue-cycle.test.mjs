import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { noahGenomeBook, noahGenomeVerify } from '../lib/noah-genome.ts';
import { cycle, setup, registration } from '../scripts/eve-revenue-cycle.mjs';

const view = {
  ownerScope: 'a',
  browserOwned: false,
  available: true,
  paused: false,
  reuseEnabled: true,
  revision: 1,
  consents: [{ version: PROFILE_CONSENT_VERSION, action: 'save' }],
  fields: { skills: 'Python', email: 'secret@example.org' },
};
const job = {
  request_id: '40',
  title: 'Python',
  category: '開発',
  visible_text: '毎朝の集計が必要です',
  displayed_budget: '10,000円',
};
const good =
  '課題 毎朝の集計が必要です。試作 ファイルを日付順に並べて読み込み、日付別の合計値を計算して前日の合計との比較表を書き出します。検収 合計を手計算と照合。提案 集計表を作ります。確認事項 列名は？';
function fixture() {
  const db = new DatabaseSync(':memory:');
  setup(db);
  const ctrl = new AbortController();
  return {
    db,
    ctrl,
    signal: ctrl.signal,
    profile: async () => registration(view),
    owner: registration(view).owner,
    turn: 0,
    discover: async () => [1, [job]],
    infer: async () => good,
  };
}
void test('registration limits skills to labels and requires current consent', () => {
  for (const patch of [
    { browserOwned: true },
    { paused: true },
    { available: false },
    { reuseEnabled: false },
    { consents: [] },
    { fields: {} },
  ])
    assert.throws(() => registration({ ...view, ...patch }));
  assert.deepEqual(registration(view).skills, ['code']);
  assert(!JSON.stringify(registration(view)).includes('secret'));
});
void test('builds a child, corrects a failed draft, verifies lineage and reuses the improved route', async () => {
  const opts = fixture();
  const calls = [];
  opts.infer = async (model, messages, signal, fields, operation) => {
    assert.equal(operation, calls.length === 1 ? 'revise' : 'code');
    assert.deepEqual(fields, ['課題', '試作', '検収', '提案', '確認事項']);
    assert.equal(model, 'qwen3:4b');
    assert(!JSON.stringify(messages).includes('secret'));
    calls.push(messages[0].content);
    return calls.length === 1 ? '不足' : good;
  };
  assert.equal((await cycle(opts)).saved, 1);
  assert.equal((await cycle(opts)).saved, 0);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /試作は40字/);
  const genomes = opts.db
    .prepare('SELECT genome FROM agents ORDER BY version')
    .all()
    .map((r) => JSON.parse(r.genome));
  assert.equal(genomes.length, 2);
  assert.deepEqual(
    noahGenomeVerify(genomes[1], noahGenomeBook(genomes).lookup),
    [],
  );
  assert.equal(
    opts.db.prepare('SELECT state FROM work').get().state,
    '本人確認待ち',
  );
  await cycle({
    ...opts,
    discover: async () => [1, [{ ...job, request_id: '41' }]],
  });
  assert.equal(calls[2], calls[1]);
  assert.equal(opts.db.prepare('SELECT count(*) AS n FROM agents').get().n, 2);
});
void test('stop, owner switch and revocation before save leave no output', async () => {
  for (const mode of ['stop', 'switch', 'pause', 'edit']) {
    const opts = fixture();
    opts.infer = async () => {
      if (mode === 'stop') opts.ctrl.abort();
      else
        opts.profile = async () =>
          registration({
            ...view,
            ...(mode === 'switch'
              ? { ownerScope: 'b' }
              : mode === 'pause'
                ? { paused: true }
                : { revision: 2 }),
          });
      return good;
    };
    await assert.rejects(cycle({ ...opts, profile: () => opts.profile() }));
    assert.equal(opts.db.prepare('SELECT count(*) AS n FROM work').get().n, 0);
    assert.equal(
      opts.db.prepare('SELECT count(*) AS n FROM agents').get().n,
      0,
    );
  }
});
void test('rejects unmatched or unpriced work and keeps a failed trial out of review', async () => {
  const opts = fixture();
  opts.discover = async () => [
    2,
    [
      { ...job, title: '動画編集' },
      { ...job, displayed_budget: '相談' },
    ],
  ];
  assert.equal((await cycle(opts)).saved, 0);
  await cycle({
    ...opts,
    discover: async () => [1, [job]],
    infer: async () => good + ' @mail',
  });
  const row = opts.db.prepare('SELECT * FROM work').get();
  assert.equal(row.state, '要再設計');
  assert.equal(row.result, null);
  assert.equal(opts.db.prepare('SELECT count(*) AS n FROM agents').get().n, 1);
});

void test('a stop that wins the database lock prevents both writes', async () => {
  const opts = fixture();
  await assert.rejects(
    cycle({
      ...opts,
      assertActive() {
        if (opts.db.isTransaction) throw Error('stopped');
      },
    }),
    /stopped/,
  );
  assert.equal(opts.db.prepare('SELECT count(*) AS n FROM work').get().n, 0);
  assert.equal(opts.db.isTransaction, false);
});
