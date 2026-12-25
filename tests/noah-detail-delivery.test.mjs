// 掲載中の Agent の詳細は、どの見本（a〜d）でも、つなぐ前に「何がどこに届くか」を一番上の箱に出す
// （docs/precedents/rulings/noah-market-position.md の W-noah-market-position-1、R-noah-market-position-01）。
import assert from 'node:assert/strict';
import test from 'node:test';
import { NOAH_DETAIL_TOP_SAMPLES } from '../lib/noah-detail-top.ts';
import { screen } from './fixtures/noah/screen.mjs';
import { MARKET_MODULES, marketDetail } from './fixtures/noah/market-detail.mjs';

const NOW = Date.UTC(2026, 11, 25, 3);
async function open(sample, extra = {}, locale) {
  const detail = marketDetail(true, { pin: { title: 'Market Agent', give: '駅の名前', get: '次の電車', scene: 'sort' }, ...extra });
  const ui = screen({ now: NOW, locale, modules: MARKET_MODULES, fetch: async ({ url }) => url.startsWith('/api/noah/intake?') ? { body: detail } : { status: 404, body: { error: '見つかりません。' } } });
  const page = ui.mount('components/noah-ready-detail.tsx', { id: detail.id, initialDetail: detail, top: sample });
  await page.flush();
  return page;
}

void test('every top sample a to d shows what arrives and where, inside the top box and before the connect button', async () => {
  assert.deepEqual([...NOAH_DETAIL_TOP_SAMPLES], ['a', 'b', 'c', 'd']);
  for (const sample of NOAH_DETAIL_TOP_SAMPLES) {
    const page = await open(sample);
    const box = page.nodes().find((node) => node.props['data-noah-detail-top']);
    assert.equal(box.props['data-noah-detail-top'], sample);
    const inside = page.nodes(box);
    const lines = inside.filter((node) => node.props['data-noah-delivery']);
    assert.equal(lines.length, 1, sample);
    assert.deepEqual(page.nodes(lines[0]).filter((node) => node.type === 'dt').map((node) => page.text(node)), ['届くものの例', '受け取る場所'], sample);
    for (const value of page.nodes(lines[0]).filter((node) => node.type === 'dd')) assert.ok(page.text(value).trim(), sample);
    const connect = inside.find((node) => node.type === 'button' && ['接続', '開ける'].includes(page.text(node))); // 見本 c のボタンは「開ける」
    assert.ok(connect, sample);
    assert.ok(inside.indexOf(lines[0]) < inside.indexOf(connect), `${sample}: つなぐ前に読める`);
  }
});

void test('when the listing does not say what arrives, the line says it is unconfirmed instead of inventing something', async () => {
  for (const sample of NOAH_DETAIL_TOP_SAMPLES) {
    const page = await open(sample, { summary: '', pin: undefined });
    const [line] = page.nodes().filter((node) => node.props['data-noah-delivery']);
    assert.ok(line, sample);
    // 例が無い時の文は「まだ分からない」（審議の記録 noah-detail の W-1。前は「形式は未確認です」）。作り話を出さない事を見る。
    assert.match(page.text(line), /まだ分からない/u, sample);
  }
  const english = await open('a', {}, 'en');
  assert.doesNotMatch(english.text(english.nodes().find((node) => node.props['data-noah-delivery'])).replace('駅の名前', '').replace('次の電車', ''), /[\u3040-\u30ff]/u);
});
