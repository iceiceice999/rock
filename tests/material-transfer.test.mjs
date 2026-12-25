import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { discover, HORIZON, program, readError } from '../toolkits/material-transfer/discovery.mjs';
import { connect, specimen } from '../toolkits/material-transfer/medium.mjs';
import { SIZE } from '../toolkits/material-transfer/policy.mjs';
import { experiment } from '../toolkits/material-transfer/run.mjs';

const file = name => fileURLToPath(new URL('../toolkits/material-transfer/' + name, import.meta.url));
const sample = JSON.parse(readFileSync(file('sample.json'), 'utf8'));

await test('calibrates a previously unseen device with mixed polarities, no family or state access', () => {
  const state = new Float64Array(SIZE);
  const port = Object.freeze({
    size: SIZE,
    write(i, x, width) {
      // The only stable pulse is 4. Other settings cannot span both signs.
      state[i] = 0.03 + (width === 4 ? 1 : 0.03) * (i % 2 ? 1 : -1) *
        Math.asinh(x * (1.25 + i / 60));
    },
    wait(t) { for (let i = 0; i < SIZE; i++) state[i] *= Math.exp(-t / 5000); },
    read(i, vector) { return vector.reduce((s, v, j) => s + state[i+j] * v, 0); },
  });
  const { fit } = discover(port);
  assert.equal(fit.width, 4);
  const values = Array.from({ length: SIZE }, (_, i) => Math.cos(i * 0.73));
  program(port, fit, values);
  port.wait(HORIZON);
  assert.ok(readError(port, fit, values) < 0.012);
  assert.throws(() => program(port, fit, [NaN, ...values.slice(1)]), /invalid_state/);
});

await test('no migration to inert, leaky, unstable, undersized or invalid ports', () => {
  for (const type of ['inert', 'leaky', 'unstable']) {
    const result = discover(connect(specimen(type, 9, SIZE)));
    assert.equal(result.fit, undefined);
    assert.equal(result.trials.length, 3);
  }
  assert.equal(discover({ size: SIZE - 1 }).reason, 'insufficient_cells');
  const port = { size: SIZE, write() {}, wait() {}, read() { return NaN; } };
  assert.equal(discover(port).reason, 'non_finite_read');
  const report = experiment(55, 10, { rejectOnly: true });
  assert.equal(report.refused, 10);
  assert.equal(report.decisions, 0);
  assert.ok(report.records.every(r => r.selected === null && !r.hits));
});

await test('source exports only simulated read state, without cue, weights, write model or calibration table', () => {
  const requests = [{ seeds: [25, 99, 123], cue: 0.65, candidates: [{ kind: 'table', seed: 1 }] }];
  const [result] = JSON.parse(execFileSync(process.execPath, [file('source.mjs')], {
    input: JSON.stringify({ requests, table: sample }), encoding: 'utf8',
  }));
  const { handoff } = result;
  assert.deepEqual(Object.keys(handoff).sort(), ['device', 'index', 'scale']);
  assert.deepEqual(Object.keys(handoff.device).sort(), ['cells', 'noise']);
  assert.equal(handoff.device.cells.length, SIZE);
  for (const cell of handoff.device.cells) {
    assert.deepEqual(Object.keys(cell).sort(), ['drift', 'offset', 'state']);
  }
});

await test('new inputs require both the transferred cue and the trained weights', () => {
  const result = experiment(211, 100);
  assert.ok(result.accepted >= 95);
  assert.equal(result.decisions, result.accepted * HORIZON);
  const selected = new Set();
  for (const { profiles, selected: index } of result.records) {
    if (index !== null) {
      selected.add(profiles[index].model);
      assert.ok(profiles[index].rehearsal >= 0.95);
      assert.ok(profiles[index].writeError <= 0.065);
    }
  }
  assert.deepEqual(selected, new Set(['asymmetric', 'elastic', 'saturating']));
  assert.ok(result.hits.transferred / result.decisions >= 0.94);
  for (const control of ['noCue', 'noWeights']) {
    assert.ok(Math.abs(result.hits[control] / result.decisions - 0.5) < 0.13);
  }
});

