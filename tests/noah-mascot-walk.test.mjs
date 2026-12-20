import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { startNoahMascotWalk } from '../lib/noah-mascot-walk.ts';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';
import { screen } from './fixtures/noah/screen.mjs';

void test('the walk sheets contain two rows of sixteen transparent poses', () => {
  for (const [name, frameWidth, frameHeight] of [['byakko', 112, 108], ['eve', 152, 184]]) {
    const bytes = readFileSync(new URL(`../public/noah/mascots/${name}-walk.png`, import.meta.url));
    assert.equal(bytes.readUInt32BE(16), 16 * frameWidth);
    assert.equal(bytes.readUInt32BE(20), 2 * frameHeight);
    assert.equal(bytes[25], 6);
  }
});

void test('Eve opens a public consultation and Silva shows the supplied timeline details', async () => {
  const card = { id: 'test-catalog', name: 'Catalog Agent', summary: 'Published description',
    summaryJa: '一覧の説明', host: 'catalog.example', href: '/noah/agents/test-catalog' };
  let opened = false;
  const view = screen({ hostElement: (type, props) => type === 'dialog' ? {
    showModal() { opened = true; }, close() { opened = false; props.onClose(); },
  } : null }).mount('components/noah-home-mascots.tsx', {
    eraParam: null, cards: [card], loading: false, loadingMore: false,
  });
  await view.tick(1500);
  const eveHref = view.find('a', 'Eve')[0].props.href;
  assert.equal(mainPageStatus(new URL(eveHref, 'https://avoado.si').pathname), 200);
  assert.equal(eveHref, '/noah/engineering');
  const silva = view.find('button', 'シルバ')[0];
  assert.equal(silva.props['aria-label'], 'シルバとタイムラインの銘柄を見る');
  await view.press(silva);
  assert.equal(opened, true);
  const dialog = view.find('dialog')[0];
  assert.match(view.text(dialog), /タイムラインの銘柄.*Catalog Agent.*一覧の説明.*catalog\.example/);
  assert.equal(view.find('a', 'Catalog Agent')[0].props.href, card.href);
  assert.equal(view.find('a', 'Agent会社のタイムライン')[0].props.href, '/noah?tab=companies#timeline');
  await view.press(view.find('button').find(button => button.props['aria-label'] === '閉じる'));
  assert.equal(opened, false);
  assert.doesNotMatch(view.text(), /Catalog Agent/);
});

void test('both walkers stay inside the home layer, turn, and stop in a hidden tab', () => {
  const originals = new Map();
  const listeners = new Map();
  let queued;
  const fakeDocument = {
    hidden: false,
    addEventListener(type, callback) { listeners.set(type, callback); },
    removeEventListener(type) { listeners.delete(type); },
  };
  const globals = {
    document: fakeDocument,
    requestAnimationFrame(callback) { queued = callback; return 1; },
    cancelAnimationFrame() { queued = undefined; },
    ResizeObserver: class { observe() {} disconnect() {} },
  };
  for (const [name, value] of Object.entries(globals)) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }

  try {
    for (const [width, height] of [[390, 510], [1280, 600]]) {
      let focused = false;
      const elements = Array.from({ length: 2 }, () => {
        const sprite = { style: {} };
        return { style: {}, sprite, hidden: true, querySelector: () => sprite, matches: () => focused };
      });
      const layer = {
        clientWidth: width,
        clientHeight: height,
        querySelector: selector => elements[selector.includes('byakko') ? 0 : 1],
      };
      const stop = startNoahMascotWalk(layer);
      try {
        const turns = elements.map(() => new Set());
        const poses = elements.map(() => new Set());
        const positions = elements.map(() => new Set());
        for (let frame = 0; frame < 1800; frame++) {
          queued(frame * 1000 / 60);
          for (const [i, el] of elements.entries()) {
            const match = el.style.transform.match(/^translate3d\(([^,]+)px, ([^,]+)px, 0\)$/);
            assert.ok(match);
            const [, x, y] = match.map(Number);
            assert.ok(!el.hidden && x >= 0 && y >= 0);
            assert.ok(x + parseFloat(el.style.width) <= width);
            assert.ok(y + parseFloat(el.style.height) <= height);
            positions[i].add(Math.round(x));
            turns[i].add(el.sprite.style.transform);
            poses[i].add(el.sprite.style.backgroundPosition.split(' ')[0]);
          }
        }
        for (const i of [0, 1]) {
          assert.ok(positions[i].size > width / 5);
          assert.equal(turns[i].size, 2);
          assert.equal(poses[i].size, 16);
        }
        const positionsBeforeFocus = elements.map(el => el.style.transform);
        focused = true;
        queued(1800 * 1000 / 60);
        queued(1801 * 1000 / 60);
        assert.deepEqual(elements.map(el => el.style.transform), positionsBeforeFocus);
        focused = false;
        fakeDocument.hidden = true;
        listeners.get('visibilitychange')();
        assert.equal(queued, undefined);
        fakeDocument.hidden = false;
        listeners.get('visibilitychange')();
        assert.equal(typeof queued, 'function');
      } finally {
        stop();
      }
      assert.equal(queued, undefined);
      assert.equal(listeners.size, 0);
      const stopStill = startNoahMascotWalk(layer, true);
      try {
        assert.equal(queued, undefined);
        assert.ok(elements.every(el => !el.hidden && el.style.transform.startsWith('translate3d(')));
      } finally {
        stopStill();
      }
    }
  } finally {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
