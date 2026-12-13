import assert from 'node:assert/strict';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { CATEGORIES } from '../toolkits/noah-letting-go/record.mjs';
import { THING_PROMPT, createThings } from '../toolkits/noah-letting-go/things.mjs';
import { saveProfile } from '../toolkits/noah-letting-go/state.mjs';
import { fixture } from './noah-letting-go-fixtures.mjs';

const PHOTO = Buffer.from('a photo of a mug').toString('base64');

/** A fake model that can see: it answers the photo question, then the follow-up. */
function seeing({ duty = 'no', follow = { q1: 'no', q2: 'neither', q3: 'no', q8: 'discard' } } = {}) {
  const asked = [];
  return {
    asked,
    client: {
      spec: 'ollama:fake', tag: 'fake', vision: true,
      async ask(messages, options = {}) {
        asked.push({ messages, options });
        if (options.images?.length) return JSON.stringify({ what: '取っ手の欠けたマグカップ', seen: '欠けた取っ手', q4: 'yes', q5: duty, ask: '最後に使ったのはいつですか。' });
        return JSON.stringify(follow);
      },
    },
  };
}

/** sips / convert stand-in: writes a small picture to the target. */
const thumbExec = async (file, args) => {
  await writeFile(args[file === 'convert' ? 5 : 10], Buffer.from('THUMB'));
  return { stdout: '' };
};

void test('a room thing: what it is from the photo, one question, then the split; the note keeps only a small picture', async (t) => {
  const { state } = await fixture(t);
  await saveProfile({ doingNow: ['陶芸'] }, { dir: state });
  const model = seeing();
  const things = createThings({ dir: state, platform: 'linux', exec: thumbExec });
  const looked = await things.look({ imageBase64: PHOTO, client: model.client });
  assert.equal(looked.status, 'asked');
  assert.equal(looked.what, '取っ手の欠けたマグカップ');
  assert.equal(looked.ask, '最後に使ったのはいつですか。');
  assert.match(looked.thingId, /^thing-[a-p]{20}$/);
  assert.deepEqual(model.asked[0].options.images, [PHOTO]);
  assert.equal(model.asked[0].messages[0].content, THING_PROMPT);
  assert.match(THING_PROMPT, /部屋にある 1 つの物の写真/);
  assert.match(THING_PROMPT, /値段を見積もらない/);
  assert.match(THING_PROMPT, /写真に写っていない事（いつ買ったか、誰の物か）を推測で書かない/);
  const judged = await things.answer({ thingId: looked.thingId, answer: '3 年使っていない。同じ物がもう 1 つある', client: model.client });
  assert.equal(judged.status, 'judged');
  assert.equal(judged.category, CATEGORIES.letGo);
  assert.equal(judged.reason, '「取っ手の欠けたマグカップ」は、必要になればまた手に入る物です。今のあなたとつながっていません。');
  // The second question is words only: no picture, and the person's answer and card are in it.
  assert.equal(model.asked[1].options.images, undefined);
  assert.match(model.asked[1].messages[1].content, /本人の答え: 3 年使っていない/);
  assert.match(model.asked[1].messages[1].content, /今している事: 陶芸/);
  // The note and the 240 px picture, owner-only; the big photo is not kept.
  const rows = (await readFile(join(state, 'things.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(Object.keys(rows[0]).sort(), ['answer', 'at', 'basis', 'category', 'done', 'reason', 'thingId', 'what']);
  assert.equal((await stat(join(state, 'things.jsonl'))).mode & 0o777, 0o600);
  assert.equal((await stat(join(state, 'things', `${looked.thingId}.jpg`))).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(join(state, 'tmp')), [], 'the photo is not kept');
  const list = await things.list();
  assert.equal(list.things[0].thumbBase64, Buffer.from('THUMB').toString('base64'));
  const done = await things.done({ thingId: looked.thingId, done: 'let-go' });
  assert.equal(done.thing.done, 'let-go');
});

void test('a room thing that looks like medicine, papers or valuables is 守る at once, and cannot be let go', async (t) => {
  const { state } = await fixture(t);
  const things = createThings({ dir: state, platform: 'linux', exec: thumbExec });
  const looked = await things.look({ imageBase64: PHOTO, client: seeing({ duty: 'yes' }).client });
  assert.equal(looked.status, 'protected');
  assert.equal(looked.category, CATEGORIES.protect);
  assert.equal((await things.decide({ thingId: looked.thingId, decision: 'let-go' })).status, 'protected');
});

void test('a 迷う room thing is decided by the person; a model that cannot see is refused; a bad photo is refused', async (t) => {
  const { state } = await fixture(t);
  const things = createThings({ dir: state, platform: 'darwin', exec: thumbExec });
  const model = seeing({ follow: { q1: 'unknown', q2: 'unknown', q3: 'unknown', q8: 'unknown' } });
  const looked = await things.look({ imageBase64: PHOTO, client: model.client });
  const judged = await things.answer({ thingId: looked.thingId, answer: '分からない', client: model.client });
  assert.equal(judged.category, CATEGORIES.unsure);
  assert.ok(judged.question);
  const decided = await things.decide({ thingId: looked.thingId, decision: 'let-go' });
  assert.equal(decided.thing.category, CATEGORIES.letGo);
  assert.equal(decided.thing.reason, 'あなたが「手放す」と決めました。');
  assert.equal((await things.look({ imageBase64: PHOTO, client: { ...model.client, vision: false } })).status, 'needs-vision-model');
  assert.equal((await things.look({ imageBase64: 'not base64!', client: model.client })).status, 'image-invalid');
  assert.equal((await things.answer({ thingId: 'thing-aaaaaaaaaaaaaaaaaaaa', answer: 'x', client: model.client })).status, 'unknown-thing');
});

void test('a room thing the person says is borrowed or kept for someone becomes 守る after the answer (277 J-2)', async (t) => {
  const { state } = await fixture(t);
  const model = seeing({ follow: { q1: 'no', q2: 'neither', q3: 'no', q5: 'yes', q8: 'discard' } });
  const things = createThings({ dir: state, platform: 'linux', exec: thumbExec });
  const looked = await things.look({ imageBase64: PHOTO, client: model.client });
  const judged = await things.answer({ thingId: looked.thingId, answer: '友だちに借りた本です', client: model.client });
  assert.equal(judged.status, 'protected');
  assert.equal(judged.category, CATEGORIES.protect);
  assert.equal(judged.reason, '持っている務めがある物（法律・契約・他の人の物）と読んだため、守ります。');
  assert.match(model.asked[1].messages[1].content, /問い q1・q2・q3・q5・q8 に.*q5 を "yes" にします。/);
  assert.deepEqual(model.asked[1].options.schema.required, ['q1', 'q2', 'q3', 'q5', 'q8']);
  assert.equal((await things.decide({ thingId: looked.thingId, decision: 'let-go' })).status, 'protected');
  assert.equal((await things.list()).things[0].category, CATEGORIES.protect, 'the note keeps it as 守る');
});

void test('the room-thing prompt really is about a photo of a thing (the replacements in SYSTEM_PROMPT did not silently miss)', () => {
  assert.ok(!THING_PROMPT.includes('本人のパソコンにある 1 つのファイルについて'));
  assert.ok(THING_PROMPT.includes('本人の部屋にある 1 つの物の写真について'));
  assert.ok(THING_PROMPT.includes('画像は、部屋の物の写真です'));
});
