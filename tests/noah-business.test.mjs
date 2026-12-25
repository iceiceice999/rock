// task 122: 稼ぎ方の設計図。分類表から数百の設計図を作り、工程の種類・理由・アカウント・費用を持たせ、確かめたエージェントだけを工程に当て、
// 並べ、アカウントを作る順と Eve が作る物を出す。予算は稼いだ分だけ、続けるか止めるかは決まった数で決める。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { japaneseNoahLocale } from './fixtures/noah/locale.mjs';
import {
  NOAH_ACCOUNTS, NOAH_AFFILIATE_VERTICALS, NOAH_CAPABILITIES, NOAH_GIG_BASIS, NOAH_GIG_MARKETS, NOAH_GIG_SKILLS, NOAH_OSHI_AGENT, NOAH_OSHI_EXCLUDED, NOAH_OSHI_FANDOMS, NOAH_OSHI_PAINS, NOAH_BUSINESS_SEED_YEN, noahAccountKit, noahAgentsFor, noahBlueprints,
  noahBusinessAllowance, noahBusinessCanSpend, noahEveBacklog, noahPlanBlueprints, noahTrialDecision,
  NOAH_STEP_WAITS, noahBlueprintLevels, noahBlueprintReady, noahBlueprintWaitProblem, noahBlueprintWithout,
} from '../lib/noah-business.ts';
import { noahVenue } from '../lib/noah-hands.ts';
import { businessMarkdown, businessReport } from '../scripts/noah-business-plan.mjs';

const DAY = 86_400_000;

void test('blueprints: hundreds of ways to earn, from the taxonomy, the same every time, each from sign-up to payout', () => {
  const all = noahBlueprints();
  assert.ok(all.length >= 400, `${all.length}`);
  assert.deepEqual(new Set(all.map((b) => b.model)), new Set(['affiliate', 'gig', 'digital', 'ads', 'commerce', 'app', 'oshi', 'tool']));
  assert.equal(new Set(all.map((b) => b.id)).size, all.length, 'ids are unique');
  assert.deepEqual(noahBlueprints(), all, 'deterministic');
  const accounts = new Set(NOAH_ACCOUNTS.map((a) => a.id));
  for (const b of all) {
    assert.deepEqual(b.steps.slice(-3).map((s) => s.id), ['track', 'decide', 'payout'], b.id);
    assert.equal(new Set(b.steps.map((s) => s.id)).size, b.steps.length, `${b.id}: step ids`);
    for (const s of b.steps) {
      if (s.kind !== 'auto') assert.ok(s.reason, `${b.id}/${s.id}: a person is involved, so the reason is shown`);
      if (s.capability) assert.ok(NOAH_CAPABILITIES[s.capability], `${b.id}/${s.id}`);
      if (s.account) assert.ok(accounts.has(s.account), `${b.id}/${s.id}: ${s.account}`);
    }
    for (const a of b.accounts) assert.ok(b.steps.some((s) => s.id === `signup:${a}` && s.kind === 'human'), `${b.id}: sign-up for ${a}`);
    // 登録の前に、規約と要件を確かめる。
    for (const a of b.accounts) assert.ok(b.steps.findIndex((s) => s.id === `rules:${a}`) < b.steps.findIndex((s) => s.id === `signup:${a}`), `${b.id}: rules before ${a}`);
  }
});

void test('blueprints: finance gets Noelle\'s own check; ads are labelled; TikTok publishing is a tap; passwords, codes, ID and bank stay with the person', () => {
  const all = noahBlueprints(), byId = new Map(all.map((b) => [b.id, b]));
  const fx = byId.get('affiliate:fx:tiktok');
  assert.ok(fx.finance && fx.steps.some((s) => s.id === 'finance-review' && s.kind === 'review'));
  assert.ok(fx.steps.some((s) => s.id === 'disclose' && s.capability === 'compliance.check'));
  assert.equal(fx.steps.find((s) => s.id === 'publish:tiktok').kind, 'tap');
  assert.equal(byId.get('affiliate:beauty:blog').steps.some((s) => s.kind === 'review'), false);
  for (const v of NOAH_AFFILIATE_VERTICALS) assert.equal(byId.get(`affiliate:${v.id}:x`).finance, !!v.finance);
  const signup = fx.steps.find((s) => s.id === 'signup:asp-a8');
  assert.match(signup.reason, /パスワード.*確認コード.*口座/);
});

void test('plan: only verified agents count; word matches are candidates; owned accounts drop their sign-up; the order is fixed', () => {
  const agents = [{ id: 'a', name: 'Video Maker', summary: 'makes short video' }, { id: 'b', name: 'Arabic Name Calligraphy', summary: 'writes your name' }];
  assert.deepEqual(noahAgentsFor('content.video', agents).map((a) => a.id), ['a']);
  const none = noahPlanBlueprints({}), withVideo = noahPlanBlueprints({ 'content.video': ['a'] });
  const pick = (plans, id) => plans.find((p) => p.id === id);
  assert.ok(pick(none, 'ads:ai:youtube').gaps.includes('content.video'));
  assert.ok(!pick(withVideo, 'ads:ai:youtube').gaps.includes('content.video'));
  assert.ok(pick(withVideo, 'ads:ai:youtube').score > pick(none, 'ads:ai:youtube').score);
  const owned = noahPlanBlueprints({}, new Set(['youtube', 'youtube-partner']));
  assert.equal(pick(owned, 'ads:ai:youtube').humanSteps, pick(none, 'ads:ai:youtube').humanSteps - 2);
  assert.ok(!pick(owned, 'ads:ai:youtube').steps.some((s) => s.id === 'rules:youtube'));
  assert.deepEqual(noahPlanBlueprints({}).map((p) => p.id), none.map((p) => p.id));
  for (let i = 1; i < none.length; i++) assert.ok(none[i - 1].score >= none[i].score);
  // 本人の工程が多い物ほど下がる（他が同じなら）。
  const fx = pick(none, 'affiliate:fx:x'), beauty = pick(none, 'affiliate:beauty:x');
  assert.ok(beauty.score > fx.score, 'the extra finance check costs a little');
});

