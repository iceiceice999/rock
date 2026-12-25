// 「仕事を作る」の芯と、1 種類目（AI のインフルエンサー）の部品（W-noah-job-create-2・5）。通信は全部偽物。本物のインスタへは 1 件も送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as core from '../lib/noah-create.ts';
import * as influencer from '../lib/noah-create-influencer.ts';
import * as instagram from '../lib/noah-create-instagram.ts';
import * as kinds from '../lib/noah-create-kinds.ts';
import { createNoahCreateStore } from '../lib/noah-create-store.ts';
import { noahBlueprints } from '../lib/noah-business.ts';
import { snsFixture, comment, OWNER } from './fixtures/noah/sns.mjs';

const { createNoahCreateEngine, noahCreateMemoryStore, noahCreateMissing, noahCreateIncome, noahCreatePlan, noahCreateDayStart } = core;
const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const START = Date.UTC(2026, 11, 25, 3, 0, 0); // 日本の 12 時
const BP = kinds.NOAH_CREATE_FIRST_BLUEPRINT;
const profile = { setting: '架空の本屋の店員', look: '短い髪・緑のエプロン', voice: 'ていねい' };
const daily = (days, over = {}) => ({ profile, items: Array.from({ length: days }, (_, i) => ({ day: i + 1, minute: 9 * 60, brief: `本の紹介 ${i + 1}`, sponsored: false, ...over })) });

const DDL = readFileSync(new URL('../drizzle/0103_noah_create.sql', import.meta.url), 'utf8');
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
    try { const out = list.map((item) => /^\s*SELECT|RETURNING/u.test(item.query) ? rows(item.query, item.args) : { meta: { changes: Number(sql.prepare(item.query).run(...item.args).changes) } }); sql.exec('COMMIT'); return out; } catch (error) { sql.exec('ROLLBACK'); throw error; }
  } };
}
let newStore = noahCreateMemoryStore;

