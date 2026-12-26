// 手に持つ端末の受入のうち、機械で確かめられる物（W-mii-hardware-7。R-mii-hardware-09〜12・14）。
// 実機の電源断と、焼いた後の区画の読み戻しは、ここでは確かめない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const LITE = join(ROOT, 'systems/rock-star-os/targets/avocado-mini/noah-lite');
const compiler = ['c++', 'g++', 'clang++'].find((name) => spawnSync(name, ['--version']).status === 0);
const python = spawnSync('python3', ['--version']).status === 0;
const lite = (path) => readFileSync(join(LITE, path), 'utf8');

function runCpp(t, source, includes) {
  const dir = mkdtempSync(join(tmpdir(), 'mii-acceptance-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(includes)) writeFileSync(join(dir, name), text);
  const file = join(dir, 'main.cpp'), binary = join(dir, 'main');
  writeFileSync(file, source);
  const built = spawnSync(compiler, ['-std=c++17', `-I${dir}`, `-I${join(LITE, 'src')}`, `-I${join(LITE, 'tests')}`, file, '-lz', '-o', binary], { encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr);
  const ran = spawnSync(binary, { encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stderr);
}

// R-09・R-10: 今ある Python の試験を、npm の試験からも流す。
for (const [name, what] of [['decision', 'approvals stay in separate classes and an old one never passes'], ['receipt', 'the same receipt twice keeps one result']]) {
  void test(`noah-lite ${name}.py: ${what}`, { skip: python ? false : 'no python3' }, () => {
    const ran = spawnSync('python3', ['-B', `tests/${name}.py`], { cwd: LITE, encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stderr);
  });
}

// R-11: 5358c42d（区画の表を足した最初の版）の 7 行。番地と大きさを変えない。
const ORIGINAL = [
  ['legacy', 'data', '0x40', 0x9000, 0x4000], ['otadata', 'data', 'ota', 0xd000, 0x2000], ['phy_init', 'data', 'phy', 0xf000, 0x1000],
  ['factory', 'app', 'factory', 0x10000, 0x400000], ['nvs', 'data', 'nvs', 0x410000, 0x6000], ['noah_prev', 'data', '0x41', 0x416000, 0x6000],
  ['noah', 'data', '0x42', 0x41c000, 0x2000],
];
void test('the original seven partitions are untouched, mii_cloud is the last 8 KiB, and nothing overlaps', () => {
  const table = lite('partitions.csv').split('\n').filter((line) => line.trim() && !line.startsWith('#'))
    .map((line) => line.split(',').map((cell) => cell.trim()))
    .map(([name, type, subtype, offset, size]) => [name, type, subtype, Number(offset), Number(size)]);
  assert.equal(table.length, 8);
  assert.deepEqual(table.slice(0, 7), ORIGINAL);
  assert.deepEqual(table[7], ['mii_cloud', 'data', '0x43', 0x41e000, 0x2000]);
  for (let i = 1; i < table.length; i++) assert.ok(table[i - 1][3] + table[i - 1][4] <= table[i][3], `${table[i][0]} overlaps`);
  assert.ok(table[7][3] + table[7][4] <= 8 * 1024 * 1024);
});

void test('only the two journals write flash directly, and only the inbox opens mii_cloud', () => {
  const sources = readdirSync(join(LITE, 'src')).map((name) => [name, lite(`src/${name}`)]);
  const using = (pattern) => sources.filter(([, text]) => pattern.test(text)).map(([name]) => name).sort();
  assert.deepEqual(using(/esp_partition_(?:write|erase)/), ['inbox_store.h', 'store.h']);
  assert.deepEqual(using(/mii_cloud/), ['inbox_store.h']);
  assert.deepEqual(using(/\b(?:Preferences|nvs_\w+|esp_flash_\w+|spi_flash_(?:write|erase)\w*|EEPROM|LittleFS|SPIFFS)\b/), []);
  // Wi-Fi の名前とパスワードを、既定の保存先（nvs）へ書かせない。
  for (const [name, text] of sources) {
    const start = text.search(/WiFi\.begin\(/);
    if (start >= 0) assert.ok(text.slice(0, start).includes('WiFi.persistent(false)'), name);
  }
});

// 区画の外への読み書きで落ち、決めたバイト数で電源が切れる、模擬のフラッシュ。
const GUARDED_FLASH = `#pragma once
#include <cassert>
#include <cstddef>
#include <cstdint>
#include <cstring>
static uint8_t flash[8192];
static long power = -1;  // 残りのバイト数。-1 は切れない
using spi_flash_mmap_handle_t = unsigned;
using esp_partition_subtype_t = unsigned;
struct esp_partition_t { size_t size; size_t address; };
enum { ESP_OK, ESP_FAIL, ESP_PARTITION_TYPE_DATA, SPI_FLASH_MMAP_DATA };
static esp_partition_t only{sizeof flash, PART_ADDRESS};
inline const esp_partition_t *esp_partition_find_first(int, unsigned subtype, const char *name) {
  return subtype == PART_SUBTYPE && !strcmp(name, PART_NAME) ? &only : nullptr;
}
inline void inside(const esp_partition_t *p, size_t offset, size_t size) {
  assert(p == &only && offset <= sizeof flash && size <= sizeof flash - offset);
}
inline int esp_partition_mmap(const esp_partition_t *p, size_t offset, size_t size, int, const void **out, unsigned *) {
  inside(p, offset, size); *out = flash + offset; return ESP_OK;
}
inline void spi_flash_munmap(unsigned) {}
inline size_t spend(size_t size) {
  if (power < 0) return size;
  size_t done = size_t(power) < size ? size_t(power) : size;
  power -= long(done);
  return done;
}
inline int esp_partition_erase_range(const esp_partition_t *p, size_t offset, size_t size) {
  inside(p, offset, size); assert(offset % 4096 == 0 && size % 4096 == 0);
  size_t done = spend(size); memset(flash + offset, 0xff, done); return done == size ? ESP_OK : ESP_FAIL;
}
inline int esp_partition_write(const esp_partition_t *p, size_t offset, const void *data, size_t size) {
  inside(p, offset, size);
  size_t done = spend(size); memcpy(flash + offset, data, done); return done == size ? ESP_OK : ESP_FAIL;
}
`;
const partition = (name, subtype, address) => `#define PART_NAME "${name}"\n#define PART_SUBTYPE ${subtype}\n#define PART_ADDRESS ${address}\n${GUARDED_FLASH}`;
const MAIN_HEAD = '#undef NDEBUG\n#include <cassert>\n#include <cstdio>\n#include <string>\n';

void test('mii_cloud: a power cut at every byte keeps the last good record, stays inside 8 KiB, and a receipt survives once', { skip: compiler ? false : 'no C++ compiler' }, (t) => {
  runCpp(t, `${MAIN_HEAD}
struct String : std::string { using std::string::string;
  void toCharArray(char *d, size_t n) const { snprintf(d, n, "%s", c_str()); } };
#include "inbox_store.h"
int main() {
  const char *receipt = "MII1-5a5dd98c-029b-44e7-a39e-0ff05d7a3a43-7";
  memset(flash, 0xff, sizeof flash);
  InboxStore first;
  assert(first.begin() && first.wifi("test", "sample-only") && first.selectRun("49225439551"));
  uint8_t before[sizeof flash];
  memcpy(before, flash, sizeof flash);
  const long whole = 4096 + long(sizeof(InboxStore::Data));
  for (long cut = 0; cut <= whole; ++cut) {
    memcpy(flash, before, sizeof flash);
    InboxStore running;
    assert(running.begin());
    power = cut;
    const bool saved = running.received(receipt);
    assert(saved == (cut == whole));
    power = -1;
    InboxStore restarted;
    assert(restarted.begin() && !strcmp(restarted.current.run, "49225439551") && !strcmp(restarted.current.ssid, "test"));
    assert(!strcmp(restarted.current.receipt, saved ? receipt : ""));
    // 切れた後にもう一度受け取っても、同じ受領票が 2 回来ても、残る結果は 1 つ。
    assert(restarted.received(receipt) && restarted.received(receipt));
    InboxStore again;
    assert(again.begin() && !strcmp(again.current.receipt, receipt));
  }
}
`, { 'esp_partition.h': partition('mii_cloud', '0x43', '0x41e000') });
});

void test('mii_cloud: local Agents survive power cuts, outbox and settings changes, and MII CLEAR', { skip: compiler ? false : 'no C++ compiler' }, (t) => {
  runCpp(t, `${MAIN_HEAD}
struct String : std::string { using std::string::string;
  void toCharArray(char *d, size_t n) const { snprintf(d, n, "%s", c_str()); } };
#include "inbox_store.h"
#include "outbox.h"
using Box = Outbox<NoteDisk,1>;
static_assert(InboxStore::localAt == 512 && InboxStore::localSize == 1024, "Unexpected local storage");
int main() {
  const char *id = "00000000-0000-4000-8000-000000000001";
  const char *receipt = "MII1-5a5dd98c-029b-44e7-a39e-0ff05d7a3a43-7";
  memset(flash, 0xff, sizeof flash);
  InboxStore first;
  NoteDisk disk{first};
  Box box{disk};
  assert(first.begin() && first.wifi("home", "sample-only") && first.selectRun("49225439551"));
  assert(first.received(receipt) && box.begin() && box.add(id,"議事録をまとめる係を作って"));
  InboxStore legacy;
  assert(legacy.begin() && InboxStore::erased(legacy.local,sizeof legacy.local));
  uint8_t old[1024], next[1024], before[sizeof flash];
  memset(old, 0x3c, sizeof old);
  memset(next, 0xc3, sizeof next);
  assert(first.saveLocal(old));
  memcpy(before,flash,sizeof flash);
  const long whole = 4096 + 256 + 1024 + long(sizeof(InboxStore::Data));
  for (long cut=0; cut<=whole; ++cut) {
    memcpy(flash,before,sizeof flash);
    InboxStore running;
    assert(running.begin());
    power=cut;
    const bool saved=running.saveLocal(next);
    assert(saved == (cut==whole));
    power=-1;
    InboxStore boot;
    assert(boot.begin() && !memcmp(boot.local,saved ? next : old,sizeof old));
    assert(!memcmp(boot.note,first.note,sizeof boot.note));
    assert(!strcmp(boot.current.run,"49225439551") && !strcmp(boot.current.receipt,receipt));
    assert(!strcmp(boot.current.ssid,"home") && !strcmp(boot.current.pass,"sample-only"));
  }
  InboxStore updated;
  NoteDisk changes{updated};
  Box pending{changes};
  assert(updated.begin() && pending.begin() && pending.next()==Box::SEND);
  assert(updated.wifi("new","sample-only") && updated.selectRun("49225439552") && updated.received(receipt));
  InboxStore check;
  assert(check.begin() && !memcmp(check.local,next,sizeof next));
  // An unrecognised payload must be carried intact, even by the USB clear command.
  flash[(check.current.seq&1)*4096 + 512 + 999] ^= 1;
  next[999] ^= 1;
  assert(check.begin() && check.clear());
  InboxStore cleared;
  assert(cleared.begin() && !memcmp(cleared.local,next,sizeof next));
  assert(InboxStore::blankNote(cleared.note) && !cleared.current.ssid[0] && !cleared.current.receipt[0]);
  memset(next,0xff,sizeof next);
  assert(cleared.saveLocal(next) && check.begin() && !memcmp(check.local,next,sizeof next));
  flash[0]^=1;
  flash[4096]^=1;
  memcpy(before,flash,sizeof flash);
  assert(!check.begin() && !check.saveLocal(old) && !memcmp(before,flash,sizeof flash));
}
`, { 'esp_partition.h': partition('mii_cloud', '0x43', '0x41e000') });
});

void test('mii_cloud: voice Agent updates are atomic and preserve the request, local Agents and settings', { skip: compiler ? false : 'no C++ compiler' }, (t) => {
  runCpp(t, `${MAIN_HEAD}
struct String : std::string { using std::string::string;
  void toCharArray(char *d, size_t n) const { snprintf(d, n, "%s", c_str()); } };
#include "inbox_store.h"
#include "outbox.h"
static_assert(InboxStore::voiceAt == 1536 && InboxStore::voiceSize == 2560, "Unexpected voice storage");
int main() {
  memset(flash,0xff,sizeof flash);
  InboxStore store;
  NoteDisk disk{store};
  Outbox<NoteDisk,1> box{disk};
  const char *id="00000000-0000-4000-8000-000000000001";
  const char *receipt="MII1-5a5dd98c-029b-44e7-a39e-0ff05d7a3a43-7";
  uint8_t local[1024], sparse[2560], next[2560], before[sizeof flash];
  memset(local,0x71,sizeof local);
  memset(sparse,0xff,sizeof sparse);
  for(size_t i=0;i<sizeof next;i++) next[i]=uint8_t(i);
  assert(store.begin() && store.wifi("home","sample-only") && store.selectRun("49225439551"));
  assert(store.received(receipt) && store.saveLocal(local) && box.begin() && box.add(id,"確認する係を作って"));
  // Both older sectors end in erased bytes. A reboot must leave their contents alone.
  memcpy(before,flash,sizeof flash);
  assert(store.begin() && !memcmp(store.voice,sparse,sizeof sparse) && !memcmp(before,flash,sizeof flash));
  assert(!store.saveVoice(nullptr) && !memcmp(before,flash,sizeof flash));
  // A single unrecognised byte at the very end must survive every other writer.
  sparse[2559]=0xfe;
  assert(store.saveVoice(sparse) && box.next()==decltype(box)::SEND);
  assert(store.wifi("cafe","other-sample") && store.selectRun("49225439552") && store.received(receipt));
  local[1023]^=1;
  assert(store.saveLocal(local) && store.begin() && !memcmp(store.voice,sparse,sizeof sparse));
  memcpy(before,flash,sizeof flash);
  const long whole=4096+256+1024+2560+long(sizeof(InboxStore::Data));
  for(long cut=0;cut<=whole;++cut) {
    memcpy(flash,before,sizeof flash);
    InboxStore running;
    assert(running.begin());
    power=cut;
    const bool saved=running.saveVoice(next);
    power=-1;
    assert(saved==(cut==whole) && !memcmp(running.voice,saved ? next : sparse,sizeof next));
    InboxStore boot;
    assert(boot.begin() && !memcmp(boot.voice,saved ? next : sparse,sizeof next));
    assert(!memcmp(boot.local,local,sizeof local) && !memcmp(boot.note,store.note,sizeof boot.note));
    assert(!strcmp(boot.current.ssid,"cafe") && !strcmp(boot.current.pass,"other-sample"));
    assert(!strcmp(boot.current.run,"49225439552") && !strcmp(boot.current.receipt,receipt));
  }
  assert(store.begin() && !memcmp(store.voice,next,sizeof next));
  assert(store.clear() && store.begin() && !memcmp(store.voice,next,sizeof next));
  assert(!memcmp(store.local,local,sizeof local) && !store.current.ssid[0] && !store.current.receipt[0]);
  assert(InboxStore::blankNote(store.note));
  memset(sparse,0xff,sizeof sparse);
  assert(store.saveVoice(sparse) && store.begin() && !memcmp(store.voice,sparse,sizeof sparse));
  assert(!memcmp(store.local,local,sizeof local));
}
`, { 'esp_partition.h': partition('mii_cloud', '0x43', '0x41e000') });
});

void test('noah: a power cut at every byte keeps the last good job and stays inside its own 8 KiB', { skip: compiler ? false : 'no C++ compiler' }, (t) => {
  runCpp(t, `${MAIN_HEAD}
#include "store.h"
int main() {
  memset(flash, 0xff, sizeof flash);
  Job job{};
  Store first;
  assert(first.restore(job) && command(job, "ARM", "0123456789abcdef0123456789abcdef") && first.save(job));
  uint8_t before[sizeof flash];
  memcpy(before, flash, sizeof flash);
  Job next = job;
  sample(next, 75);
  const long whole = 4096 + long(sizeof(Record));
  for (long cut = 0; cut <= whole; ++cut) {
    memcpy(flash, before, sizeof flash);
    Job old{}, loaded{};
    Store running;
    assert(running.restore(old));
    power = cut;
    const bool saved = running.save(next);
    assert(saved == (cut == whole));
    power = -1;
    Store restarted;
    assert(restarted.restore(loaded) && !memcmp(&loaded, saved ? &next : &job, sizeof loaded));
  }
}
`, { 'esp_partition.h': partition('noah', '0x42', '0x41c000') });
});

// R-12・R-14: 距離計の値と、試験用のカードの照合は、製品のコードのどこからも読まれない。
const CODE = /\.(?:ts|tsx|mts|js|jsx|mjs|cjs|py)$/;
function* codeFiles(folder) {
  for (const entry of readdirSync(join(ROOT, folder), { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) yield* codeFiles(path);
    else if (entry.isFile() && CODE.test(entry.name)) yield path;
  }
}
void test('distance readings and the test eUICC replay never reach issuing, identity or billing code', () => {
  const lidar = [], euicc = [];
  let billing = 0, esim = 0;
  for (const folder of ['app', 'components', 'lib', 'scripts', 'services', 'shared', 'toolkits']) for (const path of codeFiles(folder)) {
    const text = readFileSync(join(ROOT, path), 'utf8');
    if (/mii-lidar|MiiLidar|MiiDepth|sensorTilesMm|vl53l9/i.test(text)) lidar.push(path);
    if (/euicc-replay|replayTestEuicc/.test(text)) euicc.push(path);
    if (/^(?:lib\/(?:billing|wallet|settlement)|services\/sky-billing\/)/.test(path)) billing++;
    if (/^(?:lib\/(?:esim|sim-proof)|app\/api\/esim\/)/.test(path)) esim++;
  }
  // 見る場所が動いて空振りになった時に落ちる。
  assert.ok(billing >= 5 && esim >= 20, `${billing} billing, ${esim} eSIM files`);
  assert.deepEqual(lidar.toSorted((a, b) => a.localeCompare(b)), ['lib/mii-lidar.ts', 'scripts/mii-lidar.mjs']);
  assert.deepEqual(euicc, ['toolkits/esim-bootstrap/euicc-replay.mjs']);
});

// 生体の情報: 声の特徴は Mac と端末の中だけ。声を比べるコードは、通信の部品を持たない。
void test('voice comparison code has no network client', () => {
  for (const name of ['eve_speaker.py', 'speaker_session.py', 'display.py']) {
    assert.doesNotMatch(lite(name), /\b(?:socket|urllib|http\.client|requests|httpx|aiohttp|websockets?|subprocess)\b|https?:\/\//, name);
  }
  for (const name of ['word.h', 'hand.h', 'mini.h', 'mini_voice.h', 'mini_usb.h']) {
    assert.doesNotMatch(lite(`src/${name}`), /HTTPClient|WiFiClient|WiFiUDP|esp_now|https?:\/\//, name);
  }
});
