// 作業票 294: 売り場の印（道・自動にしてよい根拠・登録に要る段）と、設計図ごとの「本人が触る工程の数」。
// 設計は docs/noah/dove-and-registration-20261214.md の 6.2・7.2・7.3。規約の文は、2026-12-14 に確かめた引用だけを入れる。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOAH_ACCOUNTS, NOAH_BASIS_FRESH_DAYS, NOAH_COMPANY_BASIS, NOAH_TOUCH_HANDS_NOW, noahBasisFresh, noahBlueprintTouch, noahBlueprints, noahEarnRoutes, noahEarnRule,
} from '../lib/noah-business.ts';
import { touchReport, touchText } from '../scripts/noah-blueprint-touch.mjs';

const TODAY = '2026-12-14';
const HANDS = new Set(NOAH_TOUCH_HANDS_NOW);
const account = (id) => NOAH_ACCOUNTS.find((a) => a.id === id);
const earnBases = (a) => {
  const e = a.earn;
  return [e.signup.basis, e.api, ...['auto', 'forbids', 'accepted'].flatMap((k) => Object.values(e[k] ?? {}))].filter(Boolean);
};
const withEarn = (id, earn) => ({ ...account(id), earn: { ...account(id).earn, ...earn } });
const COCONALA_COMPANY = { ...NOAH_COMPANY_BASIS, 'account:coconala': { text: '見本の根拠', source: 'https://example.com/terms' } };

void test('every basis on an account mark has a quote, a source (https or a repository document) and a real date', () => {
  const marked = NOAH_ACCOUNTS.filter((a) => a.earn);
  assert.deepEqual(marked.map((a) => a.id).sort((a, b) => a.localeCompare(b)), ['agentboard', 'asp-a8', 'asp-moshimo', 'coconala']);
  for (const a of marked) {
    for (const b of earnBases(a)) {
      assert.ok(b.text.trim().length > 0, a.id);
      assert.ok(b.source.startsWith('https://') || /^docs\/[\w/.-]+\.md$/u.test(b.source), `${a.id}: ${b.source}`);
      assert.match(b.checkedOn, /^\d{4}-\d{2}-\d{2}$/u, a.id);
      assert.ok(b.checkedOn <= TODAY, a.id);
    }
  }
});

void test('Coconala carries the verified sentences, word for word', () => {
  const e = account('coconala').earn;
  assert.equal(e.forbids.reply.text, '当社が認める場合を除いて、出品者より提供されたサービス・コンテンツ等に対し、自動的に応答する等の機能を有する装置、ソフトウェア、アルゴリズム等を利用する行為');
  assert.equal(e.forbids.reply.source, 'https://coconala.com/pages/terms_user');
  assert.deepEqual(e.signup, { level: 'document', live: true, basis: { text: 'スマートフォンでQRコードを読み取り、画面に沿って撮影（本人確認書類・顔写真）を開始してください。', source: 'https://help.coconala.com/hc/ja/articles/218832717', checkedOn: '2026-12-14' } });
  for (const op of ['apply', 'reply']) assert.deepEqual(e.accepted[op], { text: '完全自動化する。やれない理由を探さないで', source: 'docs/structure/07-decisions-from-minutes.md', checkedOn: '2026-11-18' });
  assert.equal(e.auto, undefined, 'no sentence that allows automation was found');
  const facts = account('coconala').facts.map((f) => f.text).join('\n');
  assert.ok(facts.includes('一人の利用会員が複数の利用会員登録をすることは禁止されており、複数の会員登録を行いそれぞれの利用会員登録において保有するポイントを合算することはできません。'));
  assert.ok(facts.includes('利用会員は、ユーザ名及びパスワードの第三者への使用許諾、貸与、譲渡、売買、名義変更、質権の設定その他の担保に供する等の行為を行ってはならないものとします。'));
  assert.ok(facts.includes('パスポート（2020年2月3日以前発行のものに限ります）'));
  assert.ok(facts.includes('日本国内発行の本人確認書類に限ります。'));
});

void test('the company route needs account:<id> in NOAH_COMPANY_BASIS; a test basis opens it for Coconala', () => {
  for (const a of NOAH_ACCOUNTS.filter((x) => x.earn)) {
    if (noahEarnRoutes(a).includes('company')) assert.ok(NOAH_COMPANY_BASIS[`account:${a.id}`], a.id);
  }
  assert.deepEqual(noahEarnRoutes(account('coconala')), ['own']);
  assert.deepEqual(noahEarnRoutes(account('coconala'), COCONALA_COMPANY), ['company', 'own']);
  assert.deepEqual(noahEarnRoutes(account('asp-a8')), ['company']);
  assert.deepEqual(noahEarnRoutes(account('agentboard')), ['agent']);
  assert.deepEqual(noahEarnRoutes(account('lancers')), [], 'no mark, no route');
});

