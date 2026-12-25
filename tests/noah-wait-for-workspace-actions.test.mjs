// 引き継ぎ書 4.3 の 2 の 8（仕様書 251 の 2）: 押した時の操作 2 つ（困りごとの「消えた・消えなかった」の記録、詳細の「接続の準備」）は、
// 保存先がまだの時は、保存先ができるまで送らない。できた後に 1 回だけ送る。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evePainCards } from '../lib/eve-pain-intake.ts';
import { NOAH_PAIN_EXAMPLES } from '../lib/noah-pain-words.ts';
import { screen } from './fixtures/noah/screen.mjs';
import * as painIntake from '../lib/eve-pain-intake.ts';
import * as engineeringEve from '../lib/noah-engineering-eve.ts';
import * as partCards from '../lib/noah-part-cards.ts';
import * as painWords from '../lib/noah-pain-words.ts';
import * as localSpeech from '../lib/mini-local-speech.ts';

const cards = evePainCards(JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards);

function gate() {
  let release;
  const started = new Promise((resolve) => { release = resolve; });
  return { started, release, modules: {
    './noah-browser-ready': { useNoahBrowserReady: () => false },
    '@/lib/noah-browser-start': { noahBrowserStarted: () => started },
  } };
}

void test('困りごとの「消えた」は、保存先ができるまで送らず、できた後に送る', async () => {
  const g = gate();
  const ui = screen({ fetch: async ({ url }) => url === '/api/noah/profile' ? { body: { ownerScope: 'owner-v1:test' } } : { body: {} }, modules: {
    '@/lib/eve-pain-intake': painIntake, '@/lib/noah-engineering-eve': engineeringEve, '@/lib/noah-part-cards': partCards,
    '@/lib/noah-pain-words': painWords, '@/lib/mini-local-speech': localSpeech, ...g.modules,
  } });
  const page = ui.mount('components/noah-pain-entrance.tsx', { cards });
  await page.click(NOAH_PAIN_EXAMPLES[0]);
  const pressing = page.click('消えた');
  await page.flush();
  assert.equal(ui.calls.length, 0, '保存先の前には送らない');
  g.release(); await pressing; await page.flush();
  // 記録の枠を出した時の epoch も、保存先ができた後に 1 回だけ読む（R-noah-data-commons-13）。送るのは、その後の 1 回。
  const calls = ui.calls.map((call) => `${call.method ?? 'GET'} ${call.url}`);
  assert.deepEqual([...calls].sort((a, b) => a.localeCompare(b)), ['GET /api/noah/pain-ledger?view=mine', 'GET /api/noah/profile', 'POST /api/noah/pain-ledger']);
  assert.equal(calls.at(-1), 'POST /api/noah/pain-ledger');
});

void test('詳細の「接続の準備」は、保存先ができるまで送らず、できた後に 1 回送る', async () => {
  const g = gate();
  const ui = screen({ fetch: async () => ({ status: 503, body: { error: 'x' } }), modules: { './noah-work-list': { default: () => null }, ...g.modules } });
  const page = ui.mount('components/noah-provider-runner.tsx', { projectId: 'project-1' });
  const pressing = page.click('使う');
  await page.flush();
  assert.equal(ui.calls.length, 0, '保存先の前には送らない');
  g.release(); await pressing; await page.flush();
  assert.equal(ui.calls.filter((call) => call.url.startsWith('/api/noah/provider?project=project-1')).length, 1);
});
