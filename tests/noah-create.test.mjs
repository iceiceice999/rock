// 「仕事を作る」の芯と、1 種類目（AI のインフルエンサー）の部品（W-noah-job-create-2・3・5）。通信は全部偽物。本物のインスタへは 1 件も送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as core from '../lib/noah-create.ts';
import { checkNoahCreateDraft } from '../lib/noah-create-check.ts';
import * as influencer from '../lib/noah-create-influencer.ts';
import * as instagram from '../lib/noah-create-instagram.ts';
import * as kinds from '../lib/noah-create-kinds.ts';
import { createNoahCreateStore } from '../lib/noah-create-store.ts';
import { noahBlueprints } from '../lib/noah-business.ts';
import { noahCreateReconcile } from '../lib/noah-create-income.ts';
import { noahCreateReplyMemoryStore } from '../lib/noah-create-reply.ts';
import { comment, dm } from './fixtures/noah/sns.mjs';

const { createNoahCreateEngine, noahCreateMemoryStore, noahCreateMissing, noahCreateIncome, noahCreatePlan, noahCreateDayStart } = core;
const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const START = Date.UTC(2026, 11, 25, 3, 0, 0); // 日本の 12 時
const BP = kinds.NOAH_CREATE_FIRST_BLUEPRINT;
const profile = { setting: '架空の本屋の店員', look: '短い髪・緑のエプロン', voice: 'ていねい' };
const daily = (days, over = {}) => ({ profile, items: Array.from({ length: days }, (_, i) => ({ day: i + 1, minute: 9 * 60, brief: `本の紹介 ${i + 1}`, sponsored: false, ...over })) });

const DDL = readFileSync(new URL('../drizzle-pending/0119_noah_create.sql', import.meta.url), 'utf8');
/** D1 の形をした、記憶の中の SQLite。batch は 1 つの取引。 */
function sqliteDb(migrate = true) {
  const sql = new DatabaseSync(':memory:');
  if (migrate) sql.exec(DDL);
  const rows = (query, args) => { const results = sql.prepare(query).all(...args); return { results, meta: { changes: Number(sql.prepare('SELECT changes() AS n').get().n) } }; };
  const statement = (query, args = []) => ({
    query, args, bind: (...next) => statement(query, next), first: async () => sql.prepare(query).get(...args) ?? null,
    all: async () => rows(query, args), run: async () => ({ meta: { changes: Number(sql.prepare(query).run(...args).changes) } }),
  });
  return { sql, prepare: (query) => statement(query), batch: async (list) => {
    sql.exec('BEGIN');
    try { const out = list.map((item) => /(?:^\s*SELECT)|(?:RETURNING)/u.test(item.query) ? rows(item.query, item.args) : { meta: { changes: Number(sql.prepare(item.query).run(...item.args).changes) } }); sql.exec('COMMIT'); return out; } catch (error) { sql.exec('ROLLBACK'); throw error; }
  } };
}
let newStore = noahCreateMemoryStore;

/** 偽の相手・偽の Eve・記憶の保存。 */
function world(over = {}) {
  let clock = START, n = 0;
  const w = {
    link: 'linked', mark: 'acct:1', decision: { ok: true }, acts: [], registration: [], steps: { identity: true, login: true, affiliateConsent: true },
    official: () => 'auto', trust: 'trust', trusts: [], told: [], replied: [], replyAnswers: [], written: [], receipts: null, rewards: null, notices: [], sent: [], planCalls: [], made: [], readCalls: [], replies: [],
    plan: daily(2), answers: [], store: newStore(),
    advanceClock: (ms) => { clock += ms; }, to: (ms) => { clock = ms; }, now: () => clock,
  };
  const ports = {
    link: async () => { if (w.link instanceof Error) throw w.link; return w.link; },
    linkMark: async () => w.mark,
    plan: async (input) => { w.planCalls.push(input); await w.duringPlan?.(); if (w.plan instanceof Error) throw w.plan; return structuredClone(w.plan); },
    material: async ({ postId, item, avoid }) => { w.made.push(postId); (w.avoided ??= []).push(avoid); await w.duringMake?.(avoid); return { caption: item.brief, assets: [{ kind: 'image', url: `https://media.example/${w.made.length}.png` }], sponsored: false, likeness: { realPerson: false, copiedWork: false }, ...(typeof w.material === 'function' ? w.material(avoid) : w.material) }; },
    replyText: async ({ event, avoid }) => { w.written.push([event.eventKey, avoid]); await w.duringWrite?.(); if (w.replyText instanceof Error) throw w.replyText; return { text: 'ありがとうございます。', sponsored: false, likeness: { realPerson: false, copiedWork: false }, ...(typeof w.replyText === 'function' ? w.replyText(avoid) : w.replyText) }; },
    reply: async ({ event, action, text }) => {
      const answer = w.replyAnswers.shift();
      if (answer instanceof Error) throw answer;
      if (answer) return answer;
      w.replied.push({ target: event.targetRef, action, text });
      return { ok: true, externalId: `reply-${w.replied.length}` };
    },
    publish: async ({ ownerId, draft }) => {
      w.tried = (w.tried ?? 0) + 1;
      const answer = w.answers.shift();
      if (typeof answer === 'function') return answer(draft);
      if (answer) return answer;
      w.sent.push({ ownerId, postId: draft.postId, caption: draft.caption });
      return { ok: true, externalId: `ext-${w.sent.length}` };
    },
    find: async ({ draft }) => { const i = w.sent.findIndex((post) => post.postId === draft.postId); return i < 0 ? { found: false } : { found: true, externalId: `ext-${i + 1}` }; },
    read: async ({ posts }) => { w.readCalls.push(posts); return posts.map(({ postId }) => ({ postId, views: 120, followers: 8 })); },
    replies: { prepare: async (input) => { await w.duringPrepare?.(); w.replies.push(['prepare', input.runId]); }, stop: async (input) => { w.replies.push(['stop', input.runId]); } },
    ...over.ports,
  };
  const kind = influencer.noahInfluencerKind(ports), replyStore = noahCreateReplyMemoryStore(async (id) => (await w.store.run(id))?.state === 'active');
  w.engine = () => createNoahCreateEngine({
    open: true, store: w.store, kindFor: kinds.noahCreateKindFor([kind]), registrationMissing: async () => w.registration,
    ownerSteps: async () => w.steps, official: (topic) => w.official(topic), replyStore, receipts: async () => w.receipts, rewards: async () => w.rewards,
    trust: async (input) => { w.trusts.push([input.category, input.ref]); if (w.trust instanceof Error) throw w.trust; return w.trust; },
    told: async (input) => { w.told.push(input); if (w.toldFails) throw new Error('push'); },
    notify: async (notice) => { if (w.notifyFails) throw new Error('push'); w.notices.push(notice); },
    authorize: async (act) => { w.acts.push(act); await w.duringAuthorize?.(act); if (w.decision instanceof Error) throw w.decision; return w.decision; }, now: () => clock, uuid: () => `id-${++n}`, ...over.deps,
  });
  w.e = w.engine();
  /** 始めて、計画し、先の分を作る。 */
  w.ready = async (owner = 'owner-1') => {
    const started = await w.e.start(owner, BP);
    assert.equal(started.ok, true);
    assert.equal(await w.e.advance(started.run.id), 'planned');
    assert.equal(await w.e.advance(started.run.id), 'made');
    return started.run.id;
  };
  w.posts = async (id) => (await w.store.posts(id)).sort((a, b) => a.publishAt - b.publishAt);
  w.first = noahCreateDayStart(START) + DAY + 9 * HOUR;
  return w;
}

// 保存先が違っても、決まりは同じ。同じ試験を、記憶の保存と D1 の保存（SQLite）の両方で流す。
const on = async (name, work) => {
  for (const [label, make] of Object.entries({ 記憶: noahCreateMemoryStore, D1: () => createNoahCreateStore(sqliteDb()) })) {
    await test(`${name}（${label}）`, async () => { newStore = make; await work(); });
  }
};

void on('1 周する: 計画 → 作る → 検査 → 予約 → 出す → 数字を読む → 直す。直した計画は、もう出した投稿とぶつからない', async () => {
  const w = world();
  assert.equal((await w.e.view('owner-1', BP)).stage, 'waiting-owner');
  const started = await w.e.start('owner-1', BP);
  assert.equal((await w.e.view('owner-1', BP)).stage, 'planning', '押した直後に、何をしているかが分かる');
  const id = started.run.id;
  assert.equal(await w.e.advance(id), 'planned');
  assert.deepEqual(w.replies, [['prepare', id]]);
  assert.equal(await w.e.advance(id), 'made');
  assert.equal((await w.e.view('owner-1', BP)).stage, 'scheduled');
  assert.deepEqual((await w.posts(id)).map((post) => [post.state, post.publishAt]), [['scheduled', w.first], ['scheduled', w.first + DAY]]);

  assert.equal((await w.e.publishDue()).published, 0, '時刻の前は出ない');
  w.to(w.first + 4 * MINUTE);
  const tick = await w.e.publishDue();
  assert.deepEqual([tick.published, tick.late, tick.maxDelayMs], [1, 0, 4 * MINUTE]);
  w.to(w.first + DAY);
  assert.equal((await w.e.publishDue()).published, 1);
  assert.ok(w.sent.every((post) => post.caption.includes(influencer.NOAH_CREATE_AI_LABEL)));

  w.to(w.first + 2 * DAY + MINUTE);
  assert.equal(await w.e.advance(id), 'revised');
  assert.deepEqual(w.readCalls[0].map((post) => post.externalId), ['ext-1', 'ext-2']);
  assert.deepEqual(w.planCalls[1].metrics.map((m) => m.views), [120, 120], '読んだ数字が、直す側へ届く');
  assert.equal(w.planCalls[1].previous.items.length, 2);
  assert.equal(await w.e.advance(id), 'made');
  const posts = await w.posts(id);
  assert.equal(new Set(posts.map((post) => post.postId)).size, 4);
  assert.ok(posts[2].publishAt > w.now() && posts[2].state === 'scheduled');
});

