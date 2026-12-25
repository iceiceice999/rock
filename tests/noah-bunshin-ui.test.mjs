import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { screen } from './fixtures/noah/screen.mjs';
import { NOAH_BUNSHIN_MESSAGES } from '../lib/noah-i18n-bunshin.ts';

const settings = 'components/noah-bunshin-settings.tsx';
const inbox = 'components/noah-bunshin-inbox.tsx';
const ownerScope = 'bunshin-ui-fixture';
const id = '00000000-0000-4000-8000-000000000001';
const now = Date.UTC(2026, 11, 25, 8);
const pair = { id, side: 'owner', state: 'active', label: '見本の相手', expiresAt: now + 600_000, revision: 1 };
const me = (overrides = {}) => ({
  state: 'on', restReason: null, revision: 1, counts: { active: 1, held: 0, aging: 0, stale: 0 },
  candidates: [], statements: [], check: null, lag: { count: 0, medianMs: null, p95Ms: null }, rates: [], waiting: [], ...overrides,
});
const view = (overrides = {}) => ({
  open: true, ownerScope, pairs: [], asked: [], me: null, limits: { sourceChars: 20_000, questionChars: 400, undoChars: 200, noteChars: 200, labelChars: 40 }, ...overrides,
});
const settingsView = (overrides = {}) => view({ me: me(overrides), pairs: [pair] });
const byLabel = (page, labelText, type) => page.nodes(page.find('label', labelText)[0]).find((node) => node.type === type);
const sent = (ui) => ui.calls.filter((call) => call.method === 'POST').map((call) => call.body);
const btn = (page, label) => page.find('button').find((node) => page.text(node) === label);
const check = async (page, label) => {
  byLabel(page, label, 'input').props.onChange({ target: { checked: true } });
  page.render();
  await page.flush();
};

async function mount(file, reply, postReply = reply) {
  const ui = screen({ now, fetch: ({ method }) => method === 'POST' ? { body: postReply } : reply });
  const page = ui.mount(file);
  await page.tick(0);
  return { ui, page };
}

void test('both parts leave HTML unchanged when closed, at 500, and at 401', async () => {
  for (const file of [settings, inbox]) {
    for (const reply of [{ body: { open: false } }, { body: view({ ownerScope: '' }) }, { status: 500, body: {} }, { status: 401, body: {} }]) {
      const { ui, page } = await mount(file, reply);
      assert.equal(page.nodes().length, 0);
      assert.ok(ui.calls.every((call) => call.method === 'GET' && call.url === '/api/noah/bunshin'));
    }
  }
});

void test('creation requires the consent checkbox', async () => {
  const { ui, page } = await mount(settings, { body: view() }, settingsView());
  assert.ok(btn(page, '分身を作る').props.disabled);
  await check(page, '上の 3 つを読みました。分身を作ります。');
  assert.equal(btn(page, '分身を作る').props.disabled, false);
  await page.press(btn(page, '分身を作る'));
  assert.deepEqual(sent(ui), [{ action: 'create', consent: true }]);
});

void test('mixed material sends the selected pair and clears only after success', async () => {
  const mock = settingsView();
  const { ui, page } = await mount(settings, { body: mock }, { ...mock, ingest: { state: 'done', statements: 1, droppedLines: 0 } });
  await page.press(btn(page, 'ほかの人の声も入っている'));
  assert.match(page.text(), /あなたの行の頭に「私:」/);
  await page.change(byLabel(page, '話した事・決めた事を、ここに貼るか書いてください', 'textarea'), '私: 一覧の見出しは短くする');
  await check(page, '見本の相手');
  await check(page, 'この録音・会話は、入っている人の同意がある物です。');
  assert.ok(btn(page, '分身に渡す').props.disabled); // 話した日時を入れるまで、渡せない。
  await page.change(byLabel(page, '話した日時（必ず入れてください）', 'input'), '2026-12-20T10:00');
  await page.press(btn(page, '分身に渡す'));
  assert.deepEqual(sent(ui), [{ action: 'ingest', kind: 'transcript', onlyOwner: false, body: '私: 一覧の見出しは短くする',
    recordedAt: new Date('2026-12-20T10:00').getTime(), audience: [id], consent: true }]);
  assert.equal(byLabel(page, '話した事・決めた事を、ここに貼るか書いてください', 'textarea').props.value, '');
});

