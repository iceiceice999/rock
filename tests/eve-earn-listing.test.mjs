// 出品の一式と、広告の案（lib/eve-earn-listing.ts）。作業票 417 の B2。全部、作り物。
import assert from 'node:assert/strict';
import test from 'node:test';
import { eveListingAd, eveListingPack } from '../lib/eve-earn-listing.ts';
import { eveEarnCombination, eveEarnMaterial } from '../lib/eve-earn-engine.ts';
import { eveCheckAd } from '../lib/eve-part-adcheck.ts';
import { EVE_EARN_VERIFIED_PARTS } from '../lib/eve-earn-parts.ts';
import { EVE_VERIFIED } from '../lib/eve-combination-catalog.ts';
import { eveMakeEyecatch } from '../lib/eve-part-image.ts';
import { eveNodeRasterizer } from '../lib/eve-part-image-node.ts';
import { eveNewRun, eveAdvanceRun } from '../lib/eve-combination-run.ts';
import { eveEarnFiles } from '../lib/eve-earn-files.ts';
import { noahPlanBlueprints } from '../lib/noah-business.ts';

const versionOf = async (ref) => EVE_EARN_VERIFIED_PARTS.find((p) => p.ref === ref)?.version ?? '';
const listing = 'PR\n始める前に、使う物を一つずつそろえて確かめてください。書き込む順番は、シートの上から下へ進みます。分からない所は、空けたまま次へ進めます。最後に、日付と名前の欄が埋まっているかを見直してください。困った時は、記入の見本と見比べて、違う所だけを直します。';
const done = (output) => ({ state: 'done', output });
const plans = noahPlanBlueprints(EVE_VERIFIED);

void test('90 の商品と 4 つの売り場の仕事で、一式がそろう。値段・予算・売れ行きを作らない', async () => {
  const mine = [...plans.filter((p) => p.model === 'digital'), ...plans.filter((p) => p.id.startsWith('gig:writing:'))];
  assert.ok(mine.length > 90);
  for (const plan of mine) {
    const digital = plan.model === 'digital', c = await eveEarnCombination(plan, { versionOf });
    const run = { steps: { listing: done(listing), ...(digital ? { cover: done({}), make: done({ title: '作業用シート', files: [{ path: 'product.pdf' }, { path: 'cover.png' }] }) } : { 'listing-image': done({}) }) } };
    const text = eveListingPack(c, run);
    for (const head of ['題', '説明', '添えるファイル', '出す前に、あなたが確かめる事', '広告を出す時の案']) assert.match(text, new RegExp(`【${head}】`, 'u'), plan.id);
    assert.equal(text.match(/cover\.png/gu).length, 2, plan.id);
    assert.equal(eveEarnMaterial({ status: 'prepared', text }), text, `${plan.id}: 画面の検査に通る`);
    assert.doesNotMatch(text, /\d+\s*円|売れます|稼げ/u);
    assert.equal(eveListingPack(c, { steps: { listing: { state: 'waiting', output: listing } } }), undefined);
    if (digital) assert.equal(eveListingPack(c, { steps: { listing: done(listing) } }), undefined, '題が無い');
  }
});

void test('広告の案: 説明の文だけを使い、途中で切らない。長い題・言い切り・効き目があれば、案を出さない', () => {
  const ad = eveListingAd('作業用シート', listing);
  assert.ok(ad.body.startsWith('PR ')); assert.ok(ad.body.endsWith('。')); assert.ok(ad.body.length <= 90);
  for (const sentence of ad.body.slice(3).split(/(?<=。)/u)) assert.ok(listing.includes(sentence));
  assert.equal(eveCheckAd(ad.body).ok, true);
  assert.equal(eveListingAd('長'.repeat(31), listing), null);
  assert.equal(eveListingAd('シート', 'PR\n絶対に売れます。'), null);
  assert.equal(eveListingAd('痩せる表', listing), null);
  assert.equal(eveListingAd('シート', 'あ'.repeat(200) + '。'), null); assert.equal(eveListingAd('シート', '終わりの無い文'), null);
});

void test('仕事の出品の番で、出品の画像を渡す。書き換えた画像と、番でない時は渡さない', async () => {
  const plan = plans.find((p) => p.id === 'gig:writing:coconala'), c = await eveEarnCombination(plan, { versionOf });
  const deps = { versionOf, now: () => 1, call: async (ref, input) => ({ output: ref.ref === 'eve-part:eyecatch-image' ? await eveMakeEyecatch(input, eveNodeRasterizer()) : ref.ref === 'eve-part:terms-reader' ? { requirements: [{}, {}, {}] } : listing }) };
  let run = eveNewRun(c, 'sample-run', { テーマ: '文章の仕事' }, 0);
  for (const onlyStep of ['listing', 'listing-image']) run = await eveAdvanceRun(c, run, { ...deps, onlyStep });
  assert.equal(run.steps.listing.state, 'done', run.steps.listing.reason);
  assert.equal(run.steps['listing-image'].state, 'done', run.steps['listing-image'].reason);
  const item = (patch = {}) => ({ row: { blueprintId: plan.id }, combination: c, run: { ...run, steps: { ...run.steps, publish: { id: 'publish', state: 'owner' }, ...patch } } });
  assert.deepEqual((await eveEarnFiles(item(), 'publish')).map((f) => f.path), ['cover.png']);
  assert.deepEqual(await eveEarnFiles(item({ publish: { id: 'publish', state: 'done' } }), 'publish'), []);
  const changed = structuredClone(run.steps['listing-image']); changed.output.alt = '別の題';
  assert.deepEqual(await eveEarnFiles(item({ 'listing-image': changed }), 'publish'), []);
});