void on('7 日たったら、残りがあっても直す。予約した分はそのまま出し、新しい計画は、その次の日から', async () => {
  const w = world();
  w.plan = daily(30);
  const id = await w.ready();
  for (let hour = 1; hour <= 8 * 24; hour += 1) { w.advanceClock(HOUR); await w.e.publishDue(); await w.e.advanceDue(); }
  assert.equal(w.planCalls.length, 2);
  const days = (await w.posts(id)).map((post) => noahCreateDayStart(post.publishAt));
  assert.equal(new Set(days).size, days.length, '同じ日に重ならない');
  assert.ok(new Set((await w.posts(id)).map((post) => post.cycle)).has(2));
  assert.equal(w.sent.length, 8);
});

void on('始める前: 連携が無い・切れている・登録の項目が足りない時は、足りない物だけを返し、何も始めない', async () => {
  const all = { identity: true, login: true, affiliateConsent: true };
  assert.deepEqual(noahCreateMissing({ instagramLinked: true, ownerSteps: all, registrationMissing: [] }), []);
  assert.deepEqual(noahCreateMissing({ instagramLinked: false, ownerSteps: all, registrationMissing: ['bank', 'bank'] }), ['instagram-link', 'registration:bank']);
  // 本人の 4 つは、別々に持つ。1 つずつ欠けた時は、その 1 つだけを返す。
  for (const [step, missing] of [['identity', 'registration:identity'], ['login', 'registration:login'], ['affiliateConsent', 'registration:affiliate-consent']]) {
    for (const value of [false, undefined, 'yes']) assert.deepEqual(noahCreateMissing({ instagramLinked: true, ownerSteps: { ...all, [step]: value }, registrationMissing: [] }), [missing]);
    const x = world(); x.steps = { ...all, [step]: false };
    assert.deepEqual(await x.e.start('owner-1', BP), { ok: false, reason: 'missing', missing: [missing] });
    assert.equal(await x.store.latestRun('owner-1', BP), null);
  }
  assert.deepEqual(noahCreateMissing({ instagramLinked: false, ownerSteps: {}, registrationMissing: ['identity'] }), ['registration:identity', 'registration:login', 'instagram-link', 'registration:affiliate-consent']);
  const w = world();
  for (const link of ['missing', 'expired']) {
    w.link = link;
    assert.deepEqual(await w.e.start('owner-1', BP), { ok: false, reason: 'missing', missing: ['instagram-link'] });
  }
  w.link = 'linked'; w.registration = ['name'];
  assert.deepEqual((await w.e.start('owner-1', BP)).missing, ['registration:name']);
  assert.equal(await w.store.latestRun('owner-1', BP), null);
  assert.equal(w.planCalls.length, 0);
});

void on('ボタンを同時に 2 回押しても、仕事は 1 つ。計画も 1 回だけ', async () => {
  const w = world(), other = w.engine();
  const [a, b] = await Promise.all([w.e.start('owner-1', BP), other.start('owner-1', BP)]);
  assert.equal(a.run.id, b.run.id);
  assert.deepEqual([a.created, b.created].sort((x, y) => Number(x) - Number(y)), [false, true]);
  await Promise.all([w.e.advance(a.run.id), other.advance(a.run.id)]);
  assert.equal(w.planCalls.length, 1);
});

void on('二重に出さない: 2 つの場所から同時に流しても 1 回', async () => {
  const w = world(), id = await w.ready();
  w.to(w.first);
  const ticks = await Promise.all([w.e.publishDue(), w.engine().publishDue(), w.engine().publishDue()]);
  assert.equal(ticks.reduce((sum, tick) => sum + tick.published, 0), 1);
  assert.equal(w.sent.length, 1);
  assert.equal((await w.posts(id))[0].state, 'published');
});

void on('二重に出さない: 出た直後に切れた時は、相手の側を確かめてから印だけ直す', async () => {
  const w = world(), id = await w.ready();
  w.to(w.first);
  w.answers.push((draft) => { w.sent.push({ postId: draft.postId }); throw new Error('connection lost'); });
  assert.equal((await w.e.publishDue()).unknown, 1);
  w.advanceClock(MINUTE);
  await w.e.publishDue();
  assert.equal(w.sent.length, 1, '分からない間は出し直さない');
  w.advanceClock(core.NOAH_CREATE_STALE_MS);
  await w.engine().publishDue();
  const [post] = await w.posts(id);
  assert.deepEqual([post.state, post.externalId, w.sent.length], ['published', 'ext-1', 1]);
});

void on('途中で切れて、相手の側に無いと分かった時だけ出し直す。確かめられない時は、出し直さずに本人に見せる', async () => {
  const w = world();
  await w.ready();
  w.to(w.first);
  w.answers.push({ ok: false, kind: 'unknown', code: 'network' });
  await w.e.publishDue();
  w.advanceClock(core.NOAH_CREATE_STALE_MS);
  assert.equal((await w.e.publishDue()).retried, 1);
  assert.equal((await w.e.publishDue()).published, 1);
  assert.equal(w.sent.length, 1);

  for (const find of [undefined, async () => ({ found: 'unknown' }), async () => { throw new Error('down'); }]) {
    const x = world({ ports: { find } }), id = await x.ready();
    x.to(x.first);
    x.answers.push({ ok: false, kind: 'unknown', code: 'network' });
    await x.e.publishDue();
    x.advanceClock(2 * HOUR);
    await x.e.publishDue();
    const [post] = await x.posts(id);
    assert.deepEqual([post.state, post.reasons, x.sent.length], ['needs-owner', ['result-unknown'], 0]);
  }
});

void on('出す口が止まった時は、間を延ばしてやり直す。戻れば 1 回だけ出る', async () => {
  const w = world(), id = await w.ready();
  w.to(w.first);
  const down = { ok: false, kind: 'retry', code: 'http-503' };
  w.answers.push(down, down);
  await w.e.publishDue();
  assert.equal((await w.posts(id))[0].nextAttemptAt, w.first + MINUTE);
  await w.e.publishDue();
  assert.equal(w.answers.length, 1, '間をあけるまで呼ばない');
  w.advanceClock(MINUTE); await w.e.publishDue();
  assert.equal((await w.posts(id))[0].nextAttemptAt, w.first + 3 * MINUTE);
  w.advanceClock(2 * MINUTE);
  assert.equal((await w.e.publishDue()).published, 1);
  assert.equal(w.sent.length, 1);
});

void on('予定の時刻を 1 時間過ぎたら、その回は出さず、次の回は出る。遅れは数える', async () => {
  const w = world(), id = await w.ready();
  w.to(w.first + HOUR + 1);
  const tick = await w.e.publishDue();
  assert.deepEqual([tick.published, tick.skipped, w.sent.length], [0, 1, 0]);
  w.to(w.first + DAY + 6 * MINUTE);
  const next = await w.e.publishDue();
  assert.deepEqual([next.published, next.late, next.maxDelayMs], [1, 1, 6 * MINUTE], '5 分より遅れた物が分かる');
  assert.deepEqual((await w.posts(id)).map((post) => post.state), ['skipped', 'published']);
});

void on('本人が止めたら、予約の全部が止まる。作っている途中・やり直しの途中の物も出ない', async () => {
  const w = world(), id = await w.ready();
  assert.deepEqual(await w.e.stop('someone-else', BP), { stopped: false, repliesStopped: false });
  assert.deepEqual(await w.e.stop('owner-1', BP), { stopped: true, repliesStopped: true });
  assert.deepEqual(w.replies.at(-1), ['stop', id]);
  assert.ok((await w.posts(id)).every((post) => post.state === 'stopped'));
  w.to(w.first + DAY);
  await w.e.publishDue(); await w.e.advanceDue();
  assert.equal(w.sent.length, 0);
  assert.equal((await w.e.view('owner-1', BP)).stage, 'stopped');

  const making = world();
  const run = (await making.e.start('owner-1', BP)).run.id;
  await making.e.advance(run);
  making.duringMake = () => making.e.stop('owner-1', BP);
  assert.equal(await making.e.advance(run), 'closed');
  assert.deepEqual(await making.posts(run), [], '止めた後に、予約が増えない');

  const retrying = world(), rid = await retrying.ready();
  retrying.to(retrying.first);
  retrying.answers.push(async () => { await retrying.e.stop('owner-1', BP); return { ok: false, kind: 'retry', code: 'http-503' }; });
  await retrying.e.publishDue();
  assert.equal((await retrying.posts(rid))[0].state, 'stopped');
});

void on('一覧を読んだ後、印を取る前に、仕事が止まった時は、印を取れない', async () => {
  const w = world(), id = await w.ready(), claim = (postId) => w.store.claimPost({ ownerId: 'owner-1', postId, claimId: 'c', now: w.now(), dayStart: 0 });
  w.to(w.first + DAY);
  const [one, two] = await w.store.duePosts(w.now(), 10);
  await w.store.saveRun({ ...(await w.store.run(id)), state: 'paused', stoppedAt: w.now(), stopReason: 'instagram-link' });
  assert.equal(await claim(one.postId), null);
  await w.store.saveRun({ ...(await w.store.run(id)), state: 'active', stoppedAt: null, stopReason: null });
  assert.equal((await claim(one.postId)).postedToday, 0);
  assert.equal(await claim(one.postId), null);
  assert.equal((await claim(two.postId)).postedToday, 1);
});

void on('連携が切れた時: 止めて、本人に 1 回だけ知らせる。つなぎ直して押すと、続きから動く', async () => {
  const w = world();
  w.plan = { profile, items: [0, 1].map((i) => ({ day: 1, minute: 540 + i, brief: `x${i}`, sponsored: false })) };
  const id = await w.ready();
  w.to(w.first + MINUTE); w.link = 'expired';
  await Promise.all([w.e.publishDue(), w.engine().publishDue()]);
  assert.deepEqual(w.notices.map((notice) => [notice.ownerId, notice.reason]), [['owner-1', 'instagram-link']]);
  assert.equal(w.sent.length, 0);
  const view = await w.e.view('owner-1', BP);
  assert.deepEqual([view.stage, view.waitingFor], ['needs-owner', 'instagram-link']);
  w.link = 'linked';
  await w.e.publishDue();
  assert.equal(w.sent.length, 0, '本人が押すまで動かない');
  assert.equal((await w.e.start('owner-1', BP)).run.id, id);
  assert.equal((await w.e.publishDue()).published, 2);

  const late = world(); await late.ready(); late.to(late.first);
  late.answers.push({ ok: false, kind: 'auth', code: 'ig-190' });
  late.notifyFails = true;
  await late.e.publishDue();
  assert.equal(late.notices.length, 0);
  late.notifyFails = false;
  await late.e.advanceDue(); await late.e.advanceDue();
  assert.equal(late.notices.length, 1, '届かなかった知らせは、送り直す');
});

