// 外の Agent の登録申請（掲載の申請）で、審査が「載せない」と決めた時の状態の一致。監査（Codex チャット 215）の 3 番の「拒否時の状態一致」。
// 入力の不備・再送・重複は、前からある試験が確かめている（tests/sky-submission.test.mjs・tests/noah-publisher.test.mjs・tests/noah-agent-upload.test.mjs。
// どの試験かは docs/noah/launch-record.md の 4 章と、公開の判定の記録の 9 章）。ここは、拒否の後に、作者・審査・台帳・フィード・実行の入口が同じ状態を答える事だけ。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createNoahPublisherApi } from '../lib/noah-publisher.ts';
import { createNoahFeedApi } from '../lib/noah-feed.ts';
import { createSkyToolPackageDraft } from '../lib/sky-tool-package.ts';
import { skyToolPackageStore } from '../lib/sky-tool-package-store.ts';
import { parseSkyToolReview, skyToolReviewStore } from '../lib/sky-tool-review.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

const confirmations = { rights: true, pricing: true, sideEffects: true, tests: true };
/** 本番と同じ migration を、メモリの SQLite に流し、D1 の形（prepare・bind・first・all・run・batch）で包む。batch は 1 つの transaction。RETURNING の文は行を返す。 */
function fixture(t) {
  const sqlite = new DatabaseSync(':memory:'); t.after(() => sqlite.close());
  for (const file of ['0021_sites_schema_convergence.sql', '0036_noah_feed_preferences.sql']) sqlite.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), 'utf8'));
  const reads = (sql) => /^\s*(?:SELECT|WITH)\b/i.test(sql);
  const statement = (sql, args = []) => ({
    sql, args,
    bind: (...values) => statement(sql, values),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }),
  });
  const db = {
    prepare: (sql) => statement(sql),
    batch: async (statements) => {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map(({ sql, args }) => {
          if (reads(sql) || /\bRETURNING\b/i.test(sql)) { const rows = sqlite.prepare(sql).all(...args); return { results: rows, meta: { changes: reads(sql) ? 0 : rows.length } }; }
          return { results: [], meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } };
        });
        sqlite.exec('COMMIT');
        return results;
      } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  const authenticate = async (request) => { const user = request.headers.get('test-owner'); if (!user) throw new Error('UNAUTHORIZED'); return user; };
  return { sqlite, db, api: createNoahPublisherApi({ db, authenticate }), feed: createNoahFeedApi({ db, authenticate }), store: skyToolPackageStore(db), reviews: skyToolReviewStore(db) };
}
const draft = (name) => createSkyToolPackageDraft({ sourceKind: 'github', sourceUrl: `https://github.com/example/${name}`, developerName: 'Fixture', developerId: 'fixture', license: 'MIT' });
async function request(body, owner = 'alice', method = 'POST') {
  return new Request('https://noah.example/api/noah/publisher', { method: method === 'PATCH' ? 'PATCH' : 'POST', headers: { origin: 'https://noah.example', 'content-type': 'application/json', 'test-owner': owner, 'x-rock-owner-scope': await ownerScopeFor(owner) }, body: JSON.stringify(body) });
}
const listOf = async (api, owner = 'alice') => (await (await api.list(new Request('https://noah.example/api/noah/publisher', { headers: { 'test-owner': owner } }))).json()).packages;
const transition = (p, action, status = p.status) => ({ action, packageKey: p.packageKey, manifestSha256: p.manifestSha256, status });
const review = (p, decision) => parseSkyToolReview({
  packageKey: p.packageKey, manifestSha256: p.manifestSha256, decision,
  ...(decision === 'verified' ? { sourceRevision: 'a'.repeat(40), sourceSha256: 'b'.repeat(64), checks: { sourcePinned: true, rights: true, license: true, permissions: true, privacy: true, pricing: true, sandbox: true, outputQuality: true }, evidenceUrls: ['https://example.com/reviews/verify-1'] } : { evidenceUrls: ['https://example.com/reviews/reject-1'] }),
  notes: decision === 'verified' ? '固定sourceとSandbox結果を独立に確認しました。' : '権利の確認が取れないため、今回は掲載を見送ります。',
  expiresAt: null,
});
/** 審査の行の決定と、包みの状態の組（両方が同じ事を言っているか）。 */
const ledger = (f, key) => ({
  status: f.sqlite.prepare('SELECT status FROM sky_tool_packages WHERE package_key=?').get(key).status,
  decisions: f.sqlite.prepare('SELECT decision FROM sky_tool_package_reviews WHERE package_key=? ORDER BY reviewed_at, id').all(key).map((row) => row.decision),
});

