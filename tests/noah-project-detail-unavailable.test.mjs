import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';

// 仕様書 251 の 3（引き継ぎ書 4.3 の 2 の 4）: Noah の中で頼めない Agent（つなぎ方が setup）の詳細は、
// 名前のすぐ下に「Noah の中では、まだ頼めません。配布元で使えます。」と書き、配布元と Eve への道を出す。
// Eve へのリンクに、Agent の名前は入れない。

const card = { id: 'project-0de568f451e2', feedbackId: 'project-0de568f451e2', name: 'open-receipt', summary: 'Receipts for small groups.', provider: 'happydeveloper',
  host: 'github.com', href: 'https://github.com/happydeveloper/open-receipt', external: true, savedIn: [], sources: [] };

const render = (connection) => {
  const quiet = { default: () => null };
  const ui = screen({ locale: 'ja', modules: {
    './noah-agent-feedback': quiet, './noah-ready-detail': quiet, './noah-training-plugin': quiet, './noah-cloud-agent': quiet,
    './noah-provider-runner': quiet, './noah-registration-status': quiet,
    './noah-art-motion': { useArtEntrance: () => undefined, NoahPinMotion: () => null },
  } });
  return ui.mount('components/noah-project-detail.tsx', { id: card.id, initialDetail: { card, connection } });
};

void test('頼めない Agent の詳細: 名前のすぐ下に 1 行、配布元と Eve への道。Eve の URL に名前は入らない', () => {
  const page = render({ kind: 'setup', importHref: null });
  const text = page.text();
  const line = 'Noah の中では、まだ頼めません。配布元で使えます。';
  assert.equal(text.split(line).length - 1, 1, text);
  assert.ok(text.indexOf(card.name) < text.indexOf(line), '名前の後に書く');
  const links = page.find('a').map((node) => String(node.props.href ?? ''));
  assert.ok(links.includes(card.href), '配布元を開く');
  const eve = links.filter((href) => href.startsWith('/noah/engineering?'));
  assert.equal(eve.length, 1, JSON.stringify(links));
  assert.ok(!eve[0].includes(card.name) && !eve[0].includes(card.id), eve[0]);
});

void test('Noah の中で動く Agent（クラウド）の詳細には、この 1 行を出さない', () => {
  const page = render({ kind: 'cloud', agentId: 'cloud-agent', bundled: false });
  assert.equal(page.text().split('Noah の中では、まだ頼めません').length - 1, 0);
});