void on('検査に落ちた物は、1 回だけ作り直す。それでも落ちたら予約せず、出さず、理由を 1 行残して、運転は先へ進む', async () => {
  const cases = [
    [{ likeness: { realPerson: true, copiedWork: false } }, 'likeness'],
    [{ likeness: { realPerson: false, copiedWork: true } }, 'likeness'],
    [{ caption: 'これで必ず儲かる' }, 'promise'],
    [{ caption: '月収30万円の働き方' }, 'promise'],
    [{ caption: '連絡は 090-1234-5678' }, 'personal-info'],
    [{ caption: 'あの人はバカだ' }, 'abuse'],
  ];
  for (const [material, reason] of cases) {
    const w = world(); w.material = material;
    const id = await w.ready();
    assert.equal(w.made.length, 4, '2 件を、2 回ずつ。3 回目は無い');
    assert.deepEqual(w.avoided, [[], [reason], [], [reason]], '落ちた理由が、作り直す側へ届く');
    assert.ok((await w.posts(id)).every((post) => post.state === 'skipped' && post.reasons.includes(reason)), reason);
    w.to(w.first + DAY); await w.e.publishDue();
    assert.equal(w.sent.length, 0);
    const view = await w.e.view('owner-1', BP);
    assert.notEqual(view.stage, 'needs-owner', '本人を待たせない');
    for (const post of view.posts) assert.match(post.reasonLine, /^[^\n]+ので、出していません。$/u);
    w.material = undefined;
    assert.equal(await w.e.advance(id), 'revised');
    assert.equal(await w.e.advance(id), 'made');
    w.to((await w.posts(id)).at(-1).publishAt);
    assert.equal((await w.e.publishDue()).published, 1, '次の回は出る');
  }
  for (const failed of ['ai-label', 'ad-label', 'likeness', 'personal-info', 'abuse']) {
    const w = world({ deps: { check: () => ({ ok: false, failed: [failed] }) } });
    assert.deepEqual((await w.posts(await w.ready()))[0].reasons, [failed], '検査は差し替えられる');
    assert.equal(w.made.length, 4);
  }
});

void on('作り直しで直れば、予約する。作り直しが失敗した時は、もう一度は試さず、1 回目の理由を残す', async () => {
  const bad = { caption: 'あの人はバカだ' };
  const w = world(); w.material = (avoid) => (avoid.length ? {} : bad);
  assert.ok((await w.posts(await w.ready())).every((post) => post.state === 'scheduled' && !post.reasons.length));
  assert.equal(w.made.length, 4);
  const x = world(); x.material = bad; x.duringMake = (avoid) => { if (avoid.length) throw new Error('model down'); };
  assert.ok((await x.posts(await x.ready())).every((post) => post.state === 'skipped' && post.reasons[0] === 'abuse'));
  assert.equal(x.made.length, 4);
});

void on('公式の決まりの門: auto でない時は、作らない・予約しない・出さない。運転は壊れず、理由が見える。auto になれば動く', async () => {
  for (const verdict of ['owner', 'never', undefined, 'yes', new Error('down')]) {
    const answer = () => { if (verdict instanceof Error) throw verdict; return verdict; }, shown = verdict === 'never' ? 'never' : 'owner';
    // 始めた後に、決まりが変わった時。
    const w = world(), id = (await w.e.start('owner-1', BP)).run.id; w.official = answer;
    await w.e.advance(id);
    for (let i = 0; i < 48; i += 1) { w.advanceClock(HOUR); await w.e.advanceDue(); await w.e.publishDue(); }
    assert.deepEqual([w.made.length, (await w.posts(id)).length, w.tried ?? 0, w.planCalls.length], [0, 0, 0, 1]);
    assert.equal((await w.store.run(id)).state, 'active');
    const view = await w.e.view('owner-1', BP);
    assert.deepEqual(view.held.map((item) => [item.topic, item.verdict]), [['auto-post', shown], ['auto-reply', shown]]);
    assert.ok(view.held.every((item) => /公式の決まり/u.test(item.line)));

    // 予約した後に、auto でなくなった時も出ない。
    const x = world(), run = await x.ready();
    x.official = answer; x.to(x.first);
    assert.equal((await x.e.publishDue()).skipped, 1);
    assert.deepEqual([x.tried ?? 0, (await x.posts(run))[0].state, (await x.posts(run))[0].reasons], [0, 'skipped', [`official:${shown}`]]);
    x.official = () => 'auto'; x.to(x.first + DAY);
    assert.equal((await x.e.publishDue()).published, 1);
    assert.deepEqual((await x.e.view('owner-1', BP)).held, []);
  }
});

void on('公式の決まり: AI の表示・アカウントの数・アカウントを作る事の 3 行が読めていない間は、始めても、投稿と返事の送信は 0', async () => {
  for (const verdict of ['owner', 'never']) {
    const unread = (topic) => (topic === 'ai-label' ? verdict : topic.startsWith('account-') ? 'owner' : 'auto');
    const w = world(); w.official = unread;
    const id = (await w.e.start('owner-1', BP)).run.id;
    for (let i = 0; i < 48; i += 1) { w.advanceClock(HOUR); await w.e.advanceDue(); await w.e.publishDue(); }
    assert.equal((await say(w, [comment({ id: 'c1', ...NOWISH })])).skipped, 1);
    assert.deepEqual([w.made.length, (await w.posts(id)).length, w.tried ?? 0, w.written.length, w.replied.length], [0, 0, 0, 0, 0]);
    assert.deepEqual((await w.e.view('owner-1', BP)).held.map((item) => [item.topic, item.verdict]), [['auto-post', verdict], ['auto-reply', verdict]]);

    // 予約した後・返事の文を作っている間に、AI の表示の決まりが auto でなくなった時も、出ない。
    const x = world(), run = await x.ready();
    x.official = unread; x.to(x.first);
    assert.equal((await x.e.publishDue()).skipped, 1);
    assert.deepEqual([x.tried ?? 0, (await x.posts(run))[0].reasons], [0, [`official:${verdict}`]]);
    const y = world(); await y.ready(); y.duringWrite = () => { y.official = unread; };
    assert.equal((await say(y, [comment({ id: 'c1', ...NOWISH })])).skipped, 1);
    assert.equal(y.replied.length, 0);
  }
  // アカウントの 2 行だけが読めていない時は、動く（この芯は、アカウントを作らない）。
  const z = world(); z.official = (topic) => (topic.startsWith('account-') ? 'owner' : 'auto');
  await z.ready(); z.to(z.first);
  assert.equal((await z.e.publishDue()).published, 1);
});

void on('公式の決まり: 自動の投稿・アカウントの数・アカウントを作る事のどれかが禁じられている時は、始めない。続きからも動かさない', async () => {
  for (const topic of ['auto-post', 'account-count', 'account-create']) {
    const never = (item) => (item === topic ? 'never' : 'auto');
    const w = world(); w.official = never; w.link = 'missing';
    assert.deepEqual(await w.e.start('owner-1', BP), { ok: false, reason: 'official-never' }, '連携を求める前に返す');
    assert.equal(await w.store.latestRun('owner-1', BP), null);
    const x = world(), id = await x.ready();
    x.link = 'expired'; x.to(x.first); await x.e.publishDue(); x.link = 'linked'; x.official = never;
    assert.deepEqual(await x.e.start('owner-1', BP), { ok: false, reason: 'official-never' });
    assert.equal((await x.store.run(id)).state, 'paused');
  }
});

void on('返事の用意: auto-reply と AI の表示が auto の時だけ。後で auto になったら、その時に 1 回だけ用意する', async () => {
  for (const topic of ['auto-reply', 'ai-label']) {
    const w = world(); w.official = (item) => (item === topic ? 'owner' : 'auto');
    const id = (await w.e.start('owner-1', BP)).run.id;
    assert.equal(await w.e.advance(id), 'planned');
    for (let i = 0; i < 3; i += 1) { await w.e.advance(id); w.advanceClock(HOUR); }
    assert.deepEqual(w.replies, []);
    w.official = () => 'auto';
    for (let i = 0; i < 3; i += 1) { await w.e.advance(id); w.advanceClock(HOUR); }
    assert.deepEqual(w.replies, [['prepare', id]]);
  }
  // 後からの用意に失敗しても、投稿は止めない。次に進む時に、もう一度用意する。用意の間に止めたら、残さない。
  const w = world(); w.official = (item) => (item === 'auto-reply' ? 'owner' : 'auto');
  const id = (await w.e.start('owner-1', BP)).run.id;
  await w.e.advance(id);
  w.official = () => 'auto'; w.duringPrepare = () => { throw new Error('down'); };
  assert.equal(await w.e.advance(id), 'made');
  w.duringPrepare = () => w.e.stop('owner-1', BP);
  assert.equal(await w.e.advance(id), 'closed');
  assert.equal(w.replies.at(-1)[0], 'stop');
});

