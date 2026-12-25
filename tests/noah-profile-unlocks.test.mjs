// 足りない登録情報と「足すと、できるようになる事」（R-noah-registration-agent-04、W-noah-registration-agent-5。受入 4）。
import assert from 'node:assert/strict';
import test from 'node:test';
import { NOAH_ACCOUNTS, NOAH_TOUCH_HANDS_NOW, noahBlueprints, noahBlueprintTouch } from '../lib/noah-business.ts';
import { NOAH_VENUES } from '../lib/noah-hands.ts';
import { HAND_SEND_FIELDS, handRegistration } from '../lib/noah-hands-registration.ts';
import { PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { NOAH_LOCALES, NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';
import { PROFILE_UNLOCK_LABELS, PROFILE_WORK_KINDS, profileUnlocks } from '../lib/noah-profile-unlocks.ts';
import { findWording } from '../scripts/check-noah-wording.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const TODAY = '2026-12-25';
const SECRET = { name: 'ひみつの名前', email: 'hidden-mail@example.test', phone: '090-SECRET', address: 'ひみつの住所', bankName: 'ひみつ銀行', bankBranch: 'ひみつ支店', bankType: 'ひみつ種別', bankNumber: 'ひみつ番号', bankHolder: 'ヒミツ' };
const KEYS = { name: ['name'], email: ['email'], phone: ['phone'], address: ['address'], bank: ['bankName', 'bankBranch', 'bankType', 'bankNumber', 'bankHolder'] };
const ITEMS = Object.keys(KEYS);
const fieldsOf = (items) => Object.fromEntries(items.flatMap((item) => KEYS[item]).map((key) => [key, SECRET[key]]));
const run = (items) => profileUnlocks({ reuseEnabled: true, fields: fieldsOf(items) }, TODAY);
const subsets = Array.from({ length: 1 << ITEMS.length }, (_, mask) => ITEMS.filter((_, i) => mask & (1 << i)));
const byLabel = Object.fromEntries(Object.entries(PROFILE_UNLOCK_LABELS).map(([id, label]) => [label, id]));

// 表から、実装とは別のやり方で「足りる売り場・仕事の種類」を数える。
// 応募できる売り場には、手の門が応募の時に求める項目（氏名とメール）も要る。
const applied = new Set(Object.values(NOAH_VENUES).filter((v) => v.read !== 'none').map((v) => v.account));
const needsOf = new Map(NOAH_ACCOUNTS.map((a) => [a.id, [...a.needs.filter((need) => ITEMS.includes(need)), ...(applied.has(a.id) ? HAND_SEND_FIELDS : [])]]));
const covers = (ids, have) => ids.flatMap((id) => needsOf.get(id) ?? []).every((need) => have.includes(need));
const venuesFor = (have) => Object.values(NOAH_VENUES).filter((v) => v.read !== 'none' && covers([v.account], have)).length;
const kindsFor = (have) => new Set(noahBlueprints().filter((b) => !b.hold && covers(b.accounts, have)).map((b) => b.model)).size;

void test('each step adds exactly the venues and kinds of work the tables say, for every combination of saved details', () => {
  for (const start of subsets) {
    const { ready, steps } = run(start);
    let have = start;
    assert.equal(ready.venues.length, venuesFor(have));
    assert.equal(ready.kinds.length, kindsFor(have));
    for (const step of steps) {
      const next = [...have, ...step.add.map((label) => byLabel[label])];
      assert.equal(new Set(next).size, next.length, '持っている物を、もう一度足させない');
      assert.equal(step.venues.length, venuesFor(next) - venuesFor(have), `${String(have)} → ${String(next)}`);
      assert.equal(step.kinds.length, kindsFor(next) - kindsFor(have), `${String(have)} → ${String(next)}`);
      assert.ok(step.venues.length + step.kinds.length > 0, '増えない段は出さない');
      have = next;
    }
    assert.equal(venuesFor(have), venuesFor(ITEMS));
    assert.equal(kindsFor(have), kindsFor(ITEMS));
  }
});

void test('nothing is offered once every detail is saved; blank and half-filled details do not count', () => {
  assert.deepEqual(run(ITEMS).steps, []);
  const blank = profileUnlocks({ reuseEnabled: true, fields: { ...fieldsOf(ITEMS), email: '  ' } }, TODAY);
  assert.deepEqual(blank.steps.flatMap((s) => s.add), ['メール']);
  const { bankNumber: _, ...half } = fieldsOf(ITEMS);
  assert.deepEqual(profileUnlocks({ reuseEnabled: true, fields: half }, TODAY).steps.flatMap((s) => s.add), ['受取口座']);
});

void test('a marketplace counts as ready only when the gate would let the application through: a missing name is asked for', () => {
  const gate = (have) => handRegistration({ reuseEnabled: true, consents: [{ version: PROFILE_CONSENT_VERSION, at: 1, action: 'save', fields: [], documents: [] }], fields: fieldsOf(have) }, 'earn.proposal.send').missing;
  for (const have of subsets) if (run(have).ready.venues.length) assert.deepEqual(gate(have), [], String(have));
  const noName = run(ITEMS.filter((item) => item !== 'name'));
  assert.deepEqual(noName.ready.venues, []);
  assert.deepEqual(noName.steps.map((s) => s.add), [['氏名']]);
  assert.equal(noName.steps[0].venues.length, venuesFor(ITEMS));
});

void test('a browser-only owner is never told to add a payout account, which they cannot save', () => {
  for (const have of subsets.filter((s) => !s.includes('bank'))) {
    const { steps } = profileUnlocks({ reuseEnabled: true, browserOwned: true, fields: fieldsOf(have) }, TODAY);
    assert.ok(!steps.flatMap((s) => s.add).includes('受取口座'), String(have));
  }
  assert.ok(run([]).steps.flatMap((s) => s.add).includes('受取口座'));
});

void test('the steps you do yourself are the smallest count per kind of work, with a full breakdown', () => {
  const { touch } = run(ITEMS), hands = new Set(NOAH_TOUCH_HANDS_NOW);
  const least = {};
  for (const b of noahBlueprints().filter((b) => !b.hold)) {
    const { after } = noahBlueprintTouch(b, { level: 'payout', hands, today: TODAY });
    const kind = PROFILE_WORK_KINDS[b.model];
    least[kind] = Math.min(least[kind] ?? Infinity, after);
  }
  assert.deepEqual(Object.fromEntries(touch.map((row) => [row.kind, row.count])), least);
  for (const row of touch) assert.equal(row.reasons.reduce((sum, r) => sum + r.count, 0), row.count);
});

const MONEY = /[¥￥$＄€円万]|yen|USD|JPY/iu;
const mount = async (fields, reuseEnabled = true, { providers = [], documents = [] } = {}) => {
  const ui = screen({ fetch: async ({ url }) => ({ body: url.includes('registration') ? { providers } : { items: [] } }) });
  const page = ui.mount('components/noah-profile-readiness.tsx', { profile: { reuseEnabled, fields, documents } });
  await page.flush();
  return page.text();
};

void test('the screen shows the counts, without money and without the saved values', async () => {
  for (const have of subsets) {
    const text = await mount(fieldsOf(have)), { steps, touch } = run(have);
    assert.equal(text.includes('足すと、できるようになる事'), steps.length > 0, String(have));
    for (const [n, step] of steps.entries()) {
      assert.ok(text.includes(`${n ? 'さらに' : ''}${step.add.join('・')}を足すと`), text);
      if (step.venues.length) assert.ok(text.includes(`応募に要る情報がそろう売り場が ${step.venues.length} つ増えます`), text);
      if (step.kinds.length) assert.ok(text.includes(`始めるのに要る情報がそろう仕事の種類が ${step.kinds.length} つ増えます`), text);
    }
    for (const row of touch) assert.ok(text.includes(`${row.kind}: ${row.count} つ`), text);
    assert.doesNotMatch(text, MONEY);
    assert.deepEqual(findWording(text), []);
    for (const value of Object.values(SECRET)) assert.ok(!text.includes(value), value);
  }
  // まだ何も預けていない人（再利用の同意も無い）にも出る。
  assert.match(await mount({}, false), /メールを足すと/u);
});

void test('a service that needs an ID document is never listed as a detail to add; it is handed to the owner', async () => {
  const field = (profileField, type = 'text') => ({ key: profileField.toLowerCase(), label: `欄-${profileField}`, type, profileField, required: true, maxLength: 100 });
  const providers = [{ id: 'kyc', name: '見本の登録先', agentIds: ['kyc'], fields: [field('name'), field('identityDocument', 'file')] }];
  const documents = [{ id: 'd', name: 'x', type: 'image/png', bytes: 1, uploadedAt: 1 }];
  for (const [fields, docs] of [[fieldsOf(['name']), []], [{}, []], [{ ...fieldsOf(['name']), identityExpiry: '2020-01-01' }, documents]]) {
    const text = await mount(fields, true, { providers, documents: docs });
    assert.match(text, /この登録は、登録先の画面で、あなたが直接します。/u);
    assert.doesNotMatch(text, /必要な情報：|保存情報で登録できます/u);
  }
  // 前に預けた書類が使える人は、今までどおり。
  assert.match(await mount(fieldsOf(['name']), true, { providers, documents }), /保存情報で登録できます/u);
  assert.match(await mount({}, true, { providers, documents }), /必要な情報：欄-name/u);
});

void test('every sentence, kind and reason has all languages, keeps its placeholders and never mentions money', () => {
  const { steps, touch } = run([]);
  const keys = [
    '足すと、できるようになる事', '{info}を足すと', 'さらに{info}を足すと', '応募に要る情報がそろう売り場が {count} つ増えます', '始めるのに要る情報がそろう仕事の種類が {count} つ増えます',
    '本人確認・載せる場所の用意・売り場の審査は、ここに情報を足しても終わりません。あなたがします。', 'あなたが自分でする工程の数', '仕事の種類ごとに、あなたの工程が一番少ない進め方で数えています。', '{kind}: {count} つ',
    ...steps.flatMap((s) => [...s.add, ...s.kinds]), ...touch.flatMap((row) => row.reasons.map((r) => r.label)), '相手の決まり', '顔の確認', '本人の判断',
  ];
  for (const key of new Set(keys)) {
    assert.ok(Object.hasOwn(NOAH_MESSAGES, key), key);
    for (const locale of NOAH_LOCALES) {
      const text = noahTranslate(locale, key);
      assert.ok(locale === 'ja' || text !== key, `${locale}: ${key}`);
      assert.deepEqual((text.match(/\{\w+\}/gu) ?? []).sort(), (key.match(/\{\w+\}/gu) ?? []).sort(), `${locale}: ${key}`);
      assert.doesNotMatch(text, MONEY);
    }
  }
});
