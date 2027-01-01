import test from 'node:test';
import assert from 'node:assert/strict';
import { examples, run } from './evidence.mjs';

const ctx = { now: '2027-01-01T00:00:00.000Z', runId: 'test-run' };

test('04 keeps provided text grounded, versions, duplicates, and contradictions', async () => {
  const state = {};
  const result = await run('04', {
    materials: [
      { id: 'a', title: '履歴', version: '1.0', publicationDate: '2027-01-01', state: 'publicly-accessible', body: '機能Xを追加した。', claims: ['機能Xを追加した'] },
      { id: 'b', title: '旧マニュアル', version: '0.9', publicationDate: '2026-12-01', state: 'url-only', body: '機能Xは旧版にもある。', url: 'https://example.invalid/b' },
      { id: 'c', title: '転載', version: '1.0', publicationDate: '2027-01-01', state: 'publicly-accessible', body: '機能Xを追加した。', url: 'https://example.invalid/c' },
      { id: 'd', title: '索引', state: 'url-only', url: 'https://example.invalid/d' },
    ],
  }, state, ctx);
  assert.equal(result.status, 'partial');
  assert.equal(result.groundedOnly, true);
  assert.equal(result.fetchedExternally, false);
  assert.equal(result.sources[2].duplicateOf, 'a');
  assert.ok(result.contradictions.some((item) => item.field === 'version'));
  assert.equal(result.sources[3].groundedExcerpt, null);
  assert.equal(state.agentState.sources.a.length, 1);
  const second = await run('04', { materials: [{ id: 'a', title: '履歴', version: '1.0', body: '機能Xを追加した。' }] }, state, { ...ctx, runId: 'test-run-2', now: '2027-01-02T00:00:00.000Z' });
  assert.equal(second.status, 'done');
  assert.equal(state.agentState.sources.a.length, 1);
});

test('04 blocks without supplied material text', async () => {
  const result = await run('04', { materials: [{ id: 'url', url: 'https://example.invalid' }] }, {}, ctx);
  assert.equal(result.status, 'blocked');
  assert.equal(result.groundedOnly, true);
});

test('04 treats supplied invite-only text as provided evidence and records later versions', async () => {
  const state = {};
  const first = await run('04', { materials: [{ id: 'private', state: 'invite-only', title: '限定資料', version: '1', body: '本文A' }] }, state, ctx);
  assert.equal(first.status, 'done');
  assert.equal(first.sources[0].state, 'provided-text-private');
  assert.equal(first.sources[0].groundedExcerpt, '本文A');
  const second = await run('04', { materials: [{ id: 'private', state: 'invite-only', title: '限定資料', version: '2', body: '本文B' }] }, state, { ...ctx, runId: 'version-2', now: '2027-01-02T00:00:00Z' });
  assert.equal(second.status, 'done');
  assert.equal(state.agentState.sources.private.length, 2);
  assert.deepEqual(state.agentState.sources.private.map((item) => item.version), ['1', '2']);
});

test('04 deduplicates URL-only records with no body without inventing text', async () => {
  const result = await run('04', {
    materials: [
      { id: 'x', url: 'https://example.invalid/same', state: 'url-only' },
      { id: 'y', url: 'https://example.invalid/same', state: 'url-only' },
    ],
  }, {}, ctx);
  assert.equal(result.status, 'blocked');
  assert.equal(result.sources[1].duplicateOf, 'x');
  assert.equal(result.sources[0].groundedExcerpt, null);
  assert.equal(result.sources[1].groundedExcerpt, null);
});

test('05 creates a factual handoff and asks only one high-value question', async () => {
  const state = {};
  const result = await run('05', {
    summary: '制作工程が止まった。',
    completedArtifacts: [{ name: '構成図', exists: true }],
    draftArtifacts: ['途中の下書き'],
    hypotheses: ['原因は未確定'],
  }, state, ctx);
  assert.equal(result.status, 'partial');
  assert.equal(result.invented, false);
  assert.equal(typeof result.singleQuestion, 'string');
  assert.ok(result.singleQuestion.length > 0);
  assert.equal(result.artifact.originalRequest, '制作工程が止まった。');
  assert.equal(state.agentState.handoffs['test-run'].artifactHash, result.artifact.artifactHash);
  assert.equal((result.singleQuestion.match(/？/g) || []).length, 1);
});

test('05 remains pending without facts and does not invent a production target', async () => {
  const result = await run('05', {}, {}, ctx);
  assert.equal(result.status, 'pending');
  assert.equal(result.artifact.originalRequest, null);
  assert.equal(result.artifact.completedArtifacts.length, 0);
  assert.equal(result.singleQuestion, '制作依頼の原文または本人が確認した要旨を一つください？');
});

test('07 produces three distinct grounded drafts, blind scores, and never sends', async () => {
  const state = {};
  const result = await run('07', {
    brief: '30ページの公開資料を3日以内に要点表へ整理する。',
    facts: ['資料整理のサンプルを1件持つ', '週10時間対応できる'],
    history: [{ outcome: 'reply' }, { outcome: 'unknown' }],
  }, state, ctx);
  assert.equal(result.status, 'done');
  assert.equal(result.drafts.length, 3);
  assert.equal(new Set(result.drafts.map((item) => item.text)).size, 3);
  assert.equal(new Set(result.blindScores.map((item) => item.blindLabel)).size, 3);
  assert.equal(result.sent, false);
  assert.equal(result.sendAllowed, false);
  assert.equal(result.learning.status, 'insufficient_sample');
  assert.equal(result.learning.changedRubric, false);
  assert.ok(state.agentState.proposals['test-run']);
});

