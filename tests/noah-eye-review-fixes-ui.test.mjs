// Eye の検収で出た指摘の直し（ブラウザの側）: 違う変更を当てない、運営の頁、51 件以上の公開、帯の「ページ」の注意。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eyeAskIsPlain, parseEyeRequest } from '../lib/eye/ask.ts';
import { EyeOpsStore } from '../lib/eye/ops.ts';
import { eyePublishAll, eyePublishBatches } from '../lib/eye/publish-batches.ts';
import { EYE_KEY_RATE, EYE_KEY_TYPES, EYE_PUBLISH_BATCH, EYE_PUBLISH_BODY_BYTES } from '../lib/eye/publish.ts';
import { EYE_OPERATOR_PAGES, eyeOperatorEntries, eyeOperatorPageOpen } from '../lib/eye/operator-pages.ts';
import { EYE_STRINGS } from '../lib/eye/strings.ts';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';

const kit = readFileSync(new URL('../lib/eye/kit.ts', import.meta.url), 'utf8');
const plain = (text, lang = /[ぁ-ヿ一-龥]/u.test(text) ? 'ja' : 'en', own) => eyeAskIsPlain(text, parseEyeRequest(text, lang), own);

void test('決まった読み方が違う変更を当てる頼みは、近道にしない', () => {
  // 検収で出た 6 文。どれも、決まった読み方は何かの操作に読む（だから、近道かどうかの判定が要る）。
  const found = ['名前をもっと短い言葉に変えて', 'Change the title to something shorter', 'Remove the emoji from the title', '最初の文だけ短くして', '説明の最後に「無料」と足して', '説明を明るい感じの文にして'];
  for (const text of found) {
    assert.notEqual(parseEyeRequest(text, 'ja').type, 'request', text);
    assert.equal(plain(text, 'ja'), false, text);
    assert.equal(plain(text, 'ja', ['Weather', 'Title']), false, text);
  }
  for (const text of ['隠さないで', '取り消して', '価格だけ消して', '最初のカードを隠して', '先頭へ動かして名前も短くして', '名前を短い感じに変えて', '名前を英語にして', '名前を楽しい言葉にして', 'もっと名前を変えて',
    '名前を「A」にして説明も短くして', '名前をAにして隠して', '１２列にして', '暗い色の文字を直して', "don't hide this", 'hide the price', 'move the first line down', 'from 5 to 4 columns', 'make the title light',
    'rename the title to Foo', 'rename it to "A" and hide it', 'change it to dark mode', 'change the title to be friendlier', 'call it something fun']) assert.equal(plain(text), false, text);
  assert.equal(plain('call this card Foo', 'en', ['Card']), false);
  assert.equal(plain('もっと目立たせて'), false);
});

void test('短く言い切った頼みは、今までどおり近道で当てる', () => {
  for (const text of ['隠して', 'これは隠して', '消してください', '非表示にして', '先頭へ', '先頭に移動して', '一番前にして', '最後へ', '最後に動かして', '３列にして', 'カードを4列で表示して', '明るくして', '画面を暗くして', 'ダークモードにして',
    '名前を「X」に', '名前を「X」にして', '名前を「もっと短い言葉」に変えて', '名前を二つ目の名前にして', '「和名テスト」に名前を変えて',
    'please hide this', 'move it to the front', 'put it last', 'four columns please', 'make it light', 'go dark', 'rename it to Typed Name', 'call it “Quiet”', 'change the title to "Something shorter"', 'Can you rename this to Road to Home?']) {
    if (parseEyeRequest(text, 'ja').type === 'request') { assert.equal(text, '名前を「X」に'); continue; } // 「して」の無い形は、前から決まった読み方では読まない
    assert.equal(plain(text, 'ja'), true, text);
  }
  // 押した部品の呼び名は、入っていてよい。ほかの部品の呼び名は、だめ。
  assert.equal(plain('このカードを隠して', 'ja', ['天気', 'カード']), true);
  assert.equal(plain('天気を先頭へ', 'ja', ['天気', 'カード']), true);
  assert.equal(plain('このカードを隠して', 'ja', ['おすすめ', '並び']), false);
  assert.equal(plain('hide the card', 'en', ['Hi', 'Card']), true);
  // 長い繰り返しでも、すぐ終わる。
  const start = performance.now(); assert.equal(plain('先頭に'.repeat(200) + '価', 'ja'), false); assert.ok(performance.now() - start < 500);
});

