import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateTable } from './table.mjs';
import { random } from './medium.mjs';
import { HORIZON } from './discovery.mjs';

function execute(script, input) {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL(script, import.meta.url))], {
    input: JSON.stringify(input), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 60000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || 'Child process failed');
  return JSON.parse(result.stdout);
}

function shuffle(r, items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

// A seed must not be a sampled state of another stream: that would replay
// its entire future. Keep trials stable when another trial is appended.
function derive(seed, trial, purpose, index = 0) {
  return createHash('sha256').update(JSON.stringify([seed, trial, purpose, index]))
    .digest().readUInt32LE(0);
}

function prepare(seed, i, rejectOnly) {
  const r = random(derive(seed, i, 'setup'));
  const kinds = ['leaky', 'unstable', 'inert'];
  if (!rejectOnly) {
    const stable = shuffle(r, ['saturating', 'elastic', 'asymmetric']);
    kinds.push(...stable.slice(0, 1 + i % 3));
  }
  return {
    // Vary the reference while keeping it away from the ambiguity at zero.
    cue: (r() < 0.5 ? -1 : 1) * (0.25 + 0.75 * r()),
    seeds: Array.from({ length: 3 }, (_, j) => derive(seed, i, 'train', j)),
    candidates: shuffle(r, kinds).map((kind, j) => ({ kind, seed: derive(seed, i, 'material', j) })),
  };
}

export function experiment(seed, runs, { rejectOnly = false, table } = {}) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
      !Number.isInteger(runs) || runs < 1 || runs > 500) {
    throw new RangeError('seed は 0〜4294967295、runs は 1〜500 の整数を指定してください。');
  }
  const requests = Array.from({ length: runs }, (_, i) => prepare(seed, i, rejectOnly));
  if (table !== undefined) {
    if (rejectOnly) throw new Error('--table と --reject-only は同時に指定できません。');
    validateTable(table);
    for (const req of requests) req.candidates = [{ kind: 'table', seed: 0 }];
  }
  const prepared = execute('source.mjs', { requests, table });
  const records = prepared.map(({ profiles, handoff }, i) => ({
    selected: handoff?.index ?? null,
    profiles: profiles.map(p => ({ ...p, model: requests[i].candidates[p.index].kind })),
  }));

  // Only the grader has the reference and answer key. Inputs are generated
  // after the source exited. Every episode has equally many dark/light queries.
  const jobs = [];
  const indices = [];
  prepared.forEach(({ handoff }, i) => {
    if (!handoff) return;
    indices.push(i);
    const r = random(derive(seed, i, 'test'));
    handoff.device.seed = derive(seed, i, 'test-noise');
    const flashes = shuffle(r, Array.from({ length: HORIZON }, (_, j) =>
      (j % 2 ? -1 : 1) * r()));
    jobs.push({ device: handoff.device, scale: handoff.scale, flashes });
  });
  const hits = { transferred: 0, noCue: 0, noWeights: 0 };
  if (jobs.length) {
    const predictions = execute('destination.mjs', jobs);
    if (predictions.length !== jobs.length) throw new Error('Missing destination result');
    predictions.forEach((result, j) => {
      const i = indices[j];
      const answers = jobs[j].flashes.map(flash => (flash > 0) === (requests[i].cue > 0));
      const scores = {};
      for (const key of Object.keys(hits)) {
        if (result[key].length !== HORIZON) throw new Error('Incomplete run');
        scores[key] = result[key].filter((y, k) => y === answers[k]).length;
        hits[key] += scores[key];
      }
      records[i].hits = scores;
    });
  }
  return { simulation: true, seed, runs, rejectOnly, horizon: HORIZON,
    accepted: jobs.length, refused: runs - jobs.length,
    decisions: jobs.length * HORIZON, hits, records };
}
