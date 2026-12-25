// Chrome の横の窓から言葉を渡す札（W-eve-search-to-build-4。lib/noah-in-place-make.ts）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOAH_IN_PLACE_MAKE_KEY as KEY, NOAH_IN_PLACE_MAKE_TTL_MS as TTL, noahInPlaceExtensionId, noahInPlaceMakeAsk, noahInPlaceMakeDesk, noahInPlaceMakePut } from '../lib/noah-in-place-make.ts';
import { noahSearchQueryFromUrl } from '../lib/noah-need-signals.ts';

const token = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222', id = 'b'.repeat(32), words = 'カレンダーの設定';
const page = { url: 'https://avoado.si/noah/engineering?makeTicket=x', origin: 'https://avoado.si' };
const take = (value = token) => ({ type: 'noah-make-take', token: value });
function world() {
  const data = {}; let time = 1000;
  const store = { get: async key => (key in data ? { [key]: structuredClone(data[key]) } : {}), set: async items => { Object.assign(data, structuredClone(items)); }, remove: async key => { delete data[key]; } };
  return { data, store, desk: noahInPlaceMakeDesk(store, () => time), at: value => { time = value; } };
}
void test('札は 1 回で消える。同時に 2 つ来ても、渡すのは 1 回', async () => {
  const w = world();
  assert.equal(await noahInPlaceMakePut(w.store, words, token, 1000), true);
  const answers = await Promise.all([w.desk(take(), page), w.desk(take(), page)]);
  assert.deepEqual(answers, [{ words }, null]);
  assert.deepEqual(w.data, {});
  assert.equal(await w.desk(take(), page), null);
});
void test('ほかのサイトの求め・番号の違う求め・形の違う求めには答えず、札も消さない', async () => {
  const w = world(); await noahInPlaceMakePut(w.store, words, token, 1000);
  for (const url of ['https://avoado.si.example.com/', 'https://x.avoado.si/', 'http://avoado.si/', 'https://avoado.si:8443/', 'https://example.com/?https://avoado.si', 'chrome-extension://x/', undefined, 'bad'])
    assert.equal(await w.desk(take(), { url }), null, String(url));
  assert.equal(await w.desk(take(), { url: page.url, origin: 'https://example.com' }), null);
  for (const message of [take(other), take('x'), { type: 'other', token }, null, 'x', {}]) assert.equal(await w.desk(message, page), null);
  assert.equal(w.data[KEY].words, words);
});
void test('期限は 5 分。過ぎた札は、渡さずに消す。言葉が空の札は置かない', async () => {
  const w = world(); await noahInPlaceMakePut(w.store, words, token, 1000);
  w.at(1000 + TTL); assert.equal(await w.desk(take(), page), null); assert.deepEqual(w.data, {});
  await noahInPlaceMakePut(w.store, words, token, 1000);
  w.at(1000 + TTL - 1); assert.deepEqual(await w.desk(take(), page), { words });
  assert.equal(await noahInPlaceMakePut(w.store, '  ', token, 1000), false);
});
void test('Noah の画面は、設定の 1 つの拡張にだけ聞く。設定が無い・形が違う時は、聞かない', async () => {
  const asked = [], runtime = { sendMessage: (to, message, answer) => { asked.push(to); answer({ words }); } };
  for (const bad of [null, '', 'A'.repeat(32), 'z'.repeat(32), 'a'.repeat(31), id + ' ']) { assert.equal(noahInPlaceExtensionId(bad), null); assert.equal(await noahInPlaceMakeAsk(runtime, bad, token), null); }
  assert.equal(await noahInPlaceMakeAsk(runtime, id, 'x'), null);
  assert.equal(await noahInPlaceMakeAsk(undefined, id, token), null);
  assert.deepEqual(asked, []);
  assert.equal(await noahInPlaceMakeAsk(runtime, id, token), words); assert.deepEqual(asked, [id]);
  assert.equal(await noahInPlaceMakeAsk({ sendMessage: (_to, _message, answer) => answer(undefined) }, id, token), null);
  assert.equal(await noahInPlaceMakeAsk({ sendMessage: () => { throw Error('gone'); } }, id, token), null);
});
void test('拡張の設定: 聞けるのは https://avoado.si だけ。読める権限は 4 つのまま', () => {
  const source = name => readFileSync(new URL('../toolkits/noah-in-place-extension/' + name, import.meta.url), 'utf8');
  const manifest = JSON.parse(source('manifest.json'));
  assert.deepEqual(manifest.externally_connectable, { matches: ['https://avoado.si/*'] });
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'sidePanel', 'storage']);
  for (const key of ['host_permissions', 'optional_permissions', 'optional_host_permissions', 'content_scripts']) assert.equal(manifest[key], undefined, key);
  // 検索の言葉は、本人がボタンを押した時の頁の URL からだけ読む。
  assert.equal(source('src/background.ts').match(/noahSearchQueryFromUrl\(/gu).length, 1);
  assert.match(source('src/background.ts'), /action\.onClicked[\s\S]+noahSearchQueryFromUrl\(href\)[\s\S]+tabs\.onUpdated/u);
  assert.equal(noahSearchQueryFromUrl('https://www.google.com/search?q=' + encodeURIComponent(words)), words);
  assert.equal(noahSearchQueryFromUrl('https://example.com/search?q=secret'), null);
});
void test('拡張の組み立ての印: 既定は閉。true の時だけ、札の道を使う', async t => {
  const { execFileSync } = await import('node:child_process'), { mkdtempSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const { NOAH_IN_PLACE_ONE_TAP: _flag, ...env } = process.env;
  const built = value => {
    const out = mkdtempSync(join(tmpdir(), 'noah-in-place-flag-')); t.after(() => rmSync(out, { recursive: true, force: true }));
    execFileSync(process.execPath, [new URL('../toolkits/noah-in-place-extension/build.mjs', import.meta.url).pathname, out], { env: { ...env, ...(value ? { NOAH_IN_PLACE_ONE_TAP: value } : {}) } });
    const code = readFileSync(join(out, 'side-panel.js'), 'utf8'); return code.slice(code.indexOf('function makeAction()')).slice(0, 200);
  };
  for (const value of [undefined, 'false', '1']) assert.match(built(value), /if \((?:true|!false)\)\s+return button\("作る"|if \((?:true|!false)\)\s+return button\("\\u4F5C\\u308B"/u, String(value));
  assert.match(built('true'), /if \((?:false|!true)\)/u);
});