void test('account kit and Eve backlog: what to create first, and which missing abilities block the most', () => {
  const plans = noahPlanBlueprints({});
  const kit = noahAccountKit(plans, 50);
  for (let i = 1; i < kit.length; i++) assert.ok(kit[i - 1].unlocks >= kit[i].unlocks);
  assert.ok(kit.every((a) => a.needs.length && a.label));
  const backlog = noahEveBacklog(plans);
  assert.equal(backlog[0].blocked, plans.length, 'market research is in every blueprint');
  assert.ok(!backlog.some((b) => b.capability === 'optimize.rules'), 'the keep/stop rules run inside Noah');
});

void test('account kit counts what one more detail opens: only accounts the blueprints use, only marketplaces that can be read, before and after', () => {
  const plans = noahPlanBlueprints({}), before = noahAccountKit(plans, 50);
  const ALL = ['email', 'phone', 'identity', 'bank', 'address', 'site', 'tax'];
  const gain = (has, add, owned) => noahAccountKit(plans, plans.length, { has, add, owned });
  assert.deepEqual(gain(['email', 'phone', 'bank'], ['identity']).markets, ['coconala', 'crowdworks', 'lancers']);
  assert.deepEqual(gain(['email', 'phone', 'bank'], ['identity'], new Set(['coconala'])).markets, ['crowdworks', 'lancers']);
  assert.deepEqual(gain(ALL, ['bank']), { markets: [], ways: 0 });
  assert.deepEqual(gain(['email', 'phone'], []), { markets: [], ways: 0 });
  // 分けて足しても、まとめて足しても、合計は同じ。
  assert.equal(gain([], ['email', 'phone']).ways + gain(['email', 'phone'], ['bank']).ways, gain([], ['email', 'phone', 'bank']).ways);
  // 2026-12-25 に足した 4 つの売り場は、印の表にはあるが、設計図が使わないので数えない。
  const added = ['upwork', 'mercor', 'atsoho', 'doska'];
  assert.ok(added.every((id) => NOAH_ACCOUNTS.some((a) => a.id === id)));
  assert.ok(!plans.some((p) => p.accounts.some((id) => added.includes(id))));
  assert.ok(!gain([], ALL).markets.some((id) => added.includes(id)));
  // 設計図に出てきても、売り場の表で募集を読まない所（mercor）と、表に無い所（doska）は、応募できる売り場ではない。
  const gig = plans.find((p) => p.model === 'gig'), only = (id) => noahAccountKit([{ ...gig, accounts: [id] }], 1, { has: [], add: ALL }).markets;
  assert.deepEqual([...added, 'coconala'].map((id) => only(id).length), [1, 0, 1, 0, 1]);
  // 今までの呼び方の答えは変わらない。
  assert.deepEqual(noahAccountKit(plans, 50), before);
  assert.ok(Array.isArray(before) && before.every((a) => Number.isInteger(a.unlocks)));
});

void test('budget: spend only what was earned (approved revenue), starting from a small seed', () => {
  assert.equal(noahBusinessAllowance({ approvedYen: 0, spentYen: 0 }), NOAH_BUSINESS_SEED_YEN);
  assert.equal(noahBusinessAllowance({ approvedYen: 5000, spentYen: 12_000, reservedYen: 1000 }), 2000);
  assert.equal(noahBusinessCanSpend({ approvedYen: 0, spentYen: 9000 }, 1000), true);
  assert.equal(noahBusinessCanSpend({ approvedYen: 0, spentYen: 9000 }, 1001), false);
  assert.equal(noahBusinessCanSpend({ approvedYen: 0, spentYen: 0 }, -1), false);
  assert.throws(() => noahBusinessAllowance({ approvedYen: -1, spentYen: 0 }));
});

void test('trial: scale when approved revenue covers twice the cost, keep with clicks or an approval, stop quiet trials after 14 days and 10 outputs', () => {
  const base = { startedAt: 0, now: 3 * DAY, outputs: 3, clicks: 0, approved: 0, approvedYen: 0, costYen: 1000 };
  assert.equal(noahTrialDecision(base), 'wait');
  assert.equal(noahTrialDecision({ ...base, approved: 1, approvedYen: 2000 }), 'scale');
  assert.equal(noahTrialDecision({ ...base, approved: 1, approvedYen: 500 }), 'continue');
  assert.equal(noahTrialDecision({ ...base, clicks: 50 }), 'continue');
  assert.equal(noahTrialDecision({ ...base, now: 14 * DAY, outputs: 10, clicks: 19 }), 'stop');
  assert.equal(noahTrialDecision({ ...base, now: 14 * DAY, outputs: 9, clicks: 0 }), 'wait', 'not enough tries yet');
});

