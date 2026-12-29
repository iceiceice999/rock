// avoado.si のホームの入口（components/os-home-entry.tsx）。1 回押しの設定を渡し、行き先が決まるまでホームを描かない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import * as eveHref from '../lib/eve-home-href.ts';
import { screen } from './fixtures/noah/screen.mjs';
import * as osEntry from '../lib/os-entry.ts';

const homeModules = {
  '@/lib/os-entry': osEntry, '@/lib/eve-home-href': eveHref,
  '@/components/noah-shell': { default: ({ children }) => ['殻', children] },
  '@/components/noah-home': { default: () => 'ホーム' },
  '@/components/noah-standing-pump': { default: () => null },
};

void test('設定を渡し、開くまで待ってから、殻とホームを描く。通信はしない', async () => {
  for (const config of [{ open: false, extensionId: null }, { open: true, extensionId: null }]) {
    const given = [], ui = screen({ modules: {
      ...homeModules, '@/lib/eve-one-tap-server': { eveOneTapConfig: () => config },
      '@/components/eve-one-tap': { EveOneTapProvider: ({ value, children }) => { given.push(value); return children; } },
    } });
    const page = ui.mount('components/os-home-entry.tsx');
    assert.equal(page.find('script').length, 0);
    assert.match(page.text(), /Noahを開いています/u); assert.doesNotMatch(page.text(), /ホーム/u);
    await page.tick(20);
    assert.equal(page.text(), '殻ホーム');
    assert.ok(given.every(value => value === config)); assert.equal(ui.calls.length, 0);
  }
});

void test('初期 HTML からエヴァへ移動し、招待やログイン後の戻り先を守る', () => {
  const ui = screen({ modules: {
    ...homeModules, '@/lib/eve-one-tap-server': { eveOneTapConfig: () => ({ open: false }) },
    '@/components/eve-one-tap': { EveOneTapProvider: () => null },
  } });
  const page = ui.mount('components/os-home-entry.tsx', { eveHome: true });
  const [script] = page.find('script');
  const entries = ['/', '/os', '/os/', '/noah', '/noah/'];
  for (const path of [...entries, '/?code=x&state=y', '/#community=example&invite=x', '/#timeline', '/os?device=x',
    '/noah?view=discover', '/noah?project=example', '/noah#noah-results', '/noah/engineering', '/eye/noah']) {
    const location = new URL(path, 'https://avoado.si');
    const visits = [];
    location.replace = destination => visits.push(destination);
    runInNewContext(script.props.dangerouslySetInnerHTML.__html, { location });
    assert.deepEqual(visits, entries.includes(path) ? ['/noah/engineering'] : [], path);
    assert.equal(visits[0] ?? null, osEntry.osEntryRedirect(location.pathname, location.search, location.hash, true), path);
  }
});
