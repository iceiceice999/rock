import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, symlinkSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { inspectRockd, inspectDex, inspectAndroid } from '../toolkits/spider-guard/zword-review.mjs';
import { readBuild } from '../scripts/spider-zword-host.mjs';
import { beginComparison, explainComparison } from '../scripts/eve-zword-report.mjs';
import { recordSpiderBuildReview } from '../lib/spider-workflow.ts';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const a = hash('before'),
  b = hash('after'),
  d = hash('comparison');
const inputs = [a, b].map((id) => ({ kind: 'rootfs', source: hash(id), files: [id] }));
function fixture(n = 1) {
  const rows = Array.from({ length: n }, (_, i) => {
    const fn = {
      address: '0x' + i.toString(16),
      name: i === n - 1 ? 'save_counter' : 'DO NOT FOLLOW ME',
    };
    return { class: 'changed', old: fn, new: fn };
  });
  const counts = {
    changed: n,
    matched: n + 1,
    identical: 1,
    added: 0,
    removed: 0,
    unmatched_old: 0,
    unmatched_new: 0,
    ambiguous_groups: 0,
  };
  return (view, offset) => ({
    status: 'complete',
    view,
    diff_id: d,
    old: { binary_id: a },
    new: { binary_id: b },
    counts,
    ...(view === 'summary'
      ? { most_changed: rows.slice(0, 10) }
      : {
          offset,
          total: n,
          next_offset: offset + 64 < n ? offset + 64 : null,
          rows: rows.slice(offset, offset + 64),
        }),
  });
}
void test('collect pages beyond the top ten, expose only fixed hints, keep Work open', async () => {
  const result = inspectRockd(fixture(65), a, b);
  assert.equal(result.counts.changed, 65);
  assert.deepEqual(result.testGroups, ['persistence']);
  const report = await explainComparison(beginComparison(), inputs, result, 17);
  assert.match(report.eve.text, /再起動時のカウンター/);
  assert.doesNotMatch(JSON.stringify(report), /DO NOT FOLLOW ME/);
  assert.equal(report.work.record.command.transport, 'terminal');
  assert.equal(report.work.record.command.outcome, 'needs_review');
  assert.equal(report.work.status, 'active');
  assert.equal(report.eve.evaluated, false);
  assert.equal(report.jev, 'not_evaluated');
  assert.equal(report.releaseApproved, false);
  assert.equal(report.deviceTested, false);
});
void test('partial with a valid evidence reference still needs review', async () => {
  const result = inspectRockd(
    (...args) => ({ ...fixture()(...args), status: 'partial', partial: ['raw private text'] }),
    a,
    b,
  );
  assert.equal(result.diffId, d);
  const review = await explainComparison(beginComparison(), inputs, result, 5);
  assert.equal(review.eve.status, 'review');
  assert.doesNotMatch(JSON.stringify(review), /raw private/);
});
void test('Eve compares actual subjects against both input records', async () => {
  const result = inspectRockd(fixture(), a, b);
  await assert.rejects(explainComparison(beginComparison(), [...inputs].reverse(), result, 1));
  await assert.rejects(explainComparison(beginComparison(), inputs, { ...result, subjects: null }, 1));
});
void test('an ambiguous match remains limited even if the command completed', () => {
  const response = fixture(0);
  const result = inspectRockd(
    (v, i) => {
      const r = response(v, i);
      Object.assign(r.counts, { unmatched_old: 1, unmatched_new: 1, ambiguous_groups: 1 });
      if (v === 'unmatched')
        Object.assign(r, { total: 1, rows: [{ old: [{ address: '0x2' }], new: [{ address: '0x4' }] }] });
      return r;
    },
    a,
    b,
  );
  assert.equal(result.coverageLimited, true);
  assert.equal(result.outcome, 'needs_review');
});
void test('identical bytes and complete coverage only finish the comparison', async () => {
  const result = inspectRockd((...args) => ({ ...fixture(0)(...args), new: { binary_id: a } }), a, a);
  assert.equal(result.outcome, 'passed');
  const review = await explainComparison(beginComparison(), [inputs[0], inputs[0]], result, 8);
  assert.equal(review.work.record.command.outcome, 'needs_review');
  assert.equal(review.releaseApproved, false);
});
for (const status of ['preparing', 'unsupported', 'failed', 'error']) {
  void test(status + ' never becomes a successful inspection', () => {
    let attempts = 0;
    const report = inspectRockd(
      () => {
        attempts++;
        return { status };
      },
      a,
      b,
    );
    assert.equal(attempts, status === 'preparing' ? 3 : 1);
    assert.equal(report.outcome, 'needs_review');
    assert.equal(report.coverageLimited, true);
  });
}
for (const [name, change] of Object.entries({
  wrongId: (r) => (r.old.binary_id = b),
  changedDiff: (r) => (r.diff_id = a),
  hole: (r) => (r.rows = []),
  truncated: (r) => (r.next_offset = null),
  inconsistent: (r) => (r.counts.added = 1),
  duplicated: (r) => (r.rows[1] = r.rows[0]),
  wrongTotal: (r) => (r.total = 66),
  wrongView: (r) => (r.view = 'added'),
  wrongStatus: (r) => (r.status = 'partial'),
}))
  void test('reject ' + name, () => {
    const response = fixture(65);
    assert.throws(() =>
      inspectRockd(
        (view, i) => {
          const r = response(view, i);
          if (view !== 'summary') change(r);
          return r;
        },
        a,
        b,
      ),
    );
  });