await test('table replay selects the only persistent width and is deterministic', () => {
  const options = { table: sample };
  const result = experiment(42, 4, options);
  assert.deepEqual(result, experiment(42, 4, options));
  assert.deepEqual(result.records[0], experiment(42, 1, options).records[0]);
  assert.equal(result.accepted, 4);
  for (const { profiles } of result.records) {
    assert.equal(profiles[0].width, 4);
    assert.deepEqual(profiles[0].trials.map(t => t.reason),
      ['weak_response', undefined, 'unstable_response']);
  }
  const leaky = structuredClone(sample);
  leaky[4].after32.fill(0);
  assert.equal(experiment(42, 2, { table: leaky }).accepted, 0);
});

await test('validates pulse grid and CLI limits before running', () => {
  assert.throws(() => experiment(0, 501), RangeError);
  assert.throws(() => experiment(-1, 1), RangeError);
  assert.throws(() => experiment(0, 1, { table: null }), /drive/);
  assert.throws(() => experiment(0, 1, { table: { ...sample, drive: [-1, 0, 0, 1] } }), /drive/);
  assert.throws(() => experiment(0, 1, { table: { ...sample, 4: {} } }), /initial/);
  assert.throws(() => experiment(0, 1, { table: sample, rejectOnly: true }), /reject-only/);
  const report = JSON.parse(execFileSync(process.execPath,
    [file('demo.mjs'), '--table', file('sample.json'), '--json'], { encoding: 'utf8' }));
  assert.equal(report.simulation, true);
  assert.equal(report.accepted, 1);
});

await test('reversing only the stored cue reverses the decisions, until erased', () => {
  const requests = [0.65, -0.65].map(cue => ({
    cue, seeds: [25, 99, 123], candidates: [{ kind: 'table', seed: 1 }],
  }));
  const child = (name, input) => JSON.parse(execFileSync(process.execPath, [file(name)], {
    input: JSON.stringify(input), encoding: 'utf8',
  }));
  const prepared = child('source.mjs', { requests, table: sample });
  const flashes = Array.from({ length: HORIZON }, (_, i) => (i % 2 ? -1 : 1) * (0.35 + i / 55));
  const jobs = prepared.map(({ handoff }) => ({
    device: { ...handoff.device, seed: 10 }, scale: handoff.scale, flashes,
  }));
  assert.deepEqual(jobs[0].device.cells.slice(0, -1), jobs[1].device.cells.slice(0, -1));
  const [a, b] = child('destination.mjs', jobs);
  assert.deepEqual(a.transferred, flashes.map(x => x > 0));
  assert.deepEqual(b.transferred, flashes.map(x => x < 0));
  assert.deepEqual(a.noCue, b.noCue);
});

await test('a public measurement without retention is refused, not filled in', () => {
  const measured = JSON.parse(readFileSync(file('measured-tio2.json'), 'utf8'));
  assert.equal(measured.license, 'CC BY 4.0');
  assert.match(measured.doi, /^10\.5281\/zenodo\./);
  assert.throws(() => experiment(42, 1, { table: measured.table }), /after32/);
  // 仮定した保持率でだけ結果が分かれる。測った結果として扱わない。
  const assume = keep => ({ drive: measured.table.drive, ...Object.fromEntries([1, 4, 16].map(width => {
    const { initial } = measured.table[width];
    return [width, { initial, after32: initial.map(v => v * keep) }];
  })) });
  assert.equal(experiment(42, 20, { table: assume(1) }).accepted, 20);
  assert.equal(experiment(42, 20, { table: assume(0.5) }).refused, 20);
});

await test('the explanation keeps the numerical experiment apart from a real material', () => {
  assert.match(readFileSync(file('README.md'), 'utf8'), /実物の物質では未検証/);
});
