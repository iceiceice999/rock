// 決済の主題の、受入の条件（R-noah-payments-04・06）。設定が無い時に全部閉じている事・寄付の行を書く口が無い事・税の扱いを約束する文が無い事。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { akiraFixture, REVIEWER } from './fixtures/noah/akira.mjs';
import { AKIRA_DECIDED, parseAkiraFlags } from '../lib/noah-akira-config.ts';
import { AKIRA_ENTRY_KINDS, AKIRA_LINE_KINDS, AKIRA_MOVE_KINDS } from '../lib/noah-akira.ts';
import { readAkiraStripeConfig } from '../lib/noah-akira-stripe.ts';
import { OPERATOR_REVENUE_KINDS } from '../lib/noah-fee-policy.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { parseNoahMarketRules } from '../lib/noah-market-config.ts';
import { parseNoahSupportFlag } from '../lib/noah-support.ts';
import { parseNoahTeikibinFlags, TEIKIBIN_ENTRY_KINDS, TEIKIBIN_ORIGINS } from '../lib/noah-teikibin.ts';
import { readAkiraSandbox } from '../lib/sky-akira-payments.ts';
import { linuxPaymentHandler } from '../lib/sky-linux-payment-handler.ts';
import { readSkyStripeConfig } from '../lib/sky-stripe.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const SUPPORT_SQL = read('drizzle/0086_noah_supports.sql').replaceAll('--> statement-breakpoint', '');
const closed503 = (error) => error.status === 503;

/** 環境変数から読んだ設定だけで、お金の入口を作る（決まりと売り場は、設定が無い時の既定）。 */
function entrance(t, env) {
  const f = akiraFixture(t, { flags: parseAkiraFlags(env), support: { open: parseNoahSupportFlag(env), pool: null } });
  f.sql.exec(SUPPORT_SQL);
  return f;
}

void test('R-noah-payments-06: with no environment settings, the Akira, support, market, care and subscription switches read as closed', () => {
  assert.deepEqual(parseAkiraFlags({}), { open: false, realm: 'test', merchant: null });
  assert.equal(AKIRA_DECIDED.instantRail, 'akira_test');
  assert.equal(parseNoahSupportFlag({}), false);
  assert.deepEqual(parseNoahMarketRules(undefined), { marketOpen: false, careOpen: false, worthPublic: false, lockOpen: false, lockDays: 90, invalid: false });
  assert.equal(parseNoahTeikibinFlags({}).open, false);
  // 決済の会社とつなぐ設定が無い時は、部品を作れない。
  for (const realm of ['test', 'live']) assert.throws(() => readAkiraStripeConfig({}, realm), closed503, realm);
  assert.throws(() => readSkyStripeConfig({}), closed503);
  assert.throws(() => linuxPaymentHandler({}, {}), closed503);
  assert.equal(readAkiraSandbox({}), null);
});

void test('R-noah-payments-06: with no environment settings, every action of the money entrance is 404 for a user and for the operator, and nothing is written', async (t) => {
  const f = entrance(t, {});
  // 操作の名前は、入口のコードから取り出す（操作が増えたら、この試験にも入る）。
  const source = read('lib/noah-akira-api.ts');
  const actions = new Set([...source.matchAll(/(?:action === |case )'([a-z][a-z.]+)'/gu)].map((match) => match[1]));
  for (const action of [
    'method.start', 'pay', 'line.add', 'close', 'collect', 'collect.due', 'plan.accrue', 'payout.run', 'payout.send', 'payout.paid', 'support.create',
    'title.offer', 'title.agree', 'title.buy', 'refund', 'credit', 'adjust',
  ]) assert.ok(actions.has(action), action);
  for (const action of actions) {
    for (const who of ['user-1', REVIEWER]) assert.equal((await f.post(who, { action })).status, 404, `${who} ${action}`);
  }
  assert.deepEqual((await f.call('user-1', 'GET')).body, { open: false });
  for (const { name } of f.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE 'noah_akira_%' OR name='noah_supports')").all()) {
    assert.equal(f.sql.prepare(`SELECT COUNT(*) AS n FROM ${String(name)}`).get().n, 0, String(name));
  }
});