void on('同時に育てる物は 1 人 1 つ: 別の設計図でも、2 つ目は始まらない。同時に押しても 1 つ。止めれば、別の物を始められる', async () => {
  const X = noahBlueprints().find((blueprint) => blueprint.id === 'affiliate:ai-tools:x').id;
  const make = () => { const w = world({ deps: { kindFor: () => influencer.noahInfluencerKind({ link: async () => w.link, linkMark: async () => null }) } }); return w; };
  const w = make(), first = (await w.e.start('owner-1', BP)).run;
  w.link = 'missing';
  assert.deepEqual(await w.e.start('owner-1', X), { ok: false, reason: 'already-running', blueprintId: BP }, '足りない物を聞く前に返す');
  w.link = 'linked';
  await w.store.saveRun({ ...first, state: 'paused', stage: 'needs-owner', stoppedAt: w.now(), stopReason: 'instagram-link' });
  assert.deepEqual(await w.e.start('owner-1', X), { ok: false, reason: 'already-running', blueprintId: BP }, '連携を待っている物も数える');
  assert.equal(await w.store.latestRun('owner-1', X), null);
  assert.equal((await w.e.start('owner-2', X)).created, true);
  assert.equal((await w.e.stop('owner-1', BP)).stopped, true);
  assert.equal((await w.e.start('owner-1', X)).created, true);

  const both = make(), results = await Promise.all([both.e.start('owner-1', BP), both.engine().start('owner-1', X)]);
  assert.equal(results.filter((result) => result.ok && result.created).length, 1);
  assert.deepEqual(results.filter((result) => !result.ok).map((result) => result.reason), ['already-running']);
});

void test('理由の 1 行: 出たか分からない物を、「出していない」と言わない', async () => {
  const line = core.noahCreateReasonLine([core.NOAH_CREATE_UNKNOWN]);
  assert.equal(line, '出たかどうかを確かめられていません。確かめられるまで、出し直しません。');
  assert.doesNotMatch(core.noahCreateReasonLine(['late', core.NOAH_CREATE_UNKNOWN]), /出していません/u);
  assert.match(core.noahCreateReasonLine(['late']), /ので、出していません。$/u);
  const w = world({ ports: { find: undefined } }); await w.ready(); w.to(w.first);
  w.answers.push({ ok: false, kind: 'unknown', code: 'network' });
  await w.e.publishDue(); w.advanceClock(core.NOAH_CREATE_STALE_MS); await w.e.publishDue();
  w.replyAnswers.push({ ok: false, kind: 'unknown', code: 'network' });
  await say(w, [comment({ id: 'c1', ...NOWISH })]);
  const view = await w.e.view('owner-1', BP);
  assert.deepEqual([view.posts[0].reasonLine, view.replies[0].reasonLine], [line, line]);
});

void on('任せ方: 「任せる」と「知らせる」の時だけ出す。出す直前に、publish の段を読む。読めない時は、出さずに間をあける', async () => {
  const ok = world(); const okId = await ok.ready(); ok.to(ok.first); await ok.e.publishDue();
  assert.deepEqual([ok.trusts, ok.sent.length], [[['publish', (await ok.posts(okId))[0].postId]], 1]);
  assert.deepEqual(ok.told, [], '任せる の時は知らせない');
  for (const level of ['ask', 'deny']) {
    const w = world(), id = await w.ready(); w.trust = level; w.to(w.first);
    await w.e.publishDue();
    const [post] = await w.posts(id);
    assert.deepEqual([w.tried ?? 0, post.state, post.reasons], [0, 'needs-owner', [`trust:${level}`]]);
    assert.ok(!w.acts.some((act) => act.action === 'publish'));
    assert.deepEqual(w.told, []);
  }
  for (const level of [new Error('down'), undefined]) {
    const w = world(), id = await w.ready(); w.trust = level; w.to(w.first);
    await w.e.publishDue();
    assert.deepEqual([w.tried ?? 0, (await w.posts(id))[0].state], [0, 'scheduled']);
    w.trust = 'trust'; w.advanceClock(MINUTE);
    assert.equal((await w.e.publishDue()).published, 1);
  }
});

void on('「知らせる」の段: 待たずに出し、出した後に 1 回だけ知らせる。知らせに失敗しても、出し直さない。知らせる口が無い間は出さない', async () => {
  for (const toldFails of [false, true]) {
    const w = world(), id = await w.ready(); Object.assign(w, { trust: 'tell', toldFails }); w.to(w.first);
    await Promise.all([w.e.publishDue(), w.engine().publishDue()]); await w.e.publishDue();
    const [post] = await w.posts(id);
    assert.deepEqual([w.sent.length, post.state, w.told], [1, 'published', [{ ownerId: 'owner-1', runId: id, category: 'publish', ref: post.postId }]]);
  }
  // 出ていない間は、知らせない。後で出たと分かった時に、1 回だけ知らせる。
  const lost = world(); await lost.ready(); lost.trust = 'tell'; lost.to(lost.first);
  lost.answers.push((made) => { lost.sent.push({ postId: made.postId }); throw new Error('connection lost'); });
  await lost.e.publishDue();
  assert.equal(lost.told.length, 0);
  lost.advanceClock(core.NOAH_CREATE_STALE_MS); await lost.e.publishDue(); await lost.e.publishDue();
  assert.deepEqual([lost.sent.length, lost.told.map((item) => item.ref)], [1, [lost.sent[0].postId]]);

  const none = world({ deps: { told: undefined } }), id = await none.ready(); none.trust = 'tell'; none.to(none.first);
  await none.e.publishDue();
  assert.deepEqual([none.tried ?? 0, (await none.posts(id))[0].reasons], [0, ['trust:tell']]);
  assert.match((await none.e.view('owner-1', BP)).posts[0].reasonLine, /知らせる用意/u);
});

void on('アカウントを止められた人は、同じ SNS では始められない。前の物も、別の設計図の物も見る。別の SNS と別の人は始められる', async () => {
  const id = (name) => noahBlueprints().find((blueprint) => blueprint.id === name).id;
  const other = id('affiliate:books:instagram'), x = id('affiliate:ai-tools:x');
  const world2 = () => world({ deps: { kindFor: () => influencer.noahInfluencerKind({ link: async () => w.link, linkMark: async () => null }) } });
  let w = world2();
  const end = async (run, stopReason) => { assert.ok(await w.store.saveRun({ ...run, state: 'stopped', stage: 'stopped', stoppedAt: w.now(), stopReason })); };
  await end((await w.e.start('owner-1', BP)).run, 'account-stopped');
  w.link = 'missing';
  for (const blueprint of [BP, other]) assert.deepEqual(await w.e.start('owner-1', blueprint), { ok: false, reason: 'account-stopped' }, '連携を求める前に返す');
  w.link = 'linked';
  assert.deepEqual(await w.e.start('owner-1', BP), { ok: false, reason: 'account-stopped' });
  assert.equal(await w.store.latestRun('owner-1', other), null);
  assert.equal((await w.e.start('owner-1', x)).created, true);
  assert.equal((await w.e.start('owner-2', BP)).created, true);
  for (const reason of ['owner', 'income-none', 'contract-ended']) {
    w = world2();
    await end((await w.e.start('owner-1', BP)).run, reason);
    assert.equal((await w.e.start('owner-1', BP)).created, true, reason);
  }
});

void on('表示: AI の表示はいつも付く。広告の時は広告の表示も付く。申告ではなく、本文に有るかで決まる', () => {
  const material = { caption: '新しい本です', assets: [{ kind: 'image', url: 'https://media.example/a.png' }], sponsored: false, likeness: { realPerson: false, copiedWork: false } };
  const plain = influencer.noahInfluencerDraft('p1', material, { sponsored: false });
  assert.ok(plain.aiLabel && plain.caption.includes('AI') && !plain.adLabel && !plain.sponsored);
  // 広告と言っていないのに、本文に広告の印がある物は、検査で止まる。
  const hidden = influencer.noahInfluencerDraft('p1', { ...material, caption: '【PR】この本はおすすめです' }, { sponsored: false });
  assert.deepEqual(checkNoahCreateDraft(hidden, { postedToday: 0, dailyPostLimit: 3 }), { ok: false, failed: ['ad-label'] });
  const ad = influencer.noahInfluencerDraft('p1', material, { sponsored: true });
  assert.ok(ad.sponsored && ad.adLabel && ad.caption.startsWith('【PR】'));
});

void on('1 日の上限: 計画に多すぎる日があれば作らない。止めてすぐ始め直しても、上限は増えない', async () => {
  const many = (n) => ({ profile, items: Array.from({ length: n }, (_, i) => ({ day: 1, minute: 540 + i, brief: 'x', sponsored: false })) });
  assert.throws(() => noahCreatePlan(many(4), 3), /plan_invalid/u);
  for (const junk of [null, {}, { profile, items: [] }, { profile, items: [{ day: 31, minute: 0, brief: 'x', sponsored: false }] }, { profile, items: [{ day: 1, minute: 0.5, brief: 'x', sponsored: false }] }]) assert.throws(() => noahCreatePlan(junk), /plan_invalid/u);
  const w = world(); w.plan = many(3);
  await w.ready();
  w.to(w.first + 3 * MINUTE);
  assert.equal((await w.e.publishDue()).published, 3);
  await w.e.stop('owner-1', BP);
  // 同じ日に、前の仕事の分を数えずに予約が入ったとしても、出す直前の検査で止まる。
  const again = (await w.e.start('owner-1', BP)).run;
  await w.store.addPost({ ownerId: 'owner-1', runId: again.id, postId: 'extra', cycle: 1, draft: influencer.noahInfluencerDraft('extra', { caption: 'x', assets: [{ kind: 'image', url: 'https://media.example/a.png' }], sponsored: true, likeness: { realPerson: false, copiedWork: false } }, { sponsored: true }), state: 'scheduled', publishAt: w.now(), nextAttemptAt: w.now(), attempts: 0, claimId: null, claimedAt: null, externalId: null, publishedAt: null, reasons: [] });
  await w.e.publishDue();
  assert.equal(w.sent.length, 3);
  assert.deepEqual((await w.posts(again.id)).map((post) => [post.state, post.reasons]), [['skipped', ['rate-limit']]]);
});