void test('a chat export is sent as a conversation and also needs the time it was said', async () => {
  const mock = settingsView();
  const { ui, page } = await mount(settings, { body: mock }, { ...mock, ingest: { state: 'done', statements: 1, droppedLines: 0 } });
  assert.ok(byLabel(page, '話した日時（空なら今）', 'input')); // 自分で書いた文は、空なら今。
  await page.press(btn(page, '私と AI の会話の書き出し'));
  await page.change(byLabel(page, '話した事・決めた事を、ここに貼るか書いてください', 'textarea'), '一覧の見出しは短くする');
  await check(page, 'この録音・会話は、入っている人の同意がある物です。');
  assert.ok(btn(page, '分身に渡す').props.disabled);
  await page.change(byLabel(page, '話した日時（必ず入れてください）', 'input'), '2026-12-20T10:00');
  await page.press(btn(page, '分身に渡す'));
  assert.deepEqual(sent(ui), [{ action: 'ingest', kind: 'conversation', onlyOwner: false, body: '一覧の見出しは短くする',
    recordedAt: new Date('2026-12-20T10:00').getTime(), audience: [], consent: true }]);
});

void test('all dictionary words are removed after one confirmation, and an unfinished intake shows only its count', async () => {
  const { page: none } = await mount(settings, { body: settingsView({ dictionary: { count: 0, waiting: 0, madeAt: 0 } }) });
  assert.equal(btn(none, '辞書から来た言葉を全部外す'), undefined);
  const mock = settingsView({ dictionary: { count: 3, waiting: 2, madeAt: 7 } });
  const { ui, page } = await mount(settings, { body: mock }, { ...settingsView({ dictionary: { count: 0, waiting: 0, madeAt: 7 } }),
    ingest: { state: 'done', statements: 0, droppedLines: 0, points: { added: 0, updated: 0, removed: 3, left: 0 } } });
  assert.match(page.text(), /辞書の取り込みが途中です。あと 2 個です。/);
  await page.press(btn(page, '辞書から来た言葉を全部外す'));
  assert.deepEqual(sent(ui), []);
  await page.press(btn(page, '全部外す'));
  assert.deepEqual(sent(ui), [{ action: 'ingest', kind: 'conversation', madeAt: 7, ids: [], points: [], consent: true }]);
  assert.match(page.text(), /全部外しました（3 個）/);
  assert.doesNotMatch(page.text(), /取り込みが途中です/);
});

void test('a failed ingest receipt keeps the material so the owner can retry', async () => {
  const mock = settingsView();
  const { page } = await mount(settings, { body: mock }, { ...mock, ingest: { state: 'failed', statements: 0, droppedLines: 0 } });
  const label = '話した事・決めた事を、ここに貼るか書いてください';
  await page.change(byLabel(page, label, 'textarea'), '一覧の見出しを短くする');
  await check(page, 'この録音・会話は、入っている人の同意がある物です。');
  await page.press(btn(page, '分身に渡す'));
  assert.match(page.text(), /取り込めませんでした。もう一度渡してください。/);
  assert.equal(byLabel(page, label, 'textarea').props.value, '一覧の見出しを短くする');
});

void test('reopening shows the last asynchronous intake status', async () => {
  const { page } = await mount(settings, { body: settingsView({ lastSource: { state: 'done', statements: 2, droppedLines: 1 } }) });
  assert.match(page.text(), /2 個の言葉を取り込みました/);
  assert.match(page.text(), /ほかの人の行を 1 行、捨てました/);
});

void test('candidate confirmation uses the statement id and revision', async () => {
  const mock = settingsView({ candidates: [{ id, revision: 2, text: '表示用の文', kind: 'decision', saidAt: now }] });
  const { ui, page } = await mount(settings, { body: mock }, settingsView());
  await page.press(btn(page, '私の言葉です'));
  assert.deepEqual(sent(ui), [{ action: 'statement.set', statementId: id, revision: 2, op: 'confirm' }]);
});

const batchOf = (n, conversation, day, extra = {}) => ({ id: id.slice(0, -2) + String(n).padStart(2, '0'), revision: n, text: `見本の言葉 ${n}`, kind: 'decision',
  saidAt: now, batch: { conversation, day }, ...extra });

