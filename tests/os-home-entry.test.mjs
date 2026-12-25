// avoado.si のホームの入口（components/os-home-entry.tsx）。1 回押しの設定を渡し、行き先が決まるまでホームを描かない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as osEntry from '../lib/os-entry.ts';

void test('設定を渡し、開くまで待ってから、殻とホームを描く。通信はしない', async () => {
  for (const config of [{ open: false, extensionId: null }, { open: true, extensionId: null }]) {
    const given = [], ui = screen({ modules: {
      '@/lib/os-entry': osEntry, '@/lib/eve-one-tap-server': { eveOneTapConfig: () => config },
      '@/components/eve-one-tap': { EveOneTapProvider: ({ value, children }) => { given.push(value); return children; } },
      '@/components/noah-shell': { default: ({ children }) => ['殻', children] }, '@/components/noah-home': { default: () => 'ホーム' }, '@/components/noah-standing-pump': { default: () => null },
    } });
    const page = ui.mount('components/os-home-entry.tsx');
    assert.match(page.text(), /Noahを開いています/u); assert.doesNotMatch(page.text(), /ホーム/u);
    await page.tick(20);
    assert.equal(page.text(), '殻ホーム');
    assert.ok(given.every(value => value === config)); assert.equal(ui.calls.length, 0);
  }
});
