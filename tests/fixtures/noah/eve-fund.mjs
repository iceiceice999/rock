// Eve のファンド（指示書 4.11）の試験の台。本番と同じ migration・同じ署名つきの証憑の受け口・同じ API を、node:sqlite の上で動かす。
// 金額はすべて作り話で、実際の入金ではない。外へは通信しない。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createEveFundApi } from '../../../lib/eve-fund-api.ts';
import { noahRevenueConfig } from '../../../lib/noah-revenue-operation.ts';
import { createNoahWorkRevenueApi } from '../../../lib/noah-work-revenue-api.ts';
import { createReceiptSignature } from '../../../lib/receipt-signature.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../../../lib/owner-intent.ts';
import { fixture } from './intake.mjs';

export const site = 'https://noah.test';
export const DAY = 86_400_000;
export const agentId = 'affiliate:ai-tools:blog';
export const project = 'project-' + 'c'.repeat(64);
const owners = ['owner-a', 'owner-b', 'owner-c', 'owner-d', 'owner-e'];
export const sha = (value) => createHash('sha256').update(value).digest('hex');
const migration = (name) => readFileSync(new URL(`../../../drizzle/${name}.sql`, import.meta.url), 'utf8');

/** 予測の表（0070）・接続の状態（0059）・初回の実売上（0060）を足した D1 と、収益の受け口・ファンドの API。 */
export function fundSetup(t, { forecasts = true, authorOwner = 'author-owner' } = {}) {
  const f = fixture(t);
  for (const name of ['0059_noah_agent_availability', '0060_noah_first_earning', ...(forecasts ? ['0070_eve_fund_forecasts'] : [])]) f.sql.exec(migration(name));
  const config = noahRevenueConfig({
    NOAH_REVENUE_PROVIDER_ID: 'sample-issuer',
    NOAH_REVENUE_PROVIDER_SECRET: 'k'.repeat(40),
    NOAH_REVENUE_PROVIDER_TARGET: JSON.stringify({ familyKey: project, endpoint: 'https://agent.example/mcp', tool: 'run', combinationId: agentId }),
    NOAH_REVENUE_OPERATOR_ACCOUNTS: JSON.stringify(Object.fromEntries(owners.map((owner) => [owner, 'account-' + owner]))),
    NOAH_REVENUE_AUTHOR_OWNERS: JSON.stringify({ noellesugar99: authorOwner }),
  });
  let current = null;
  const authenticate = async () => { if (!current) throw Error('UNAUTHORIZED'); return current; };
  const fund = createEveFundApi({ db: f.db, now: f.time, revenueConfig: config, authenticate, reviewers: ['reviewer-1', 'reviewer-2'] });
  const work = createNoahWorkRevenueApi({ ...f.deps, authenticate, revenueConfig: config });
  let ref = 0;
  return {
    f, config, fund,
    as(user) { current = user; },
    setTime(iso) { f.advance(Date.parse(iso) - f.time()); },
    async start(owner) {
      current = owner;
      const response = await work.start(new Request(site + '/api/noah/revenue/work', { method: 'POST',
        body: JSON.stringify({ combinationId: agentId, requestId: crypto.randomUUID() }),
        headers: { origin: site, 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) } }));
      assert.equal(response.status, 201);
      return { owner, workId: (await response.json()).workId };
    },
    /** 提供元の署名つきの証憑を送る（受け口は本番と同じ lib/noah-work-revenue-api.ts）。 */
    async deliver({ owner, workId }, stage, amountYen, observedAt = f.time()) {
      const id = `r${++ref}`;
      const raw = JSON.stringify({ schema: 'noah-revenue-receipt/1', providerId: config.providerId, workId, combinationId: agentId, version: 1, stage,
        source: { approved: 'asp-approval', paid: 'bank-deposit', cost: 'final-work-cost' }[stage], amountYen, currency: 'JPY',
        reference: 'external-' + id, observedAt, evidenceSha256: sha('voucher/' + id), operatorRef: 'account-' + owner });
      const signature = await createReceiptSignature(raw, config.secret, Math.floor(f.time() / 1000));
      const response = await work.receipt(new Request(site + '/api/noah/revenue/receipts', { method: 'POST', body: raw,
        headers: { 'content-type': 'application/json', 'avocado-provider-signature': signature } }));
      assert.equal(response.status, 201, await response.text());
    },
    async get(user = 'reviewer-1') {
      current = user;
      const response = await fund(new Request(site + '/api/noah/fund'));
      return { status: response.status, body: await response.json() };
    },
    async post(body, user = 'reviewer-1') {
      current = user;
      const response = await fund(new Request(site + '/api/noah/fund', { method: 'POST', body: JSON.stringify(body),
        headers: { origin: site, 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(user) } }));
      return { status: response.status, body: await response.json() };
    },
    agent(body) { return body.agents.find((agent) => agent.agentId === agentId && agent.version === 1); },
  };
}

/** 11 月（日本時間）に確定した 3 件と、入金だけの 1 件（作者の分は 20%）。純収益は 6,400・0・−500 円。 */
export async function novemberWorks(s) {
  const a = await s.start('owner-a'), b = await s.start('owner-b'), c = await s.start('owner-c'), d = await s.start('owner-d');
  await s.deliver(a, 'approved', 12_000);
  await s.deliver(a, 'paid', 10_000);
  await s.deliver(a, 'cost', 2_000); // 10,000 − 2,000 − 作者 1,600 = 6,400
  await s.deliver(b, 'paid', 3_000);
  await s.deliver(b, 'cost', 3_000); // 0（入金が費用を超えないので作者の分なし）
  await s.deliver(c, 'paid', 1_000);
  await s.deliver(c, 'cost', 1_500); // −500
  await s.deliver(d, 'paid', 5_000); // 最終の費用がまだ: 照合待ち
  return { a, b, c, d };
}
