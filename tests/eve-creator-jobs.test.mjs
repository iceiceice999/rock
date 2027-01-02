import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendEvent,
  createJob,
  feedbackTrend,
  matchDemand,
  orderBrief,
  rehydrate,
  serialize,
  storeWithJob,
} from '../lib/eve-creator-jobs.ts';

const NOW = Date.parse('2027-01-02T00:00:00.000Z');

function demand(overrides = {}) {
  return {
    id: 'demand-1',
    outcome: 'delivery:writing',
    label: '商品説明の下書き',
    buyer: { entered: true, key: 'buyer-1', label: '入力した買い手' },
    priceYen: 5000,
    evidenceUrl: 'https://buyer.example/orders/1#private-fragment',
    delivery: { format: 'UTF-8テキスト', channel: '指定URL', acceptance: '本人が内容を確認' },
    deadline: { at: NOW + 3 * 86_400_000, timezone: 'Asia/Tokyo' },
    rights: { scope: '今回の納品物を使う範囲', owner: 'buyer', license: '案件内のみ' },
    ...overrides,
  };
}

function value(result) {
  assert.equal(result.ok, true, result.ok ? '' : `${result.error.code}: ${result.error.message}`);
  return result.value;
}

function failCode(result, code) {
  assert.equal(result.ok, false);
  assert.equal(result.error.code, code, result.ok ? '' : result.error.message);
}

function matchBlocked(input, code) {
  const result = matchDemand(input, [], NOW);
  assert.equal(result.status, 'blocked');
  assert.match(result.reasons[0], new RegExp(code === 'BUYER_NOT_ENTERED' ? '買い手' : code === 'EVIDENCE_REQUIRED' ? '証拠URL' : code === 'PRICE_INVALID' ? '価格' : code === 'TERMS_MISSING' ? '納品形式' : code === 'RIGHTS_MISSING' ? '権利' : '納期'));
}

function event(store, jobId, input, at) {
  return value(appendEvent(store, jobId, { ...input, at }, at));
}

void test('demand matching remains a candidate and does not create a paid job', () => {
  const candidate = matchDemand(demand({ funding: { mode: 'interest-only' } }), [], NOW);
  assert.equal(candidate.matched, true);
  assert.equal(candidate.status, 'candidate');
  assert.equal(candidate.demand.funding.mode, 'interest-only');
  assert.deepEqual(candidate.target, {
    id: 'demand-1', outcome: 'delivery:writing', label: '商品説明の下書き', priceYen: 5000,
    delivery: demand().delivery,
  });
  assert.match(candidate.reasons[0], /関心/);

  const job = value(createJob({ id: 'job-1', demand: demand() }, NOW));
  assert.equal(job.status, 'matched');
  assert.equal(job.funding, 'interest-only');
  assert.equal('receipt' in job, false);
  assert.equal('billing' in job, false);
  assert.equal(matchDemand(demand(), [job], NOW).status, 'duplicate');
});

void test('validation requires an entered buyer, evidence, terms, rights, and price', () => {
  matchBlocked(demand({ buyer: { entered: false, key: 'guess' } }), 'BUYER_NOT_ENTERED');
  matchBlocked(demand({ evidenceUrl: '' }), 'EVIDENCE_REQUIRED');
  matchBlocked(demand({ priceYen: 0 }), 'PRICE_INVALID');
  matchBlocked(demand({ delivery: { format: '', channel: 'url', acceptance: 'ok' } }), 'TERMS_MISSING');
  matchBlocked(demand({ rights: { scope: '', owner: 'buyer' } }), 'RIGHTS_MISSING');
  const unspecified = matchDemand(demand({ rights: { scope: '未確定の範囲', owner: 'unspecified' } }), [], NOW);
  assert.equal(unspecified.status, 'blocked');
  failCode(createJob({ id: 'job-no-rights', demand: demand({ rights: { scope: '未確定の範囲', owner: 'unspecified' } }) }, NOW), 'RIGHTS_MISSING');
  matchBlocked(demand({ deadline: { at: NOW - 1, timezone: 'Asia/Tokyo' } }), 'DEADLINE_INVALID');
});

