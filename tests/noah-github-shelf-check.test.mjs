// 棚の GitHub の物の公開の状態を読む（task 146。scripts/noah-github-shelf-check.mjs）。通信しない所だけを試す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { noahGithubBatches, noahGithubRepository, noahGithubSearchFailure, noahGithubShelfKind } from '../scripts/noah-github-shelf-check.mjs';

void test('棚の URL から「持ち主/名前」を取り出す。github.com の物だけ', () => {
  assert.equal(noahGithubRepository('https://github.com/ntegrals/10x'), 'ntegrals/10x');
  assert.equal(noahGithubRepository('https://github.com/owner/repo/tree/main/packages/agent'), 'owner/repo');
  assert.equal(noahGithubRepository('https://github.com/owner/repo.git'), 'owner/repo');
  assert.equal(noahGithubRepository('https://github.com/owner/repo#readme'), 'owner/repo');
  assert.equal(noahGithubRepository('https://docs.github.com/en/copilot'), null);
  assert.equal(noahGithubRepository('https://huggingface.co/spaces/a/b'), null);
  assert.equal(noahGithubRepository('https://github.com/owner'), null);
  assert.equal(noahGithubRepository(null), null);
});

void test('検索の 1 回は 256 文字より短く、全部の物が 1 回ずつ入る', () => {
  const repositories = Array.from({ length: 50 }, (_, i) => `owner-${i}/some-fairly-long-repository-name-${i}`);
  const batches = noahGithubBatches([...repositories, repositories[0]]);
  for (const batch of batches) assert.ok(batch.map((repository) => `repo:${repository}`).join(' ').length <= 230);
  assert.deepEqual(batches.flat(), repositories);
  assert.deepEqual(noahGithubBatches([]), []);
});

void test('分け方: 見つからない・保存済み・1 年以上更新が無い・更新がある', () => {
  const now = Date.parse('2026-12-04T00:00:00Z');
  assert.equal(noahGithubShelfKind(null, now), 'missing');
  assert.equal(noahGithubShelfKind({ archived: true, pushed_at: '2026-12-01T00:00:00Z' }, now), 'archived');
  assert.equal(noahGithubShelfKind({ archived: false, pushed_at: '2025-11-01T00:00:00Z' }, now), 'stale');
  assert.equal(noahGithubShelfKind({ archived: false, pushed_at: '2026-06-01T00:00:00Z' }, now), 'active');
  assert.equal(noahGithubShelfKind({ archived: false, pushed_at: null }, now), 'stale', '更新の日が分からない物は、新しいと数えない');
});

void test('読めなかった物を、見つからないと数えない（GitHub の 422 だけが「無い・見えない」）', () => {
  assert.equal(noahGithubSearchFailure('gh: Validation Failed (HTTP 422)'), 'missing');
  assert.equal(noahGithubSearchFailure('builtin injection failed (github)gh: HTTP 502'), 'unread');
  assert.equal(noahGithubSearchFailure('gh: Bad credentials (HTTP 401)'), 'unread');
  assert.equal(noahGithubSearchFailure('error connecting to api.github.com'), 'unread');
  assert.equal(noahGithubSearchFailure(undefined), 'unread');
});