void test('report: verified mappings for agents no longer listed are ignored; the markdown names the first steps and the facts with sources', () => {
  const runnable = [{ id: 'a', name: 'Video Maker', summary: 'video' }];
  const report = businessReport({ runnable, discovered: [{ id: 'd', name: 'Social Poster', summary: 'post to tiktok', url: 'https://github.com/x/y' }], verified: { 'content.video': ['a', 'gone'] }, now: Date.UTC(2026, 10, 22) });
  assert.equal(report.coverage.find((c) => c.capability === 'content.video').verified, 1);
  assert.ok(report.eve.find((e) => e.capability === 'publish.sns').discovered.some((d) => d.name === 'Social Poster'));
  const md = businessMarkdown(report);
  assert.match(md, /## アカウントを作る順/); assert.match(md, /\[本人\]/);
  assert.deepEqual(report.byMoney, { 'company-seller': 70, 'company-referral': 170, person: 329, noPlatform: 126 });
  assert.match(md, /お金の受け取り方: 会社が売主 70・会社は紹介料だけ 170・本人が受ける 329。売り場を通さない物は 126 件。/);
  assert.ok(report.top.every((row) => md.includes(`| ${row.label} |`) && row.money.note));
  // 確かめた事実は、出典の URL と一緒に出る。
  for (const account of report.accounts) for (const fact of account.facts ?? []) assert.ok(md.includes(fact.source), fact.source);
  const data = JSON.parse(readFileSync(new URL('../data/noah-business-capabilities.json', import.meta.url), 'utf8'));
  assert.equal(data.schema, 'noah-business-capabilities/1');
  for (const [capability, ids] of Object.entries(data.verified)) { assert.ok(NOAH_CAPABILITIES[capability], capability); assert.ok(Array.isArray(ids)); }
});

void test('推し活: one Noah agent aimed at the researched pains — complete info, cheaper trips, safety; applying, booking and cancelling are the fan\'s own tap', () => {
  const steps = new Map(NOAH_OSHI_AGENT.steps.map((s) => [s.id, s]));
  for (const id of ['collect', 'schedule', 'trip-plan', 'hotel-better', 'official-resale', 'goods-preorder', 'cap']) assert.equal(steps.get(id).kind, 'auto', id);
  for (const id of ['apply', 'hotel-hold', 'hotel-release']) assert.equal(steps.get(id).kind, 'tap', id);
  assert.match(steps.get('apply').reason, /BOT/); assert.match(steps.get('hotel-release').reason, /戻せない/);
  for (const s of NOAH_OSHI_AGENT.steps) if (s.capability) assert.ok(NOAH_CAPABILITIES[s.capability], s.id);
  // 困り事は出典付き。強い困り事には、必ず工程が当たる。工程の ID は実在する。
  for (const pain of NOAH_OSHI_PAINS) {
    assert.ok(pain.sources.length && pain.sources.every((u) => u.startsWith('https://')), pain.id);
    const answer = NOAH_OSHI_AGENT.answers[pain.id] ?? [];
    if (pain.strength === 'high') assert.ok(answer.length, `${pain.id} has an answer`);
    for (const id of answer) assert.ok(steps.has(id), `${pain.id} → ${id}`);
  }
  assert.equal(NOAH_OSHI_AGENT.startLanguage, 'ja'); assert.deepEqual([...NOAH_OSHI_AGENT.reminders.freeCancel], [-86_400_000, -21_600_000]);
  assert.ok(NOAH_OSHI_AGENT.polling.officialMs >= 15 * 60_000 && NOAH_OSHI_AGENT.polling.restockMs >= 5 * 60_000, 'polite polling');
});

void test('推し活: the company earns from trips and supplies now; overseas proxy buying is on hold, human-paced, and never tickets', () => {
  const all = noahBlueprints(), oshi = all.filter((b) => b.model === 'oshi'), byId = new Map(all.map((b) => [b.id, b]));
  assert.ok(!oshi.some((b) => b.id.startsWith('oshi:assistant:')), 'the assistant is a Noah agent, not a separate subscription');
  const proxy = byId.get('oshi:proxy-overseas:anime:x');
  assert.match(proxy.hold, /後回し/);
  assert.equal(proxy.steps.find((s) => s.id === 'buy').kind, 'tap'); assert.match(proxy.steps.find((s) => s.id === 'buy').reason, /人の速さ/);
  assert.equal(proxy.steps.find((s) => s.id === 'license').kind, 'review');
  for (const id of ['receive', 'ship']) assert.equal(proxy.steps.find((s) => s.id === id).kind, 'human', id);
  const plans = noahPlanBlueprints({}), firstHeld = plans.findIndex((p) => p.hold);
  assert.ok(firstHeld > 0 && plans.slice(firstHeld).every((p) => p.hold), 'held blueprints come after all others');
  assert.equal(oshi.filter((b) => b.id.startsWith('oshi:proxy-overseas:')).length, NOAH_OSHI_FANDOMS.length * 3);
  assert.ok(!oshi.some((b) => /ticket|チケット/u.test(b.id) || b.steps.some((s) => /チケットを(仕入|売)|転売する|買い占め/u.test(s.label))));
  assert.ok(byId.get('oshi:supplies:suzuri-pod').steps.some((s) => s.id === 'rights' && s.capability === 'compliance.check'));
  for (const ex of NOAH_OSHI_EXCLUDED) assert.ok(ex.reason && ex.source.startsWith('https://'), ex.id);
  assert.deepEqual(NOAH_OSHI_EXCLUDED.map((e) => e.id), ['ticket-auto-apply', 'ticket-resale', 'limited-sniping', 'multi-account', 'queue-bypass', 'fan-made-goods']);
});

// 2026-11-22 本人の評価「（工程を『何を待つか』で並べ直した図は）いいとおもう」: 工程は待つ相手が全部終わったら始め、同時に進められる物は同時に進める。
void test('waits: every step says what it waits for, only earlier steps, so the list order still works one by one; same steps, fewer levels', () => {
  for (const b of noahBlueprints()) {
    assert.equal(noahBlueprintWaitProblem(b.steps), null, b.id);
    const levels = noahBlueprintLevels(b.steps);
    assert.equal(levels.flat().length, b.steps.length, `${b.id}: every step is in one level`);
    assert.ok(levels.length < b.steps.length, `${b.id}: some steps run at the same time (${levels.length} levels for ${b.steps.length} steps)`);
    assert.deepEqual(levels.at(-1).map((s) => s.id), ['decide', 'payout'], `${b.id}: the last level decides and checks the payout`);
    for (const s of b.steps) if (s.waitNote) assert.ok(Object.values(NOAH_STEP_WAITS).includes(s.waitNote), `${b.id}/${s.id}: the reason comes from the table`);
  }
  // 待つ相手の書き方を間違えた設計図は、段にしない。
  assert.match(noahBlueprintWaitProblem([{ id: 'a', label: 'A', kind: 'auto', after: ['b'] }, { id: 'b', label: 'B', kind: 'auto', after: [] }]), /前に無い工程/);
  assert.match(noahBlueprintWaitProblem([{ id: 'a', label: 'A', kind: 'auto' }]), /何を待つか/);
  assert.throws(() => noahBlueprintLevels([{ id: 'a', label: 'A', kind: 'auto', after: ['a'] }]));
});

void test('waits: FX × YouTube — 19 steps in 11 levels (the ASP sign-up needs the channel first); scripts and the LP are made while the partnership application waits', () => {
  const fx = noahBlueprints().find((b) => b.id === 'affiliate:fx:youtube');
  assert.equal(fx.steps.length, 19);
  assert.deepEqual(noahBlueprintLevels(fx.steps).map((level) => level.map((s) => s.id)), [
    ['rules:youtube', 'rules:asp-a8', 'research'], ['signup:youtube'], ['signup:asp-a8'], ['media:asp-a8', 'offers'], ['apply', 'script', 'lp'],
    ['video', 'voice', 'lp-host'], ['disclose'], ['finance-review'], ['publish:youtube'], ['track'], ['decide', 'payout'],
  ]);
  const step = (id) => fx.steps.find((s) => s.id === id);
  assert.equal(step('media:asp-a8').waitNote, NOAH_STEP_WAITS.media);
  assert.deepEqual(step('signup:asp-a8').after, ['rules:asp-a8', 'signup:youtube'], 'the ASP asks for the channel at sign-up');
  assert.deepEqual(step('publish:youtube').after, ['finance-review', 'apply', 'signup:youtube'], 'the link goes up only after the partnership and the checks');
  // 本人の工程（提携の申し込み）を待っていない工程は、先に進む。
  const done = new Set(['rules:asp-a8', 'rules:youtube', 'research', 'signup:asp-a8', 'signup:youtube', 'media:asp-a8', 'offers']);
  assert.deepEqual(noahBlueprintReady(fx.steps, done).map((s) => s.id), ['apply', 'script', 'lp']);
  done.add('script'); done.add('lp');
  assert.deepEqual(noahBlueprintReady(fx.steps, done).map((s) => s.id), ['apply', 'video', 'voice', 'lp-host'], 'video, voice and hosting go on while apply waits');
  assert.deepEqual(noahBlueprintReady(fx.steps, new Set()).map((s) => s.id), ['rules:youtube', 'rules:asp-a8', 'research'], 'at the start, nothing waits for a person');
});

void test('waits: monetization (AdSense, YouTube Partner) is applied for after something is published; drafts and research do not wait for sign-up', () => {
  const byId = new Map(noahBlueprints().map((b) => [b.id, b]));
  for (const id of ['ads:ai:youtube', 'ads:ai:blog', 'oshi:calendar-media:anime']) {
    const steps = byId.get(id).steps, signup = steps.find((s) => /^signup:(adsense|youtube-partner)$/u.test(s.id));
    assert.ok(signup.after.some((a) => a.startsWith('publish')), `${id}: ${signup.after.join(', ')}`);
    assert.equal(signup.waitNote, NOAH_STEP_WAITS.monetize);
    assert.ok(steps.find((s) => s.id === 'track').after.includes(signup.id), `${id}: revenue is read once monetization is on`);
  }
  assert.deepEqual(byId.get('gig:translation:coconala')?.steps.find((s) => s.id === 'listing').after ?? [], []);
  for (const b of byId.values()) {
    const research = b.steps.find((s) => s.id === 'research');
    if (research) assert.deepEqual(research.after, [], `${b.id}: research waits for nothing`);
  }
});

void test('waits: dropping steps (owned accounts) keeps the chain — whoever waited for a dropped step waits for what it waited for', () => {
  const steps = [
    { id: 'rules:a', label: 'r', kind: 'auto', after: [] }, { id: 'signup:a', label: 's', kind: 'human', after: ['rules:a'] },
    { id: 'x', label: 'x', kind: 'auto', after: [] }, { id: 'use', label: 'u', kind: 'auto', after: ['signup:a', 'x'] },
  ];
  assert.deepEqual(noahBlueprintWithout(steps, (s) => s.id.endsWith(':a')).map((s) => [s.id, s.after]), [['x', []], ['use', ['x']]]);
  const all = ['youtube', 'youtube-partner', 'asp-a8', 'x', 'instagram', 'tiktok', 'hosting', 'adsense', 'coconala', 'apple-developer'];
  for (const owned of [new Set(['youtube', 'youtube-partner']), new Set(all)]) {
    for (const p of noahPlanBlueprints({}, owned)) {
      assert.equal(noahBlueprintWaitProblem(p.steps), null, p.id);
      assert.ok(!p.steps.some((s) => s.after.some((id) => id.endsWith(':youtube') && id.startsWith('signup'))), `${p.id}: no step waits for a dropped sign-up`);
    }
  }
  const ads = noahPlanBlueprints({}, new Set(['youtube', 'youtube-partner'])).find((p) => p.id === 'ads:ai:youtube');
  assert.deepEqual(ads.steps.find((s) => s.id === 'track').after, ['publish:youtube']);
});

void test('the blueprint page (/noah/review/business) shows plans only to an authenticated reviewer; ?id= opens the leveled explanation', async () => {
  const { runInNewContext } = await import('node:vm');
  const ts = (await import('typescript')).default;
  const { noahReviewerAccess } = await import('../lib/noah-reviewer.ts');
  const business = await import('../lib/noah-business.ts');
  const navigation = await import('../lib/noah-navigation.ts');
  const jsx = (type, props) => ({ type, props });
  const source = ts.transpileModule(readFileSync(new URL('../app/noah/review/business/page.tsx', import.meta.url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const capabilities = JSON.parse(readFileSync(new URL('../data/noah-business-capabilities.json', import.meta.url), 'utf8'));
  const nodes = (tree) => (tree && typeof tree === 'object' ? [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)] : []);
  const render = async (owner, id) => {
    const deps = noahReviewerAccess(async (request) => { assert.equal(request.headers.get('cookie'), 'session-fixture'); if (!owner) throw Error('UNAUTHORIZED'); return owner; }, 'reviewer', '');
    const modules = {
      'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, 'next/headers': { headers: async () => new Headers({ cookie: 'session-fixture' }) }, 'next/link': { default: 'a' },
      '@/data/noah-business-capabilities.json': { default: capabilities }, '@/components/noah-blueprint-levels': { default: 'levels' }, '@/components/noah-reward-lens': { default: 'reward-lens' }, '@/lib/noah-reward-lens-server': { noahRewardLensOpen: () => false }, '@/lib/noah-business': business,
      '@/lib/noah-navigation': navigation,
      '@/lib/noah-intake-server': { noahIntakeDependencies: () => deps }, '@/components/noah-service.module.css': { default: {} }, '@/components/noah-blueprint-levels.module.css': { default: {} },
      '@/components/noah-locale': japaneseNoahLocale,
    };
    const exports = {};
    runInNewContext(source, { exports, Request, encodeURIComponent, require: (name) => { assert.ok(name in modules, name); return modules[name]; } });
    const tree = await exports.default({ searchParams: Promise.resolve(id ? { id } : {}) });
    return typeof tree.type === 'function' ? { name: tree.type.name, page: tree.type(tree.props) } : { name: tree.type, page: tree };
  };
  for (const owner of ['other-owner', null]) {
    const { page } = await render(owner, 'affiliate:fx:youtube');
    assert.equal(page.type, 'main');
    assert.ok(!nodes(page).some((n) => n.type === 'levels' || (n.type === 'a' && String(n.props.href).includes('?id='))), `${owner}: nothing of the plans`);
  }
  const list = await render('reviewer');
  assert.equal(list.name, 'List');
  assert.equal(nodes(list.page).filter((n) => n.type === 'a' && String(n.props.href).startsWith('/noah/review/business?id=')).length, business.noahBlueprints().length);
  const detail = await render('reviewer', 'affiliate:fx:youtube');
  assert.equal(detail.name, 'Detail');
  const levels = nodes(detail.page).find((n) => n.type === 'levels');
  assert.equal(levels.props.steps.length, 19);
  assert.match(JSON.stringify(nodes(detail.page).map((n) => n.props?.children).filter((c) => typeof c === 'string' || Array.isArray(c))), /待つ相手の前提/);
  assert.equal((await render('reviewer', 'no-such-plan')).name, 'List', 'an unknown id falls back to the list');
  // お金の受け取り方の印（2026-12-04）: 一覧の行と、説明画面に出る。
  const texts = (page) => JSON.stringify(nodes(page).map((n) => n.props?.children).flat(Infinity).filter((c) => typeof c === 'string'));
  assert.match(texts(list.page), /会社が売主・売り場を通さない/);
  assert.match(texts(list.page), /本人が受ける・売り場を通す/);
  const fxMoney = texts(detail.page);
  assert.match(fxMoney, /お金の受け取り方/);
  assert.match(fxMoney, /金融の紹介は、紹介先が日本で登録された会社か/);
  assert.match(fxMoney, /まだ無い（根拠の文が無い間は、会社で受ける形にしない）/);
  const toolMoney = texts((await render('reviewer', 'tool:text:own-site')).page);
  assert.match(toolMoney, /会社のサイト（\/tools）で、会社の決済に払う/);
});

// 2026-12-04 本人「一旦その会社に、送金されて、そこから分配する」「どれかのプラットフォームを通さずに収益化できるような仕組み」。
void test('money: every blueprint says who receives, whether a platform sits in between, and on what basis; no basis means no company route', async () => {
  const { NOAH_COMPANY_BASIS, NOAH_MONEY_LABELS, NOAH_MONEY_POINTS, noahMoneyRoute } = await import('../lib/noah-business.ts');
  const all = noahBlueprints();
  const pick = (id) => all.find((b) => b.id === id);
  const tally = (key) => all.reduce((sum, b) => ({ ...sum, [key(b)]: (sum[key(b)] ?? 0) + 1 }), {});
  for (const b of all) {
    assert.ok(NOAH_MONEY_LABELS[b.money.payee], b.id);
    assert.ok(['seller', 'referral'].includes(b.money.form) && typeof b.money.platform === 'boolean' && b.money.note.endsWith('。'), b.id);
    assert.equal(b.money.payee === 'person', b.money.basis === null, `${b.id}: a company route always carries its basis, and nothing else does`);
    if (b.money.basis) assert.ok(b.money.basis.text && (b.money.basis.source.startsWith('https://') || /^docs\/[\w/.-]+\.md$/.test(b.money.basis.source)), b.id);
    if (b.hold || b.finance) assert.equal(b.money.payee, 'person', `${b.id}: held and finance blueprints never start under the company name`);
    assert.deepEqual(noahMoneyRoute(b), b.money, `${b.id}: the same answer every time`);
  }
  assert.deepEqual(tally((b) => b.money.payee), { person: 329, 'company-seller': 70, 'company-referral': 170 });
  assert.deepEqual(tally((b) => `${b.money.form}:${b.money.platform ? 'platform' : 'direct'}`), { 'referral:platform': 290, 'seller:platform': 153, 'seller:direct': 126 });
  // 会社が売主になれるのは、根拠のある配る場所の小さな道具だけ（会社のサイト・Chrome・Edge）。
  assert.deepEqual(Object.keys(NOAH_COMPANY_BASIS).sort(), ['account:asp-a8', 'account:asp-moshimo', 'tool:chrome-web-store', 'tool:edge-addons', 'tool:own-site']);
  assert.ok(all.filter((b) => b.money.payee === 'company-seller').every((b) => b.model === 'tool' && !b.hold && !b.money.platform));
  assert.match(pick('tool:text:chrome-web-store').money.basis.source, /^https:\/\/developer\.chrome\.com\//);
  assert.match(pick('tool:text:edge-addons').money.basis.text, /secure third-party purchase API/);
  assert.equal(pick('tool:text:firefox-amo').money.payee, 'person', 'a store the builder cannot target yet is on hold');
  assert.match(pick('tool:text:own-site').steps.find((s) => s.id === 'payout').reason, /会社の決済（Stripe）/);
  assert.match(pick('tool:text:firefox-amo').steps.find((s) => s.id === 'payout').reason, /本人の口座/);
  assert.match(pick('affiliate:beauty:x').steps.find((s) => s.id === 'payout').reason, /本人の口座/);
  // 形と売り場: 紹介・広告は「紹介料」で売り場を通す。自分の店（Shopify・BASE）は通さない。SUZURI・KDP・ココナラ・App Store は通す。
  assert.deepEqual([pick('affiliate:beauty:x').money.form, pick('ads:ai:youtube').money.form, pick('oshi:calendar-media:idol').money.form], ['referral', 'referral', 'referral']);
  assert.deepEqual(['commerce:apparel:shopify-dropship', 'commerce:apparel:base-dropship', 'commerce:apparel:suzuri-pod', 'commerce:books:kdp-books', 'gig:writing:coconala', 'digital:prompts:note', 'app:utility:ios'].map((id) => [pick(id)?.money.form, pick(id)?.money.platform]),
    [['seller', false], ['seller', false], ['seller', true], ['seller', true], ['seller', true], ['seller', true], ['seller', true]]);
  assert.match(pick('commerce:apparel:shopify-dropship').money.note, /在庫を持たない販売は/);
  assert.match(pick('affiliate:fx:x').money.note, /金融の紹介は/);
  assert.match(pick('oshi:proxy-overseas:idol:x').money.note, /後回し.*その間は、会社で受ける形を決めない。$/);
  // 根拠の文が足されたら、紹介の形は「会社は紹介料だけ」に変わる。金融は、根拠があっても変わらない。払う相手の全部に根拠が要る。
  const a8 = { 'account:asp-a8': { text: '見本の根拠', source: 'https://example.com/terms' } };
  const beauty = pick('affiliate:beauty:x'), fx = pick('affiliate:fx:x');
  assert.ok(beauty.accounts.includes('asp-a8'), 'the fixture below relies on this blueprint using A8.net');
  assert.deepEqual([noahMoneyRoute(beauty, a8).payee, noahMoneyRoute(beauty, a8).basis.text, noahMoneyRoute(fx, a8).payee], ['company-referral', '見本の根拠', 'person']);
  assert.equal(noahMoneyRoute(pick('ads:ai:blog'), a8).payee, 'person');
  assert.equal(noahMoneyRoute(pick('tool:text:own-site'), {}).payee, 'person', 'without the basis table, nothing is a company route');
  // 並び: 会社で受けられる物に +10、売り場を通さない物に +5。ほかが同じなら、その分だけ上がる。
  assert.deepEqual(NOAH_MONEY_POINTS, { company: 10, noPlatform: 5 });
  const plans = noahPlanBlueprints({});
  const plan = (id) => plans.find((p) => p.id === id);
  const formula = (p) => Math.round((100 * p.covered / Math.max(1, p.steps.length) - 5 * p.humanSteps - 2 * p.tapSteps - p.reviewSteps - 3 * p.newAccounts - p.costYen / 1000 + 10 * p.evidence.length + (p.hold ? 0 : (p.money.payee === 'person' ? 0 : 10) + (p.money.platform ? 0 : 5))) * 100) / 100;
  for (const p of plans) assert.equal(p.score, formula(p), p.id);
  const own = plan('tool:text:own-site'), dropship = plan('commerce:apparel:shopify-dropship'), suzuri = plan('commerce:apparel:suzuri-pod');
  assert.equal(own.money.payee, 'company-seller');
  assert.equal(Math.round((dropship.score - suzuri.score) * 100) / 100, 5, 'the same steps, one without a marketplace in between');
  // 後回しの物には足さない。工程が同じ Chrome の設計図（+15）と比べると、ちょうど 15 低い。
  const held = plan('tool:text:firefox-amo'), chrome = plan('tool:text:chrome-web-store');
  assert.ok(held.hold && !held.money.platform && held.steps.length === chrome.steps.length);
  assert.equal(Math.round((chrome.score - held.score) * 100) / 100, 15, 'a held blueprint gets no money points');
});

// 2026-11-22 に確かめた事実（出典付き）: ASP は登録の時に載せる場の情報を入れる。AdSense は独自のコンテンツ、YouTube パートナーは公開した動画の再生で決まる。
void test('waits: every ASP sign-up waits for the place it will advertise on; the checked facts carry https sources', () => {
  for (const b of noahBlueprints()) {
    for (const s of b.steps) {
      const account = NOAH_ACCOUNTS.find((a) => `signup:${a.id}` === s.id);
      if (account?.kind !== 'asp') continue;
      assert.equal(s.waitNote, NOAH_STEP_WAITS.aspSignup, `${b.id}/${s.id}`);
      assert.ok(s.after.some((id) => id.startsWith('signup:')), `${b.id}/${s.id}: waits for the channel sign-up`);
    }
  }
  for (const id of ['asp-a8', 'asp-accesstrade', 'adsense', 'youtube-partner']) {
    const facts = NOAH_ACCOUNTS.find((a) => a.id === id).facts ?? [];
    assert.ok(facts.length && facts.every((f) => f.text && f.source.startsWith('https://')), id);
  }
  assert.match(NOAH_ACCOUNTS.find((a) => a.id === 'youtube-partner').facts.map((f) => f.text).join(' '), /2027-02-01/);
});

void test('basis from the terms (task 156): A8.net and Moshimo plans become company-referral and their explanation shows the original sentence', async () => {
  const { runInNewContext } = await import('node:vm');
  const ts = (await import('typescript')).default;
  const { noahReviewerAccess } = await import('../lib/noah-reviewer.ts');
  const business = await import('../lib/noah-business.ts');
  const navigation = await import('../lib/noah-navigation.ts');
  const all = business.noahBlueprints();
  const referral = all.filter((b) => b.money.payee === 'company-referral');
  assert.equal(referral.length, 170);
  // Only plans whose every referral payer has a basis move; finance, holds and no-stock sales stay with the person.
  assert.ok(referral.every((b) => !b.finance && !b.hold && b.accounts.filter((a) => a.startsWith('asp-') || ['amazon-associates', 'rakuten-affiliate', 'adsense', 'youtube-partner'].includes(a)).every((a) => ['asp-a8', 'asp-moshimo'].includes(a))));
  assert.ok(all.filter((b) => b.finance || b.hold).every((b) => b.money.payee === 'person'));
  for (const key of ['account:asp-a8', 'account:asp-moshimo']) {
    assert.match(business.NOAH_COMPANY_BASIS[key].text, /^「[^」]+。」（/);
    assert.match(business.NOAH_COMPANY_BASIS[key].source, /^https:\/\//);
  }
  const plan = referral.find((b) => b.money.basis === business.NOAH_COMPANY_BASIS['account:asp-a8']);
  assert.ok(plan, 'an A8.net plan uses the A8.net sentence');
  const jsx = (type, props) => ({ type, props });
  const source = ts.transpileModule(readFileSync(new URL('../app/noah/review/business/page.tsx', import.meta.url), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const capabilities = JSON.parse(readFileSync(new URL('../data/noah-business-capabilities.json', import.meta.url), 'utf8'));
  const deps = noahReviewerAccess(async () => 'reviewer', 'reviewer', '');
  const modules = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, 'next/headers': { headers: async () => new Headers({ cookie: 'session-fixture' }) }, 'next/link': { default: 'a' },
    '@/data/noah-business-capabilities.json': { default: capabilities }, '@/components/noah-blueprint-levels': { default: 'levels' }, '@/components/noah-reward-lens': { default: 'reward-lens' }, '@/lib/noah-reward-lens-server': { noahRewardLensOpen: () => false }, '@/lib/noah-business': business,
    '@/lib/noah-navigation': navigation, '@/lib/noah-intake-server': { noahIntakeDependencies: () => deps },
    '@/components/noah-service.module.css': { default: {} }, '@/components/noah-blueprint-levels.module.css': { default: {} },
    '@/components/noah-locale': japaneseNoahLocale,
  };
  const exports = {};
  runInNewContext(source, { exports, Request, encodeURIComponent, require: (name) => { assert.ok(name in modules, name); return modules[name]; } });
  const tree = await exports.default({ searchParams: Promise.resolve({ id: plan.id }) });
  const page = typeof tree.type === 'function' ? tree.type(tree.props) : tree;
  const nodes = (t) => (t && typeof t === 'object' ? [t, ...[t.props?.children].flat(Infinity).flatMap(nodes)] : []);
  const text = JSON.stringify(nodes(page).map((n) => n.props?.children).flat(Infinity).filter((c) => typeof c === 'string'));
  assert.ok(text.includes('メディアの責任において広告掲載等に関する必要な契約を締結した個人、法人、又は団体もこれに含む。'), plan.id);
  assert.ok([...text.matchAll(/https?:\/\/[\w.~:/?#@!$&*+,;=%-]+/g)].some(([url]) => url === 'https://www.a8.net/compliance/media-userpolicy.php'), plan.id);
});

// 稼ぎ方の事例集（R-noah-side-hustle-01〜04）。
const SKILLS_BEFORE_20261225 = ['writing', 'translation', 'logo', 'illustration', 'video-edit', 'thumbnail', 'data-entry', 'web', 'app', 'ai-setup', 'research', 'fortune-reading'];
const OFFICIAL_HOST = { coconala: 'coconala.com', lancers: 'lancers.jp', crowdworks: 'crowdworks.jp', fiverr: 'fiverr.com' };

void test('blueprints: every skill added since 2026-12-25 cites the venue\'s own page and the day it was read', () => {
  const added = NOAH_GIG_SKILLS.map(([id]) => id).filter((id) => !SKILLS_BEFORE_20261225.includes(id));
  assert.ok(added.length > 0);
  assert.deepEqual(Object.keys(NOAH_GIG_BASIS).sort(), [...added].sort(), 'a new skill needs a basis, and a basis needs a skill');
  const today = new Date().toISOString().slice(0, 10);
  const all = noahBlueprints();
  assert.equal(new Set(all.map((b) => b.id)).size, all.length, 'ids are unique');
  for (const skill of added) {
    const made = all.filter((b) => b.id.startsWith(`gig:${skill}:`));
    assert.ok(made.length > 0, skill);
    for (const b of made) {
      const market = b.id.split(':')[2];
      assert.ok(b.basis?.length, `${b.id}: basis`);
      for (const basis of b.basis) {
        const url = new URL(basis.source);
        assert.equal(url.protocol, 'https:', b.id);
        assert.ok(url.hostname === OFFICIAL_HOST[market] || url.hostname.endsWith(`.${OFFICIAL_HOST[market]}`), `${b.id}: ${url.hostname} is the venue's own site`);
        assert.ok(basis.text.trim() && basis.text.length <= 200, b.id);
        assert.match(basis.checkedOn, /^\d{4}-\d{2}-\d{2}$/, b.id);
        assert.ok(basis.checkedOn >= '2026-12-25' && basis.checkedOn <= today, `${b.id}: ${basis.checkedOn}`);
      }
    }
    // 根拠の無い売り場には出さない。
    for (const market of NOAH_GIG_MARKETS) assert.equal(made.some((b) => b.id.endsWith(`:${market}`)), !!NOAH_GIG_BASIS[skill][market]?.length, `${skill}/${market}`);
  }
});

void test('blueprints: a silent mark is not enough to add a type; the venue table must have read terms that do not refuse machines', () => {
  for (const [skill, venues] of Object.entries(NOAH_GIG_BASIS)) for (const [market, basis] of Object.entries(venues)) {
    const terms = noahVenue(market)?.terms;
    assert.ok(terms?.checkedOn, `${skill}/${market}: the venue's terms were read`);
    assert.ok(terms.state === 'allowed' || terms.state === 'silent', `${skill}/${market}: ${terms.state}`);
    // 「何も書いていない」だけでは足さない。その仕事に AI を使ってよい公式の文が、別に要る。
    assert.ok(basis.some((b) => /AI/.test(b.text)), `${skill}/${market}: an official sentence about AI`);
  }
  // 印が silent でも、表が unknown の売り場には出さない（Fiverr）。出品は、本人が押す工程のまま。
  const added = noahBlueprints().filter((b) => b.basis);
  assert.ok(added.length > 0);
  assert.equal(added.some((b) => b.id.endsWith(':fiverr')), false);
  for (const b of added) assert.equal(b.steps.find((s) => s.id === 'publish').kind, 'tap', b.id);
});

const handbookSection = () => {
  const spec = readFileSync(new URL('../docs/noah/spec-122-business-blueprints.md', import.meta.url), 'utf8');
  const sections = spec.split(/^## /m).filter((part) => part.includes('2026-12-12 に受け取った資料'));
  assert.equal(sections.length, 1);
  return sections[0];
};

void test('blueprints: no text promises income or repeats the numbers of outside material', () => {
  const text = JSON.stringify(noahBlueprints());
  for (const word of ['月収', '必ず稼げる', '稼げます', '不労所得', '万円']) assert.equal(text.includes(word), false, word);
  const added = JSON.stringify([NOAH_GIG_SKILLS.filter(([id]) => NOAH_GIG_BASIS[id]), NOAH_GIG_BASIS]);
  for (const body of [added, handbookSection()]) assert.doesNotMatch(body, /\d[\d,]*\s*(?:万|円|スター|stars|事例|本の)/i);
});

void test('the received material is recorded once without its name, links or author, and nothing fetches it', () => {
  const section = handbookSection();
  assert.ok(section.includes('受け取った日: 2026-12-12'));
  assert.ok(section.includes('使い道の言葉は無かった'));
  assert.ok(section.includes('../precedents/rulings/noah-side-hustle.md'));
  assert.equal(section.includes('本人の指示'), false);
  // 資料の置き場所と、投稿の場所へのリンクは 0 件。
  const outside = (body) => [...body.matchAll(/https?:\/\/([^/\s)'"`|]+)/g)].map((m) => m[1]).filter((host) => /(^|\.)(github\.com|githubusercontent\.com|github\.io|t\.co)$|^(www\.|mobile\.)?(x|twitter)\.com$/.test(host));
  assert.deepEqual(outside(section), []);
  assert.deepEqual(outside(JSON.stringify(NOAH_GIG_BASIS)), []);
});

void test('the comparison table: every added type answers the five questions, with an official page and the day it was read', () => {
  const cells = (line) => line.split('|').slice(1, -1).map((c) => c.trim());
  const lines = handbookSection().split('\n').filter((line) => line.startsWith('|'));
  const head = cells(lines[0]), rows = lines.slice(2).map(cells);
  assert.deepEqual(head.slice(5, 10), ['①', '②', '③', '④', '⑤']);
  for (const row of rows) {
    assert.equal(row.length, head.length, row[0]);
    // 公式の頁を挙げた行には、読んだ日がある。
    if (row[3].includes('https://')) assert.match(row[4], /^\d{4}-\d{2}-\d{2}$/, row[0]);
  }
  const added = rows.filter((row) => row[10].startsWith('足した'));
  const byName = (a, b) => a.localeCompare(b);
  assert.deepEqual(added.map((row) => row[10].match(/`([a-z-]+)`/)[1]).sort(byName), Object.keys(NOAH_GIG_BASIS).sort(byName));
  for (const row of added) {
    assert.match(row[3], /https:\/\//, row[0]);
    for (const answer of row.slice(5, 10)) assert.match(answer, /^(はい|一部|いいえ)/, `${row[0]}: ${answer}`);
  }
});
