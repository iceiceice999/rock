import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { d1 } from './fixtures/noah/sns.mjs';
import { noahSnsCipher } from '../lib/noah-sns-accounts.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { telegramLinks } from '../lib/eve-telegram-link.ts';
import { eveTelegram } from '../lib/eve-telegram.ts';
import { TelegramConsultError } from '../lib/eve-telegram-consult.ts';

const sql = readFileSync(new URL('../drizzle/0153_eve_telegram.sql', import.meta.url), 'utf8');
const origin = 'https://example.test', botId = '600001', user = 90807060;
const secret = 'a'.repeat(48);
function fixture(database) {
  const sqlite = database ? null : new DatabaseSync(':memory:');
  sqlite?.exec('PRAGMA foreign_keys=ON; ' + sql);
  const db = database ?? d1(sqlite).db;
  const sends = [], edits = [], questions = [], answers = [], tasks = [];
  let update = 10, now = 1_800_000_000_000, allowed = true;
  const bot = {
    async send(chat, text, buttons, replyTo) {
      const id = 1000 + sends.length;
      sends.push({ id, chat, text, buttons, replyTo });
      return id;
    },
    async edit(chat, id, text, buttons) { edits.push({ chat, id, text, buttons }); },
    async answer(id) { answers.push(id); },
  };
  const deps = {
    db, now: () => now, secret, botId, username: 'example_eve_bot', bot,
    allows: async owner => allowed && owner.startsWith('owner'),
    cipher: noahSnsCipher('cc'.repeat(32), 'eve-telegram-v1'),
    later: p => tasks.push(p),
    consult: async (owner, job, history, sources, question, confirmed) => {
      questions.push({ owner, job, history, sources, question, confirmed });
      return '回答' + questions.length;
    },
  };
  const links = telegramLinks(deps);
  const service = () => eveTelegram(deps);
  const flush = async () => { while (tasks.length) await Promise.all(tasks.splice(0)); };
  const web = async (data, who = 'owner-A', scope = who, from = origin) => {
    const r = await links.linkApi(new Request(origin + '/api/eve/telegram/link', {
      method: data ? 'POST' : 'GET',
      headers: { origin: from, 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(scope) },
      body: data ? JSON.stringify(data) : undefined,
    }), async () => who);
    return { status: r.status, ...await r.json() };
  };
  const message = (text, extra = {}, sender = user) => ({
    update_id: ++update, message: { date: Math.floor(now / 1000), message_id: update, chat: { type: 'private', id: sender },
      from: { id: sender, is_bot: false }, text, ...extra },
  });
  const reply = id => ({ message_id: id, date: Math.floor(now / 1000), chat: { type: 'private', id: user }, from: { id: +botId, is_bot: true } });
  const callback = (id, data) => ({ update_id: ++update, callback_query: { id: 'cb' + update, from: { id: user, is_bot: false }, message: reply(id), data } });
  const ingress = async (payload, key = secret) => service().webhook(new Request(origin + '/api/eve/telegram/webhook', {
    method: 'POST', headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': key }, body: JSON.stringify(payload),
  }));
  const submit = async (...args) => { const res = await ingress(...args); await flush(); assert.equal(res.status, 204); };
  const begin = async () => {
    const pending = await web({ action: 'begin' });
    assert.equal(pending.state, 'waiting');
    const token = new URL(pending.url).searchParams.get('start');
    assert.match(token, /^[a-f0-9]{32}$/);
    return { token, version: pending.version };
  };
  const pair = async () => {
    const { token, version } = await begin();
    await submit(message('/start ' + token));
    const code = sends.at(-1).text.match(/\d{6}/)[0];
    const done = await web({ action: 'confirm', version, code });
    assert.equal(done.state, 'linked');
    return version;
  };
  return { db, sqlite, cipher: deps.cipher, bot, deps, service, web, message, reply, callback, ingress, submit, begin, pair, flush, tasks, sends, edits, questions, answers,
    advance: ms => { now += ms; }, disable: () => { allowed = false; } };
}

