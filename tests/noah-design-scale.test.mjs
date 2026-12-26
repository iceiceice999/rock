import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { eachDeclaration, SCALE, scaleCss, scaleValue, scopeFiles, unknownColors } from '../scripts/noah-design-scale.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

void test('余白・字・角・太さ・字の間を、いちばん合う段へそろえる', () => {
  for (const [property, value, want] of [
    ['padding', '10px 14px', '12px 16px'],
    ['margin', '0 -14px', '0 -16px'],
    ['gap', '.45rem', '.5rem'],
    ['font-size', '12px', '13px'],
    ['font-size', '10px', '11px'],
    ['font-size', '0.875rem', '0.9375rem'],
    ['font-size', 'clamp(24px, 4vw, 38px)', 'clamp(22px, 4vw, 40px)'],
    ['font', '650 14px/1.5 Georgia, serif', '600 15px/1.5 Georgia, serif'],
    ['border-radius', '99px', '999px'],
    ['border-radius', '18px 18px 18px 4px', '20px 20px 20px 4px'],
    ['font-weight', '650', '600'],
    ['letter-spacing', '.14em', 'normal'],
    ['padding-inline-end', '36px', '40px'],
    ['padding', '10px 42px 10px 14px', '12px 48px 12px 16px'],
  ]) assert.equal(scaleValue(property, value), want, `${property}: ${value}`);
});

void test('余白ではない数は動かさない: 画面の幅の計算、ヘッダーの高さ、線、em、0', () => {
  for (const [property, value] of [
    ['margin', 'calc(100% - 40px)'],
    ['padding-top', 'calc(var(--noah-detail-header-height, 72px) + 16px)'],
    ['padding-inline', 'max(16px, calc((100vw - 1152px) / 2))'],
    ['scroll-margin-top', '90px'],
    ['padding', '1px 2px'],
    ['padding-inline-start', '1.2em'],
    ['font-size', '0'],
    ['font', 'inherit'],
    ['border-radius', '50%'],
    ['letter-spacing', '-.045em'],
    ['width', '37px'],
  ]) assert.equal(scaleValue(property, value), value, `${property}: ${value}`);
});

void test('段の値は、もう一度そろえても変わらない', () => {
  for (const { px } of SCALE.space.steps) assert.equal(scaleValue('padding', `${px}px`), `${px}px`);
  for (const { px } of SCALE.text.steps) assert.equal(scaleValue('font-size', `${px}px`), `${px}px`);
  for (const { px } of SCALE.radius.steps) assert.equal(scaleValue('border-radius', `${px}px`), `${px}px`);
  for (const { value } of SCALE.weight.steps) assert.equal(scaleValue('font-weight', String(value)), String(value));
});

void test('注釈・文字列・url の中は読まず、入れ子の規則は読む', () => {
  const css = '/* padding: 5px; */\n.a { background: url(data:image/svg+xml;padding:5px); content: "a;padding:5px"; }\n@media (max-width: 600px) { .b { padding: 7px; .c & { gap: 5px } } }\n';
  const { findings, css: next } = scaleCss(css);
  assert.deepEqual(findings.map(({ property, value, want, line }) => [property, value, want, line]), [['padding', '7px', '8px', 3], ['gap', '5px', '4px', 3]]);
  assert.equal(next, css.replace('padding: 7px', 'padding: 8px').replace('gap: 5px', 'gap: 4px'));
});

void test('Noah と Eve の画面は、全部が段の中で、使われていない例外が無い', () => {
  const used = new Set(); const files = scopeFiles();
  assert.ok(files.length > 150, `見た CSS が少なすぎる: ${files.length}`);
  const outside = files.flatMap((path) => { const result = scaleCss(read(path), path); result.used.forEach((item) => used.add(item)); return result.findings.map(({ line, property, value, want }) => `${path}:${line} ${property}: ${value} → ${want}`); });
  assert.deepEqual(outside, [], 'npm run noah:design:fix で直る');
  assert.deepEqual(SCALE.exceptions.filter((item) => !used.has(item)), []);
  for (const item of SCALE.exceptions) assert.ok(item.why?.length > 5, `${item.file} の例外に理由が無い`);
});

void test('DESIGN.md の数字は、検査が使う表と同じ', () => {
  const design = read('DESIGN.md').split('---')[1];
  const list = (name) => [...design.slice(design.indexOf(`\n${name}:`)).split(/\n(?=[a-z]+:)/)[1].matchAll(/^ {2}"?([\w-]+)"?: "?(\d+)px/gm)].map(([, key, px]) => [key, Number(px)]);
  assert.deepEqual(list('spacing'), SCALE.space.steps.map(({ name, px }) => [name, px]));
  assert.deepEqual(list('rounded').filter(([key]) => !['hairline', 'bar', 'tail'].includes(key)), SCALE.radius.steps.map(({ name, px }) => [name, px]));
  const sizes = [...design.matchAll(/^ {2}(\w+): \{ fontSize: "(\d+)px"/gm)].map(([, key, px]) => [key, Number(px)]);
  assert.deepEqual(sizes, SCALE.text.steps.map(({ name, px }) => [name, px]));
});

void test('共通の色の名前は、明るい・暗いの両方に値があり、無い名前をどの画面も使っていない', () => {
  const shell = read('components/noah-service-shell.module.css'); const defined = { light: new Set(), dark: new Set() };
  eachDeclaration(shell, ({ property, selector }) => {
    if (!property.startsWith('--noah-theme-')) return;
    if (selector === '.shell') defined.light.add(property);
    if (selector === '.shell[data-theme="dark"]') defined.dark.add(property);
  });
  assert.ok(defined.light.size >= 9);
  assert.deepEqual([...defined.light].sort(), [...defined.dark].sort(), '片方の表示だけに色があると、白い地に白い字になる');
  assert.deepEqual(unknownColors(), [], '使える名前は DESIGN.md の Colors の表');
  assert.deepEqual(unknownColors(['x.css'], () => '.a { color: var(--noah-theme-bg, #fff) }'), [{ path: 'x.css', name: '--noah-theme-bg' }]);
});

