// 作業票 418: avoado.si を Eve のチャットから始める設定と、その下の棚。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eveFirstPaint, osEntryRedirect } from '../lib/os-entry.ts';
import { eveArrived, eveHomeShelfWanted, eveShelfAgents } from '../lib/eve-home.ts';

void test('行き先のない入口はすべて Eve から始まる。Noah の一覧・検索・招待・相談のリンクは保つ', () => {
  assert.equal(osEntryRedirect('/', '', ''), '/noah');
  assert.equal(osEntryRedirect('/noah', '', '', false), null);
  for (const path of ['/', '/os', '/os/', '/noah', '/noah/']) {
    assert.equal(osEntryRedirect(path, '', '', true), '/noah/engineering');
    for (const query of ['?view=discover', '?q=x', '?via=invite', '?package=x', '?tab=tools'])
      assert.equal(osEntryRedirect(path, query, '', true), null);
    for (const hash of ['#work', '#noah-results', '#timeline', '#community=a&invite=b'])
      assert.equal(osEntryRedirect(path, '', hash, true), null);
  }
  for (const path of ['/noah/engineering', '/noah/agents/x', '/os/eve', '/noah/public'])
    assert.equal(osEntryRedirect(path, '', '', true), null);
});

void test('棚は、最初の画面だけに出す。閉じている間は ?home=shelf の時だけ', () => {
  assert.equal(eveHomeShelfWanted({}, false), false);
  assert.equal(eveHomeShelfWanted({}, true), true);
  assert.equal(eveHomeShelfWanted({ home: 'shelf' }, false), true);
  for (const params of [{ step: 'create' }, { mode: 'device' }, { personal: 'list' }, { manage: 'sales' }, { starter: 'work-planner' }])
    assert.equal(eveHomeShelfWanted({ ...params, home: 'shelf' }, true), false);
});

const card = (id, more = {}) => ({ id, name: id, provider: 'p', summary: '', host: null, users: 0, oneTap: true, topic: 'other', shape: 0, savedIn: [], href: `/noah/agents/${id}`, ...more });
void test('棚の 2 段目は、1 回でつながり、Noah の中で頼める物だけ。6 個まで', () => {
  const cards = [card('no', { oneTap: false }), card('small', { instant: 'menu' }), card('intro', { introduced: true }), card('ad', { notice: 'noah-ad' }),
    card('adult', { name: 'NSFW chat' }), card('nowhere', { href: undefined }), ...Array.from({ length: 8 }, (_, i) => card(`ok${i}`, { summaryJa: '説明' }))];
  const shown = eveShelfAgents(cards);
  assert.deepEqual(shown.map(item => item.id), ['ok0', 'ok1', 'ok2', 'ok3', 'ok4', 'ok5']);
  assert.deepEqual(shown[0], { id: 'ok0', name: 'ok0', summaryJa: '説明', topic: 'other', href: '/noah/agents/ok0' });
});

const ask = (id, more = {}) => ({ id, connectionId: 'c', workId: id, state: 'succeeded', mode: 'agent', revision: 1, tool: 'do_it', host: 'h', stopRequested: false, createdAt: 1, updatedAt: 1, result: { text: '# 見出し\n本文', truncated: false, attachments: 0 }, ...more });
void test('届いた物は、受け取った成果だけを新しい順に 3 件。データの原文は見せない', () => {
  const rows = eveArrived([ask('old'), ask('run', { state: 'running', updatedAt: 9 }), ask('bad', { state: 'failed', updatedAt: 9 }), ask('image', { delivery: 'missing_image', updatedAt: 9 }),
    ask('money', { mode: 'revenue', updatedAt: 9 }), ask('empty', { result: undefined, updatedAt: 9 }), ask('json', { updatedAt: 5, result: { text: '{"a":1}' } }),
    ask('long', { updatedAt: 4, result: { text: 'あ'.repeat(80) } }), ask('new', { updatedAt: 3 })]);
  assert.deepEqual(rows.map(row => row.id), ['json', 'long', 'new']);
  assert.equal(rows[0].text, '');
  assert.equal(rows[1].text, `${'あ'.repeat(60)}…`);
  assert.equal(rows[2].text, '見出し');
});