void test('画面: 近道でない頼みは、当てずにモデルか「頼み」へ。運営の頁では、モデルに渡さず、公開も出さない', () => {
  assert.match(kit, /intent: EyeIntent = eyeAskIsPlain\(text, read, \[p\.name, kindOf\(p\)\]\) \? read : \{ type: 'request' \}/);
  assert.ok(kit.indexOf('else if (!eyePageShareable(page)) commit(p, { type: \'request\', value: text })') < kit.indexOf('void askModel(p, text)'));
  assert.match(kit, /publishable = \(\) => role === 'none' \|\| !eyePageShareable\(page\) \? \[\] : store\.ops\.filter\(op => eyePageShareable\(op\.page\) &&/);
});

void test('画面: 残りの数の文は、スマホの幅でも切れず、変更の欄にも残る', () => {
  assert.match(readFileSync(new URL('../lib/eye/kit-css.ts', import.meta.url), 'utf8'), /@media\(max-width:700px\)\{\.toast\{[^}]*\}\.toast span\{white-space:normal\}\}/);
  assert.match(kit, /if \(words\.length > 1\) \$\('#note'\)\.textContent = words\.join\(' '\)/);
});

const filled = n => {
  const store = new EyeOpsStore(null);
  for (let i = 0; i < n; i++) store.add({ type: 'rename', key: 'card:' + i, page: '*', kind: 'card', name: 'n' + i, src: 's', value: 'v' + i });
  return store;
};

void test('公開: 運営者 120 件は、古い順に 50・50・20。鍵の人 120 件は 40 件だけで、残り 80', async () => {
  const store = filled(120), order = store.ops.map(op => op.id);
  const owner = eyePublishBatches(store.ops, false);
  assert.deepEqual(owner.map(b => b.length), [EYE_PUBLISH_BATCH, EYE_PUBLISH_BATCH, 20]);
  assert.deepEqual(owner.flat().map(op => op.id), order);
  const key = eyePublishBatches(store.ops, true);
  assert.deepEqual(key.map(b => b.length), [EYE_KEY_RATE.perWindow]);
  assert.deepEqual(key[0].map(op => op.id), order.slice(0, 40));
  const done = await eyePublishAll(key, async batch => { store.removeIds(batch.map(op => op.id)); return { status: null, passed: batch.length }; });
  assert.deepEqual(done, { passed: 40, failed: null });
  assert.deepEqual(store.ops.map(op => op.id), order.slice(40));
  assert.match(EYE_STRINGS.ja.publishLeft.replace('{n}', store.ops.length), /残り 80 件/);
  assert.match(EYE_STRINGS.en.publishLeft, /\{n\}/);
  assert.deepEqual(eyePublishBatches([], false), []);
  assert.deepEqual([50, 51].map(n => eyePublishBatches(filled(n).ops, false).length), [1, 2]);
});

void test('公開: 途中で 429 なら、そこで止まり、通った分だけ外れる', async () => {
  const store = filled(120), order = store.ops.map(op => op.id);
  let calls = 0;
  const done = await eyePublishAll(eyePublishBatches(store.ops, false), async batch => {
    if (++calls === 2) return { status: 429, passed: 0 };
    store.removeIds(batch.map(op => op.id)); return { status: null, passed: batch.length };
  });
  assert.deepEqual([calls, done], [2, { passed: 50, failed: 429 }]);
  assert.deepEqual(store.ops.map(op => op.id), order.slice(50));
});

void test('公開: 長い文がたまっても、1 回の中身はサーバーの大きさの上限を越えない', () => {
  const ops = Array.from({ length: 60 }, (_, i) => ({ clientId: 'c' + i, value: '長い説明'.repeat(400) }));
  const batches = eyePublishBatches(ops, false);
  assert.deepEqual(batches.flat(), ops);
  for (const batch of batches) assert.ok(new TextEncoder().encode(JSON.stringify({ action: 'publish', ops: batch })).length <= EYE_PUBLISH_BODY_BYTES);
});