/** 偽の相手・偽の Eve・記憶の保存。 */
function world(over = {}) {
  let clock = START, n = 0;
  const w = {
    link: 'linked', registration: [], notices: [], sent: [], planCalls: [], made: [], readCalls: [], replies: [],
    plan: daily(2), answers: [], store: newStore(),
    advanceClock: (ms) => { clock += ms; }, to: (ms) => { clock = ms; }, now: () => clock,
  };
  const ports = {
    link: async () => { if (w.link instanceof Error) throw w.link; return w.link; },
    plan: async (input) => { w.planCalls.push(input); if (w.plan instanceof Error) throw w.plan; return structuredClone(w.plan); },
    material: async ({ postId, item }) => { w.made.push(postId); await w.duringMake?.(); return { caption: item.brief, assets: [{ kind: 'image', url: `https://media.example/${w.made.length}.png` }], sponsored: false, likeness: { realPerson: false, copiedWork: false }, ...w.material }; },
    publish: async ({ ownerId, draft }) => {
      const answer = w.answers.shift();
      if (typeof answer === 'function') return answer(draft);
      if (answer) return answer;
      w.sent.push({ ownerId, postId: draft.postId, caption: draft.caption });
      return { ok: true, externalId: `ext-${w.sent.length}` };
    },
    find: async ({ draft }) => { const i = w.sent.findIndex((post) => post.postId === draft.postId); return i < 0 ? { found: false } : { found: true, externalId: `ext-${i + 1}` }; },
    read: async ({ posts }) => { w.readCalls.push(posts); return posts.map(({ postId }) => ({ postId, views: 120, followers: 8 })); },
    replies: { prepare: async (input) => { w.replies.push(['prepare', input.runId]); }, stop: async (input) => { w.replies.push(['stop', input.runId]); } },
    ...over.ports,
  };
  const kind = influencer.noahInfluencerKind(ports);
  w.engine = () => createNoahCreateEngine({
    open: true, store: w.store, kindFor: kinds.noahCreateKindFor([kind]), registrationMissing: async () => w.registration,
    notify: async (notice) => { if (w.notifyFails) throw new Error('push'); w.notices.push(notice); }, now: () => clock, uuid: () => `id-${++n}`, ...over.deps,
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
  for (const [label, make] of [['記憶', noahCreateMemoryStore], ['D1', () => createNoahCreateStore(sqliteDb())]]) {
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
  assert.deepEqual(noahCreateMissing({ instagramLinked: true, registrationMissing: [] }), []);
  assert.deepEqual(noahCreateMissing({ instagramLinked: false, registrationMissing: ['bank', 'bank'] }), ['instagram-link', 'registration:bank']);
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
  assert.deepEqual([a.created, b.created].sort(), [false, true]);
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
  await w.store.saveRun({ ...(await w.store.run(id)), state: 'paused' });
  assert.equal(await claim(one.postId), null);
  await w.store.saveRun({ ...(await w.store.run(id)), state: 'active' });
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

void on('検査に落ちた物は予約されず、出ず、本人に見せる', async () => {
  const cases = [
    [{ likeness: { realPerson: true, copiedWork: false } }, 'likeness'],
    [{ likeness: { realPerson: false, copiedWork: true } }, 'likeness'],
    [{ caption: '【PR】この本はおすすめです' }, 'ad-label'],
    [{ caption: 'これで必ず儲かる' }, 'promise'],
  ];
  for (const [material, reason] of cases) {
    const w = world(); w.material = material;
    const id = await w.ready();
    assert.ok((await w.posts(id)).every((post) => post.state === 'needs-owner' && post.reasons.includes(reason)), reason);
    w.to(w.first + DAY); await w.e.publishDue();
    assert.equal(w.sent.length, 0);
    assert.equal((await w.e.view('owner-1', BP)).stage, 'needs-owner');
  }
  const w = world({ deps: { check: () => ({ ok: false, failed: ['ai-label'] }) } });
  assert.deepEqual((await w.posts(await w.ready()))[0].reasons, ['ai-label'], '検査は差し替えられる');
});

void on('表示: AI の表示はいつも付く。広告の時は広告の表示も付く。申告ではなく、本文に有るかで決まる', () => {
  const material = { caption: '新しい本です', assets: [{ kind: 'image', url: 'https://media.example/a.png' }], sponsored: false, likeness: { realPerson: false, copiedWork: false } };
  const plain = influencer.noahInfluencerDraft('p1', material, { sponsored: false });
  assert.ok(plain.aiLabel && plain.caption.includes('AI') && !plain.adLabel && !plain.sponsored);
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
  await w.store.addPost({ ownerId: 'owner-1', runId: again.id, postId: 'extra', cycle: 1, draft: influencer.noahInfluencerDraft('extra', { caption: 'x', assets: [{ kind: 'image', url: 'https://media.example/a.png' }], sponsored: false, likeness: { realPerson: false, copiedWork: false } }, { sponsored: false }), state: 'scheduled', publishAt: w.now(), nextAttemptAt: w.now(), attempts: 0, claimId: null, claimedAt: null, externalId: null, publishedAt: null, reasons: [] });
  await w.e.publishDue();
  assert.equal(w.sent.length, 3);
  assert.deepEqual((await w.posts(again.id))[0].reasons, ['rate-limit']);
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

void test('保存: migration は 2 回流しても同じ。表が無い時、読む側は空、書く側は 503。別の人の番号は混ざらない', async () => {
  const db = sqliteDb(), shape = () => JSON.stringify(db.sql.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all());
  const before = shape(); db.sql.exec(DDL);
  assert.equal(shape(), before);
  assert.doesNotMatch(DDL.replace(/--.*$/gmu, ''), /\b(?:DROP|DELETE|ALTER|INSERT)\b/iu);
  assert.equal(readFileSync(new URL('../drizzle-main/0103_noah_create.sql', import.meta.url), 'utf8'), DDL);
  const empty = createNoahCreateStore(sqliteDb(false));
  assert.equal(await empty.latestRun('o', BP), null);
  assert.deepEqual(await empty.duePosts(1, 10), []);
  await assert.rejects(empty.stopRun('o', 'r'), (error) => error.status === 503);
  const other = createNoahCreateStore(db), w = world();
  const run = (await w.e.start('owner-1', BP)).run;
  assert.equal(await other.createRun(run), true);
  assert.equal(await other.createRun({ ...run, id: 'second' }), false);
  assert.equal(await other.stopRun('owner-2', run.id), false);
  assert.equal((await other.run(run.id)).state, 'active');
});

void test('切り替え: 既定は閉じている。閉じている間は始めず、出さず、止める事だけはできる', async () => {
  for (const env of [{}, { NOAH_CREATE: '' }, { NOAH_CREATE: '1' }, { NOAH_CREATE: 'ON' }]) assert.equal(core.parseNoahCreateFlag(env), false);
  assert.equal(core.parseNoahCreateFlag({ NOAH_CREATE: 'on' }), true);
  const w = world(); await w.ready();
  const closed = createNoahCreateEngine({ open: false, store: w.store, kindFor: () => null, registrationMissing: async () => [], notify: async () => {}, now: w.now });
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
  for (const name of ['', '-influencer', '-instagram', '-kinds']) {
    const source = readFileSync(new URL(`../lib/noah-create${name}.ts`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /[0-9０-９]\s*(?:万円|円|万)|稼げます|もうかります|儲かります/u, name);
  }
});

void test('機械がアカウントを作る道・本人確認をする道が無い', () => {
  const names = [...Object.keys(core), ...Object.keys(influencer), ...Object.keys(instagram), ...Object.keys(kinds), ...Object.keys(influencer.noahInfluencerKind({})), ...Object.keys(world().e), ...Object.keys(instagram.noahCreateInstagramPorts({ config: {} }))];
  assert.deepEqual(names.filter((name) => /account|sign.?up|register|identity|verifyOwner|password/iu.test(name)), []);
});

void test('返事: 決めた言葉にだけ、決めた文で返す。今ある SNS の仕組みが送る', async (t) => {
  const spec = influencer.noahInfluencerReplyRule({ name: '本の質問', keywords: ['おすすめ'], replyTexts: ['ありがとうございます。'], dmTexts: [] });
  assert.equal(spec.limits.daily, core.NOAH_CREATE_DAILY_REPLY_LIMIT);
  for (const keywords of [[], [' ']]) assert.throws(() => influencer.noahInfluencerReplyRule({ name: 'x', keywords, replyTexts: ['a'], dmTexts: [] }));
  const f = snsFixture(t);
  await f.connect(); await f.rule(spec, { ownerId: OWNER });
  await f.engine.receive('instagram', [comment({ id: 'c1', text: 'おすすめを教えて' }), comment({ id: 'c2', actorId: 'u2', text: 'こんにちは' })]);
  assert.deepEqual(f.fake.calls.send.map((call) => call.target), ['c1']);
  for (let i = 0; i < 60; i += 1) await f.engine.receive('instagram', [comment({ id: `d${i}`, actorId: `v${i}`, text: 'おすすめは？' })]);
  assert.equal(f.fake.calls.send.length, core.NOAH_CREATE_DAILY_REPLY_LIMIT, '1 日の上限で止まる');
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
    account: async (ownerId) => ({ ownerId, provider: 'instagram', accountId: '178', status: 'active', sending: 'on', tokenExpiresAt: null, scopes, token: { accessToken: 'synthetic-token' }, ...over.account }),
    fetch: async (url, init) => { const path = new URL(url).pathname.split('/').slice(2).join('/'); calls.push({ path, method: init.method, auth: init.headers.Authorization }); const [status, body] = answer(path, calls); return new Response(JSON.stringify(body), { status }); },
  });
  return { ports, calls };
}
const happy = (path) => path === '178/media' ? [200, { id: 'box1' }] : path === 'box1' ? [200, { status_code: 'FINISHED' }] : [200, { id: 'media9' }];

void test('インスタの口: 入れ物 → できたか → 出す。設定が閉じている・許可が無い時は、何も送らない', async () => {
  const ok = ig(happy);
  assert.deepEqual(await ok.ports.publish({ ownerId: 'o', draft }), { ok: true, externalId: 'media9' });
  assert.deepEqual(ok.calls.map((call) => call.path), ['178/media', 'box1', '178/media_publish']);
  assert.ok(ok.calls.every((call) => call.auth === 'Bearer synthetic-token'));
  for (const [over, link] of [
    [{ config: { NOAH_CREATE: undefined } }, 'missing'], [{ config: { NOAH_IG_APP_ID: '' } }, 'missing'], [{ account: { scopes: [] } }, 'missing'], [{ account: { sending: 'off' } }, 'missing'],
    [{ account: { ownerId: 'other' } }, 'missing'], [{ account: { status: 'error' } }, 'expired'], [{ account: { tokenExpiresAt: START } }, 'expired'],
  ]) {
    const closed = ig(happy, over);
    assert.equal(await closed.ports.link('o'), link);
    assert.equal((await closed.ports.publish({ ownerId: 'o', draft })).kind, 'auth');
    assert.equal(closed.calls.length, 0);
  }
});

void test('インスタの口: 出ていないと言い切れる時だけ retry。最後の 1 回で返事が無い時は unknown', async () => {
  const at = (where, status, body) => (path) => (path === where ? [status, body] : happy(path));
  const kindOf = async (answer) => (await ig(answer).ports.publish({ ownerId: 'o', draft })).kind;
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
