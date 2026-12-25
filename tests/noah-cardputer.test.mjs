import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

void test('registration approval never sends field values and fails closed', async () => {
  const settings = {enabled:true,consented:true,globalAutofillConsent:true,cardputer:true,reviewFields:['email']};
  const calls = [];
  let action = 'ALLOW';
  globalThis.chrome = {
    storage: {local: {get: async () => ({settings:{...settings},vault:{email:'person@example.test', fullName:'Sample Name'}})},
      session: {get: async () => ({vault:{bankNumber:'0000123',passportNumber:'TS1234567'}})}},
    runtime: {sendNativeMessage:async (_,message) => {
      calls.push(message);
      if (action === 'offline') throw Error();
      if (action === 'disable') settings.enabled = false;
      return {nonce: action === 'stale' ? 'other' : message.nonce,allow:action!=='deny'};
    }}
  };
  const {planForm} = await import('../toolkits/noah-autofill-extension/src/engine.ts');
  const {isPageRegistration} = await import('../toolkits/noah-autofill-extension/src/page-registration.ts');
  const origin = 'https://demo.example';
  const fields = [{tag:'input',visible:true,type:'text',label:'口座番号',value:''}];
  assert.equal(isPageRegistration(fields),false);
  assert.equal(isPageRegistration(fields,true),true);
  const auto = () => planForm(origin,fields,'basic','auto',new Set(['fullName','email']));
  assert.deepEqual((await auto()).fills,[{index:0,value:'0000123'}]);
  assert.deepEqual(Object.keys(calls[0]).sort(),['field','host','nonce']);
  assert.equal(calls[0].field,'口座番号');
  for (action of ['deny','stale','offline']) assert.equal(await auto(),null);
  fields[0].label='氏名';
  assert.equal((await auto()).fills[0].value,'Sample Name');
  fields[0].label='メールアドレス';
  assert.equal(await auto(),null);
  action='ALLOW';
  assert.equal((await auto()).fills[0].value,'person@example.test');
  fields[0].label='氏名';
  fields[0].section='本人確認';
  action='disable';
  assert.equal(await auto(),null);
  assert.equal(calls.at(-1).field,'本人確認・氏名');
  assert.equal(new Set(calls.map(c=>c.nonce)).size,calls.length);
});

// 手に持つ端末の、決まった機能の一覧と、本体のコードが一致する事（W-mii-hardware-1・7）。
const LITE = new URL('../systems/rock-star-os/targets/avocado-mini/noah-lite/', import.meta.url);
const FUNCTION_HEAD = '| 名前 | Mac が要るか | 外の会社が止まった時の動き | 会社の手入れが要る所 |';
const tableRows = (text, from, head) => {
  const start = text.indexOf(head, text.indexOf(from));
  assert.ok(text.includes(from) && start >= 0, from);
  return text.slice(start).split('\n\n')[0].split('\n').slice(2).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
};
const codes = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sources = () => readdirSync(new URL('src/', LITE)).toSorted(byName);
const source = (name) => readFileSync(new URL(`src/${name}`, LITE), 'utf8');
const deviceTables = () => {
  const text = readFileSync(new URL('../docs/mii/design/30-cardputer.md', import.meta.url), 'utf8');
  const listed = tableRows(text, '<a id="functions"></a>', FUNCTION_HEAD);
  const unlisted = tableRows(text, '<a id="functions-unlisted"></a>', FUNCTION_HEAD);
  return { listed, unlisted, rows: [...listed, ...unlisted], base: codes(text.split('\n').find((line) => line.startsWith('土台（機能ではない）')) ?? '') };
};
// コードが読むキー。文字は大文字、Enter と Del は名前で数える。
const keysOf = (text) => new Set([
  ...[...text.matchAll(/isKeyPressed\('(\w)'\)/g)].map((match) => match[1].toUpperCase()),
  ...[...text.matchAll(/buttons="(\w+)"/g)].flatMap((match) => [...match[1].toUpperCase()]),
  ...(/\b(?:keys|keysState\(\))\.enter\b/.test(text) ? ['Enter'] : []),
  ...(/\b(?:keys|keysState\(\))\.del\b/.test(text) ? ['Del'] : []),
]);