void test('帯の「ページ」の注意は、メニューと同じく、公開の道の一覧で決まる', () => {
  for (const { href } of EYE_OPERATOR_PAGES) assert.equal(eyeOperatorPageOpen(href), mainPageStatus(href) === 200, href);
  for (const entry of eyeOperatorEntries()) assert.equal(entry.open, mainPageStatus(entry.href) === 200, entry.href);
  assert.match(kit, /entry\.open \? '' :/);
  const menu = readFileSync(new URL('../app/eye/page.tsx', import.meta.url), 'utf8');
  assert.ok(menu.includes(EYE_STRINGS.ja.notLive), 'メニューと同じ言葉');
});

void test('操作の札: 入力欄がいちばん上、言葉の頼みがその下、操作の一覧はその後。押した動きの中で、焦点が入力欄に移る', () => {
  const html = kit.slice(kit.indexOf('<div class="cmd" id="cmd"'));
  assert.ok(html.indexOf('id="ci"') > 0 && html.indexOf('id="ci"') < html.indexOf('id="rows"'));
  const rows = kit.slice(kit.indexOf('function drawRows()'), kit.indexOf('function setActive('));
  const order = ["}, 'ai');", "'open');", 'for (const k in OPS)'].map(part => rows.indexOf(part));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2], String(order));
  const open = kit.slice(kit.indexOf('function open(p: EyePart'), kit.indexOf('function close(keepSel'));
  // 幅で分けた所の外（スマホでも通る所）で、時間を置かずに移す。
  assert.match(open, /\n {4}if \(innerWidth > 700 \|\| !tour\.on\) ci\.focus\(\{ preventScroll: true \}\);\n/);
  assert.equal(open.match(/ci\.focus/g).length, 1);
});

void test('鍵の人が変えたアイコン: 知らせ・札・残した件数が出て、公開の並びからは外れる（R-noah-eye-25）', () => {
  // 本体の決め方を、立場ごとに動かす。
  const line = name => kit.match(new RegExp(`const ${name} = \\(op: EyeOp\\) => (.+);\\n`))[1];
  // oxlint-disable-next-line typescript/no-implied-eval -- 自分のコードの 1 行を、立場ごとに動かす。
  const ownerOnly = (role, op, locked = false) => new Function('op', 'role', 'lockedOp', `return ${line('ownerOnly')}`)(op, role, () => locked);
  for (const role of ['key-publish', 'key-approval']) {
    assert.equal(ownerOnly(role, { type: 'icon' }), true, role);
    for (const type of EYE_KEY_TYPES) assert.equal(ownerOnly(role, { type }), false, `${role} ${type}`);
    assert.equal(ownerOnly(role, { type: 'icon' }, true), false, '出せない部品は、そちらの知らせだけ');
  }
  for (const role of ['none', 'owner']) assert.equal(ownerOnly(role, { type: 'icon' }), false, role);
  assert.equal(EYE_KEY_TYPES.includes('icon'), false);
  assert.match(kit, /\(ownerOnly\(op\) \? ' ' \+ t\('iconOwner'\) : ''\), true\)/);
  assert.match(kit, /ownerOnly\(op\) \? ' · ' \+ t\('iconOwnerTag'\)/);
  assert.match(kit, /if \(ownerOnlyCount\(\)\) put\(ul, el\('li', '', t\('iconStay'/);
  assert.match(kit, /if \(ownerOnlyCount\(\)\) words\.push\(t\('iconStay'/);
  for (const key of ['iconOwner', 'iconOwnerTag', 'iconStay']) { assert.match(EYE_STRINGS.ja[key], /運営者だけ/, key); assert.match(EYE_STRINGS.en[key], /Only an owner/, key); }
  for (const lang of ['ja', 'en']) assert.match(EYE_STRINGS[lang].iconStay, /\{n\}/);
});
