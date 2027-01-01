import assert from 'node:assert/strict';
import test from 'node:test';
import * as marketTerms from '../lib/eve-market-terms.ts';
import * as marketCompare from '../lib/eve-market-compare.ts';
import { screen } from './fixtures/noah/screen.mjs';

const mountMarket = () => screen({ modules: {
  '@/lib/eve-market-terms': marketTerms,
  '@/lib/eve-market-compare': marketCompare,
} });

void test('辞書の検索語だけをリンクにし、表示や入力では外部へ送らない', () => {
  const app = mountMarket();
  const view = app.mount('components/eve-market-search.tsx', { text: '田中様の表を整理して翻訳' });
  const links = view.find('a');
  assert.equal(links.length, 6);
  for (const { props } of links) {
    const url = new URL(props.href);
    assert.ok(['https://github.com/search', 'https://so.gitee.com/'].includes(url.origin + url.pathname));
    assert.ok(!decodeURIComponent(props.href).includes('田中'));
    assert.equal(props.referrerPolicy, 'no-referrer');
    assert.match(props.rel, /noopener/);
  }
  assert.equal(new URL(links[2].props.href).searchParams.get('q'), '电子表格 数据清洗');
  assert.equal(app.mount('components/eve-market-search.tsx', { text: '田中様へ' }).find('a').length, 0);
  assert.equal(app.calls.length, 0);
  assert.equal(app.visits.length, 0);
});

void test('それぞれの利用条件を確認して手取りを比べる。入力を消せば差額も消える', async () => {
  const app = mountMarket();
  const view = app.mount('components/eve-market-search.tsx', { text: '商品説明を書いて' });
  const inputs = (type) => view.find('input').filter((node) => node.props.type === type);
  for (const [index, value] of ['100', '10', '150', '15000', '1000', '1'].entries()) {
    await view.change(inputs('text')[index], value);
  }
  assert.doesNotMatch(view.text(), /手取りが|13,500円/);
  for (const index of [0, 1]) {
    assert.doesNotMatch(view.text(), /手取りが/);
    inputs('checkbox')[index].props.onChange({ target: { checked: true } });
    view.render();
  }
  assert.match(view.text(), /仕事Bの手取りが500円/);
  await view.change(inputs('text')[1], '');
  assert.doesNotMatch(view.text(), /手取りが/);
  assert.equal(app.calls.length, 0);
});