void on('千人分が同じ時刻に来ても、1 人の失敗がほかの人を止めず、全部が 1 回ずつ出る', async () => {
  const w = world(); w.plan = daily(1);
  for (let i = 0; i < 1000; i += 1) assert.equal((await w.e.start(`owner-${i}`, BP)).ok, true);
  while ((await w.e.advanceDue()).more);
  w.to(w.first);
  w.answers.push({ ok: false, kind: 'rejected', code: 'ig-100' });
  const other = w.engine();
  for (let more = true; more;) more = (await Promise.all([w.e.publishDue(), other.publishDue()])).some((tick) => tick.more);
  assert.equal(w.sent.length, 999);
  assert.equal(new Set(w.sent.map((post) => post.ownerId)).size, 999);
});

void on('連携を確かめる口が止まっている人が 60 人いても、後ろの人の投稿は出る。続けて呼ぶ印が、終わらなくならない', async () => {
  const broken = new Set(Array.from({ length: 60 }, (_, i) => `owner-${i}`));
  let down = false;
  const w = world({ ports: { link: async (owner) => { if (down && broken.has(owner)) throw new Error('down'); return 'linked'; } } });
  w.plan = daily(1);
  for (let i = 0; i < 61; i += 1) await w.e.start(`owner-${i}`, BP);
  while ((await w.e.advanceDue()).more);
  w.to(w.first); down = true;
  let turns = 0;
  while ((await w.e.publishDue()).more) assert.ok((turns += 1) < 10);
  assert.deepEqual(w.sent.map((post) => post.ownerId), ['owner-60']);
  down = false; w.advanceClock(MINUTE);
  while ((await w.e.publishDue()).more);
  assert.equal(w.sent.length, 61);
});

void on('計画を作る口が止まった時は、間をあけてやり直す。途中で落ちた場所の続きは、印の時間の後に、ほかの場所がする', async () => {
  const w = world(); w.plan = new Error('model down');
  const id = (await w.e.start('owner-1', BP)).run.id;
  assert.equal(await w.e.advance(id), 'failed');
  assert.equal(await w.e.advance(id), 'busy');
  w.advanceClock(MINUTE); w.plan = daily(2);
  assert.equal(await w.e.advance(id), 'planned');
  await w.store.saveRun({ ...(await w.store.run(id)), leaseUntil: w.now() + 10 * MINUTE });
  assert.equal(await w.e.advance(id), 'busy');
  w.advanceClock(10 * MINUTE);
  assert.equal(await w.engine().advance(id), 'made');
  assert.equal(new Set(w.made).size, 2);
});

void on('計画の途中・返事のルールを用意する途中で止めたら、返事のルールは残らない', async () => {
  for (const when of ['duringPlan', 'duringPrepare']) {
    const w = world(), id = (await w.e.start('owner-1', BP)).run.id;
    w[when] = () => w.e.stop('owner-1', BP);
    assert.equal(await w.e.advance(id), 'closed');
    assert.equal(w.replies.at(-1)[0], 'stop', when);
    assert.equal(w.replies.some(([what]) => what === 'prepare'), when === 'duringPrepare');
    assert.equal((await w.store.run(id)).state, 'stopped');
  }
});

void on('印を取った後、出す前に止めたら、出ない', async () => {
  const w = world(), id = await w.ready();
  w.to(w.first);
  w.duringAuthorize = () => w.e.stop('owner-1', BP);
  await w.e.publishDue();
  assert.equal(w.tried ?? 0, 0);
  assert.ok((await w.posts(id)).every((post) => post.state === 'stopped'));
  const run = await w.store.run(id);
  assert.deepEqual([run.stoppedAt, run.stopReason], [w.first, 'owner']);
});

void on('相手の側で許可が外された時: つなぎ直すまで、何回押しても、止めて始め直しても、送らない。知らせは 1 件', async () => {
  const w = world(), id = await w.ready();
  w.to(w.first);
  w.answers.push({ ok: false, kind: 'auth', code: 'ig-190' });
  await w.e.publishDue();
  assert.equal(w.tried, 1);
  assert.equal((await w.store.run(id)).stopReason, 'instagram-link');
  for (let i = 0; i < 3; i += 1) {
    assert.deepEqual(await w.e.start('owner-1', BP), { ok: false, reason: 'missing', missing: ['instagram-link'] });
    await w.e.publishDue(); await w.e.advanceDue();
  }
  assert.deepEqual([w.tried, w.notices.length], [1, 1]);
  w.mark = 'acct:2';
  const again = await w.e.start('owner-1', BP);
  assert.deepEqual([again.ok, again.run.id, again.run.stoppedAt, again.run.linkLost], [true, id, null, null]);
  assert.equal((await w.e.publishDue()).published, 1);

  const x = world(); await x.ready(); x.to(x.first);
  x.answers.push({ ok: false, kind: 'auth', code: 'ig-190' });
  await x.e.publishDue(); await x.e.stop('owner-1', BP);
  assert.equal((await x.e.start('owner-1', BP)).ok, false);
});

void on('門: 計画・作る・出す・直すの直前に毎回通す。断られた時も、確かめられない時も、その操作をしない', async () => {
  const w = world(), id = await w.ready();
  w.to(w.first); await w.e.publishDue();
  w.to(w.first + DAY); await w.e.publishDue();
  w.to(w.first + 2 * DAY + MINUTE); await w.e.advance(id);
  assert.deepEqual(w.acts.map((act) => act.action), ['plan', 'make', 'make', 'publish', 'publish', 'revise']);
  assert.ok(w.acts.every((act) => act.ownerId === 'owner-1' && act.runId === id && act.blueprintId === BP));
  assert.equal(w.acts[3].draft.postId, w.sent[0].postId);

  for (const [decision, state, reasons] of [[{ ok: false, reason: 'budget' }, 'needs-owner', ['denied:budget']], [new Error('down'), 'scheduled', []], [undefined, 'scheduled', []]]) {
    const x = world(), run = await x.ready();
    x.to(x.first); x.decision = decision;
    await x.e.publishDue();
    const [post] = await x.posts(run);
    assert.deepEqual([x.tried ?? 0, post.state, post.reasons], [0, state, reasons]);

    const y = world(); y.decision = decision;
    const planning = (await y.e.start('owner-1', BP)).run.id;
    assert.equal(await y.e.advance(planning), 'failed');
    assert.equal(y.planCalls.length, 0);
    y.decision = { ok: true }; y.advanceClock(HOUR); await y.e.advance(planning);
    y.decision = decision;
    assert.equal(await y.e.advance(planning), 'failed');
    assert.equal(y.made.length, 0);
  }
});

void on('出たか分からない物も、1 日の数に入る', async () => {
  const w = world({ deps: { dailyPostLimit: 1 }, ports: { find: undefined } });
  w.plan = daily(1);
  const id = await w.ready();
  w.to(w.first);
  w.answers.push({ ok: false, kind: 'unknown', code: 'network' });
  await w.e.publishDue(); w.advanceClock(core.NOAH_CREATE_STALE_MS); await w.e.publishDue();
  const [post] = await w.posts(id);
  assert.deepEqual(post.reasons, [core.NOAH_CREATE_UNKNOWN]);
  const day = noahCreateDayStart(w.now());
  assert.equal(await w.store.countPlanned('owner-1', day, day + DAY, 'other'), 1);
  await w.store.addPost({ ...post, postId: 'other', state: 'scheduled', publishAt: w.now(), nextAttemptAt: w.now(), attempts: 0, claimId: null, claimedAt: null, reasons: [] });
  await w.e.publishDue();
  assert.equal(w.tried, 1);
  assert.deepEqual((await w.posts(id)).find((item) => item.postId === 'other').reasons, ['rate-limit']);
});

void on('1 件も出なかった計画は、決まった回数まですぐ直し、その後は 7 日ずつ間をあけて直す（本人は待たせない）。直って出れば、数え直す', async () => {
  const w = world(); w.plan = daily(1); w.material = { likeness: { realPerson: true, copiedWork: false } };
  const id = await w.ready();
  const pass = async (days) => { for (let i = 0; i < 24 * days; i += 1) { w.advanceClock(HOUR); await w.e.publishDue(); await w.e.advanceDue(); } };
  await pass(2);
  assert.equal(w.planCalls.length, 1 + core.NOAH_CREATE_EMPTY_PLANS);
  await pass(18);
  assert.ok(w.planCalls.length > 1 + core.NOAH_CREATE_EMPTY_PLANS && w.planCalls.length <= 1 + core.NOAH_CREATE_EMPTY_PLANS + 3, `${w.planCalls.length}`);
  assert.equal(w.readCalls.length, 0);
  assert.notEqual((await w.e.view('owner-1', BP)).stage, 'needs-owner');
  assert.equal((await w.store.run(id)).state, 'active');

  const x = world(); x.plan = daily(1); x.material = { likeness: { realPerson: true, copiedWork: false } };
  const run = await x.ready();
  await x.e.advance(run); x.material = undefined;
  for (let i = 0; i < 24 * 4; i += 1) { x.advanceClock(HOUR); await x.e.publishDue(); await x.e.advanceDue(); }
  assert.ok(x.sent.length > 0);
  assert.equal((await x.store.run(run)).emptyPlans, 0);
});

void test('お金の約束の文: 金額と稼ぎの話が同じ文にある物・言い切る物を止め、ふつうの文は止めない', () => {
  for (const caption of ['絶対に儲かる方法', '必ず稼げるよ', 'これだけで月収 30万円！', '毎月１０万円の収入になります', '¥50,000 稼いだ話', '三十万円を稼ぐ']) assert.deepEqual(influencer.noahInfluencerGuard({ caption }), ['promise'], caption);
  for (const caption of ['この本は 1,200円です', '今日は必ず水を飲む', '1200円の本。収入の話も載っています', '10 年使える道具']) assert.deepEqual(influencer.noahInfluencerGuard({ caption }), [], caption);
});

void test('紹介の設計図の投稿は、計画も作る口も広告と言わなくても、広告の表示が付く', async () => {
  const w = world();
  assert.ok((await w.posts(await w.ready())).every((post) => post.draft.sponsored && post.draft.adLabel && post.draft.caption.startsWith('【PR】')));
});