void test('fulfilment requires consent and explicit user funding, then never emits a receipt or billing action', () => {
  const job = value(createJob({ id: 'job-fulfil', demand: demand() }, NOW));
  let store = storeWithJob(job);

  failCode(appendEvent(store, job.id, { id: 'start-early', kind: 'start', actor: 'user', at: NOW + 1 }, NOW + 1), 'CONSENT_REQUIRED');
  store = event(store, job.id, { id: 'consent-1', kind: 'consent-granted', actor: 'user' }, NOW + 2);
  failCode(appendEvent(store, job.id, { id: 'start-no-funds', kind: 'start', actor: 'user' }, NOW + 3), 'FUNDING_REQUIRED');
  failCode(appendEvent(store, job.id, { id: 'fund-no-proof', kind: 'funding-confirmed', actor: 'user', payerKey: 'buyer-1', amountYen: 5000 }, NOW + 4), 'EVIDENCE_REQUIRED');
  failCode(appendEvent(store, job.id, { id: 'fund-wrong-payer', kind: 'funding-confirmed', actor: 'user', payerKey: 'other-buyer', amountYen: 5000, evidenceUrl: 'https://buyer.example/orders/1' }, NOW + 4), 'FUNDING_INVALID');
  failCode(appendEvent(store, job.id, { id: 'fund-wrong-price', kind: 'funding-confirmed', actor: 'user', payerKey: 'buyer-1', amountYen: 4999, evidenceUrl: 'https://buyer.example/orders/1' }, NOW + 4), 'FUNDING_INVALID');
  store = event(store, job.id, { id: 'fund-1', kind: 'funding-confirmed', actor: 'user', payerKey: 'buyer-1', amountYen: 5000, evidenceUrl: 'https://buyer.example/orders/1' }, NOW + 5);
  assert.equal(store.jobs[0].status, 'funded');
  failCode(appendEvent(store, job.id, { id: 'fund-1', kind: 'funding-confirmed', actor: 'user', payerKey: 'buyer-1', amountYen: 5000, evidenceUrl: 'https://buyer.example/orders/1' }, NOW + 6), 'DUPLICATE_EVENT');
  store = event(store, job.id, { id: 'start-1', kind: 'start', actor: 'user' }, NOW + 7);
  store = event(store, job.id, { id: 'deliver-1', kind: 'deliver', actor: 'user', artifactKey: 'artifact:job-fulfil:v1' }, NOW + 8);
  store = event(store, job.id, { id: 'accept-1', kind: 'accept-delivery', actor: 'user' }, NOW + 9);
  assert.equal(store.jobs[0].status, 'completed');
  assert.equal('receipt' in store.jobs[0], false);
  assert.equal('billing' in store.jobs[0], false);
  assert.equal(orderBrief(store.jobs[0]).lines.at(-1), '外部操作: なし（応募・請求・送金・公開はこのモジュールから行わない）');
});

void test('stop revokes consent, blocks work, and requires consent before resume', () => {
  const job = value(createJob({ id: 'job-stop', demand: demand() }, NOW));
  let store = storeWithJob(job);
  store = event(store, job.id, { id: 'consent-stop', kind: 'consent-granted', actor: 'user' }, NOW + 1);
  store = event(store, job.id, { id: 'fund-stop', kind: 'funding-confirmed', actor: 'user', payerKey: 'buyer-1', amountYen: 5000, evidenceUrl: 'https://buyer.example/fund/1' }, NOW + 2);
  store = event(store, job.id, { id: 'stop-1', kind: 'stop', actor: 'user' }, NOW + 3);
  assert.equal(store.jobs[0].status, 'stopped');
  assert.equal(store.jobs[0].consent, 'revoked');
  failCode(appendEvent(store, job.id, { id: 'start-stopped', kind: 'start', actor: 'user' }, NOW + 4), 'STOPPED');
  store = event(store, job.id, { id: 'consent-again', kind: 'consent-granted', actor: 'user' }, NOW + 5);
  store = event(store, job.id, { id: 'resume-1', kind: 'resume', actor: 'user' }, NOW + 6);
  assert.equal(store.jobs[0].status, 'funded');
  store = event(store, job.id, { id: 'start-after-resume', kind: 'start', actor: 'user' }, NOW + 7);
  assert.equal(store.jobs[0].status, 'in-progress');
});

void test('cancellation and return are local states and never imply a refund', () => {
  const cancelled = value(createJob({ id: 'job-cancel', demand: demand() }, NOW));
  let cancelStore = storeWithJob(cancelled);
  cancelStore = event(cancelStore, cancelled.id, { id: 'consent-cancel', kind: 'consent-granted', actor: 'user' }, NOW + 1);
  cancelStore = event(cancelStore, cancelled.id, { id: 'cancel-1', kind: 'cancel', actor: 'user', reasonCode: 'buyer-withdrew' }, NOW + 2);
  assert.equal(cancelStore.jobs[0].status, 'cancelled');
  assert.equal('refund' in cancelStore.jobs[0], false);

  const returned = value(createJob({ id: 'job-return', demand: demand({ id: 'demand-return' }) }, NOW));
  let returnStore = storeWithJob(returned);
  returnStore = event(returnStore, returned.id, { id: 'consent-return', kind: 'consent-granted', actor: 'user' }, NOW + 1);
  returnStore = event(returnStore, returned.id, { id: 'fund-return', kind: 'funding-confirmed', actor: 'user', payerKey: 'buyer-1', amountYen: 5000, evidenceUrl: 'https://buyer.example/fund/2' }, NOW + 2);
  returnStore = event(returnStore, returned.id, { id: 'start-return', kind: 'start', actor: 'user' }, NOW + 3);
  returnStore = event(returnStore, returned.id, { id: 'deliver-return', kind: 'deliver', actor: 'user', artifactKey: 'artifact:job-return:v1' }, NOW + 4);
  returnStore = event(returnStore, returned.id, { id: 'return-1', kind: 'return', actor: 'user', reasonCode: 'quality' }, NOW + 5);
  assert.equal(returnStore.jobs[0].status, 'returned');
  assert.equal('refund' in returnStore.jobs[0], false);
  assert.match(orderBrief(returnStore.jobs[0]).next[0], /新しい仕事番号/);
});

