// 最初から暗い背景（docs/noah/spec-250-first-look.md の 4.1）。Noah の頁は、JavaScript が動く前の最初の HTML の時点で、暗い地にする。
// 明るい表示を選んだ人は、同じ HTML の小さな script が html に印を付けて、白い地にする。殻が描かれた後は、殻が印を今の値に合わせる。
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const layout = source('app/noah/layout.tsx');
const css = layout.match(/const NOAH_FIRST_PAINT_STYLE = '([^']+)'\s*\+\s*'([^']+)'/)?.slice(1).join('') ?? '';

void test('app/noah/layout.tsx は、子より先に <style> と <script> を出す（href と precedence を付けない）', () => {
  const body = layout.slice(layout.indexOf('export default function Layout'));
  const style = body.indexOf('<style dangerouslySetInnerHTML={{ __html: NOAH_FIRST_PAINT_STYLE }} />');
  const script = body.indexOf('<script dangerouslySetInnerHTML={{ __html: NOAH_FIRST_PAINT_SCRIPT }} />');
  const children = body.indexOf('<NoahLocaleProvider>');
  assert.ok(style > 0 && style < script && script < children, '<style> → <script> → 子 の順');
  assert.doesNotMatch(body.slice(0, children), /precedence|href=/);
});

void test('暗い地と、明るい表示を選んだ人の白い地', () => {
  assert.equal(css, 'html,body{background:#080808;color-scheme:dark}html[data-noah-appearance="light"],html[data-noah-appearance="light"] body{background:#ffffff;color-scheme:light}');
});

void test('script は、表示の保存先（components/noah-appearance.tsx と同じ鍵）が light の時だけ印を付け、保存先が使えなくても落ちない', () => {
  const key = layout.match(/const NOAH_APPEARANCE_STORAGE_KEY = '([^']+)';/)?.[1];
  assert.equal(key, source('components/noah-appearance.tsx').match(/const key = '([^']+)';/)?.[1], '殻と同じ鍵');
  const template = layout.match(/const NOAH_FIRST_PAINT_SCRIPT = (`[^`]+`);/)?.[1];
  const script = runInContext(template, createContext({ NOAH_APPEARANCE_STORAGE_KEY: key, JSON }));
  const run = (storage) => {
    const root = { dataset: {} };
    runInContext(script, createContext({ localStorage: storage, document: { documentElement: root } }));
    return root.dataset.noahAppearance;
  };
  const saved = (value) => ({ getItem: (name) => (name === key ? value : null) });
  assert.equal(run(saved('light')), 'light');
  assert.equal(run(saved('dark')), undefined);
  assert.equal(run(saved(null)), undefined);
  assert.equal(run({ getItem: () => { throw Error('blocked'); } }), undefined);
});

void test('殻は、html の印を今の表示に合わせ、Noah を離れる時に外す', () => {
  const shell = source('components/noah-shell.tsx');
  assert.match(shell, /if \(!root\) return;\s*root\.dataset\.noahAppearance = appearance;\s*return \(\) => \{ delete root\.dataset\.noahAppearance; \};\s*\}, \[appearance\]\);/);
});
