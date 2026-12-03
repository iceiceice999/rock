// 棚を開ける前の確かめ（task 126 の 3.4。lib/noah-shelf-open.ts）の試験。決まった計算だけ（通信しない）。
// 確かめる事: 工程の Agent が全部本番の一覧にあるカードだけを「置いて確かめられる」と数え、受入（棚 3 段に 3 枚以上・2 工程以上が 3 枚以上）に届くかを返す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOAH_SHELF_OPEN_ACCEPTANCE, noahShelfOpenReport } from '../lib/noah-shelf-open.ts';
import { parseNoahPackage } from '../lib/noah-shelf.ts';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8')).map((pkg) => parseNoahPackage(pkg));
const FIRST = read('noah-shelf-first-cards.json'), EVE = read('noah-shelf-eve-packages.json');
const families = (cards) => [...new Set(cards.flatMap((pkg) => pkg.steps.flatMap((step) => (step.ref.kind === 'family' ? [step.ref.familyId] : []))))];

void test('工程の Agent が全部一覧にあるカードだけを数え、受入に届くかを返す（一覧に無い Agent は名前を出す）', () => {
  const listing = families(EVE).map((id, index) => ({ id, section: index % 2 ? 'new' : 'ran' }));
  const report = noahShelfOpenReport({ first: FIRST, eve: EVE }, listing);
  assert.equal(report.cards.length, FIRST.length + EVE.length);
  assert.ok(report.cards.filter((card) => card.source === 'eve').every((card) => card.state === 'ready'));
  // 最初の 17 枚の Agent は、Eve の下書きと同じ Keenable と Kikaret の 2 つだけが一覧にある（2026-12-04 の本番と同じ形）。
  assert.deepEqual(report.cards.filter((card) => card.source === 'first' && card.state === 'ready').map((card) => card.id), ['pkg:web-shirabe', 'pkg:hoikuen']);
  const keihi = report.cards.find((card) => card.id === 'pkg:keihi-kamoku');
  assert.deepEqual([keihi.state, keihi.agents], ['missing', [{ familyId: 'mcp-registry:ai.shiwake/mcp', listed: false, ran: false }]]);
  assert.deepEqual(report.shelves.map((row) => [row.id, row.ready, row.multi]), [['earn', 4, 1], ['learn', 3, 1], ['life', 4, 2]]);
  assert.deepEqual(report.acceptance, { eachShelf: true, multiStep: true, multiReady: 4 });
  const dougyou = report.cards.find((card) => card.id === 'pkg:eve-dougyou-ai-shindan');
  assert.deepEqual([dougyou.remotes, dougyou.alternates], [2, { listed: 0, total: 2 }], '次の候補の Agent が一覧に無い時は 0');
});

void test('一覧が空なら何も数えず、受入に届かない。同じ ID は先に渡した方を使う。数は task 126 の 4 章', () => {
  const empty = noahShelfOpenReport({ first: FIRST, eve: EVE }, []);
  assert.equal(empty.cards.filter((card) => card.state === 'ready').length, 0);
  assert.deepEqual(empty.acceptance, { eachShelf: false, multiStep: false, multiReady: 0 });
  const twice = noahShelfOpenReport({ first: [EVE[0]], eve: EVE }, families(EVE).map((id) => ({ id, section: 'ran' })));
  assert.equal(twice.cards.filter((card) => card.id === EVE[0].id).length, 1);
  assert.equal(twice.cards.find((card) => card.id === EVE[0].id).source, 'first');
  assert.ok(twice.cards.find((card) => card.id === EVE[0].id).agents.every((agent) => agent.ran));
  assert.deepEqual(NOAH_SHELF_OPEN_ACCEPTANCE, { perShelf: 3, multiStep: 3 });
  // 教育の棚は、下書き 3 枚が全部確かめられた時に、ちょうど 3 枚。1 枚でも欠けると届かない。
  const withoutOne = noahShelfOpenReport({ first: [], eve: EVE.filter((pkg) => pkg.id !== 'pkg:eve-sugaku-naze') }, families(EVE).map((id) => ({ id })));
  assert.deepEqual([withoutOne.shelves.find((row) => row.id === 'learn').ready, withoutOne.acceptance.eachShelf], [2, false]);
});