void test('additive D1 migration is identical in both lineages and idempotent', () => {
  assert.equal(sql, readFileSync(new URL('../drizzle-main/0153_eve_telegram.sql', import.meta.url), 'utf8'));
  const { sqlite } = fixture();
  const snapshot = () => sqlite.prepare('SELECT * FROM sqlite_schema ORDER BY name').all();
  const initial = snapshot();
  sqlite.exec(sql);
  assert.deepEqual(snapshot(), initial);
  assert.equal(initial.filter(row => row.type === 'table' && row.name.startsWith('eve_telegram')).length, 2);
});
void test('private, one-time, bounded proof of possession on both surfaces', async () => {
  const f = fixture();
  assert.equal((await f.web({ action: 'begin' }, 'owner-A', 'owner-B')).status, 409);
  assert.equal((await f.web({ action: 'begin' }, 'owner-A', 'owner-A', 'https://other.test')).status, 403);
  assert.equal((await f.web({ action: 'begin' }, 'noah-browser:temporary')).status, 401);
  const { token, version } = await f.begin();
  const start = '/start ' + token;
  assert.equal(JSON.stringify(await f.web()).includes(token), false);
  assert.equal((await f.ingress(f.message(start), 'wrong')).status, 403);
  await f.submit(f.message(start, { chat: { id: user, type: 'supergroup' } }));
  await f.submit(f.message(start, { forward_origin: {} }));
  assert.equal(f.sends.length, 0);
  await f.submit(f.message(start));
  await f.submit(f.message(start, {}, 1234));
  assert.equal(f.sends.length, 1);
  const code = f.sends[0].text.match(/\d{6}/)[0];
  await f.submit(f.message('pending'));
  assert.equal(f.questions.length, 0);
  assert.equal((await f.web()).state, 'confirm');
  assert.equal((await f.web({ action: 'confirm', version, code }, 'owner-B')).status, 409);
  const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
  for (let i = 0; i < 5; i++) assert.equal((await f.web({ action: 'confirm', version, code: wrong })).status, 400);
  assert.equal((await f.web({ action: 'confirm', version, code })).status, 409);
  const later = await f.begin();
  f.advance(600_001);
  await f.submit(f.message('/start ' + later.token));
  assert.equal(f.sends.length, 1);
  assert.equal((await f.web()).state, 'none');
});
void test('two forwards → compare → changed conditions → a draft. No action or web transcript', async () => {
  const f = fixture();
  await f.pair();
  const forwarded = f.message('/stop 19時の集まり', { forward_origin: { type: 'user' } });
  await f.submit(forwarded);
  await f.submit(forwarded);
  await f.submit(f.message(undefined, { caption: '20時から。貸出あり', forward_date: 10 }));
  assert.equal(f.edits.length, 2);
  assert.equal(f.questions.length, 0);
  const prompt = f.edits.at(-1);
  const compare = f.callback(prompt.id, prompt.buttons[0][0].data);
  await f.submit(compare);
  await f.submit(compare);
  await f.submit(f.callback(prompt.id, prompt.buttons[0][0].data));
  assert.equal(f.questions.length, 1);
  assert.deepEqual(f.questions[0].sources, ['/stop 19時の集まり', '20時から。貸出あり']);
  assert.deepEqual(f.questions[0].history, []);
  await f.submit(f.message('手ぶらで行きたい'));
  assert.equal(f.questions[1].history.at(-1).content, '回答1');
  const result = f.edits.at(-1);
  await f.submit(f.callback(result.id, result.buttons[0][1].data));
  assert.match(f.questions[2].question, /資料2.*下書き/);
  assert.match(f.questions[2].question, /前置きなし/);
  assert.match(f.questions[2].question, /本文だけを2文/);
  assert.match(f.questions[2].question, /具体的に質問/);
  assert.ok(f.sends.every(s => s.chat === String(user)));
  assert.equal(f.questions[2].history.at(-2).content, '手ぶらで行きたい');
  assert.doesNotMatch(JSON.stringify(f.sqlite.prepare('SELECT * FROM eve_telegram_turns').all()), /集まり|手ぶら|貸出|回答1/);
});
void test('D1 counts cascaded turns but acknowledges only the removed link, once', async t => {
  const worker = new Miniflare(convertV4MiniflareOptions({
    host: '127.0.0.1', port: 0, compatibilityDate: '2026-08-18', modules: true,
    script: 'export default {fetch(){return new Response("ok")}}', d1Databases: ['DB'],
  }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB');
  await db.batch(sql.split('--> statement-breakpoint').map(s => db.prepare(s.trim())));
  const turns = async () => (await db.prepare('SELECT count(*) AS n FROM eve_telegram_turns').first()).n;
  const f = fixture(db);
  const version = await f.pair();
  await f.submit(f.message('one'));
  await f.submit(f.message('two'));
  assert.equal(await turns(), 2);
  const stop = f.message('/stop');
  await Promise.all([f.submit(stop), f.submit(stop)]);
  assert.equal(f.sends.filter(m => m.text.includes('連携を解除し、')).length, 1);
  assert.equal(await turns(), 0);
  assert.equal((await f.web()).state, 'none');

  const next = await f.pair();
  await f.submit(f.message('new conversation'));
  assert.equal((await f.web({ action: 'revoke', version })).status, 409);
  assert.equal(await turns(), 1);
  assert.equal((await f.web({ action: 'revoke', version: next })).state, 'none');
  assert.equal(await turns(), 0);
});

void test('reply routing, stale binding, policy switch, TTL and revocation', async () => {
  const f = fixture();
  const version = await f.pair();
  await f.submit(f.message('first'));
  const original = f.edits.at(-1).id;
  await f.submit(f.message('/new'));
  await f.submit(f.message('second'));
  await f.submit(f.message('continue', { reply_to_message: f.reply(original) }));
  assert.deepEqual(f.questions[1].history, []);
  assert.equal(f.questions[2].history[0].content, 'first');
  await f.submit(f.message('bad', {}, user + 1));
  assert.equal(f.questions.length, 3);
  f.advance(86_400_001);
  await f.service().sweep();
  assert.equal(f.sqlite.prepare('SELECT count(*) n FROM eve_telegram_turns').get().n, 0);
  await f.submit(f.message('late', { reply_to_message: f.reply(original) }));
  assert.equal(f.questions.length, 3);
  await f.submit(f.message('fresh'));
  assert.deepEqual(f.questions.at(-1).history, []);
  f.disable();
  await f.submit(f.message('blocked'));
  assert.equal(f.questions.length, 4);
  assert.equal((await f.web({ action: 'revoke', version: 'old' })).status, 409);
  assert.equal((await f.web({ action: 'revoke', version })).state, 'none');
  assert.equal(f.sqlite.prepare('SELECT count(*) n FROM eve_telegram_turns').get().n, 0);
});
void test('revoke during model execution blocks result delivery and removes the pending job', async () => {
  const f = fixture();
  await f.pair();
  f.deps.consult = async () => { await f.submit(f.message('/stop')); return 'never deliver'; };
  await f.submit(f.message('Please wait'));
  assert.equal(f.edits.length, 0);
  assert.equal((await f.web()).state, 'none');
  assert.equal(f.sqlite.prepare('SELECT count(*) n FROM eve_telegram_turns').get().n, 0);
});
void test('wake after acknowledgement and failed edit never repeats the external send or execution', async () => {
  const f = fixture();
  await f.pair();
  f.bot.edit = async () => { throw Error('timeout'); };
  const payload = f.message('once');
  await Promise.all([f.ingress(payload), f.ingress(payload), f.service().sweep()]);
  await f.flush();
  assert.equal(f.sqlite.prepare("SELECT phase FROM eve_telegram_turns").get().phase, "editing");
  const before = f.sends.length;
  f.bot.edit = async (...args) => { f.edits.push(args); };
  f.advance(80_000);
  await f.service().sweep();
  await f.submit(payload);
  assert.equal(f.questions.length, 1);
  assert.equal(f.sends.length, before);
  assert.equal(f.edits.length, 1);
});
void test('a confirmation applies only to the saved request and a current button', async () => {
  const f = fixture();
  await f.pair();
  const real = f.deps.consult;
  f.deps.consult = async (...args) => {
    if (!args[5]) {
      throw new TelegramConsultError('確認が必要です', true);
    }
    return real(...args);
  };
  await f.submit(f.message('ticket'));
  const first = f.edits.at(-1);
  await f.submit(f.callback(first.id, '99:confirm'));
  assert.equal(f.questions.length, 0);
  await f.submit(f.callback(first.id, first.buttons[0][0].data));
  await f.submit(f.callback(first.id, first.buttons[0][0].data));
  assert.equal(f.questions.length, 1);
  assert.equal(f.questions[0].question, 'ticket');
  assert.equal(f.questions[0].confirmed, true);
});

void test('a permanently missing status message cannot strand all later requests', async () => {
  const f = fixture();
  await f.pair();
  const good = f.bot.edit.bind(f.bot);
  f.bot.edit = async (...args) => {
    if (args[1] === 1001) throw Error('message deleted');
    await good(...args);
  };
  await f.submit(f.message('first'));
  await f.submit(f.message('next'));
  for (let i = 0; i < 3; i++) {
    f.advance(60_000);
    await f.service().sweep();
  }
  assert.equal(f.edits.length, 1);
  assert.deepEqual(f.questions.map(q => q.question), ['first', 'next']);
  assert.equal(f.sends.length, 3);
});

void test('ambiguous send is not repeated and messages from before a re-link stay expired', async () => {
  const f = fixture();
  await f.pair();
  const originalSend = f.bot.send.bind(f.bot);
  let attempts = 0;
  f.bot.send = async () => { attempts++; throw Error('unknown'); };
  const original = f.message('never duplicate');
  await f.submit(original);
  await f.submit(original);
  f.advance(90_000);
  await f.service().sweep();
  assert.equal(attempts, 1);
  f.bot.send = originalSend;
  await f.submit(f.message('/stop'));
  await f.pair();
  await f.submit(original);
  assert.equal(f.questions.length, 0);
});

void test('a button consumed before inference cannot be reused after every edit fails', async () => {
  const f = fixture();
  await f.pair();
  await f.submit(f.message('/add A'));
  await f.submit(f.message('/add B'));
  const prompt = f.edits.at(-1);
  const payload = f.callback(prompt.id, prompt.buttons[0][0].data);
  f.bot.edit = async () => { throw Error('permanent edit failure'); };
  await f.submit(payload);
  assert.equal(f.questions.length, 1);
  for (let i = 0; i < 3; i++) { f.advance(60_000); await f.service().sweep(); }
  assert.equal(f.sqlite.prepare('SELECT phase FROM eve_telegram_turns ORDER BY seq DESC LIMIT 1').get().phase, 'lost');
  await f.submit(f.callback(prompt.id, prompt.buttons[0][0].data));
  assert.equal(f.questions.length, 1);
  const original = f.sqlite.prepare('SELECT * FROM eve_telegram_turns WHERE reply_id=?').get(prompt.id);
  const result = await f.cipher.open('owner-A', 'result:' + original.job, original.result);
  assert.deepEqual(result.buttons, []);
});

void test('a slow reply cannot be committed after the original thread expiry', async () => {
  const f = fixture();
  await f.pair();
  await f.submit(f.message('first'));
  const original = f.edits.at(-1).id;
  f.advance(86_400_000 - 1);
  let calls = 0;
  // Advance the synthetic clock inside the model, after admission and before
  // commit. No assumptions about how many event-loop ticks decryption takes.
  f.deps.consult = async () => {
    calls++;
    f.advance(2);
    return 'too late';
  };
  const edits = f.edits.length;
  await f.submit(f.message('late', { reply_to_message: f.reply(original) }));
  assert.equal(calls, 1);
  assert.equal(f.edits.length, edits);
  const turn = f.sqlite.prepare('SELECT * FROM eve_telegram_turns ORDER BY seq DESC LIMIT 1').get();
  assert.equal(turn.phase, 'lost');
  assert.equal(turn.result, null);
});

async function prepareExpiredAWithLiveB() {
  const f = fixture();
  await f.pair();
  await f.submit(f.message('/add OLD-A'));
  await f.submit(f.message('A question'));
  const aReply = f.edits.at(-1).id;
  f.advance(3_600_000);
  await f.submit(f.message('/new'));
  await f.submit(f.message('/add NEW-B'));
  await f.submit(f.message('B question'));
  f.advance(22 * 3_600_000);
  await f.submit(f.message('A explicit reply', { reply_to_message: f.reply(aReply) }));
  f.advance(3_600_000);
  return f;
}

void test('an expired explicit A thread never falls through to live B materials before or after sweep', async () => {
  for (const sweep of [false, true]) {
    const f = await prepareExpiredAWithLiveB();
    if (sweep) await f.service().sweep();
    await f.submit(f.message('それでお願いします'));
    assert.deepEqual(f.questions.at(-1).sources, []);
    assert.deepEqual(f.questions.at(-1).history, []);
  }
});

void test('/last reads a saved lost answer without consulting and cannot read after revoke or expiry', async () => {
  const f = fixture();
  await f.pair();
  f.bot.edit = async () => { throw Error('edit unavailable'); };
  await f.submit(f.message('saved answer'));
  for (let i = 0; i < 3; i++) { f.advance(60_000); await f.service().sweep(); }
  const lost = f.sqlite.prepare('SELECT * FROM eve_telegram_turns ORDER BY seq DESC LIMIT 1').get();
  assert.equal(lost.phase, 'lost');
  f.bot.edit = async (...args) => { f.edits.push(args); };
  const before = f.questions.length;
  await f.submit(f.message('/last'));
  assert.equal(f.questions.length, before);
  assert.equal(f.edits.at(-1)[2], '回答1');
  await f.submit(f.message('continue after lost /last'));
  assert.equal(f.questions.length, before + 1);
  assert.equal(f.questions.at(-1).history.at(-1).content, '回答1');
  f.advance(86_400_001);
  await f.service().sweep();
  await f.submit(f.message('/last'));
  assert.equal(f.edits.at(-1)[2], 'この相談には再表示できる保存済みの回答がありません。');
  const version = (await f.web()).version;
  assert.equal((await f.web({ action: 'revoke', version })).state, 'none');
  assert.equal((await f.web()).state, 'none');
});

void test('read-only commands do not make a reply to another thread an implicit switch', async () => {
  const f = fixture();
  await f.pair();
  await f.submit(f.message('A question'));
  const aReply = f.edits.at(-1).id;
  await f.submit(f.message('/new'));
  await f.submit(f.message('B question'));
  const before = f.questions.length;
  await f.submit(f.message('/USAGE', { reply_to_message: f.reply(aReply) }));
  await f.submit(f.message('B follow-up'));
  assert.equal(f.questions.length, before + 1);
  assert.equal(f.questions.at(-1).question, 'B follow-up');
  assert.equal(f.questions.at(-1).history.at(-1).content, '回答2');
});

void test('uppercase /NEW invalidates old callbacks while explicit replies still restore the old thread', async () => {
  const f = fixture();
  await f.pair();
  await f.submit(f.message('old question'));
  const old = f.edits.at(-1);
  await f.submit(f.message('/NEW', { reply_to_message: f.reply(old.id) }));
  const before = f.questions.length;
  await f.submit(f.callback(old.id, old.buttons?.[0]?.[0]?.data ?? '1:compare'));
  assert.equal(f.questions.length, before);
  await f.submit(f.message('explicit old follow-up', { reply_to_message: f.reply(old.id) }));
  assert.equal(f.questions.length, before + 1);
  assert.equal(f.questions.at(-1).history.at(-1).content, '回答1');
});

void test('uppercase /LAST replays a saved answer and leaves its context available for continuation', async () => {
  const f = fixture();
  await f.pair();
  await f.submit(f.message('first question'));
  const before = f.questions.length;
  await f.submit(f.message('/LAST'));
  assert.equal(f.questions.length, before);
  assert.equal(f.edits.at(-1).text ?? f.edits.at(-1)[2], '回答1');
  await f.submit(f.message('continue after last'));
  assert.equal(f.questions.length, before + 1);
  assert.equal(f.questions.at(-1).history.at(-1).content, '回答1');
});

void test('/last does not replace a live batch state or its buttons', async () => {
  const f = fixture();
  await f.pair();
  await f.submit(f.message('/batch one'));
  const batch = f.edits.at(-1);
  await f.submit(f.message('/last'));
  const last = f.edits.at(-1);
  assert.equal(last.text, 'この相談には再表示できる保存済みの回答がありません。');
  const submit = batch.buttons[0][0].data;
  await f.submit(f.callback(batch.id, submit));
  assert.equal(f.questions.length, 1);
  assert.equal(f.questions[0].question, 'one');
});

void test('reading an existing answer leaves a newer batch and its submit button intact', async () => {
  const f = fixture();
  await f.pair();
  await f.submit(f.message('first question'));
  await f.submit(f.message('/batch second question'));
  const batch = f.edits.at(-1);
  await f.submit(f.message('/last'));
  assert.equal(f.edits.at(-1).text, '回答1');
  assert.equal(f.questions.length, 1);
  await f.submit(f.callback(batch.id, batch.buttons[0][0].data));
  assert.equal(f.questions.length, 2);
  assert.equal(f.questions.at(-1).question, 'second question');
});