void test('JSON rehydration rejects tampered completion and preserves normalized state', () => {
  const job = value(createJob({ id: 'job-json', demand: demand() }, NOW));
  let store = storeWithJob(job);
  store = event(store, job.id, { id: 'consent-json', kind: 'consent-granted', actor: 'user' }, NOW + 1);
  store = event(store, job.id, { id: 'fund-json', kind: 'funding-confirmed', actor: 'user', payerKey: 'buyer-1', amountYen: 5000, evidenceUrl: 'https://buyer.example/fund/3' }, NOW + 2);
  const restored = value(rehydrate(serialize(store)));
  assert.deepEqual(restored.jobs[0].demand.evidenceUrl, 'https://buyer.example/orders/1');

  const tampered = JSON.parse(serialize(store));
  tampered.jobs[0].status = 'completed';
  failCode(rehydrate(tampered), 'STATE_INVALID');
  const duplicate = JSON.parse(serialize(store));
  duplicate.events.push({ ...duplicate.events[0], id: duplicate.events[0].id });
  failCode(rehydrate(duplicate), 'STATE_INVALID');
  const privateKey = JSON.parse(serialize(store));
  privateKey.jobs[0].privateKey = 'must-not-load';
  failCode(rehydrate(privateKey), 'STATE_INVALID');
  const orphan = JSON.parse(serialize(store));
  orphan.events.push({ ...orphan.events[0], id: 'orphan-event', jobId: orphan.jobs[0].id });
  failCode(rehydrate(orphan), 'STATE_INVALID');
  const unknownEvent = JSON.parse(serialize(store));
  unknownEvent.events[0].kind = 'private-state';
  failCode(rehydrate(unknownEvent), 'STATE_INVALID');
  assert.equal(rehydrate(null).ok, false);
});

void test('feedback is normalized and produces an actionable trend without storing free text', () => {
  const job = value(createJob({ id: 'job-feedback', demand: demand() }, NOW));
  let store = storeWithJob(job);
  store = event(store, job.id, { id: 'feedback-1', kind: 'feedback', actor: 'user', feedback: 'late' }, NOW + 1);
  store = event(store, job.id, { id: 'feedback-2', kind: 'feedback', actor: 'user', feedback: 'late' }, NOW + 2);
  store = event(store, job.id, { id: 'feedback-3', kind: 'feedback', actor: 'user', feedback: 'quality' }, NOW + 3);
  const trend = feedbackTrend(store);
  assert.equal(trend.total, 3);
  assert.equal(trend.top, 'late');
  assert.match(trend.recommendation, /納期/);
  assert.equal(Object.keys(store.events[0]).includes('note'), false);
});


void test('delivery, acceptance, a single payment memo and return stay distinct across export and restore',()=>{
 const job=value(createJob({id:'job-income',demand:demand()},NOW));
 let s=storeWithJob(job);
 const note={kind:'income-noted',artifactKey:'reconciliation-1',amountYen:4500,costYen:500,minutes:40,actor:'user',id:'memo'};
 failCode(appendEvent(s,job.id,note,NOW+1),'CONSENT_REQUIRED');
 const actions=[
  {kind:'consent-granted'},
  {kind:'funding-confirmed',payerKey:'buyer-1',amountYen:5000,evidenceUrl:'https://example.com/terms'},
  {kind:'start'}, {kind:'deliver',artifactKey:'unit1'}, {kind:'accept-delivery'}
 ];
 actions.forEach((data,i)=>{s=event(s,job.id,{id:'stage'+i,actor:'user',...data},NOW+i+1)});
 assert.equal(s.events.filter(e=>e.kind==='income-noted').length,0);
 s=event(s,job.id,note,NOW+6);
 failCode(appendEvent(s,job.id,{...note,id:'other'},NOW+7),'DUPLICATE_EVENT');
 s=value(rehydrate(serialize(s)));
 assert.equal(s.events.at(-1).costYen,500);
 s=event(s,job.id,{id:'return',kind:'return',reasonCode:'user-returned',actor:'user'},NOW+8);
 assert.equal(value(rehydrate(serialize(s))).jobs[0].status,'returned');
});