void test('a whole conversation or day is confirmed with one press and only the unchecked word is refused', async () => {
  const rows = [batchOf(11, 'c1', '2026-12-10', { reading: '見本の読み' }), batchOf(12, 'c1', '2026-12-11'), batchOf(13, 'c2', '2026-12-11')];
  const single = { id, revision: 2, text: '1 つずつの文', kind: 'decision', saidAt: now, batch: null };
  const { ui, page } = await mount(settings, { body: settingsView({ candidates: [...rows, single] }) }, settingsView({ candidates: [...rows, single] }));
  assert.match(page.text(), /読み: 見本の読み/);
  assert.equal(page.find('button').filter((node) => page.text(node) === '私の言葉です').length, 1); // 会話でない物だけ、1 つずつ。
  const box = byLabel(page, '見本の言葉 12', 'input');
  box.props.onChange({ target: { checked: false } });
  page.render();
  const ref = ({ id: key, revision }) => ({ id: key, revision });
  await page.press(btn(page, '1 個とも、私の言葉です')); // 1 つ目の組 = 会話 c1（1 つ外した）。
  await page.press(btn(page, '日付ごと'));
  assert.match(page.text(), /の言葉（2 個）/);
  await page.press(btn(page, '1 個とも、私の言葉です')); // 1 つ目の組 = 12-11（12 は外したまま）。
  assert.deepEqual(sent(ui), [rows[0], rows[2]].map((row) => ({ action: 'statement.batch', confirm: [ref(row)], reject: [ref(rows[1])] })));
});

void test('the dictionary file is sent in order with the chosen pair and consent, and a wrong file is refused', async () => {
  const requests = [1, 2].map((n) => ({ action: 'ingest', kind: 'conversation', madeAt: now, ids: ['p1', 'p2'], points: [{ id: 'p' + n }] }));
  const mock = settingsView();
  const { ui, page } = await mount(settings, { body: mock }, { ...mock, ingest: { state: 'done', statements: 1, droppedLines: 0, points: { added: 1, updated: 0, removed: 2, left: 0 } } });
  const choose = async (text) => {
    byLabel(page, '辞書から作ったファイル', 'input').props.onChange({ target: { files: [{ text: async () => text }] } });
    await page.flush();
    page.render();
  };
  await choose('{"requests":[]}');
  assert.match(page.text(), /辞書のファイルを確認してください。/);
  await choose(JSON.stringify({ madeAt: now, requests }));
  assert.ok(btn(page, '辞書のファイルを分身に渡す').props.disabled); // 同意が付くまで押せない。
  await check(page, '見本の相手');
  await check(page, 'この録音・会話は、入っている人の同意がある物です。');
  await page.press(btn(page, '辞書のファイルを分身に渡す'));
  assert.deepEqual(sent(ui), requests.map((request) => ({ ...request, audience: [id], consent: true })));
  assert.match(page.text(), /足した 2・直した 0・使わなくした 4・いっぱいで入らなかった 0/);
});

void test('a word from the dictionary cannot be withdrawn on the screen, only refused as not mine', async () => {
  const word = { id, revision: 3, text: '辞書の見本の文', kind: 'decision', saidAt: now, freshness: 'fresh', audience: [], privateForced: false, dictionary: true };
  const { ui, page } = await mount(settings, { body: settingsView({ statements: [word] }) }, settingsView());
  assert.equal(btn(page, '取り下げる'), undefined);
  await page.press(btn(page, '私の言葉ではない'));
  assert.deepEqual(sent(ui), [{ action: 'statement.set', statementId: id, revision: 3, op: 'reject' }]);
});

void test('the two check types render the correct two or three answers', async () => {
  for (const [kind, labels, chosen, answer] of [
    ['aging', ['今も同じ', 'もう違う'], 'もう違う', 'gone'],
    ['conflict', ['新しい方', '前の方', 'どちらでもない'], '前の方', 'old'],
  ]) {
    const mock = settingsView({ check: { id, revision: 3, kind, text: '新しい文', saidAt: now, otherText: '古い文', otherSaidAt: now - 60_000 } });
    const { ui, page } = await mount(settings, { body: mock }, settingsView());
    const present = ['今も同じ', 'もう違う', '新しい方', '前の方', 'どちらでもない'].filter((label) => btn(page, label));
    assert.deepEqual(present, labels);
    await page.press(btn(page, chosen));
    assert.deepEqual(sent(ui), [{ action: 'check.answer', checkId: id, revision: 3, answer }]);
  }
});

