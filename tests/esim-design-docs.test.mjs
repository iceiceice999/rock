// eSIM の設計書・作業票・案内が、審議の決まりと同じ事を言っている（R-esim-design-02・04・05・07〜09・13〜15）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const DESIGN = 'docs/structure/03-esim.md';
const KEY = 'docs/esim/key-invitation.md';
const RFQ = 'docs/esim/noah-pilot-rfq.md';
const TASK = 'codex/tasks/302-mii-box-and-agent-only-network.md';
const MEMO = 'docs/noah/memo-20261214-design.md';
const TABLE = 'systems/rock-star-os/targets/avocado-mini/noah-lite/src/destinations.h';
const SCREENS = [
  'components/esim-catalog.tsx', 'components/noah-storefront.tsx', 'components/esim-purchase-setup.tsx',
  'components/rockstar-service-setup.tsx', 'lib/noah-storefront.ts', 'lib/noah-i18n-esim.ts', 'lib/noah-i18n-storefront.ts',
];
const PUBLIC = ['README.md', 'docs/products/esim.md', 'docs/products/mii.md', ...SCREENS];

const sentences = (text) => text.split(/[。\n|]/u).map((part) => part.trim()).filter(Boolean);
/** 見出しから、同じ深さか浅い次の見出しまで。 */
function section(file, heading) {
  const lines = read(file).split('\n');
  const start = lines.findIndex((line) => /^#+ /u.test(line) && line.includes(heading));
  assert.notEqual(start, -1, `${file}: ${heading}`);
  const depth = lines[start].match(/^#+/u)[0].length;
  const length = lines.slice(start + 1).findIndex((line) => (line.match(/^#+(?= )/u)?.[0].length ?? 9) <= depth);
  return lines.slice(start, length === -1 ? undefined : start + 1 + length).join('\n');
}

const deviceLine = /端末の ?(?:eSIM|回線)|Hub の回線|(?:端末|mii|Mini|Cardputer)[^。]{0,12}Wi-?Fi ?を(?:配|共有)|端末が配る ?Wi-?Fi/u;
const usable = /使え(?:る|ます)|利用でき(?:る|ます)|つなが(?:る|ります)|提供中|公開中/u;
const claimsUsable = (text) => sentences(text).filter((line) => deviceLine.test(line) && usable.test(line) && !/試験|試作/u.test(line));

void test('the device eSIM and the Wi-Fi it shares are never called usable outside a trial', () => {
  assert.equal(claimsUsable('端末が配る Wi-Fi が使えます。').length, 1);
  assert.equal(claimsUsable('端末の eSIM は、まだ使えない。').length, 0);
  for (const file of [DESIGN, TASK, MEMO, TABLE, 'docs/service-design/08-mini-connectivity-and-billing.md', ...PUBLIC]) {
    assert.deepEqual(claimsUsable(read(file)), [], file);
  }
  for (const [name, text] of [
    ['03 の 0.4.1', section(DESIGN, '0.4.1 端末が配る Wi-Fi')],
    ['作業票 302', read(TASK)],
    ['設計書の 11.2', section(MEMO, '11.2 端末の通信は Agent だけ')],
    ['行き先の表', read(TABLE)],
  ]) {
    assert.match(text, /今は試験の中だけ/u, name);
    assert.match(text, /R-esim-design-14/u, name);
    assert.match(text, /仮の決め/u, name);
  }
});

const volume = /回線の量|データ量を売|(?:GB|ギガ) ?(?:を|の) ?(?:売|販売)|使い放題|大容量|ギガ放題/u;
const sellsVolume = (text) => sentences(text).filter((line) => volume.test(line) && !/ない|しません|りません|衝突/u.test(line));

void test('no sentence sells the amount of data', () => {
  assert.equal(sellsVolume('回線の量を売る。').length, 1);
  assert.equal(sellsVolume('GB を売ります。').length, 1);
  assert.equal(sellsVolume('回線の量を売り物にしない。').length, 0);
  for (const file of [DESIGN, RFQ, 'docs/structure/05-business.md', ...PUBLIC]) assert.deepEqual(sellsVolume(read(file)), [], file);
  const supplier = section(DESIGN, '0.6.1 回線の仕入れ先');
  for (const text of [supplier, section(RFQ, '今ある道具の比べ')]) {
    assert.match(text, /力を置くのは[^。]*クラウドへのつなぎ[^。]*。[^（]*（R-esim-design-07）/u);
    assert.match(text, /借りる。回線の量を売り物にしない。[^（]*（R-esim-design-15）/u);
  }
  assert.match(section(RFQ, '今ある道具の比べ'), /\| 道具・事業者 \| SIM の印 \| 閉じた回線 \| 鍵の管理 \|/u);
});

const sent = /(?:鍵|招待状)[^。]*(?:を|は)[^。]*(?:送った(?!鍵)|送りました|送付済|発送済|届けた|届けました|配った|配りました)/u;
const promised = /会員に[^。]*(?:鍵|招待状)[^。]*(?:送る(?!事は保留)|送ります|届ける|届けます)/u;

void test('no key or invitation has gone to anyone, and none goes before the owner has chosen', () => {
  assert.match('会員に、現物の鍵を送る', promised);
  assert.match('鍵を 3 人に送りました', sent);
  for (const file of [KEY, DESIGN, ...PUBLIC]) {
    for (const line of sentences(read(file))) {
      assert.doesNotMatch(line, sent, file);
      assert.doesNotMatch(line, promised, file);
    }
  }
  const key = read(KEY);
  assert.match(key, /本人が見て選ぶまで、人へ送りません。/u);
  assert.match(key, /会員に送る事は保留です。/u);
  assert.match(key, /試作は \*\*1 組だけ\*\*/u);
  assert.match(key, /会社に送らない。会社や端末が、生体の情報で人を見分ける事はしない/u);
  assert.doesNotMatch(key, /何人に送るか/u);
});

void test('each closed switch lists what must be true before it opens', () => {
  const key = section(KEY, '8. 会員が鍵を足す機能を開ける前の条件');
  assert.match(key, /`ESIM_MEMBER_KEY_ENABLED`[^。]*。既定は閉/u);
  assert.match(key, /本人が試作の鍵を見て、使うと決めている/u);
  assert.equal([...section(KEY, '8.2 残る条件').matchAll(/^\| \d+ \|/gmu)].length, 8);
  assert.match(read(KEY), /<a id="before-opening"><\/a>/u);

  const switches = section(DESIGN, '8.1.2 閉じている 3 つの設定');
  assert.match(switches, /3 つとも既定は閉/u);
  assert.match(switches, /key-invitation\.md#before-opening/u);
  const parts = switches.split(/^\*\*`(?=ESIM_)/mu).slice(1);
  assert.deepEqual(parts.map((part) => part.match(/^\w+/u)[0]), ['ESIM_MEMBER_KEY_ENABLED', 'ESIM_CANCELLATION_ENABLED', 'ESIM_OWNER_KEY_ENABLED']);
  for (const part of parts.slice(1)) assert.equal([...part.matchAll(/^\d+\. /gmu)].length, 6);
  assert.match(parts[1], /`esim_cancellations`/u);
  assert.match(parts[2], /`noah_owner_key_wraps`/u);
});

void test('the design says that the owner key is stored wrapped, not as a public key', () => {
  const keeps = section(DESIGN, '8.1 会社に残る物・残らない物');
  assert.match(keeps, /仮の決め（本人の鍵の形）[^\n]*復旧コードで包んだ物をサーバーに置く[^\n]*本人が選ぶ/u);
});

void test('the table for keeping less says what is held, why, until when, and which source was read', () => {
  const table = section(DESIGN, '8.1.1 会社に残る情報を減らす形の調べ');
  assert.match(table, /調べる目的は、持つ情報を減らす事だけ/u);
  assert.match(table, /通信の会社が持つ契約の情報/u);
  const rows = table.split('\n').filter((line) => line.startsWith('| ')).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
  assert.deepEqual(rows[0].map((cell) => cell.replace(/（.*）/u, '')), ['何を持たないか', '持つ物は何のためか', 'いつ消すか', '資料の URL', '読んだ日']);
  for (const row of rows.slice(2)) {
    assert.equal(row.length, 5);
    assert.ok(row.every(Boolean), row[0]);
    // URL と読んだ日は、どちらも書くか、どちらも「未調査」。
    assert.equal(/https:\/\//u.test(row[3]), /^\d{4}-\d{2}-\d{2}/u.test(row[4]), row[0]);
    if (!/https:\/\//u.test(row[3])) assert.deepEqual(row.slice(3), ['未調査', '未調査'], row[0]);
  }
});
