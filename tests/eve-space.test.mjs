import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { galleryFrame, previewSpace, withSpace } from '../scripts/eve-space.mjs';
import { scenes } from '../scripts/eve-space-art.mjs';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const colorEscape = /\[[0-9;]*m/u;

function stream({ tty = true, columns = 80, rows = 24, colorDepth = 24 } = {}) {
  const chunks = [];
  const value = Object.assign(new EventEmitter(), {
    isTTY: tty,
    columns,
    rows,
    writableNeedDrain: false,
    getColorDepth: () => colorDepth,
    chunks,
    write(value) {
      chunks.push(String(value));
      return true;
    },
  });
  Object.defineProperty(value, 'text', { get: () => chunks.join('') });
  return value;
}

function io({ tty = true, env = {}, columns = 80, rows = 24, colorDepth = 24 } = {}) {
  return Object.assign(new EventEmitter(), {
    stdin: stream({ tty }),
    stdout: stream({ tty, columns, rows, colorDepth }),
    stderr: stream({ tty, columns, rows, colorDepth }),
    env: { ...env },
    exitCode: undefined,
  });
}

void test('galleryFrame renders the six named scenes, progress, completion, and row bounds', () => {
  const picks = Object.keys(scenes);
  const running = galleryFrame(picks, 0.5, 1.25, { columns: 80, rows: 24 });
  const done = galleryFrame(picks, 1, 5.5, { columns: 80, rows: 24 });

  assert.equal(running.length, 24);
  assert.equal(done.length, 24);
  for (const title of Object.values(scenes)) {
    assert.ok(running.some(line => line.includes(title)), title);
  }
  assert.ok(running.some(line => line.includes('50%')));
  assert.ok(done.some(line => line.includes('✓ done')));
  assert.ok(running.every(line => line.length <= 80));
  assert.doesNotMatch(running.join('\n'), colorEscape);
});

void test('galleryFrame falls back to compact rows when the terminal is short or narrow', () => {
  const picks = ['moon', 'black-hole', 'landing'];
  for (const options of [
    { columns: 80, rows: 4 },
    { columns: 12, rows: 24 },
    { columns: 4, rows: 2 },
  ]) {
    const frame = galleryFrame(picks, 0.25, 0.3, options);
    assert.ok(frame.length <= options.rows, JSON.stringify(options));
    assert.ok(frame.every(line => line.length <= options.columns), JSON.stringify(options));
  }
});

void test('previewSpace writes a plain list for non-TTY operation', async () => {
  const f = io({ tty: false });
  await previewSpace([], f);

  assert.equal(f.stderr.text, '');
  assert.deepEqual(f.stdout.text.trimEnd().split('\n'), Object.entries(scenes).map(([id, title]) =>
    `${title}  (EVE_SPACE=${id})`));
});

void test('withSpace keeps non-TTY progress compatible with a JSON caller', async () => {
  const f = io({ tty: false });
  const result = await withSpace('moon', '制作', async controls => {
    controls.progress(1, 2);
    controls.log('working');
    return { ok: true, progress: '1/2' };
  }, value => value.ok ? 'done' : 'error', f);

  f.stdout.write(JSON.stringify(result) + '\n');
  assert.equal(f.stdout.text, '{"ok":true,"progress":"1/2"}\n');
  assert.equal(f.stderr.text, 'working\n');
  assert.doesNotMatch(f.stderr.text, /✓ 完了/u);
  assert.doesNotMatch(f.stderr.text, colorEscape);
});

void test('EVE_SPACE=off and CI/TERM=dumb disable the animated surface', async () => {
  for (const env of [{ EVE_SPACE: 'off' }, { CI: '1' }, { TERM: 'dumb' }]) {
    const f = io({ env });
    const result = await withSpace('moon', '制作', async controls => {
      controls.progress(1, 2);
      return 'result';
    }, () => 'done', f);

    assert.equal(result, 'result');
    assert.equal(f.stderr.text, '');
  }
});

void test('EVE_SPACE=plain shows the title without an animated progress frame', async () => {
  const f = io({ env: { EVE_SPACE: 'plain' } });
  const result = await withSpace('moon', '制作', async () => {
    await wait(340);
    return 'ok';
  }, () => 'done', f);

  assert.equal(result, 'ok');
  assert.match(f.stderr.text, /制作…/u);
  assert.match(f.stderr.text, /✓ 完了/u);
  assert.doesNotMatch(f.stderr.text, /%/u);
});

void test('NO_COLOR removes color codes while retaining completion state', async () => {
  const f = io({ env: { NO_COLOR: '1' } });
  const result = await withSpace('moon', '制作', async controls => {
    controls.progress(1, 2);
    await wait(340);
    return 'ok';
  }, () => 'done', f);

  assert.equal(result, 'ok');
  assert.match(f.stderr.text, /1\/2\s+50%/u);
  assert.match(f.stderr.text, /✓ 完了/u);
  assert.doesNotMatch(f.stderr.text, colorEscape);
});

void test('progress and pause redraw safely, and log clears the current card', async () => {
  const f = io();
  const result = await withSpace('moon', '制作', async controls => {
    controls.progress(1, 2);
    await wait(320);
    const paused = await controls.pause(async () => {
      await wait(10);
      return 'resumed';
    });
    controls.log('途中の記録');
    return paused;
  }, () => 'review', f);

  assert.equal(result, 'resumed');
  assert.match(f.stderr.text, /1\/2\s+50%/u);
  assert.match(f.stderr.text, /途中の記録\n/u);
  assert.match(f.stderr.text, /要確認/u);
  assert.ok(f.stderr.text.includes('\x1b[2K'));
});

void test('failure outcomes never print a success completion label', async () => {
  const f = io();
  const result = await withSpace('moon', '制作', async () => {
    await wait(340);
    return { failed: true };
  }, () => 'error', f);

  assert.deepEqual(result, { failed: true });
  assert.match(f.stderr.text, /停止/u);
  assert.doesNotMatch(f.stderr.text, /✓ 完了/u);
});

void test('a thrown failure is rethrown and still cannot become done', async () => {
  const f = io();
  await assert.rejects(
    withSpace('moon', '制作', async () => {
      await wait(340);
      throw new Error('synthetic failure');
    }, undefined, f),
    /synthetic failure/u,
  );

  assert.match(f.stderr.text, /停止/u);
  assert.doesNotMatch(f.stderr.text, /✓ 完了/u);
});

void test('previewSpace clears on SIGINT and reports cancellation instead of done', async () => {
  const f = io();
  const running = previewSpace(['moon'], f);
  await wait(340);
  f.emit('SIGINT');
  await running;

  assert.equal(f.exitCode, 130);
  assert.doesNotMatch(f.stderr.text, /✓ done/u);
  assert.ok(f.stderr.text.includes('\x1b[2K'));
});