void test('a conditional verdict requires a note and shows the next step', async () => {
  const question = { id, label: '見本の相手', topic: 'work', question: '一覧を整えてよい？',
    undo: null, predicted: { kind: 'ask', value: null }, quotes: [], revision: 2 };
  const mock = settingsView({ waiting: [question] });
  const { ui, page } = await mount(inbox, { body: mock }, settingsView());
  assert.ok(btn(page, '条件つき').props.disabled);
  await page.change(byLabel(page, '一言（条件つきの時は、条件を書いてください）', 'textarea'), '金曜まで');
  await page.press(btn(page, '条件つき'));
  assert.deepEqual(sent(ui), [{ action: 'verdict', questionId: id, revision: 2, verdict: 'conditional', note: '金曜まで' }]);
  assert.match(page.text(), /条件を分身に覚えさせたい時は/);
});

void test('the asker sees stand-in disclosure without prediction and a separate owner answer', async () => {
  const request = { id, label: '見本', topic: 'plan', question: '順番を変えていい？', state: 'answered', createdAt: now, revision: 2,
    answer: { kind: 'ask', value: null, reasonText: '本人に聞きました。分身は、まだ練習中です。' }, ownerVerdict: 'ok', ownerNote: null };
  const { page } = await mount(inbox, { body: view({ asked: [request] }) });
  assert.match(page.text(), /これは本人ではなく、分身の返事です。/);
  assert.match(page.text(), /本人の答え: 進めてよい/);
  assert.doesNotMatch(page.text(), /分身の予想/);
});

void test('a generated invitation stays in the view and does not enter storage', async () => {
  const inviteCode = 'a'.repeat(32);
  const mock = settingsView();
  const { ui, page } = await mount(settings, { body: mock },
    { ...mock, pairs: [{ ...pair, state: 'invited' }], inviteCode });
  const label = page.find('label', '呼び名（あなたにだけ見えます）')[0];
  await page.change(page.nodes(label).find((node) => node.type === 'input'), '見本');
  await page.press(btn(page, '合言葉を作る'));
  assert.match(page.text(), new RegExp(inviteCode));
  assert.ok(!JSON.stringify(ui.storage).includes(inviteCode));
  const { page: reloaded } = await mount(settings, { body: mock });
  assert.doesNotMatch(reloaded.text(), new RegExp(inviteCode));
});

void test('all appendix keys and interpolations are present in the five translations', () => {
  const design = readFileSync(new URL('../docs/noah/proxy-agent-design-20261224.md', import.meta.url), 'utf8');
  const appendix = design.slice(design.indexOf('### C.1 '), design.indexOf('## 付録 D') < 0 ? undefined : design.indexOf('## 付録 D'));
  const rows = [...appendix.matchAll(/^\| [^|]+ \| ([^|]+) \|$/gm)].map((row) => row[1]).filter((key) => key !== '文' && key !== '---');
  const variables = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((row) => row[1]).sort((a, b) => a.localeCompare(b));
  assert.ok(rows.length > 120);
  for (const key of new Set(rows)) {
    assert.ok(Object.hasOwn(NOAH_BUNSHIN_MESSAGES, key), key);
    const translations = NOAH_BUNSHIN_MESSAGES[key];
    assert.equal(translations.length, 5, key);
    for (const message of translations) {
      assert.ok(message.trim(), key);
      assert.deepEqual(variables(message), variables(key), key);
    }
  }
});

void test('the owner creation flow and the asker disclosure use the selected locale', async () => {
  for (const [index, locale] of ['en', 'zh-CN', 'ko', 'es', 'ar'].entries()) {
    const ui = screen({ locale, now, fetch: () => ({ body: view() }) });
    const page = ui.mount(settings);
    await page.tick(0);
    assert.ok(btn(page, NOAH_BUNSHIN_MESSAGES['分身を作る'][index]));
    assert.doesNotMatch(page.text(), /分身を作る|分身は、あなた/);
    const asker = screen({ locale, now, fetch: () => ({ body: view({ asked: [{ id, label: 'Fixture', topic: 'plan',
      question: 'Example question?', state: 'waiting', createdAt: now, revision: 1,
      answer: { kind: 'ask', value: null, reasonText: '本人に聞きました。分身は、まだ練習中です。' } }] }) }) });
    const read = asker.mount(inbox);
    await read.tick(0);
    assert.ok(read.text().includes(NOAH_BUNSHIN_MESSAGES['これは本人ではなく、分身の返事です。'][index]));
    assert.doesNotMatch(read.text(), /本人に聞きました|分身の返事です/);
  }
});
