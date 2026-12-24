// クラウドワークスの公開の仕事の頁を読む。頁の形は 2026-12-24 に見た実物と同じ。文と名前は作り物。通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { CROWDWORKS_BOARD_URL, postingFromCrowdworksPage, readCrowdworksBoard, readCrowdworksPublicPage } from '../lib/noah-crowdworks-pages.ts';
import { createSourcesReadExecutor } from '../lib/noah-hands-executors.ts';

const job = (id, title, payment, extra = {}) => ({ job_offer: { id, title, description_digest: 'Excelのマクロで集計', status: 'released', expired_on: '2027-01-10', is_login_required: false, ...extra }, payment, client: { username: '依頼者の名前' } });
const fixed = (min, max) => ({ fixed_price_payment: { min_budget: min, max_budget: max } });
const attr = (v) => JSON.stringify(v).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const board = (offers) => `<html><body><div id="vue-container" data="${attr({ searchResult: { job_offers: offers } })}"></div></body></html>`;
const page = '<table class="job_offer_detail_table"><tr><td class="confirm_outside_link">毎週の売上を集計する<br>Excelのマクロを作ってください。</td></tr></table><div id="client_detail_information_container" data="{&quot;userDisplayName&quot;:&quot;依頼者の名前&quot;}"></div>';

void test('一覧: 固定の金額の仕事だけを読む。0 円は「分からない」。閉じた仕事・ログインが要る仕事は open でない', () => {
  const cards = readCrowdworksBoard(board([job(1, 'Excelの集計', fixed(10000, 0)), job(2, 'コンペ', { competition_payment: { competition_price: 1 } }), job(3, '終わった仕事', fixed(1, 2), { status: 'closed' }), job(4, '会員だけの仕事', fixed(1, 2), { is_login_required: true }), job('x/../1', '変な番号', fixed(1, 2)), job(1, '同じ番号', fixed(1, 2))]));
  assert.deepEqual(cards.map((c) => [c.requestId, c.open, c.budgetMinYen, c.budgetMaxYen]), [['1', true, 10000, null], ['3', false, 1, 2], ['4', false, 1, 2]]);
  assert.throws(() => readCrowdworksBoard('<html></html>'), /頁の形が変わった/);
});
void test('1 件: 本文を読み、依頼者の名前は入らない。手の結果は募集ごとに 1 行', async () => {
  const [card] = readCrowdworksBoard(board([job(1, 'Excelの集計', fixed(10000, 30000))]));
  const posting = postingFromCrowdworksPage(page, card);
  assert.equal(posting.id, 'crowdworks_1'); assert.equal(posting.channel, 'crowdworks'); assert.match(posting.body, /マクロを作って/);
  assert.ok(!JSON.stringify(posting).includes('依頼者の名前'));
  const read = [];
  const out = await createSourcesReadExecutor({ readPage: async (url) => { read.push(url); return url === CROWDWORKS_BOARD_URL ? board([job(1, 'Excelの集計', fixed(10000, 30000))]) : page; } })({ today: '2026-12-24' }, { source: 'crowdworks-jobs' });
  assert.deepEqual(read, [CROWDWORKS_BOARD_URL, 'https://crowdworks.jp/public/jobs/1']);
  assert.equal(out.postings[0].posting, 'crowdworks_1'); assert.equal(out.postings[0].propose, true);
});
void test('読む URL は、公開の一覧と 1 件だけ', async () => {
  for (const url of ['https://crowdworks.jp/proposals/new?job_offer_id=1', 'https://crowdworks.jp/public/jobs/1/../2', 'https://crowdworks.jp.example.com/public/jobs/1']) await assert.rejects(readCrowdworksPublicPage(url, () => assert.fail()), /だけを読めます/);
});