void test('DEX totals account for failed, pending and unsupported methods without promoting APK', async () => {
  const stats = {
    binary_id: a,
    sweep_id: d,
    complete: 4,
    partial: 1,
    failed: 2,
    pending: 1,
    unsupported: 1,
    method_count: 9,
  };
  assert.throws(() => inspectDex(a, 2, { ...stats, method_count: 8 }));
  assert.throws(() => inspectDex(b, 2, stats));
  const item = inspectDex(a, 2, stats);
  const report = inspectAndroid([item], [item]);
  const apk = { ...inputs[0], kind: 'apk' };
  const result = await explainComparison(beginComparison(), [apk, apk], report, 20);
  assert.equal(result.eve.status, 'review');
  assert.match(result.eve.text, /失敗2/);
});
void test('receiver refuses stale and cancelled jobs', () => {
  const job = beginComparison();
  assert.throws(() => recordSpiderBuildReview({ ...job, status: 'cancelled' }, 25, false));
  assert.throws(() => recordSpiderBuildReview(recordSpiderBuildReview(job, 2, true), 25, true));
});
void test('export binds the file to a separate digest and rejects links and changed bytes', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'rock-review-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const sample = Buffer.alloc(80);
  sample.set(Buffer.from('7f454c460201', 'hex'));
  sample.writeUInt16LE(2, 16);
  sample.writeUInt16LE(183, 18);
  const src = join(dir, 'source'),
    out = join(dir, 'out');
  writeFileSync(src, sample);
  const run = (id) =>
    spawnSync('python3', ['systems/rock-star-os/os/tools/zword_export.py', 'standalone', src, id, out], {
      encoding: 'utf8',
    });
  assert.notEqual(run(b).status, 0);
  const proc = run(hash(sample));
  assert.equal(proc.status, 0);
  const expected = proc.stdout.trim();
  assert.equal(readBuild(out, expected).source, hash(sample));
  assert.throws(() => readBuild(out, a));
  const original = join(out, 'rockd');
  const other = join(out, 'other');
  renameSync(original, other);
  symlinkSync(other, original);
  assert.throws(() => readBuild(out, expected));
  renameSync(other, original);
  writeFileSync(original, 'different');
  assert.throws(() => readBuild(out, expected));
});
void test('a matching comparison never carries review, release or device approval', async () => {
  const same = inspectRockd((...args) => ({ ...fixture(0)(...args), new: { binary_id: a } }), a, a);
  assert.equal(same.outcome, 'passed');
  const report = await explainComparison(beginComparison(), [inputs[0], inputs[0]], same, 8);
  assert.equal(report.jev, 'not_evaluated');
  assert.equal(report.eve.evaluated, false);
  assert.equal(report.releaseApproved, false);
  assert.equal(report.deviceTested, false);
  assert.equal(report.work.status, 'active');
  const task = readFileSync(new URL('../codex/tasks/315-rockstaros-zword.md', import.meta.url), 'utf8');
  const rows = task.slice(task.indexOf('<a id="remaining"></a>')).split('\n## ')[0].split('\n').filter((line) => /^\| (?!残り|---)/.test(line));
  for (const name of ['OS 起動', 'rocktest', 'Jev の独立検収', 'Android 端末'])
    assert.equal(rows.filter((row) => row.split('|')[1].includes(name)).length, 1, name);
});