void test('R-noah-payments-06: turning on the ledger alone stays on the test ledger, and support and the title market stay closed', async (t) => {
  const live = { NOAH_AKIRA: 'on', SKY_PAYMENTS_MODE: 'live', NOAH_AKIRA_LIVE: 'approved' };
  assert.deepEqual([parseAkiraFlags(live).open, parseAkiraFlags(live).realm], [true, 'live']);
  // 本物のお金の帳簿は、3 つの設定がそろった時だけ開く。1 つでも無ければ、閉か、試験の帳簿。
  for (const missing of Object.keys(live)) {
    const flags = parseAkiraFlags({ ...live, [missing]: undefined });
    assert.equal(flags.open && flags.realm === 'live', false, missing);
  }
  const f = entrance(t, { NOAH_AKIRA: 'on' });
  assert.equal((await f.call('user-1', 'GET')).body.realm, 'test');
  for (const action of ['support.create', 'title.list', 'title.buy', 'title.want']) assert.equal((await f.post('user-1', { action })).status, 404, action);
});

void test('R-noah-payments-04: neither ledger has a kind for receiving donations, and a line with such a kind is refused by the entrance, the store and the table', async (t) => {
  const DONATION = /donat|charit|寄付|寄附|献金|募金/iu;
  for (const kind of [...AKIRA_LINE_KINDS, ...AKIRA_ENTRY_KINDS, ...AKIRA_MOVE_KINDS, ...OPERATOR_REVENUE_KINDS, ...TEIKIBIN_ENTRY_KINDS, ...TEIKIBIN_ORIGINS]) {
    assert.doesNotMatch(kind, DONATION);
  }
  const f = akiraFixture(t);
  f.method('payer');
  await f.store.saveSettings('payer', { capMinor: 3_000 });
  const line = { ownerId: 'payer', label: 'line', month: '2026-12' };
  const insert = (kind) => f.sql.prepare(`INSERT INTO noah_akira_lines (id, realm, owner_id, kind, amount_minor, reference, label, month, take_bps, psp_bearer, created_at)
    VALUES (?, 'test', 'payer', ?, 100, ?, 'line', '2026-12', 10000, 'company', 1)`).run(`id-${kind}`, kind, `ref-${kind}`);
  for (const kind of ['donation', 'gift', 'charity', '寄付']) {
    assert.equal((await f.operator({ action: 'line.add', ...line, kind, amount: 100, reference: `api-${kind}` })).status, 400, kind);
    await assert.rejects(f.store.addLine({ ...line, kind, amountMinor: 100, reference: `store-${kind}` }), /行の種類/u, kind);
    assert.throws(() => insert(kind), /CHECK/u, kind);
  }
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n, 0);
  insert('purchase'); // 同じ形で、今ある種類なら書ける（断られた理由が、種類である事の確かめ）。
  // 応援は寄付ではない。作った人に渡る行で、受け取る人のいない応援（会社が受け取る形）は書けない。
  const support = { ...line, kind: 'purchase', amountMinor: 100, detail: { support: true } };
  await assert.rejects(f.store.addLine({ ...support, reference: 'support-none' }), /作った人が要ります/u);
  const added = await f.store.addLine({ ...support, reference: 'support-maker', creatorOwnerId: 'maker' });
  assert.deepEqual([added.line.creator_owner_id, added.line.take_bps], ['maker', 0]);
});

void test('R-noah-payments-04: no text in the Noah dictionaries, the support line, the money screen or the invitations promises a tax treatment', () => {
  const TAX = /控除|免税|非課税|節税|損金|tax[\s-]*(?:deduct|exempt|credit|relief|free)|deductible|抵税|免稅|减税|減稅|税前扣除|(?:세액|소득|기부금)\s*공제|면세|비과세|절세|deducible|desgrav|exent[oa] de impuestos|خصم ضريبي|معف[ىي] من الضر/iu;
  for (const promise of ['寄付金控除の対象です', '免税です', '税額控除', 'tax-deductible', 'Tax deductible']) assert.match(promise, TAX);
  const texts = Object.entries(NOAH_MESSAGES);
  assert.ok(texts.length > 0);
  // 辞書の全体では、寄付・応援・基金の話と、税の語が同じ文にある時だけ落とす（給付の道具などの、税の語だけの文は別の話）。
  const GIVING = /寄付|寄附|応援|基金|支援|donat|charit|support|tip|fund|捐|후원|기부|apoy|donaci|تبرع|دعم/iu;
  assert.match('この寄付は控除の対象です', GIVING);
  for (const [key, values] of texts) for (const text of [key, ...values]) if (GIVING.test(text)) assert.doesNotMatch(text, TAX, key);
  for (const file of [
    'components/noah-support-line.tsx', 'components/noah-akira-money.tsx', 'components/noah-invites.tsx', 'app/noah/invites/[id]/page.tsx',
    'lib/noah-i18n-support.ts', 'lib/noah-i18n-akira.ts', 'lib/noah-i18n-detail-plain.ts', 'lib/noah-i18n-detail-top.ts', 'lib/noah-i18n-market-detail.ts',
  ]) assert.doesNotMatch(read(file), TAX, file);
});