void test('保存: migration は 2 回流しても同じ。表が無い時、読む側は空、書く側は 503。別の人の番号は混ざらない', async () => {
  const db = sqliteDb(), shape = () => JSON.stringify(db.sql.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all());
  const before = shape(); db.sql.exec(DDL);
  assert.equal(shape(), before);
  assert.doesNotMatch(DDL.replace(/--.*$/gmu, ''), /\b(?:DROP|DELETE|ALTER|INSERT|UPDATE|REPLACE|TRIGGER)\b/iu);
  // 決まるまで本番に当てない表。公開の時に当たる 2 つの並びには、入れない（drizzle-pending/README.md）。
  for (const lineage of ['drizzle', 'drizzle-main']) assert.doesNotMatch(readFileSync(new URL(`../${lineage}/meta/_journal.json`, import.meta.url), 'utf8'), /noah_create/u, lineage);
  const empty = createNoahCreateStore(sqliteDb(false));
  assert.equal(await empty.latestRun('o', BP), null);
  assert.deepEqual(await empty.duePosts(1, 10), []);
  await assert.rejects(empty.stopRun('o', 'r'), (error) => error.status === 503);
  const other = createNoahCreateStore(db), w = world();
  const run = (await w.e.start('owner-1', BP)).run;
  assert.equal(await other.createRun(run), true);
  const plan = db.sql.prepare('EXPLAIN QUERY PLAN SELECT * FROM noah_create_runs WHERE owner_id = ? AND blueprint_id = ? ORDER BY created_at DESC LIMIT 1').all('o', BP);
  assert.match(plan[0].detail, /noah_create_runs_owner/u);
  assert.equal(await other.createRun({ ...run, id: 'second' }), false);
  assert.equal(await other.stopRun('owner-2', run.id, 5), false);
  assert.equal((await other.run(run.id)).state, 'active');
  assert.equal(await other.stopRun('owner-1', run.id, 5), true);
  const stopped = await other.run(run.id);
  assert.deepEqual([stopped.stoppedAt, stopped.stopReason], [5, 'owner']);
});

void test('切り替え: 既定は閉じている。閉じている間は始めず、出さず、止める事だけはできる', async () => {
  for (const env of [{}, { NOAH_CREATE: '' }, { NOAH_CREATE: '1' }, { NOAH_CREATE: 'ON' }]) assert.equal(core.parseNoahCreateFlag(env), false);
  assert.equal(core.parseNoahCreateFlag({ NOAH_CREATE: 'on' }), true);
  const w = world(); await w.ready();
  const closed = createNoahCreateEngine({ open: false, store: w.store, kindFor: () => null, registrationMissing: async () => [], notify: async () => {}, authorize: async () => ({ ok: true }), now: w.now });
  assert.deepEqual(await closed.start('owner-2', BP), { ok: false, reason: 'closed' });
  w.to(w.first);
  assert.equal((await closed.publishDue()).published, 0);
  assert.equal((await closed.stop('owner-1', BP)).stopped, true);
  assert.equal(w.sent.length, 0);
});

