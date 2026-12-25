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
const functionRows = (path) => {
  const text = readFileSync(new URL(path, import.meta.url), 'utf8');
  const table = text.slice(text.indexOf('| 名前 | Mac が要るか | 外の会社が止まった時の動き | 会社の手入れが要る所 |')).split('\n\n')[0];
  return { text, rows: table.split('\n').slice(2).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim())) };
};
const codes = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1]);

void test('every firmware source belongs to exactly one listed function, and every row is complete', () => {
  const { text, rows } = functionRows('../docs/mii/design/30-cardputer.md');
  assert.deepEqual(rows.slice(0, 4).map((row) => row[0]), ['募集の検索と下書き', '測定・タイマー・素数', '常駐の測定', '押して話す']);
  for (const row of rows) {
    assert.equal(row.length, 6, row[0]);
    assert.ok(row.every((cell) => cell) && codes(row[4]).length, row[0]);
  }
  const named = (label) => codes(text.split('\n').find((line) => line.startsWith(label)) ?? '');
  const base = named('土台（機能ではない）'), waiting = named('準備中（本体にまだ入れていない）');
  const listed = [...rows.flatMap((row) => codes(row[4])), ...base, ...waiting];
  assert.equal(new Set(listed).size, listed.length, 'a source is listed twice');
  const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  assert.deepEqual(listed.toSorted(byName), readdirSync(new URL('src/', LITE)).toSorted(byName));
  // 準備中の物は、本体のどのファイルからも読み込まれない（電波を出さない）。
  for (const name of readdirSync(new URL('src/', LITE))) {
    if (waiting.includes(name)) continue;
    const source = readFileSync(new URL(`src/${name}`, LITE), 'utf8');
    for (const file of waiting) assert.ok(!source.includes(`"${file}"`), `${name} includes ${file}`);
  }
  // 表の主張を、コードの側から確かめる。
  const source = (name) => readFileSync(new URL(`src/${name}`, LITE), 'utf8');
  const wired = new Set(['main.cpp']);
  for (const name of wired) for (const [, file] of source(name).matchAll(/^\s*#include "([^"]+)"/gm)) wired.add(file);
  for (const row of rows) for (const name of codes(row[4])) {
    // .c は読み込まれず、ビルドが直接つなぐ。
    assert.ok(name.endsWith('.c') || wired.has(name), `${row[0]}: ${name} is not part of the firmware`);
    if (row[2].includes('通信しない')) assert.doesNotMatch(source(name), /HTTPClient|WiFiClient|WiFiUDP|WiFi\.begin|esp_now|esp_ping|https?:\/\//, `${row[0]}: ${name}`);
    if (row[3] === '無し') assert.doesNotMatch(source(name), /https?:\/\//, `${row[0]}: ${name}`);
  }
  // すれ違いの部品は、無線機にもサーバーにも自分ではつながらない。
  assert.deepEqual([...source('meet.h').matchAll(/^\s*#include\s+(\S+)/gm)].map((match) => match[1]), ['<stdint.h>', '<string.h>']);
  const noah = functionRows('../docs/structure/04-eve-noa-amc-sky.md').rows;
  assert.equal(noah.length, 6);
  for (const row of noah) {
    assert.ok(row.length === 6 && row.every((cell) => cell), row[0]);
    for (const path of codes(row[4])) assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), path);
  }
});

void test('the seven original partitions stay, and device settings use only the free 8 KiB', () => {
  const table = readFileSync(new URL('partitions.csv', LITE), 'utf8').split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split(',').map((cell) => cell.trim()));
  assert.deepEqual(table.map(([name, , , offset, size]) => [name, offset, size]), [
    ['legacy', '0x9000', '0x4000'], ['otadata', '0xd000', '0x2000'], ['phy_init', '0xf000', '0x1000'], ['factory', '0x10000', '0x400000'],
    ['nvs', '0x410000', '0x6000'], ['noah_prev', '0x416000', '0x6000'], ['noah', '0x41c000', '0x2000'], ['mii_cloud', '0x41e000', '0x2000'],
  ]);
});

const compiler = ['c++', 'g++', 'clang++'].find((name) => spawnSync(name, ['--version']).status === 0);
for (const { name, flags } of [{ name: 'work', flags: ['-Itests', '-lz'] }, { name: 'meet', flags: [] }]) {
  void test(`firmware host test: ${name}`, { skip: compiler ? false : 'no C++ compiler' }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'noah-lite-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const cwd = fileURLToPath(LITE), binary = join(dir, name);
    const built = spawnSync(compiler, ['-std=c++17', '-Wall', '-Wextra', `tests/${name}.cpp`, ...flags, '-o', binary], { cwd, encoding: 'utf8' });
    assert.equal(built.status, 0, built.stderr);
    const ran = spawnSync(binary, { encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stderr);
  });
}