void test('相談が始まったら、棚を隠す', () => {
  assert.match(readFileSync('components/noah-engineering.module.css', 'utf8'), /\.page:not\(:has\(\[data-eve-build-home\]\)\) \.shelf \{ display: none; \}/u);
  assert.match(readFileSync('components/noah-engineering-eve.tsx', 'utf8'), /data-eve-build-home=\{buildLanding/u);
});

void test('Eve から Noah の一覧へ、一覧から新規相談を作らず Eve へ戻れる', async () => {
  const { screen } = await import('./fixtures/noah/screen.mjs');
  const surface = await import('../lib/noah-surface.ts');
  for (const pathname of ['/noah/engineering', '/noah']) {
    const ui = screen({ pathname, modules: { '@/lib/noah-surface': surface } });
    const shell = ui.mount('components/noah-shell.tsx', { mode: 'public', children: '本文' });
    const header = shell.find('header')[0];
    const links = shell.find('a').filter(link => shell.nodes(header).includes(link));
    const target = pathname === '/noah' ? '/noah/engineering' : '/noah?view=discover';
    const link = links.find(item => item.props.href === target);
    assert.ok(link, target);
    if (pathname === '/noah') {
      assert.equal(shell.text(link), 'ėṿė');
      assert.equal(link.props['aria-label'], 'エヴァ');
    } else {
      assert.equal(link.props['aria-label'], 'Agent一覧');
      assert.equal(link.props.prefetch, false, 'a change of account must not reuse a prefetched directory');
      assert.doesNotMatch(shell.text(header), /Noah|Nöah/);
      const current = shell.nodes(header).find(node => node.props['aria-current'] === 'page' && node.type === 'span');
      const logo = shell.nodes(current).find(node => node.props['aria-hidden'] === 'true');
      const reading = shell.nodes(current).find(node => node.props.className === 'sr-only');
      assert.equal(shell.text(logo), 'ėṿė');
      assert.equal(shell.text(reading), 'エヴァ');
      const buttons = shell.nodes(header).filter(node => node.type === 'button');
      const navigation = buttons.find(button => button.props.popoverTarget === 'eve-navigation');
      const panels = shell.nodes(header).filter(node => node.props.popover === 'auto');
      const panel = panels.find(node => node.props.id === 'eve-navigation');
      assert.ok(navigation && panel);
      assert.equal(panels.filter(node => node.props['aria-label'] === 'アカウントメニュー').length, 0);
      assert.deepEqual(shell.nodes(navigation).filter(node => node.type === 'img').map(node => node.props.src), ['/brand/noah-icon-v2.png']);
      assert.ok(!buttons.some(node => node.props['aria-label'] === 'メニュー'));
      const account = () => shell.find('button').find(node => node.props['aria-controls'] === 'eve-account');
      const content = () => shell.find('div').find(node => node.props.id === 'eve-account');
      assert.ok(shell.nodes(panel).includes(account()));
      assert.equal(content().props.hidden, true);
      await shell.press(account());
      assert.equal(account().props['aria-expanded'], true);
      assert.equal(content().props.hidden, false);
      const entries = shell.nodes(content());
      for (const href of ['/noah/preferences', '/noah/manage/cloud?view=profile', '/noah/sns', '/noah/engineering?eveStart=new']) {
        assert.ok(entries.some(node => node.props.href === href), href);
      }
      assert.ok(entries.some(node => node.type === 'select' && node.props['aria-label'] === '言語'));
      await shell.press(account());
      assert.equal(content().props.hidden, true);
    }
    assert.equal(ui.visits.length, 0);
  }
});

void test('Noah に移動したタブでは元の相談だけに戻る。編集や新規相談の指定を引き継がない', async () => {
  const { screen } = await import('./fixtures/noah/screen.mjs');
  const surface = await import('../lib/noah-surface.ts');
  for (const id of ['existing-123', 'bad/route']) {
    let path = '/noah/engineering';
    const ui = screen({ search: '?eveChat=' + id + '&eveStart=new', modules: {
      'next/navigation': { usePathname: () => path }, '@/lib/noah-surface': surface,
    } });
    const open = () => ui.mount('components/noah-shell.tsx', { mode: 'public', children: '本文' });
    const eve = open();
    await eve.tick(20);
    await eve.press(eve.find('a').find(link => link.props.href === '/noah?view=discover'));
    path = '/noah';
    const noah = open();
    await noah.tick(20);
    const target = noah.find('a').find(link => noah.text(link) === 'ėṿė');
    assert.equal(target.props.href, id === 'existing-123' ? '/noah/engineering?eveChat=existing-123' : '/noah/engineering');
  }
});

void test('以前の /noah は一覧を先に描かない。行き先があるときは相談へ転送しない', async () => {
  const { screen } = await import('./fixtures/noah/screen.mjs');
  for (const [pathname, search, hash, opensEve] of [
    ['/noah', '', '', true], ['/noah', '', '#noah-results', false],
    ['/noah', '?view=discover', '', false], ['/noah/engineering', '?eveChat=existing-123', '', false],
  ]) {
    const ui = screen({ pathname, search, modules: { '@/lib/os-entry': { eveFirstPaint, osEntryRedirect } } });
    Object.assign(ui.location(), { pathname, hash });
    const gate = ui.mount('components/os-home-gate.tsx#NoahEntryGate', { children: '本文' });
    if (opensEve) {
      assert.doesNotMatch(gate.text(), /本文/);
      assert.equal(gate.find('script')[0].props.dangerouslySetInnerHTML.__html, eveFirstPaint);
    }
    await gate.tick(30);
    assert.deepEqual(ui.visits, opensEve ? ['/noah/engineering'] : []);
    if (!opensEve) assert.match(gate.text(), /本文/);
  }
});

void test('Noah の詳細から同じ画面内で一覧に戻る操作を起動と取り違えない', async () => {
  const { screen } = await import('./fixtures/noah/screen.mjs');
  let pathname = '/noah/agents/example';
  const ui = screen({ modules: {
    'next/navigation': { usePathname: () => pathname },
    '@/lib/os-entry': { eveFirstPaint, osEntryRedirect },
  } });
  ui.location().pathname = pathname;
  const gate = ui.mount('components/os-home-gate.tsx#NoahEntryGate', { children: '本文' });
  await gate.tick(30);
  pathname = '/noah';
  ui.location().pathname = pathname;
  await gate.tick(30);
  assert.deepEqual(ui.visits, []);
  assert.equal(gate.find('script').length, 0);
  assert.equal(gate.text(), '本文');
});