void test('お金: 照合済みの着金だけを数える。読めない時は「まだ分からない」。約束の額は、どこにも無い', async () => {
  const paid = { id: 'r1', kind: 'payout', amountYen: 1200, verifiedBy: 'operator', voided: false };
  assert.deepEqual(noahCreateIncome(null), { known: false, yen: 0, count: 0 });
  assert.deepEqual(noahCreateIncome([]), { known: true, yen: 0, count: 0 });
  assert.deepEqual(noahCreateIncome([paid, paid, { ...paid, id: 'r2', kind: 'order' }, { ...paid, id: 'r3', verifiedBy: null }, { ...paid, id: 'r4', voided: true }, { ...paid, id: 'r5', amountYen: null }]), { known: true, yen: 1200, count: 1 });
  const w = world(); await w.ready();
  assert.deepEqual((await w.e.view('owner-1', BP)).income, { known: false, yen: 0, count: 0 });
  for (const name of ['', '-influencer', '-instagram', '-kinds', '-reply', '-income']) {
    const source = readFileSync(new URL(`../lib/noah-create${name}.ts`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /[0-9０-９]\s*(?:万円|円|万)|稼げます|もうかります|儲かります/u, name);
  }
});

void test('機械がアカウントを作る道・本人確認をする道が無い', () => {
  const names = [...Object.keys(core), ...Object.keys(influencer), ...Object.keys(instagram), ...Object.keys(kinds), ...Object.keys(influencer.noahInfluencerKind({})), ...Object.keys(world().e), ...Object.keys(instagram.noahCreateInstagramPorts({ config: {} }))];
  assert.deepEqual(names.filter((name) => /account|sign.?up|register|identity|verifyOwner|password/iu.test(name)), []);
});

const NOWISH = { occurredAt: START };
const say = (w, events) => w.e.reply('owner-1', BP, events);

void on('返事: 決めた言葉が無いコメントにも、DM にも返す。AI の表示と、紹介の仕事なら広告の表示が付く', async () => {
  const w = world(); const id = await w.ready();
  const tick = await say(w, [comment({ id: 'c1', text: 'こんにちは', ...NOWISH }), comment({ id: 'c2', text: '🌸', ...NOWISH }), dm({ mid: 'm1', text: 'やあ', ...NOWISH })]);
  assert.deepEqual([tick.sent, w.replied.map((item) => item.action)], [3, ['reply', 'reply', 'dm']]);
  for (const { text } of w.replied) assert.ok(text.startsWith('【PR】') && text.endsWith(influencer.NOAH_CREATE_REPLY_LABEL), text);
  assert.deepEqual([w.trusts.every(([category]) => category === 'send'), w.acts.filter((act) => act.action === 'reply').length], [true, 6], '文を作る前と、送る直前に、門を通す');
  assert.ok(w.acts.filter((act) => act.action === 'reply').every((act) => act.runId === id && act.replyId));
  // 自分の文には返さない。
  assert.equal((await say(w, [comment({ id: 'me', actorId: 'acct1', ...NOWISH }), dm({ mid: 'echo', isEcho: true, ...NOWISH })])).ignored, 2);
  assert.equal(w.replied.length, 3);
});

void on('返事: 同じコメントが何度届いても・同時に届いても・出たか分からなくても、2 回返さない', async () => {
  const w = world(); await w.ready();
  const event = comment({ id: 'c1', ...NOWISH }), other = w.engine();
  await Promise.all([say(w, [event, event]), other.reply('owner-1', BP, [event]), say(w, [event])]);
  await say(w, [event]);
  assert.equal(w.replied.length, 1);
  for (const answer of [{ ok: false, kind: 'unknown', code: 'network' }, new Error('reset')]) {
    w.replyAnswers.push(answer);
    const lost = comment({ id: `lost-${w.written.length}`, ...NOWISH });
    assert.equal((await say(w, [lost])).unknown, 1);
    w.advanceClock(DAY); w.replyAnswers.length = 0;
    assert.equal((await say(w, [lost])).ignored, 1);
  }
  assert.equal(w.replied.length, 1);
  // 送っていないと分かっている時だけ、間をあけて、もう一度届いた時に返す。
  w.replyAnswers.push({ ok: false, kind: 'retry', code: 'ig-4' });
  const busy = comment({ id: 'busy', ...NOWISH });
  assert.equal((await say(w, [busy])).waiting, 1);
  assert.equal((await say(w, [busy])).ignored, 1);
  w.advanceClock(MINUTE);
  assert.equal((await say(w, [busy])).sent, 1);
  assert.equal(w.replied.length, 2);
});

void on('返事の守り: 5 つの検査と SNS の守りを通らない返事は送らない。作り直しは 1 回だけで、理由が 1 行残る', async () => {
  const likeness = { realPerson: true, copiedWork: false };
  for (const [material, reason] of [
    [{ text: '電話は 090-1234-5678 です' }, 'personal-info'], [{ text: 'あなたはバカだ' }, 'abuse'], [{ likeness }, 'likeness'], [{ text: '必ず儲かる' }, 'promise'],
    [{ text: 'https://example.com/a を見て' }, 'sns:link'], [{ text: '@taro さんに聞いて' }, 'sns:mention'], [{ text: 'あ'.repeat(400) }, 'sns:too-long'], [{ text: ' ' }, 'ai-label'],
  ]) for (const event of [comment({ id: 'c1', ...NOWISH }), dm({ mid: 'm1', ...NOWISH })]) {
    if (event.kind === 'dm' && reason === 'sns:too-long') material.text = 'あ'.repeat(1200);
    const w = world(); await w.ready(); w.replyText = material;
    assert.equal((await say(w, [event])).skipped, 1, reason);
    assert.deepEqual([w.replied.length, w.written.length], [0, 2]);
    assert.ok(w.written[1][1].includes(reason), reason);
    const [row] = (await w.e.view('owner-1', BP)).replies;
    assert.equal(row.state, 'skipped');
    assert.match(row.reasonLine, /^[^\n]+ので、出していません。$/u);
    w.replyText = undefined;
    assert.equal((await say(w, [comment({ id: 'next', ...NOWISH })])).sent, 1, '次の返事は止まらない');
    assert.equal((await say(w, [event])).ignored, 1);
  }
  const w = world(); await w.ready(); w.replyText = (avoid) => (avoid.length ? {} : { text: 'あなたはバカだ' });
  assert.equal((await say(w, [comment({ id: 'c1', ...NOWISH })])).sent, 1, '作り直しで直れば送る');
  // 表示を付けない部品・広告と言わない部品でも、芯で止まる。
  const part = (write) => { const x = world(); const kind = influencer.noahInfluencerKind({ link: async () => 'linked' }); return { x, kind: { ...kind, respond: { write, send: async () => { x.replied.push(1); return { ok: true, externalId: 'x' }; } } } }; };
  for (const [over, reason] of [[{ aiLabel: false }, 'ai-label'], [{ sponsored: false, adLabel: false }, 'ad-label'], [{ adLabel: false }, 'ad-label']]) {
    const { x, kind } = part(async () => ({ text: 'こんにちは', aiLabel: true, sponsored: true, adLabel: true, likeness: { realPerson: false, copiedWork: false }, ...over }));
    await x.ready();
    const rows = noahCreateReplyMemoryStore(async () => true);
    const engine = createNoahCreateEngine({ open: true, store: x.store, kindFor: () => kind, official: () => 'auto', trust: async () => 'trust', authorize: async () => ({ ok: true }), replyStore: rows, now: x.now });
    assert.equal((await engine.reply('owner-1', BP, [comment({ id: 'c1', ...NOWISH })])).skipped, 1);
    assert.deepEqual([(await rows.rows((await x.store.latestRun('owner-1', BP)).id, 1))[0].reasons, x.replied.length], [[reason], 0]);
  }
});

void on('返事の門: 公式の決まり・任せ方・門・止める のどれかが通らない時は、送らない', async () => {
  const event = comment({ id: 'c1', ...NOWISH });
  for (const [change, result] of [
    [{ official: (topic) => (topic === 'auto-reply' ? 'owner' : 'auto') }, 'skipped'], [{ official: () => 'never' }, 'skipped'],
    [{ trust: 'ask' }, 'skipped'], [{ trust: 'deny' }, 'skipped'], [{ trust: new Error('down') }, 'waiting'],
    [{ decision: { ok: false, reason: 'budget' } }, 'skipped'], [{ decision: new Error('down') }, 'waiting'], [{ replyText: new Error('down') }, 'waiting'],
  ]) {
    const w = world(); await w.ready(); Object.assign(w, change);
    assert.equal((await say(w, [event]))[result], 1, JSON.stringify(change));
    assert.deepEqual([w.replied.length, w.told.length], [0, 0]);
    if (!('replyText' in change)) assert.equal(w.written.length, 0, '文も作らない');
  }
  const stopped = world(); await stopped.ready(); await stopped.e.stop('owner-1', BP);
  assert.equal((await say(stopped, [event])).ignored, 1);
  const during = world(); await during.ready(); during.duringWrite = () => during.e.stop('owner-1', BP);
  assert.equal((await say(during, [event])).skipped, 1);
  assert.equal(stopped.replied.length + during.replied.length, 0, '止めた後の返事は 0');
  const closed = world({ deps: { open: false } });
  assert.equal((await say(closed, [event])).ignored, 1);
  const none = world({ deps: { replyStore: undefined } }); await none.ready();
  assert.equal((await say(none, [event])).ignored, 1, '印の保存先が無い間は返さない');
  // 「知らせる」の段は、送った後に 1 回だけ知らせる。知らせる口が無い間は送らない。
  const tell = world(); const id = await tell.ready(); tell.trust = 'tell';
  assert.equal((await say(tell, [event, event])).sent, 1);
  assert.deepEqual([tell.replied.length, tell.told], [1, [{ ownerId: 'owner-1', runId: id, category: 'send', ref: event.eventKey }]]);
  const mute = world({ deps: { told: undefined } }); await mute.ready(); mute.trust = 'tell';
  assert.deepEqual([(await say(mute, [event])).skipped, mute.written.length, mute.replied.length], [1, 0, 0]);
  const auth = world(); await auth.ready(); auth.replyAnswers.push({ ok: false, kind: 'auth', code: 'ig-190' });
  await say(auth, [event]);
  assert.deepEqual([(await auth.store.latestRun('owner-1', BP)).state, auth.notices.length], ['paused', 1]);
});

void on('返事の 1 日の上限: 50 で止まり、超えた分は文も作らない。次の日は、また返す', async () => {
  const w = world(); await w.ready();
  for (let i = 0; i < 60; i += 1) await say(w, [comment({ id: `d${i}`, actorId: `v${i}`, ...NOWISH })]);
  assert.deepEqual([w.replied.length, w.written.length], [core.NOAH_CREATE_DAILY_REPLY_LIMIT, core.NOAH_CREATE_DAILY_REPLY_LIMIT]);
  w.advanceClock(DAY);
  assert.equal((await say(w, [comment({ id: 'tomorrow', ...NOWISH })])).sent, 1);
});

void test('着金の照合: 報酬の記録と、番号も額も合う着金だけを数える。1 つの着金を付ける投稿は、多くて 1 つ', () => {
  const receipt = (over = {}) => ({ id: 'r1', kind: 'bank', amountYen: 1200, verifiedBy: 'operator', voided: false, venue: 'asp', reference: 'pay-1', ...over });
  const reward = (over = {}) => ({ id: 'w1', venue: 'asp', reference: 'pay-1', postId: 'p1', amountYen: 1200, state: 'confirmed', ...over });
  const run = (rewards, receipts, postIds = ['p1', 'p2']) => { const out = noahCreateReconcile({ rewards, receipts, postIds }); return [out.receipts.map((item) => [item.id, item.postId]), out.unmatched.map((item) => [item.id, item.reason])]; };
  assert.deepEqual(run([reward()], [receipt()]), [[['r1', 'p1']], []]);
  assert.deepEqual(run([reward(), reward()], [receipt(), receipt()]), [[['r1', 'p1']], []], '同じ行を 2 回読んでも 1 つ');
  assert.deepEqual(run([reward()], [receipt({ id: 'r0', kind: 'payout' }), receipt()]), [[['r1', 'p1']], []], '払い出しと銀行の着金は、同じお金');
  assert.deepEqual(run([reward({ amountYen: 700 }), reward({ id: 'w2', postId: 'p2', amountYen: 500 })], [receipt()]), [[['r1', null]], []], 'まとまった着金は、額だけ数え、どの投稿にも付けない');
  assert.deepEqual(run([reward({ amountYen: 700 }), reward({ id: 'w2', amountYen: 500 })], [receipt()]), [[['r1', 'p1']], []]);
  assert.deepEqual(run([reward({ postId: 'other-run' })], [receipt()]), [[['r1', null]], []]);
  assert.deepEqual(run([reward({ amountYen: 1300 })], [receipt()]), [[], [['r1', 'amount']]]);
  for (const bad of [{ state: 'pending' }, { state: 'cancelled' }, { reference: null }, { venue: 'else' }]) assert.deepEqual(run([reward(bad)], [receipt()]), [[], [['r1', 'no-reward']]]);
  assert.deepEqual(run([reward()], [receipt({ reference: null })]), [[], [['r1', 'no-reference']]]);
  for (const bad of [{ kind: 'order' }, { verifiedBy: null }, { voided: true }, { amountYen: null }]) assert.deepEqual(run([reward()], [receipt(bad)]), [[], []]);
  assert.equal(noahCreateReconcile({ rewards: null, receipts: [], postIds: [] }), null);
  assert.equal(noahCreateReconcile({ rewards: [], receipts: null, postIds: [] }), null);
});

void on('受入: 偽の口で、計画 → 作る → 検査 → 予約 → 出す → 返す → 数字を読む → 着金の照合 が 1 周し、直す側と画面が同じ着金を読む', async () => {
  const w = world(), id = await w.ready();
  w.to(w.first); await w.e.publishDue();
  await say(w, [comment({ id: 'c1', ...NOWISH })]);
  w.to(w.first + DAY); await w.e.publishDue();
  assert.deepEqual([w.sent.length, w.replied.length], [2, 1]);
  assert.deepEqual((await w.e.view('owner-1', BP)).income, { known: false, yen: 0, count: 0 });
  const postId = w.sent[0].postId;
  w.rewards = [{ id: 'w1', venue: 'asp', reference: 'pay-1', postId, amountYen: 1200, state: 'confirmed' }, { id: 'w2', venue: 'asp', reference: null, postId, amountYen: 9000, state: 'pending' }];
  w.receipts = [{ id: 'r1', kind: 'bank', amountYen: 1200, verifiedBy: 'operator', voided: false, venue: 'asp', reference: 'pay-1' }];
  w.to(w.first + 2 * DAY + MINUTE);
  assert.equal(await w.e.advance(id), 'revised');
  assert.deepEqual((await w.e.view('owner-1', BP)).income, { known: true, yen: 1200, count: 1 }, '見込みは数えない');
  assert.deepEqual(w.planCalls[1].paid, await w.e.income('owner-1', BP));
  assert.deepEqual(w.planCalls[1].paid.receipts.map((item) => [item.id, item.postId]), [['r1', postId]]);
  assert.equal(await w.e.income('owner-2', BP), null);
  assert.equal(new Set(w.sent.map((post) => post.postId)).size, w.sent.length);
});

void test('インスタの口: 返事を送る。別のアカウント・許可が無い・時間の窓の外・止まった時は送らない。返事が無い時は unknown', async () => {
  const all = [...scopes, 'instagram_business_manage_comments', 'instagram_business_manage_messages'];
  const event = (over = {}) => comment({ id: 'c1', accountId: '178', ...NOWISH, ...over });
  const send = async (answer, over = {}, input = {}) => { const { ports, calls } = ig(answer, { ...over, account: { scopes: all, ...over.account } }); return [await ports.reply({ ownerId: 'o', event: event(), action: 'reply', text: 'こんにちは', stillAllowed: yes, ...input }), calls]; };
  const [ok, calls] = await send(() => [200, { id: 'r9' }]);
  assert.deepEqual([ok, calls.map((call) => call.path)], [{ ok: true, externalId: 'r9' }, ['c1/replies']]);
  for (const [over, input, kind] of [
    [{ config: { NOAH_CREATE: undefined } }, {}, 'auth'], [{ account: { scopes } }, {}, 'auth'], [{}, { event: event({ accountId: '999' }) }, 'rejected'],
    [{}, { stillAllowed: async () => false }, 'rejected'], [{}, { action: 'dm', event: dm({ accountId: '178', occurredAt: START - 2 * DAY }) }, 'rejected'],
  ]) { const [result, none] = await send(() => [200, { id: 'r9' }], over, input); assert.deepEqual([result.kind, none.length], [kind, 0]); }
  for (const [status, body, kind] of [[503, {}, 'unknown'], [200, {}, 'unknown'], [400, { error: { code: 4 } }, 'retry'], [400, { error: { code: 190 } }, 'auth'], [400, { error: { code: 100 } }, 'rejected']]) assert.equal((await send(() => [status, body]))[0].kind, kind);
  assert.equal((await send(() => { throw new Error('reset'); }))[0].kind, 'unknown');
});

void test('「作る」の印は、今は 1 つの設計図・1 種類だけ。印の無い設計図は始められない', async () => {
  const all = noahBlueprints(), marked = kinds.noahCreateBlueprints();
  assert.deepEqual(marked.map((blueprint) => [blueprint.id, blueprint.create, blueprint.finance]), [[BP, 'ai-influencer', false]]);
  assert.ok(marked[0].accounts.includes('instagram'));
  const w = world();
  for (const blueprint of all.filter((item) => item.id !== BP)) assert.deepEqual(await w.e.start('owner-1', blueprint.id), { ok: false, reason: 'not-marked' });
  assert.deepEqual(await w.e.start('owner-1', 'constructor'), { ok: false, reason: 'not-marked' });
});

void test('印を足せば、別の種類が、同じ型で 1 周する（試験の中だけの見本）', async () => {
  const other = noahBlueprints().find((blueprint) => blueprint.model === 'digital').id;
  const steps = [];
  const sample = {
    id: 'sample-kind', link: async () => 'linked',
    plan: async () => { steps.push('plan'); return { profile: { topic: '見本' }, items: [{ day: 1, minute: 0, brief: '1 章', sponsored: false }] }; },
    make: async ({ postId }) => { steps.push('make'); return { postId, caption: '見本 AI', media: [{ kind: 'image', aiGenerated: true }], assets: ['https://media.example/s.png'], aiLabel: true, sponsored: false, adLabel: false, likeness: { realPerson: false, copiedWork: false } }; },
    publish: async () => { steps.push('publish'); return { ok: true, externalId: 's1' }; },
    read: async ({ posts }) => { steps.push('read'); return posts.map(({ postId }) => ({ postId, views: null, followers: null })); },
    revise: async ({ plan }) => { steps.push('revise'); return plan; },
  };
  const marks = { ...kinds.NOAH_CREATE_MARKS, [other]: 'sample-kind' };
  const w = world({ deps: { kindFor: kinds.noahCreateKindFor([sample], marks) } });
  const id = (await w.e.start('owner-1', other)).run.id;
  await w.e.advance(id); await w.e.advance(id);
  w.to(noahCreateDayStart(START) + DAY); await w.e.publishDue();
  w.advanceClock(DAY + HOUR); await w.e.advance(id);
  assert.deepEqual(steps, ['plan', 'make', 'publish', 'read', 'revise']);
  assert.deepEqual(kinds.noahCreateBlueprints(marks).length, 2);
});

// --- インスタの口（偽の相手） ---
const config = { NOAH_CREATE: 'on', NOAH_IG_APP_ID: '1', NOAH_IG_APP_SECRET: 'synthetic', NOAH_IG_VERIFY_TOKEN: 'synthetic' };
const scopes = [instagram.NOAH_CREATE_IG_PUBLISH_SCOPE, instagram.NOAH_CREATE_IG_INSIGHTS_SCOPE];
const draft = influencer.noahInfluencerDraft('p1', { caption: '本', assets: [{ kind: 'image', url: 'https://media.example/a.png' }], sponsored: false, likeness: { realPerson: false, copiedWork: false } }, { sponsored: false });
function ig(answer, over = {}) {
  const calls = [];
  const ports = instagram.noahCreateInstagramPorts({
    config: { ...config, ...over.config }, now: () => START, wait: async () => {},
    account: async (ownerId) => ({ ownerId, provider: 'instagram', accountId: '178', status: 'active', sending: 'on', revision: 1, tokenExpiresAt: null, scopes, token: { accessToken: 'synthetic-token' }, ...over.account }),
    fetch: async (url, init) => { const path = new URL(url).pathname.split('/').slice(2).join('/'); calls.push({ path, method: init.method, auth: init.headers.Authorization }); const [status, body] = answer(path, calls); return new Response(JSON.stringify(body), { status }); },
  });
  return { ports, calls };
}
const yes = async () => true;
const happy = (path) => path === '178/media' ? [200, { id: 'box1' }] : path === 'box1' ? [200, { status_code: 'FINISHED' }] : [200, { id: 'media9' }];

void test('インスタの口: 入れ物 → できたか → 出す。設定が閉じている・許可が無い時は、何も送らない', async () => {
  const ok = ig(happy);
  assert.deepEqual(await ok.ports.publish({ ownerId: 'o', draft, stillAllowed: yes }), { ok: true, externalId: 'media9' });
  assert.deepEqual(ok.calls.map((call) => call.path), ['178/media', 'box1', '178/media_publish']);
  assert.ok(ok.calls.every((call) => call.auth === 'Bearer synthetic-token'));
  for (const [over, link] of [
    [{ config: { NOAH_CREATE: undefined } }, 'missing'], [{ config: { NOAH_IG_APP_ID: '' } }, 'missing'], [{ account: { scopes: [] } }, 'missing'], [{ account: { sending: 'off' } }, 'missing'],
    [{ account: { ownerId: 'other' } }, 'missing'], [{ account: { status: 'error' } }, 'expired'], [{ account: { tokenExpiresAt: START } }, 'expired'],
  ]) {
    const closed = ig(happy, over);
    assert.equal(await closed.ports.link('o'), link);
    assert.equal((await closed.ports.publish({ ownerId: 'o', draft, stillAllowed: yes })).kind, 'auth');
    assert.equal(closed.calls.length, 0);
  }
});

void test('インスタの口: 出ていないと言い切れる時だけ retry。最後の 1 回で返事が無い時は unknown', async () => {
  const at = (where, status, body) => (path) => (path === where ? [status, body] : happy(path));
  const kindOf = async (answer) => (await ig(answer).ports.publish({ ownerId: 'o', draft, stillAllowed: yes })).kind;
  assert.equal(await kindOf(at('178/media', 503, {})), 'retry');
  assert.equal(await kindOf(at('178/media', 400, { error: { code: 190 } })), 'auth');
  assert.equal(await kindOf(at('178/media', 400, { error: { code: 100 } })), 'rejected');
  assert.equal(await kindOf(at('box1', 200, { status_code: 'IN_PROGRESS' })), 'retry');
  assert.equal(await kindOf(at('178/media_publish', 503, {})), 'unknown');
  assert.equal(await kindOf(at('178/media_publish', 200, {})), 'unknown');
  assert.equal(await kindOf(at('178/media_publish', 400, { error: { code: 4 } })), 'retry');
  assert.equal(await kindOf((path) => { if (path === '178/media_publish') throw new Error('reset'); return happy(path); }), 'unknown');
  const find = (data) => ig(() => [200, { data }]).ports.find({ ownerId: 'o', draft, since: START });
  const time = new Date(START + 1000).toISOString();
  assert.deepEqual(await find([{ id: 'm1', caption: draft.caption, timestamp: time }]), { found: true, externalId: 'm1' });
  assert.deepEqual(await find([{ id: 'm1', caption: '別の本文', timestamp: time }]), { found: 'unknown' });
  assert.deepEqual(await find([{ id: 'm1', caption: draft.caption, timestamp: new Date(START - DAY).toISOString() }]), { found: false });
});

void test('インスタの口: 数字を読む。読めない数は 0 ではなく null', async () => {
  const posts = [{ postId: 'p1', externalId: 'm1' }, { postId: 'p2', externalId: 'm2' }];
  const { ports } = ig((path) => path === 'me' ? [200, { followers_count: 12 }] : path === 'm1/insights' ? [200, { data: [{ values: [{ value: 34 }] }] }] : [400, { error: { code: 100 } }]);
  assert.deepEqual(await ports.read({ ownerId: 'o', posts }), [{ postId: 'p1', views: 34, followers: 12 }, { postId: 'p2', views: null, followers: 12 }]);
});

void test('インスタの口: 入れ物を待つ間に止まったら、最後の 1 回を送らない', async () => {
  for (const stillAllowed of [async () => false, async () => { throw new Error('down'); }]) {
    const { ports, calls } = ig(happy);
    assert.equal((await ports.publish({ ownerId: 'o', draft, stillAllowed })).kind, 'retry');
    assert.ok(calls.every((call) => call.path !== '178/media_publish'));
  }
  const { ports } = ig(happy);
  assert.equal(await ports.linkMark('o'), '178:1');
  assert.doesNotMatch(await ports.linkMark('o'), /synthetic-token/u);
  assert.equal(await ig(happy, { config: { NOAH_CREATE: undefined } }).ports.linkMark('o'), null);
});

void test('芯とインスタの口をつないで 1 周する（通信は偽物）。待つ間に止めた投稿は、相手へ出ない', async () => {
  let stopWhileWaiting = false;
  const media = [];
  const { ports, calls } = ig((path) => {
    if (path === '178/media') return [200, { id: `box${calls.length}` }];
    if (path.startsWith('box')) return [200, { status_code: 'FINISHED' }];
    if (path === '178/media_publish') { media.push(`media${media.length + 1}`); return [200, { id: media.at(-1) }]; }
    if (path === 'me') return [200, { followers_count: 12 }];
    return [200, { data: [{ values: [{ value: 34 }] }] }];
  });
  const publish = async (input) => { if (stopWhileWaiting) await w.e.stop('owner-1', BP); return ports.publish(input); };
  const w = world({ ports: { link: ports.link, linkMark: ports.linkMark, publish, find: ports.find, read: ports.read } });
  const id = await w.ready();
  w.to(w.first); assert.equal((await w.e.publishDue()).published, 1);
  w.to(w.first + DAY); assert.equal((await w.e.publishDue()).published, 1);
  w.to(w.first + 2 * DAY + MINUTE);
  assert.equal(await w.e.advance(id), 'revised');
  assert.deepEqual(w.planCalls[1].metrics.map((item) => [item.views, item.followers]), [[34, 12], [34, 12]]);
  assert.deepEqual((await w.posts(id)).map((post) => post.externalId), ['media1', 'media2']);
  assert.equal(await w.e.advance(id), 'made');
  w.to((await w.posts(id)).find((post) => post.state === 'scheduled').publishAt);
  stopWhileWaiting = true;
  await w.e.publishDue();
  assert.equal(media.length, 2);
  assert.ok((await w.posts(id)).slice(2).every((post) => post.state === 'stopped'));
});
