// Noah の暗い表示で、明るい字を白い地に、暗い字を黒い地に出さない（2026-12-27 の画面の測り直しで見つけた形）。
// 1. 殻（components/noah-service-shell.module.css）が決めていない変数に、白い控えを付けて、地や字の色に使わない（控えの白が、暗い表示でも出る）。
// 2. 殻の --os-*・--sky-* を画面ごとに上書きする時は、表示モードの変数（--noah-theme-*）を先に使う。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
const defined = (css) => new Set([...css.matchAll(/(--[\w-]+)\s*:/gu)].map(([, name]) => name));
const shell = defined(read('components/noah-service-shell.module.css'));

void test('a colour variable the Noah shell never sets is not used with a white fallback', () => {
  const found = [];
  for (const file of readdirSync(new URL('../components/', import.meta.url)).filter((name) => /^noah-.*\.module\.css$/u.test(name))) {
    const css = read(`components/${file}`), local = defined(css);
    for (const [, property, name] of css.matchAll(/(?<![-\w])((?:background|color|background-color)|--[\w-]+)\s*:\s*var\((--(?:os|sky|noah-theme)-[\w-]+)\s*,\s*(?:#fff|#ffffff|white)\)/giu))
      if (!shell.has(name) && !local.has(name)) found.push(`${file} ${property}: ${name}`);
  }
  // 詳細の 3 コマの箱は、すぐ下で、暗い表示の地を自分で決めている。リンクのページの設定は、その変数を決めているプロフィールの中だけに出る。
  assert.deepEqual(found.sort(), ['noah-detail-top.module.css background: --noah-theme-bg', 'noah-link-page-editor.module.css color: --noah-theme-bg']);
  assert.match(read('components/noah-profile.module.css'), /--noah-theme-bg: #130e10/u);
  assert.match(read('components/noah-detail-top.module.css'), /\[data-theme="dark"\]\) \.frame \{ background: #1b1b1b/u);
});

void test('My Agents and the combinations pages take their text, line and panel colours from the display mode', () => {
  for (const file of ['components/noah-my.module.css', 'app/noah/engineering/combinations/eve-combinations.module.css']) {
    const [block] = read(file).split('}');
    for (const [, name, value] of block.matchAll(/(--(?:os|sky)-(?:text|muted|line|panel)):\s*([^;]+);/gu)) assert.match(value, /^var\(--noah-theme-/u, `${file} ${name}`);
    assert.match(block, /--os-text:/u, file);
  }
});
