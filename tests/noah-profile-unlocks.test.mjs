// 足りない登録情報と「足すと、できるようになる事」（R-noah-registration-agent-04、W-noah-registration-agent-5。受入 4）。
import assert from 'node:assert/strict';
import test from 'node:test';
import { eveEarnFacts } from '../lib/eve-earn-api.ts';
import { EVE_EARN_NEED_LABELS, eveEarnPlan } from '../lib/eve-earn-plan.ts';
import { NOAH_ACCOUNTS, NOAH_TOUCH_HANDS_NOW, noahAccountKit, noahBlueprints, noahBlueprintTouch, noahPlanBlueprints } from '../lib/noah-business.ts';
import { PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { NOAH_LOCALES, NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';
import { PROFILE_WORK_KINDS, profileEarnFacts, profileUnlocks } from '../lib/noah-profile-unlocks.ts';
import { findWording } from '../scripts/check-noah-wording.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const TODAY = '2026-12-25', NOW = Date.parse(`${TODAY}T03:00:00Z`);
const SECRET = { name: 'ひみつの名前', email: 'hidden-mail@example.test', phone: '090-SECRET', address: 'ひみつの住所', bankName: 'ひみつ銀行', bankBranch: 'ひみつ支店', bankType: 'ひみつ種別', bankNumber: 'ひみつ番号', bankHolder: 'ヒミツ' };
const KEYS = { name: ['name'], email: ['email'], phone: ['phone'], address: ['address'], bank: ['bankName', 'bankBranch', 'bankType', 'bankNumber', 'bankHolder'] };
const ITEMS = Object.keys(KEYS);
const fieldsOf = (items) => Object.fromEntries(items.flatMap((item) => KEYS[item]).map((key) => [key, SECRET[key]]));
const DOCS = [{ id: 'd', name: 'x', type: 'image/png', bytes: 1, uploadedAt: 1 }];
const CONSENTS = [{ version: PROFILE_CONSENT_VERSION, at: 1, action: 'save', fields: [], documents: [] }];
const profileOf = (fields, extra = {}) => ({ revision: 1, reuseEnabled: true, paused: false, consents: CONSENTS, documents: [], grants: [], fields, ...extra });
const run = (items, extra = {}) => profileUnlocks(profileOf({ ...fieldsOf(items), skills: '記事作成' }, extra), TODAY);
const subsets = Array.from({ length: 1 << ITEMS.length }, (_, mask) => ITEMS.filter((_, i) => mask & (1 << i)));
const needOf = Object.fromEntries(Object.entries(EVE_EARN_NEED_LABELS).map(([need, label]) => [label, need]));
const PEOPLE = subsets.flatMap((have) => ['', '記事作成', 'ロゴ制作と動画編集'].flatMap((skills) => [[], DOCS].map((documents) => profileOf({ ...fieldsOf(have), skills }, { documents }))));

void test('the numbers are the ones the earn answer gives for the same person; nothing is counted a second way', () => {
  let shown = 0;
  for (const person of PEOPLE) {
    const facts = eveEarnFacts(person, [], NOW);
    assert.deepEqual(profileEarnFacts(person, TODAY), facts);
    const steps = profileUnlocks(person, TODAY).steps, gains = eveEarnPlan(facts).gains.filter((gain) => !gain.add.includes('identity'));
    assert.deepEqual(steps.map(({ add, markets, ways }) => ({ add: add.map((label) => needOf[label]), markets, ways })), gains.map(({ add, markets, ways }) => ({ add, markets: markets.map((m) => m.place), ways })));
    for (const step of steps) assert.ok(step.ways > 0, '増えない段は出さない');
    shown += steps.length;
  }
  assert.ok(shown > 20);
  // 止めている人・期限が切れた書類の人も、同じ読み方。
  for (const extra of [{ reuseEnabled: false }, { paused: true }, { consents: [] }, { documents: DOCS }]) for (const fields of [{}, fieldsOf(ITEMS), { ...fieldsOf(ITEMS), identityExpiry: '2026-12-24' }, { ...fieldsOf(ITEMS), identityExpiry: TODAY }]) {
    const person = profileOf(fields, extra);
    assert.deepEqual(profileEarnFacts(person, TODAY), eveEarnFacts(person, [], NOW));
  }
});

void test('the difference is right: it matches a recount of the tables before and after', () => {
  // 執筆の人に見せる設計図の、売り場ごとの要る物から数え直す（稼ぎ方は、売り場ごとに 1 つ）。
  const shops = noahPlanBlueprints({}).filter((p) => /^gig:writing:(?:coconala|lancers|crowdworks)$/u.test(p.id) || p.id === 'digital:ebook:note' || /^commerce:.*:(?:shopify-dropship|base-dropship|suzuri-pod)$/u.test(p.id));
  const count = (have) => {
    const ready = shops.filter((p) => p.accounts.every((id) => NOAH_ACCOUNTS.find((a) => a.id === id).needs.every((need) => have.includes(need))));
    return { markets: new Set(ready.filter((p) => p.model === 'gig').map((p) => p.accounts[0])).size, ways: new Set(ready.map((p) => p.id.split(':').at(-1))).size };
  };
  for (const start of subsets) for (const documents of [[], DOCS]) {
    const have = [...start, ...(documents.length ? ['identity'] : [])], before = count(have);
    for (const step of run(start, { documents }).steps) {
      const after = count([...have, ...step.add.map((label) => needOf[label])]);
      assert.deepEqual({ markets: step.markets.length, ways: step.ways }, { markets: after.markets - before.markets, ways: after.ways - before.ways }, `${String(have)} + ${String(step.add)}`);
    }
  }
  assert.deepEqual(run(['name', 'email', 'phone'], { documents: DOCS }).steps[0], { add: ['受取口座'], markets: ['ココナラ', 'クラウドワークス', 'ランサーズ'], ways: 5, also: [] });
});

void test('marketplaces that need an identity check are not counted for people without a usable document, and the document is never offered', () => {
  for (const start of subsets) for (const step of run(start).steps) {
    assert.deepEqual(step.markets, []);
    assert.ok(!step.add.includes(EVE_EARN_NEED_LABELS.identity));
  }
});

void test('nothing is offered once every detail is saved; half-filled bank details do not count', () => {
  assert.deepEqual(run(ITEMS, { documents: DOCS }).steps, []);
  const { bankNumber: _, ...half } = fieldsOf(ITEMS);
  assert.deepEqual(profileUnlocks(profileOf(half), TODAY).steps.map((s) => s.add), [['受取口座']]);
});

void test('the application also needs a name: it is said next to the count when the name is empty', () => {
  const have = ['email', 'phone', 'address'];
  assert.deepEqual(run(have, { documents: DOCS }).steps[0].also, ['氏名']);
  assert.deepEqual(run([...have, 'name'], { documents: DOCS }).steps[0].also, []);
  // メールを足す段では、足すメールを「ほかに要る物」に入れない。
  const [mail] = run(['name', 'phone', 'address', 'bank'], { documents: DOCS }).steps;
  assert.deepEqual([mail.add, mail.markets.length, mail.also], [['メール'], 3, []]);
});

void test('a browser-only owner is never told to add a payout account, which they cannot save', () => {
  for (const have of subsets) assert.ok(!run(have, { browserOwned: true }).steps.flatMap((s) => s.add).includes('受取口座'), String(have));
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
const mountProfile = async (profile, providers = []) => {
  const ui = screen({ now: NOW, fetch: async ({ url }) => ({ body: url.includes('registration') ? { providers } : { items: [] } }) });
  const page = ui.mount('components/noah-profile-readiness.tsx', { profile });
  await page.flush();
  return page.text();
};
const mount = (fields, reuseEnabled = true, { providers = [], documents = [] } = {}) => mountProfile(profileOf(fields, { reuseEnabled, documents }), providers);

void test('the screen shows the same numbers, without money and without the saved values', async () => {
  // 画面を開くのは重いので、スキルと書類の形が全部入る 5 人に 1 人だけにする（数の照合は、上の試験が全員で行う）。
  for (const person of PEOPLE.filter((_, index) => index % 5 === 0)) {
    const text = await mountProfile(person), { steps, touch } = profileUnlocks(person, TODAY);
    assert.equal(text.includes('足すと、できるようになる事'), steps.length > 0);
    for (const step of steps) {
      const { markets, ways } = step, names = step.add.join('・');
      assert.ok(text.includes(markets.length ? `${names}を足すと、応募できる売り場が ${markets.length} つ、稼ぎ方が ${ways} つ増えます。` : `${names}を足すと、稼ぎ方が ${ways} つ増えます。`), text);
    }
    assert.doesNotMatch(text, /売り場が 0 つ|稼ぎ方が 0 つ/u);
    for (const row of touch) assert.ok(text.includes(`${row.kind}: ${row.count} つ`), text);
    assert.doesNotMatch(text, MONEY);
    assert.deepEqual(findWording(text), []);
    for (const value of Object.values(SECRET)) assert.ok(!text.includes(value), value);
  }
  // まだ何も預けていない人（再利用の同意も無い）にも出る。預けたが止めている人には、数を言わない。
  assert.match(await mount({}, false), /を足すと、稼ぎ方が [1-9]\d* つ増えます/u);
  assert.doesNotMatch(await mount(fieldsOf(['email']), false), /増えます/u);
  assert.match(await mount(fieldsOf(['email', 'phone']), true, { documents: DOCS }), /を足すと/u);
});

void test('a marketplace that no blueprint uses is not counted by the one counter', () => {
  const plans = noahPlanBlueprints({}), all = ['email', 'phone', 'identity', 'bank', 'address', 'site', 'tax'];
  assert.deepEqual(noahAccountKit(plans, plans.length, { has: [], add: all }).markets, ['coconala', 'crowdworks', 'fiverr', 'lancers']);
});

void test('a service that needs an ID document is never listed as a detail to add; it is handed to the owner', async () => {
  const field = (profileField, type = 'text') => ({ key: profileField.toLowerCase(), label: `欄-${profileField}`, type, profileField, required: true, maxLength: 100 });
  const providers = [{ id: 'kyc', name: '見本の登録先', agentIds: ['kyc'], fields: [field('name'), field('identityDocument', 'file')] }];
  const documents = DOCS;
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
  const { touch } = run([]);
  const keys = [
    '足すと、できるようになる事', '{names}を足すと、応募できる売り場が {markets} つ、稼ぎ方が {ways} つ増えます。', '{names}を足すと、稼ぎ方が {ways} つ増えます。', '応募を送るには、{names}も要ります。',
    '本人確認・載せる場所の用意・売り場の審査は、ここに情報を足しても終わりません。あなたがします。', 'あなたが自分でする工程の数', '仕事の種類ごとに、あなたの工程が一番少ない進め方で数えています。', '{kind}: {count} つ',
    '氏名', ...Object.values(EVE_EARN_NEED_LABELS), ...Object.values(PROFILE_WORK_KINDS), ...touch.flatMap((row) => row.reasons.map((r) => r.label)), '相手の決まり', '顔の確認', '本人の判断',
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