void test('every firmware source is in exactly one of the two function tables, and every row is complete', () => {
  const { listed, unlisted, rows, base } = deviceTables();
  // 決まった一覧は、残すと決めた今ある物だけ。
  assert.deepEqual(listed.map((row) => row[0]), ['動きの検知', '入力の許可の確かめ']);
  assert.ok(unlisted.length);
  assert.equal(new Set(rows.map((row) => row[0])).size, rows.length, 'a function is listed twice');
  for (const row of rows) {
    // 最後の列は理由。入れていない物にも、全部書いてある。
    assert.equal(row.length, 7, row[0]);
    assert.ok(row.every((cell) => cell) && codes(row[4]).length, row[0]);
  }
  const named = rows.flatMap((row) => codes(row[4]));
  const own = named.filter((name) => !base.includes(name));
  assert.equal(new Set(own).size, own.length, 'a source is listed twice');
  assert.deepEqual([...own, ...base].toSorted(byName), sources());
  // 表の主張を、コードの側から確かめる。
  const wired = new Set(['main.cpp']);
  for (const name of wired) for (const [, file] of source(name).matchAll(/^\s*#include "([^"]+)"/gm)) wired.add(file);
  for (const row of rows) for (const name of codes(row[4])) {
    // .c は読み込まれず、ビルドが直接つなぐ。
    assert.ok(name.endsWith('.c') || wired.has(name), `${row[0]}: ${name} is not part of the firmware`);
    if (row[2].includes('通信しない')) assert.doesNotMatch(source(name), /HTTPClient|WiFiClient|WiFiUDP|WiFi\.begin|esp_now|esp_ping|https?:\/\//, `${row[0]}: ${name}`);
    if (row[3] === '無し') assert.doesNotMatch(source(name), /https?:\/\//, `${row[0]}: ${name}`);
  }
});

void test('every key of the firmware and its README is in the function tables', () => {
  const { rows, base } = deviceTables();
  const listed = new Set(rows.flatMap((row) => codes(row[5])));
  const used = new Set();
  for (const name of sources()) {
    const row = base.includes(name) ? null : rows.find((entry) => codes(entry[4]).includes(name));
    for (const key of keysOf(source(name))) {
      used.add(key);
      assert.ok(row ? codes(row[5]).includes(key) : listed.has(key), `${name}: ${key}`);
    }
  }
  assert.deepEqual([...listed].toSorted(byName), [...used].toSorted(byName));
  const readme = readFileSync(new URL('README.md', LITE), 'utf8');
  const written = [
    ...[...readme.matchAll(/^\| ([A-Z](?: \/ [A-Z])*) \|/gm)].flatMap((match) => match[1].split(' / ')),
    ...[...readme.matchAll(/(?<![A-Za-z])([A-Z]) ?(?:キー|を(?:もう一度)?押|を2秒長押し)/g)].map((match) => match[1]),
  ];
  assert.ok(written.length >= 7);
  for (const key of written) assert.ok(listed.has(key), `README: ${key}`);
});

void test('the Noah side has the same kind of tables, and every unlisted function has a reason', () => {
  const text = readFileSync(new URL('../docs/structure/04-eve-noa-amc-sky.md', import.meta.url), 'utf8');
  const listed = tableRows(text, '<a id="noah-functions"></a>', FUNCTION_HEAD);
  assert.equal(listed.length, 6);
  for (const row of listed) {
    assert.ok(row.length === 6 && row.every((cell) => cell), row[0]);
    for (const path of codes(row[4])) assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), path);
  }
  const areas = readFileSync(new URL('../data/repo-areas.json', import.meta.url), 'utf8');
  const unlisted = tableRows(text, '<a id="noah-functions"></a>', '| 名前 | 地図の話題 | 入れていない理由 |');
  assert.ok(unlisted.length);
  for (const row of unlisted) {
    assert.ok(row.length === 3 && row.every((cell) => cell) && codes(row[1]).length, row[0]);
    for (const topic of codes(row[1])) assert.ok(areas.includes(`"${topic}"`), topic);
  }
});

// 月の目標からの試算は、本人の試作機だけに出す（R-noah-job-fetch-07）。
void test('a device built without the owner flag never shows or reports the monthly target', () => {
  // 旗が無い時に、コンパイラーへ渡る行だけを残す。
  const handedOver = (text) => text.replace(/^#ifdef NOAH_OWNER_PROTOTYPE\n([\s\S]*?)(?:^#else\n([\s\S]*?))?^#endif\n/gm, (_, owner, other = '') => other);
  assert.match(source('work_runtime.h'), /月目標/);
  assert.match(source('panel.h'), /J試算/);
  for (const name of sources()) {
    assert.doesNotMatch(handedOver(source(name)), /"[^"\n]*目標[^"\n]*"/, name);
    assert.doesNotMatch(handedOver(source(name)), /試算/, name);
  }
  assert.match(handedOver(source('panel.h')), /bottom="R戻 S停再 N次 J読む";/);
  assert.match(handedOver(source('work_plan.h')), /constexpr bool ownerTrial=false;/);
  // 試算の画面・USB の返事は、どれも旗の後ろにある。J は nextScenario だけで進む。
  const runtime = source('work_runtime.h');
  const guarded = runtime.split('\n').filter((line) => line.includes('ownerTrial'));
  assert.equal(guarded.length, 2);
  assert.match(guarded[0], /ownerTrial && !strncmp\(s,"PLAN ",5\)/);
  assert.match(guarded[1], /ownerTrial && page<0 && scenario\)/);
  assert.equal(runtime.match(/\bplan\(/g)?.length, 2);
  assert.deepEqual([...runtime.matchAll(/\bscenario=(?!=)([^;]+);/g)].map((match) => match[1]).filter((value) => !/^[04]$/.test(value)), ['nextScenario(scenario,review.id)']);
  // 旗は、本人の試作機のビルド（owner）だけに付く。何も選ばない pio run は、旗の無いビルドになる。
  const ini = readFileSync(new URL('platformio.ini', LITE), 'utf8').replace(/^;.*\n/gm, '');
  const sections = Object.fromEntries(ini.split(/^(?=\[)/m).filter((part) => part.trim()).map((part) => [part.match(/^\[([^\]]+)\]/)[1], part]));
  assert.match(sections.platformio, /^default_envs = esp32s3$/m);
  assert.deepEqual(Object.keys(sections).filter((name) => sections[name].includes('NOAH_OWNER_PROTOTYPE')), ['env:owner']);
  assert.match(sections['env:owner'], /^extends = env:esp32s3$/m);
  assert.match(sections['env:owner'], /^build_flags = \$\{env:esp32s3\.build_flags\} -DNOAH_OWNER_PROTOTYPE=1$/m);
});

void test('the seven original partitions stay, and device settings use only the free 8 KiB', () => {
  const table = readFileSync(new URL('partitions.csv', LITE), 'utf8').split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split(',').map((cell) => cell.trim()));
  assert.deepEqual(table.map(([name, , , offset, size]) => [name, offset, size]), [
    ['legacy', '0x9000', '0x4000'], ['otadata', '0xd000', '0x2000'], ['phy_init', '0xf000', '0x1000'], ['factory', '0x10000', '0x400000'],
    ['nvs', '0x410000', '0x6000'], ['noah_prev', '0x416000', '0x6000'], ['noah', '0x41c000', '0x2000'], ['mii_cloud', '0x41e000', '0x2000'],
  ]);
});

const compiler = ['c++', 'g++', 'clang++'].find((name) => spawnSync(name, ['--version']).status === 0);
for (const { title, name, flags } of [
  { title: 'work, handed-over device', name: 'work', flags: ['-Itests', '-lz'] },
  { title: 'work, owner prototype', name: 'work', flags: ['-DNOAH_OWNER_PROTOTYPE=1', '-Itests', '-lz'] },
]) {
  void test(`firmware host test: ${title}`, { skip: compiler ? false : 'no C++ compiler' }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'noah-lite-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const cwd = fileURLToPath(LITE), binary = join(dir, name);
    const built = spawnSync(compiler, ['-std=c++17', '-Wall', '-Wextra', `tests/${name}.cpp`, ...flags, '-o', binary], { cwd, encoding: 'utf8' });
    assert.equal(built.status, 0, built.stderr);
    const ran = spawnSync(binary, { encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stderr);
  });
}

// 端末が読む売り場は、サーバーの売り場の表の行と同じ。応募は送らない（R-mii-hardware-01・15、W-mii-hardware-2）。
void test('the device reads only venues in the shared table and has no way to apply', async () => {
  const { readableVenue } = await import('../lib/noah-hands.ts');
  const { COCONALA_BOARD_URL } = await import('../lib/noah-coconala-pages.ts');
  const boards = { 'coconala-requests': COCONALA_BOARD_URL };
  const source = (name) => readFileSync(new URL(`src/${name}`, LITE), 'utf8');
  const table = source('work.h').match(/static const Venue venues\[\]=\{(.*)\};/)?.[1] ?? '';
  const rows = [...table.matchAll(/\{"([^"]+)",(\w+),"([^"]+)"\}/g)].map(([, id, read, list]) => ({ id, read: read.replace('READ_', '').toLowerCase(), list }));
  assert.ok(rows.length && rows.length === table.split('{').length - 1, 'every row is parsed');
  for (const { id, read, list } of rows) {
    const venue = readableVenue(id);
    assert.ok(venue, `${id} is not readable in the shared table`);
    assert.equal(read, venue.read, id);
    assert.equal(list, boards[id], id);
  }
  // 仕事の部品の通信は、表の行の一覧を読む GET の 1 つだけ。
  const work = readdirSync(new URL('src/', LITE)).filter((name) => /^work.*\.h$/.test(name)).map(source).join('\n');
  assert.deepEqual([...work.matchAll(/http\.begin\(([^)]*)\)/g)].map((match) => match[1]), ['client,venue->list']);
  assert.equal(work.match(/http\.GET\(\)/g)?.length, 1);
  assert.doesNotMatch(work, /\.(?:POST|PUT|PATCH|sendRequest)\(|client\.(?:write|print\w*)\(/);
});

// 端末には、照合済みの入金の記録が届く道がまだ無い。だから、入金の額は 1 つも出さない（R-mii-hardware-01・15）。
void test('the device shows no received amount: every yen figure is labelled as an estimate or a ceiling', () => {
  const texts = readdirSync(new URL('src/', LITE)).filter((name) => /\.(?:h|cpp)$/.test(name))
    .flatMap((name) => [...readFileSync(new URL(`src/${name}`, LITE), 'utf8').matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map((match) => match[1]));
  const received = texts.filter((text) => /入金|売上|着金|受取額/.test(text));
  assert.ok(received.length);
  for (const text of received) assert.match(text, /^[^%]*入金未照合$/, text); // 「未照合」と書くだけで、数を差し込まない。
  const amounts = texts.filter((text) => /%l?u円/.test(text));
  assert.ok(amounts.length);
  for (const text of amounts) assert.match(text, /^(?:仮|差引|上限) /, text);
});