void test('a rejected listing reads the same everywhere: owner, reviewer, registry, feed and runtime; a second decision or a resubmission cannot change it', async (t) => {
  const f = fixture(t);
  // 作者（alice）が保存して、審査に出す。
  const saved = (await (await f.api.create(await request({ manifest: draft('test-agent'), confirmations }))).json()).package;
  assert.equal((await f.api.transition(await request(transition(saved, 'submit'), 'alice', 'PATCH'))).status, 200);
  const submitted = (await listOf(f.api))[0];
  assert.equal(submitted.status, 'published_declared');

  // 審査が「載せない」と決めた。
  const rejected = await f.reviews.review('reviewer-1', review(submitted, 'rejected'));
  assert.deepEqual([rejected.package.status, rejected.package.installable, rejected.review.decision], ['rejected', false, 'rejected']);
  // どこから見ても、同じ「載せない」: 作者の一覧・審査の記録・台帳の行・公開の台帳・フィード・実行の入口。
  const owned = (await listOf(f.api))[0];
  assert.deepEqual([owned.status, owned.installable], ['rejected', false]);
  assert.deepEqual((await f.reviews.list(saved.packageKey)).map((row) => row.decision), ['rejected']);
  assert.deepEqual(ledger(f, saved.packageKey), { status: 'rejected', decisions: ['rejected'] });
  assert.deepEqual(await f.store.listRegistry({ packageKey: saved.packageKey }), []);
  assert.deepEqual(await f.store.listRegistry({ forTimeline: true }), []);
  assert.equal(await f.store.verifiedRegistryPackage(saved.packageKey, saved.manifestSha256), null);
  assert.equal((await (await f.feed.get(new Request('https://noah.example/api/noah/feed'))).json()).entries.length, 0);
  // ほかの人には、作者の一覧にも出ない。
  assert.deepEqual(await listOf(f.api, 'bob'), []);

  // 別の審査者が、後から「載せる」と決めようとしても、変えられない（状態も、審査の記録も、そのまま）。同じ拒否の送り直しも、2 行目を作らない。
  await assert.rejects(f.reviews.review('reviewer-2', review(submitted, 'verified')), (error) => error.status === 409 && /現在の状態からこの審査結果へ変更できません/.test(error.message));
  await assert.rejects(f.reviews.review('reviewer-1', review(submitted, 'rejected')), (error) => error.status === 409);
  assert.deepEqual(ledger(f, saved.packageKey), { status: 'rejected', decisions: ['rejected'] });

  // 作者が同じ版を出し直しても、通らない（古い画面の「保存済み」から送っても、今の「載せない」から送っても）。同じ仕様を保存し直しても、状態は戻らない。
  for (const status of ['submitted', 'rejected']) {
    const resubmitted = await f.api.transition(await request(transition(owned, 'submit', status), 'alice', 'PATCH'));
    assert.equal(resubmitted.status, 409, status);
  }
  const again = (await (await f.api.create(await request({ manifest: draft('test-agent'), confirmations }))).json()).package;
  assert.deepEqual([again.packageKey, again.status], [saved.packageKey, 'rejected']);
  assert.deepEqual(ledger(f, saved.packageKey), { status: 'rejected', decisions: ['rejected'] });
  assert.equal(await f.store.verifiedRegistryPackage(saved.packageKey, saved.manifestSha256), null);

  // 同じ時に「載せる」と「載せない」が届いても、通るのは 1 つだけ。包みの状態と、残った審査の記録は、同じ決定を言う。
  const second = (await (await f.api.create(await request({ manifest: draft('second-agent'), confirmations }))).json()).package;
  assert.equal((await f.api.transition(await request(transition(second, 'submit'), 'alice', 'PATCH'))).status, 200);
  const pending = (await listOf(f.api)).find((item) => item.packageKey === second.packageKey);
  const attempts = await Promise.allSettled([f.reviews.review('reviewer-1', review(pending, 'rejected')), f.reviews.review('reviewer-2', review(pending, 'verified'))]);
  assert.deepEqual(attempts.map((attempt) => attempt.status).sort(), ['fulfilled', 'rejected']);
  const won = attempts.find((attempt) => attempt.status === 'fulfilled').value;
  const after = ledger(f, second.packageKey);
  assert.deepEqual(after, { status: won.package.status, decisions: [won.review.decision] });
  assert.equal(won.package.status === 'verified', !!(await f.store.verifiedRegistryPackage(second.packageKey, second.manifestSha256)), '公開の台帳も、同じ決定を言う');
  assert.equal((await listOf(f.api)).find((item) => item.packageKey === second.packageKey).status, after.status);
});
