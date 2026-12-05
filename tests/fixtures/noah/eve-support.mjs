// 支援の候補と計算量あたりの稼ぎ（指示書 160 の 4.13）の試験の台。4.11 の台（./eve-fund.mjs）の上に、次の 2 つを足す。
// - 提供元の道具を呼んだ仕事: 本物の関数（createNoahRemoteWork → bindRevenueExecution → revenueDispatchMeta → finishNoahRemoteWork）で作り、work_jobs に入れる。
// - その仕事への証憑: 本物の受け口（lib/noah-work-revenue-api.ts）へ、提供元の署名と、送った証明（dispatchProof）をつけて送る。
// 金額はすべて作り話で、実際の入金ではない。外へは通信しない。
import assert from 'node:assert/strict';
import { createEveSupportApi } from '../../../lib/eve-support-api.ts';
import { createNoahRemoteWork, finishNoahRemoteWork } from '../../../lib/noah-remote-work.ts';
import { bindRevenueExecution, revenueDispatchHash, revenueDispatchMeta } from '../../../lib/noah-revenue-operation.ts';
import { createNoahWorkRevenueApi } from '../../../lib/noah-work-revenue-api.ts';
import { createReceiptSignature } from '../../../lib/receipt-signature.ts';
import { agentId, fundSetup, project, sha, site } from './eve-fund.mjs';

export const endpoint = 'https://agent.example/mcp';
export const tool = 'run';

/** 4.11 の台と、支援の候補の API（審査者は reviewer-1・reviewer-2）。revenueConfig を渡すと、その設定で API を作る。 */
export function supportSetup(t, { revenueConfig, ...options } = {}) {
  const s = fundSetup(t, options);
  let current = null;
  const authenticate = async () => { if (!current) throw Error('UNAUTHORIZED'); return current; };
  const api = createEveSupportApi({ db: s.f.db, now: s.f.time, revenueConfig: revenueConfig ?? s.config, authenticate, reviewers: ['reviewer-1', 'reviewer-2'] });
  const receiver = createNoahWorkRevenueApi({ ...s.f.deps, authenticate, revenueConfig: s.config });
  let ref = 0;
  return {
    ...s,
    /** 提供元の道具を 1 回呼び、結果が返った仕事。provider: Gradio・MCP の提供元で動かした仕事（入力欄の仕事でなく）。 */
    async call(owner, { provider = false } = {}) {
      const at = s.f.time();
      const job = createNoahRemoteWork(crypto.randomUUID(), {
        connectionId: crypto.randomUUID(), familyKey: project, digest: 'd'.repeat(64), agentName: '見本の Agent', host: 'agent.example',
        tool, toolSha256: 'a'.repeat(64), toolsSha256: 'b'.repeat(64), args: { topic: 'AI の道具' }, inputSha256: 'c'.repeat(64),
      }, at);
      if (provider) {
        job.noahRemote.provider = { protocol: 'mcp', projectId: project, repository: 'owner/agent', origin: endpoint, prefix: '', api: tool,
          data: [], phase: 'queued', leaseUntil: 0, nextPollAt: 0, deadline: at + 1_800_000 };
      }
      bindRevenueExecution(job, owner, s.config, endpoint, tool);
      assert.equal(job.noahRevenue?.combinationId, agentId, 'the configured provider tool is bound to the Eve combination');
      const meta = await revenueDispatchMeta(job, s.config, endpoint, tool);
      const done = finishNoahRemoteWork(job, { state: 'returned', result: { text: '結果', attachments: 0, truncated: false },
        note: 'agent.example の run が返した内容です。費用 0。', used: [tool], revenueDispatchSha256: await revenueDispatchHash(meta.dispatchProof) }, at);
      s.f.sql.prepare('INSERT INTO work_jobs (id,user_id,payload,revision,updated_at) VALUES (?,?,?,?,?)').run(done.id, owner, JSON.stringify(done), done.revision, done.updatedAt);
      return { owner, workId: done.id, dispatchProof: meta.dispatchProof };
    },
    /** 提供元の署名と、送った証明つきの証憑を送る。 */
    async receive({ owner, workId, dispatchProof }, stage, amountYen, observedAt = s.f.time()) {
      const id = `support-r${++ref}`;
      const raw = JSON.stringify({ schema: 'noah-revenue-receipt/1', providerId: s.config.providerId, workId, combinationId: agentId, version: 1, stage,
        source: { approved: 'asp-approval', paid: 'bank-deposit', cost: 'final-work-cost' }[stage], amountYen, currency: 'JPY',
        reference: 'external-' + id, observedAt, evidenceSha256: sha('voucher/' + id), operatorRef: 'account-' + owner, dispatchProof });
      const signature = await createReceiptSignature(raw, s.config.secret, Math.floor(s.f.time() / 1000));
      const response = await receiver.receipt(new Request(site + '/api/noah/revenue/receipts', { method: 'POST', body: raw,
        headers: { 'content-type': 'application/json', 'avocado-provider-signature': signature } }));
      assert.equal(response.status, 201, await response.text());
    },
    /** GET /api/noah/support（user が null ならサインインしていない）。 */
    async support(user = 'reviewer-1', method = 'GET') {
      current = user;
      const response = await api(new Request(site + '/api/noah/support', { method }));
      return { status: response.status, body: await response.json() };
    },
  };
}