void test('freshness: a basis older than 90 days counts as absent; dates must be real and not in the future', () => {
  const b = { text: 't', source: 'https://example.com', checkedOn: '2026-09-15' };
  assert.equal(NOAH_BASIS_FRESH_DAYS, 90);
  assert.equal(noahBasisFresh(b, '2026-12-14'), true, 'exactly 90 days');
  assert.equal(noahBasisFresh(b, '2026-12-15'), false, '91 days');
  assert.equal(noahBasisFresh(b, '2026-09-14'), false, 'checked after today');
  assert.equal(noahBasisFresh({ ...b, checkedOn: '2026-02-30' }, TODAY), false);
  assert.equal(noahBasisFresh(undefined, TODAY), false);
});

void test('noahEarnRule: unknown, allowed, accepted (company only), forbidden, silent — the same answer every time', () => {
  const coconala = account('coconala');
  assert.equal(noahEarnRule(account('lancers'), 'apply', 'own', TODAY), 'unknown');
  assert.equal(noahEarnRule(coconala, 'reply', 'own', TODAY), 'forbidden');
  assert.equal(noahEarnRule(coconala, 'apply', 'own', TODAY), 'silent', 'whether 22 applies to applying is not known');
  assert.equal(noahEarnRule(coconala, 'reply', 'company', TODAY), 'unknown', 'no company basis yet');
  assert.equal(noahEarnRule(coconala, 'reply', 'company', TODAY, COCONALA_COMPANY), 'accepted', 'the owner accepted the clause');
  assert.equal(noahEarnRule(coconala, 'deliver', 'company', TODAY, COCONALA_COMPANY), 'silent');
  const allowed = withEarn('coconala', { auto: { deliver: { text: 't', source: 'https://example.com', checkedOn: '2026-12-01' } } });
  assert.equal(noahEarnRule(allowed, 'deliver', 'own', TODAY), 'allowed');
  assert.equal(noahEarnRule(allowed, 'deliver', 'own', '2027-06-01'), 'silent', 'a stale allowing sentence is absent');
  assert.equal(noahEarnRule(coconala, 'reply', 'company', '2030-01-01', COCONALA_COMPANY), 'accepted', "the owner's decision does not go stale");
  for (let i = 0; i < 3; i++) assert.equal(noahEarnRule(coconala, 'apply', 'own', TODAY), 'silent');
});

void test('touch: after <= now everywhere; level none changes nothing; the data is read, not rewritten', () => {
  const all = noahBlueprints();
  const before = JSON.stringify(all);
  for (const b of all) {
    const t = noahBlueprintTouch(b, { level: 'document', hands: HANDS, today: TODAY });
    assert.equal(t.now, b.steps.filter((s) => s.kind !== 'auto').length, b.id);
    assert.ok(t.after <= t.now, b.id);
    assert.deepEqual(noahBlueprintTouch(b, { level: 'document', hands: HANDS, today: TODAY }), t, `${b.id}: deterministic`);
    for (const options of [{}, { ackSilent: true }, { basisTable: COCONALA_COMPANY }, { ackSilent: true, basisTable: COCONALA_COMPANY, hands: new Set([...HANDS, 'earn.payment.readback']) }]) {
      const none = noahBlueprintTouch(b, { level: 'none', hands: HANDS, today: TODAY, ...options });
      // 段が none の時、登録は 1 つも auto にならない。
      assert.equal(none.left.filter((l) => l.step.startsWith('signup:')).length, b.steps.filter((s) => s.kind === 'human' && s.id.startsWith('signup:')).length, b.id);
    }
    assert.equal(noahBlueprintTouch(b, { level: 'none', hands: HANDS, today: TODAY }).after, t.now, `${b.id}: none = now`);
  }
  assert.equal(JSON.stringify(all), before);
  assert.equal(JSON.stringify(noahBlueprints()), before);
});

