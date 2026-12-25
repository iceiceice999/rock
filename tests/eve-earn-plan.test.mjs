// 「稼ぎたい」の一言への答え（W-eve-earn-phrase-1・2・4）。式と、答えを返す口を確かめる。
import assert from 'node:assert/strict';
import test from 'node:test';
import { createEveEarnApi, eveEarnFacts, eveEarnOpen } from '../lib/eve-earn-api.ts';
import { EVE_EARN_LIMIT, EVE_EARN_NEEDS, EVE_EARN_NEED_LABELS, EVE_EARN_PICKS, eveEarnPlan } from '../lib/eve-earn-plan.ts';
import { roles } from '../lib/eve-revenue-roles.ts';
import { NOAH_ACCOUNTS, noahBlueprints } from '../lib/noah-business.ts';
import { NOAH_EARN_MESSAGES } from '../lib/noah-i18n-earn.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';
import { emptyNoahProfile, PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { personNeeded } from '../lib/sky-gig-desk.ts';

const NOW = Date.UTC(2026, 11, 25);
const has = (...names) => Object.fromEntries(EVE_EARN_NEEDS.map((need) => [need, names.includes(need)]));
const facts = (names = [], roleIds = [], accounts = [], reuse = 'ok') => ({ reuse, has: has(...names), roles: roleIds, accounts });
const PEOPLE = {
  skill: facts([], ['writing']),
  bank: facts(['email', 'phone', 'address', 'bank'], ['writing']),
  nothing: facts(),
  all: facts([...EVE_EARN_NEEDS], ['writing']),
};
/** 全部の「ある・無い」32 通り × 役割の有無とすべての役割。 */
const EVERY = Array.from({ length: 32 }, (_, bits) => EVE_EARN_NEEDS.filter((_need, index) => (bits >> index) & 1))
  .flatMap((names) => [[], ...roles.map(([id]) => [id]), roles.map(([id]) => id)].map((ids) => facts(names, ids)));
const MONEY = /[0-9０-９][0-9０-９,，]*\s*(?:円|万)|[¥￥$€]|月収|年収|収入|必ず|絶対|稼げ|儲か/u;

const SECRET = {
  name: '秘密 花子', nameKana: 'ヒミツ ハナコ', displayName: 'ひみつ', email: 'secret-person@example.test', phone: '090-1234-5678', address: '東京都ひみつ区1-2-3',
  birthDate: '1990-01-02', businessName: 'ひみつ屋', bio: 'ひみつの紹介', skills: 'ひみつの経歴。記事作成ができます。',
  bankName: 'ひみつ銀行', bankBranch: 'ひみつ支店', bankType: '普通', bankNumber: '7654321', bankHolder: 'ヒミツハナコ', identityExpiry: '2030-01-01',
};
const DOCUMENT = { id: 'doc-secret-1', name: 'ひみつの免許証.jpg', type: 'image/jpeg', bytes: 10, uploadedAt: 1 };
const profile = (patch = {}) => ({
  ...emptyNoahProfile(), fields: SECRET, documents: [DOCUMENT], reuseEnabled: true,
  consents: [{ version: PROFILE_CONSENT_VERSION, at: 1, action: 'save', fields: [], documents: [] }], ...patch,
});
const api = (patch = {}) => createEveEarnApi({
  setting: 'on', authenticate: async () => 'user-1', operator: async () => false, profile: async () => profile(), accounts: async () => [], now: () => NOW, ...patch,
});
const ask = async (handler, query = '') => { const response = await handler(new Request(`https://avoado.si/api/eve/earn${query}`)); return { status: response.status, body: await response.json() }; };

await test('受入 2: 登録情報が違う 4 人で、選び出される物が違う', () => {
  const answers = Object.values(PEOPLE).map((person) => JSON.stringify(eveEarnPlan(person).options.map(({ id, now, missing }) => ({ id, now, missing }))));
  assert.equal(new Set(answers).size, 4);
  // 応募の仕事だけでなく、作品を売る・店を出す形も候補に入る。
  assert.deepEqual(eveEarnPlan(PEOPLE.all).options.map((option) => option.kind).sort(), ['job', 'shop', 'work']);
});

await test('Shopify は、要る 5 つがそろった人にだけ「今できる」と出る', () => {
  assert.deepEqual([...NOAH_ACCOUNTS.find((account) => account.id === 'shopify').needs].sort(), [...EVE_EARN_NEEDS].sort());
  for (const person of EVERY) {
    const full = EVE_EARN_NEEDS.every((need) => person.has[need]);
    const now = eveEarnPlan(person).options.some((option) => option.now && option.id.includes('shopify'));
    assert.equal(now, full, JSON.stringify(person));
  }
});

await test('受入 3: 3 つを超えない。人が要る仕事・後回し・金融は 0 件。「今できる」と足りない物が食い違わない', () => {
  const blueprints = new Map(noahBlueprints().map((plan) => [plan.id, plan]));
  for (const person of EVERY) for (const pick of [null, 'design']) {
    const plan = eveEarnPlan(person, pick);
    assert.ok(plan.options.length >= 1 && plan.options.length <= EVE_EARN_LIMIT);
    assert.equal(new Set(plan.options.map((option) => option.id)).size, plan.options.length);
    for (const option of plan.options) {
      const source = blueprints.get(option.id);
      assert.ok(source && !source.hold && !source.finance, option.id);
      assert.equal(personNeeded({ title: source.label, body: source.steps.map((step) => step.label).join('\n') }), null);
      assert.ok(source.steps.every((step) => step.kind !== 'human' || step.id === 'payout' || step.id.startsWith('signup:')), option.id);
      // 要る登録は、売り場の表から数え直した物と同じ。
      const wanted = new Set(source.accounts.flatMap((id) => NOAH_ACCOUNTS.find((account) => account.id === id).needs));
      assert.deepEqual(option.missing, EVE_EARN_NEEDS.filter((need) => wanted.has(need) && !person.has[need]));
      assert.equal(option.now, option.missing.length === 0);
      // 始められる工程は、応募・公開・登録・支払いを含まない。本人が押す工程は、印が付く。
      assert.ok(option.steps.length > 0);
      const labels = new Map(source.steps.map((step) => [step.label, step]));
      for (const label of option.steps) { const step = labels.get(label); assert.equal(step.kind, 'auto'); assert.doesNotMatch(step.capability, /^(?:publish|gig|order|support|site\.host|proxy)/u); }
      assert.deepEqual(option.taps, source.steps.filter((step) => step.kind === 'tap').map((step) => step.label));
    }
    // 今できる物が先。その中では、本人が押す物が後ろ。
    const order = plan.options.map((option) => (option.now ? 0 : 2) + (option.taps.length ? 1 : 0));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
  }
});

await test('受入 4: 登録情報が 1 つも無い人にも、4 択の 1 問と、始められる物が出る。答えると、それに合う物に変わる', () => {
  const plan = eveEarnPlan(PEOPLE.nothing);
  assert.equal(plan.state, 'empty');
  assert.deepEqual(plan.ask.map((item) => item.id), ['writing', 'design', 'video', 'code']);
  assert.ok(plan.options.length > 0 && plan.options.every((option) => option.steps.length > 0));
  const picked = EVE_EARN_PICKS.map((item) => eveEarnPlan(PEOPLE.nothing, item.id));
  assert.equal(new Set(picked.map((item) => JSON.stringify(item.options))).size, 4);
  for (const item of picked) { assert.deepEqual(item.ask, []); assert.ok(item.options.some((option) => option.why === 'picked')); }
  // 知らない答えは、答えていないのと同じ。1 つでも登録情報がある人には、聞かない。
  assert.deepEqual(eveEarnPlan(PEOPLE.nothing, '__proto__'), plan);
  for (const person of EVERY.filter((item) => item.roles.length || Object.values(item.has).some(Boolean))) assert.deepEqual(eveEarnPlan(person).ask, []);
  // 登録情報のスキルが読めた人には、答えを当てない。
  assert.deepEqual(eveEarnPlan(PEOPLE.skill, 'design'), eveEarnPlan(PEOPLE.skill));
  assert.deepEqual(eveEarnPlan(facts([], ['__proto__', 'constructor', '知らない役割'])), plan);
});

await test('再利用に同意していない人は、空として扱う。足りないとは言わない', () => {
  const stopped = eveEarnPlan(facts([...EVE_EARN_NEEDS], ['writing'], ['x'], 'stopped')), empty = eveEarnPlan(PEOPLE.nothing);
  assert.equal(stopped.state, 'stopped');
  assert.deepEqual(stopped.options.map((option) => option.id), empty.options.map((option) => option.id));
  assert.ok(stopped.options.every((option) => !option.now && option.missing.length === 0));
  assert.deepEqual(stopped.gains, []);
  for (const patch of [{ reuseEnabled: false }, { paused: true }, { consents: [] }]) {
    assert.deepEqual(eveEarnFacts(profile(patch), ['x'], NOW), { reuse: 'stopped', has: has(), roles: [], accounts: [] });
  }
  assert.equal(eveEarnFacts(emptyNoahProfile(), [], NOW).reuse, 'ok');
  assert.equal(eveEarnFacts(null, [], NOW).reuse, 'ok');
});

await test('登録情報の印: 口座は 5 つの欄がそろった時だけ、書類は期限の内だけ「ある」', () => {
  assert.deepEqual(eveEarnFacts(profile(), [], NOW).has, has(...EVE_EARN_NEEDS));
  assert.equal(eveEarnFacts(profile({ fields: { ...SECRET, bankNumber: '  ' } }), [], NOW).has.bank, false);
  assert.equal(eveEarnFacts(profile({ fields: { ...SECRET, identityExpiry: '2026-12-24' } }), [], NOW).has.identity, false);
  assert.equal(eveEarnFacts(profile({ documents: [] }), [], NOW).has.identity, false);
});

await test('足りない登録の見せ方: 数は、売り場の表から数え直した数と同じ。増えない物は出さない', () => {
  assert.deepEqual(eveEarnPlan(PEOPLE.bank).gains, [{ add: ['identity'], more: 4 }]); // ココナラ・ランサーズ・クラウドワークス・Shopify
  assert.deepEqual(eveEarnPlan(PEOPLE.all).gains, []);
  // 執筆の人が使える売り場（売り場と、一緒に要る場所）を、表の要る物だけから数え直す。
  const venues = [['coconala'], ['lancers'], ['crowdworks'], ['note', 'x'], ['suzuri', 'instagram'], ['base-shop', 'instagram'], ['shopify', 'instagram']]
    .map((ids) => new Set(ids.flatMap((id) => NOAH_ACCOUNTS.find((account) => account.id === id).needs)));
  const count = (names) => venues.filter((needs) => [...needs].every((need) => names.includes(need))).length;
  for (const person of EVERY.filter((item) => item.roles.length === 1 && item.roles[0] === 'writing')) {
    const names = EVE_EARN_NEEDS.filter((need) => person.has[need]);
    for (const gain of eveEarnPlan(person).gains) assert.equal(gain.more, count([...names, ...gain.add]) - count(names), JSON.stringify([names, gain]));
    if (names.length < EVE_EARN_NEEDS.length) assert.ok(eveEarnPlan(person).gains.length > 0);
  }
  for (const person of EVERY) {
    const lack = EVE_EARN_NEEDS.filter((need) => !person.has[need]);
    for (const gain of eveEarnPlan(person).gains) {
      assert.ok(Number.isInteger(gain.more) && gain.more > 0);
      assert.ok(gain.add.length > 0 && gain.add.every((need) => lack.includes(need)));
      const next = eveEarnPlan({ ...person, has: { ...person.has, ...has(...gain.add), ...Object.fromEntries(EVE_EARN_NEEDS.filter((need) => person.has[need]).map((need) => [need, true])) } });
      assert.ok(next.options.some((option) => option.now), '足すと、今できる物がある');
    }
  }
});

await test('つながっている場所は、登録情報が無くても足りない物に数えない', () => {
  const person = facts(['email', 'bank'], ['writing']);
  assert.equal(eveEarnPlan(person).options.find((option) => option.kind === 'work').now, false);
  assert.equal(eveEarnPlan({ ...person, accounts: ['x', 'x', '知らない場所'] }).options.find((option) => option.kind === 'work').now, true);
});

await test('同じ入力なら同じ答え。通信しない。返した物を書き換えても、次の人の答えは変わらない', () => {
  const real = globalThis.fetch;
  globalThis.fetch = () => { throw Error('通信してはいけない'); };
  try {
    const first = eveEarnPlan(PEOPLE.all), copy = structuredClone(first);
    first.options[0].steps.push('書き換え'); first.options[0].missing.push('email'); first.options.length = 1;
    assert.deepEqual(eveEarnPlan(PEOPLE.all), copy);
  } finally { globalThis.fetch = real; }
});

await test('受入 6: 見込みの額・約束の文が、答えにも画面の文にも無い', () => {
  for (const person of EVERY) assert.doesNotMatch(JSON.stringify(eveEarnPlan(person)), MONEY);
  for (const text of Object.keys(NOAH_EARN_MESSAGES)) assert.doesNotMatch(text, MONEY);
  for (const [en] of Object.values(NOAH_EARN_MESSAGES)) assert.doesNotMatch(en, /guarantee|per month|\$|¥|income/iu);
});

await test('答えに出る言葉は、全部 5 つの言葉に訳がある', () => {
  const words = new Set(Object.values(EVE_EARN_NEED_LABELS).concat(EVE_EARN_PICKS.map((item) => item.label)));
  for (const person of EVERY) for (const option of eveEarnPlan(person).options) for (const word of [option.what, option.where, option.skill, ...option.steps, ...option.taps]) if (word) words.add(word);
  for (const word of words) if (/[ぁ-んァ-ヶ一-龠]/u.test(word)) for (const locale of ['en', 'zh-CN', 'ko', 'es', 'ar']) assert.notEqual(noahTranslate(locale, word), word, `${locale}: ${word}`);
});

await test('口: 登録情報の中身を返さない。記録にも書かない', async () => {
  const written = [];
  const consoleNames = ['log', 'info', 'warn', 'error', 'debug'], before = consoleNames.map((name) => console[name]);
  for (const name of consoleNames) console[name] = (...args) => written.push(args.join(' '));
  try {
    for (const patch of [{}, { paused: true }, { documents: [] }]) {
      const { status, body } = await ask(api({ profile: async () => profile(patch) }));
      assert.equal(status, 200);
      assert.deepEqual(Object.keys(body).sort(), ['open', 'plan', 'run']);
      const text = JSON.stringify(body);
      for (const value of [...Object.values(SECRET).filter((item) => item !== '普通'), DOCUMENT.id, DOCUMENT.name, 'user-1']) assert.equal(text.includes(value), false, value);
      assert.equal(body.run, null);
    }
    await ask(api({ profile: async () => { throw Error(SECRET.name); } }));
  } finally { consoleNames.forEach((name, index) => { console[name] = before[index]; }); }
  assert.deepEqual(written, []);
});

await test('口: 設定 EVE_EARN_PHRASE は、無い時・知らない値で閉じる。閉じた時は、登録情報を読まない', async () => {
  const scope = await ownerScopeFor('user-1');
  const operator = async (owner) => owner === 'boss';
  for (const [setting, owner, open] of [
    [undefined, 'boss', false], ['', 'boss', false], ['true', 'boss', false], ['ON', 'boss', false], ['off', 'boss', false],
    ['operator', 'boss', true], ['operator', 'user-1', false], ['operator', null, false],
    [`operator,${scope}`, 'user-1', true], [`operator, ${scope}`, 'user-2', false], ['on', 'user-1', true], ['on', null, true],
  ]) assert.equal(await eveEarnOpen(setting, owner, operator), open, `${setting} ${owner}`);
  const never = async () => { throw Error('読んではいけない'); };
  for (const setting of [undefined, '', 'true', 'operator']) {
    assert.deepEqual(await ask(api({ setting, profile: never, accounts: never })), { status: 200, body: { open: false } });
  }
  assert.deepEqual(await ask(api({ setting: undefined, authenticate: never })), { status: 200, body: { open: false } });
});

await test('口: サインインしていない人にも行き止まりを作らない。読めない時は「登録情報が無い」と言わない', async () => {
  const guest = await ask(api({ authenticate: async () => { throw Error('UNAUTHORIZED'); } }), '?pick=video');
  assert.equal(guest.body.plan.state, 'empty');
  assert.ok(guest.body.plan.options.some((option) => option.why === 'picked'));
  for (const patch of [{ profile: async () => { throw Error('storage'); } }, { authenticate: async () => { throw Error('down'); } }]) {
    const { status, body } = await ask(api(patch));
    assert.equal(status, 503); assert.equal('plan' in body, false);
  }
  const posted = await api()(new Request('https://avoado.si/api/eve/earn', { method: 'POST' }));
  assert.equal(posted.status, 405);
  assert.equal((await api()(new Request('https://avoado.si/api/eve/earn'))).headers.get('cache-control'), 'private, no-store');
});

await test('千人が同時に、くり返し送っても、答えが混ざらない', async () => {
  const people = Array.from({ length: 1000 }, (_, index) => EVERY[index % EVERY.length]);
  const toProfile = (person) => profile({
    documents: person.has.identity ? [DOCUMENT] : [],
    fields: { ...(person.has.email ? { email: SECRET.email } : {}), ...(person.has.phone ? { phone: SECRET.phone } : {}), ...(person.has.address ? { address: SECRET.address } : {}),
      ...(person.has.bank ? { bankName: 'a', bankBranch: 'b', bankType: '普通', bankNumber: '1', bankHolder: 'c' } : {}), skills: { web: 'Web制作', code: 'プログラミング', writing: '執筆', slides: '資料作成', design: 'バナー', video: '動画編集', translation: '翻訳' }[person.roles.length === 1 ? person.roles[0] : ''] ?? (person.roles.length ? 'Web制作 プログラミング 執筆 資料作成 バナー 動画編集 翻訳' : '') },
  });
  const handler = api({ authenticate: async (request) => request.headers.get('x-test-owner'), profile: async (owner) => { await new Promise((resolve) => setImmediate(resolve)); return toProfile(people[Number(owner)]); } });
  const send = (index) => handler(new Request('https://avoado.si/api/eve/earn', { headers: { 'x-test-owner': String(index) } })).then((response) => response.json());
  const answers = await Promise.all([...people.keys(), ...people.keys()].map(send));
  answers.forEach((answer, index) => assert.deepEqual(answer.plan, eveEarnPlan(people[index % 1000]), String(index % 1000)));
});
