// 止まった Eve の絵の部品（W-eve-character-1）。Agent を作る画面のトラとは、本人が選ぶまで替えない（tests/noah-engineering-eve.test.mjs）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { screen } from './fixtures/noah/screen.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const figure = (props) => screen().mount('components/noah-eve-figure.tsx', props);
const roots = (page) => page.nodes().filter((node) => node.props?.['data-eve-figure'] !== undefined);

void test('絵は 1 つだけ。名前を渡した時だけ読み上げ、渡さない時は飾り', () => {
  const named = figure({ label: 'Eve' });
  assert.equal(named.find('img').length, 1);
  assert.equal(named.find('img')[0].props.alt, '', '中の絵で、名前を 2 回読み上げない');
  const [root] = roots(named);
  assert.deepEqual([root.props.role, root.props['aria-label'], root.props['aria-hidden']], ['img', 'Eve', undefined]);
  const [plain] = roots(figure({ size: 'band' }));
  assert.deepEqual([plain.props.role, plain.props['aria-label'], plain.props['aria-hidden']], [undefined, undefined, true]);
});

void test('絵はホームの Eve と同じファイル。読めない時は、場所を空けない', async () => {
  const page = figure({ label: 'Eve' });
  const [image] = page.find('img');
  assert.ok(read('components/noah-home-mascots.module.css').includes(image.props.src));
  image.props.onError();
  await page.flush();
  assert.equal(roots(page).length, 0);
});