void test('touch: live and unknown sign-ups never become automatic; forbidden or stale bases never count', () => {
  const all = noahBlueprints();
  const generous = { level: 'document', hands: new Set([...HANDS, 'earn.payment.readback']), ackSilent: true, today: TODAY, basisTable: COCONALA_COMPANY };
  for (const b of all) {
    const t = noahBlueprintTouch(b, generous);
    const leftIds = new Set(t.left.map((l) => l.step));
    for (const s of b.steps) {
      if (s.kind === 'auto') continue;
      const a = NOAH_ACCOUNTS.find((x) => x.id === s.account);
      if (s.id.startsWith('signup:') && a?.earn?.signup.live !== false) assert.ok(leftIds.has(s.id), `${b.id}/${s.id}: live true or unknown stays`);
      if (s.kind === 'review') assert.equal(t.left.find((l) => l.step === s.id)?.why, 'judgment', `${b.id}/${s.id}`);
    }
  }
  // Coconala の登録は、顔の確認で残る。
  const gig = all.find((b) => b.id.endsWith(':coconala') && b.model === 'gig');
  assert.equal(noahBlueprintTouch(gig, generous).left.find((l) => l.step === 'signup:coconala').why, 'live');
  // 本人の口（今の既定）: 許す文が無いので、出品は残る。同意の仮定がある時だけ auto。
  const own = noahBlueprintTouch(gig, { level: 'document', hands: HANDS, today: TODAY });
  assert.equal(own.left.find((l) => l.step === 'publish').why, 'rule');
  assert.ok(!noahBlueprintTouch(gig, { level: 'document', hands: HANDS, today: TODAY, ackSilent: true }).left.some((l) => l.step === 'publish'));
  assert.equal(noahBlueprintTouch(gig, { level: 'document', hands: new Set(), today: TODAY, ackSilent: true }).left.find((l) => l.step === 'publish').why, 'no-hand');
  // 会社の口: 持ち主の決め（apply）で auto。同意の仮定は会社の口には効かない。
  assert.ok(!noahBlueprintTouch(gig, { level: 'document', hands: HANDS, today: TODAY, route: 'company', basisTable: COCONALA_COMPANY }).left.some((l) => l.step === 'publish'));
  // 会社の口でない道で、accepted は使わない。根拠の無い会社の口も使わない。
  assert.equal(noahBlueprintTouch(gig, { level: 'document', hands: HANDS, today: TODAY, route: 'own' , basisTable: COCONALA_COMPANY }).left.find((l) => l.step === 'publish').why, 'rule');
  assert.equal(noahBlueprintTouch(gig, { level: 'document', hands: HANDS, today: TODAY, route: 'company' }).left.find((l) => l.step === 'publish').why, 'rule');
  // 禁じる文がある操作は、本人の口では、同意の仮定があっても残る。
  const forbidApply = withEarn('coconala', { forbids: { apply: account('coconala').earn.forbids.reply } });
  assert.equal(noahEarnRule(forbidApply, 'apply', 'own', TODAY), 'forbidden');
  // A8.net（会社の口・許す文も持ち主の決めも無い）: 同意の仮定でも、提携の申請は残る。
  const a8 = all.find((b) => b.id === 'affiliate:beauty:x') ?? all.find((b) => b.accounts.includes('asp-a8'));
  const a8Touch = noahBlueprintTouch(a8, { level: 'document', hands: HANDS, today: TODAY, ackSilent: true });
  for (const id of ['apply', 'media:asp-a8']) if (a8.steps.some((s) => s.id === id)) assert.equal(a8Touch.left.find((l) => l.step === id)?.why, 'rule', id);
});

void test('touch: a stale sign-up basis or a too-small delegation keeps the sign-up; a fresh one with the hand makes it automatic', () => {
  const steps = [{ id: 'rules:agentboard', label: 'r', kind: 'auto', account: 'agentboard', after: [] }, { id: 'signup:agentboard', label: 's', kind: 'human', account: 'agentboard', reason: 'r', after: ['rules:agentboard'] }];
  const run = (o) => noahBlueprintTouch({ steps }, { level: 'document', hands: HANDS, today: TODAY, ...o });
  assert.deepEqual(run({}), { now: 1, after: 0, left: [] });
  assert.equal(run({ level: 'none' }).left[0].why, 'judgment');
  assert.equal(run({ hands: new Set() }).left[0].why, 'no-hand');
  assert.equal(run({ today: '2027-03-01' }).left[0].why, 'rule', 'the 2026-11-22 basis is older than 90 days');
});

void test('the touch script reports every blueprint, the totals and the next hands to build', () => {
  const report = touchReport({ today: TODAY });
  assert.equal(report.rows.length, noahBlueprints().length);
  assert.equal(report.total.now, report.rows.reduce((s, r) => s + r.now, 0));
  assert.equal(report.total.after, Object.values(report.total.why).reduce((s, n) => s + n, 0));
  assert.ok(report.total.after <= report.total.now);
  assert.ok(report.nextHands.length <= 10);
  assert.ok(report.nextHands.every((h, i, list) => i === 0 || list[i - 1].blueprints >= h.blueprints));
  assert.deepEqual(touchReport({ today: TODAY }), report, 'deterministic');
  const text = touchText(report);
  assert.match(text, /合計（設計図 \d+）: 今 \d+ → 委任の後 \d+/);
  assert.match(text, /次に作る手の順/);
  assert.equal(touchReport({ today: TODAY, level: 'none' }).total.after, report.total.now);
});