test('07 marks unsupported supplied claims and does not treat unknown outcome as rejection', async () => {
  const result = await run('07', {
    brief: '資料を整理する。',
    facts: ['資料整理のサンプルを1件持つ'],
    candidates: [{ id: 'real', text: '資料を整理する。実績は資料整理のサンプルを1件持つ。採用率99%です。', claims: ['資料整理のサンプルを1件持つ', '採用率99%です。'] }],
    history: [{ outcome: 'unknown' }],
  }, {}, ctx);
  assert.equal(result.drafts[0].unsupportedClaims[0], '採用率99%です。');
  assert.equal(result.learning.sampleSize, 1);
  assert.equal(result.learning.status, 'insufficient_sample');
});

test('07 adjusts the rubric only after five usable outcomes with an observed failure', async () => {
  const history = [
    { outcome: 'accepted', unsupportedClaims: ['未確認の実績'] },
    { outcome: 'rejected', reason: 'fit' },
    { outcome: 'accepted' },
    { outcome: 'rejected', reason: 'fit' },
    { outcome: 'accepted', unsupportedClaims: ['推測'] },
  ];
  const result = await run('07', { brief: '資料整理', facts: ['資料整理の経験'], history }, {}, ctx);
  assert.equal(result.learning.status, 'updated');
  assert.equal(result.learning.changedRubric, true);
  assert.equal(result.learning.newRubric.unsupported, 3);
  assert.equal(result.learning.newRubric.fit, 3);
  assert.equal(result.sent, false);
});

test('07 learned weights change later blind scores and persist in agent state', async () => {
  const input = { brief: '資料整理', facts: ['資料整理の経験'] };
  const baseline = await run('07', input, {}, ctx);
  const state = {};
  const learned = await run('07', {
    ...input,
    history: [
      { outcome: 'accepted', unsupportedClaims: ['根拠なし'] },
      { outcome: 'accepted', unsupportedClaims: ['根拠なし'] },
      { outcome: 'rejected', reason: 'fit' },
      { outcome: 'accepted' },
      { outcome: 'accepted' },
    ],
  }, state, ctx);
  assert.equal(learned.learning.changedRubric, true);
  assert.ok(learned.blindScores[0].score > baseline.blindScores[0].score);
  assert.deepEqual(state.agentState.proposals.currentRubric, learned.learning.newRubric);
  const resumed = await run('07', input, state, { ...ctx, runId: 'resumed' });
  assert.deepEqual(resumed.blindScores[0].rubric, learned.learning.newRubric);
  assert.ok(resumed.blindScores[0].score > baseline.blindScores[0].score);
});

test('09 deduplicates a repost and blocks invite-only text that was not provided', async () => {
  const state = {};
  const result = await run('09', {
    materials: [
      { id: 'a', title: '告知', publisher: '主催A', publicationDate: '2027-01-08', body: '1月8日に開催する。', state: 'publicly-accessible', url: 'https://example.invalid/a' },
      { id: 'b', title: '転載', publisher: '転載先', publicationDate: '2027-01-08', body: '1月8日に開催する。', state: 'publicly-accessible', url: 'https://example.invalid/b' },
      { id: 'c', title: '招待限定', state: 'invite-only', url: 'https://example.invalid/c' },
    ],
  }, state, ctx);
  assert.equal(result.status, 'partial');
  assert.equal(result.sources[1].duplicateOf, 'a');
  assert.equal(result.sources[2].state, 'invite-only');
  assert.equal(result.sources[2].groundedExcerpt, null);
  assert.equal(result.evidence.length, 2);
  assert.equal(result.fetchedExternally, false);
});

test('09 keeps a date-shifted repost as evidence while flagging its near-duplicate relation', async () => {
  const result = await run('09', {
    materials: [
      { id: 'a', title: '告知', publicationDate: '2027-01-08', body: '2027-01-08に公開イベントを行う。', state: 'publicly-accessible' },
      { id: 'b', title: '更新された転載', publicationDate: '2027-01-09', body: '2027-01-09に公開イベントを行う。', state: 'publicly-accessible' },
    ],
  }, {}, ctx);
  assert.equal(result.status, 'done');
  assert.equal(result.sources[1].duplicateOf, null);
  assert.equal(result.sources[1].nearDuplicateOf, 'a');
  assert.equal(result.sources[1].dedupReason, 'near-identical-content-after-date-normalization');
  assert.equal(result.evidence.length, 2);
});

test('examples are runnable for all four implemented agents', async () => {
  for (const id of ['04', '05', '07', '09']) {
    const result = await run(id, examples[id], {}, { ...ctx, runId: `example-${id}` });
    assert.ok(['done', 'partial', 'blocked', 'pending', 'failed'].includes(result.status));
    assert.equal(result.agentId, id);
  }
});
