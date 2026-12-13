import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { startNoahMascotWalk } from '../lib/noah-mascot-walk.ts';

void test('the walk sheets contain two rows of sixteen transparent poses', () => {
  for (const [name, frameWidth, frameHeight] of [['byakko', 112, 108], ['eve', 152, 184]]) {
    const bytes = readFileSync(new URL(`../public/noah/mascots/${name}-walk.png`, import.meta.url));
    assert.equal(bytes.readUInt32BE(16), 16 * frameWidth);
    assert.equal(bytes.readUInt32BE(20), 2 * frameHeight);
    assert.equal(bytes[25], 6);
  }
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
      const elements = [{ style: {}, hidden: true }, { style: {}, hidden: true }];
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
            const match = el.style.transform.match(/^translate3d\(([^,]+)px, ([^,]+)px, 0\) scaleX\((-?1)\)$/);
            assert.ok(match);
            const [, x, y, direction] = match.map(Number);
            assert.ok(!el.hidden && x >= 0 && y >= 0);
            assert.ok(x + parseFloat(el.style.width) <= width);
            assert.ok(y + parseFloat(el.style.height) <= height);
            positions[i].add(Math.round(x));
            turns[i].add(direction);
            poses[i].add(el.style.backgroundPosition.split(' ')[0]);
          }
        }
        for (const i of [0, 1]) {
          assert.ok(positions[i].size > width / 5);
          assert.equal(turns[i].size, 2);
          assert.equal(poses[i].size, 16);
        }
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
    }
  } finally {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
