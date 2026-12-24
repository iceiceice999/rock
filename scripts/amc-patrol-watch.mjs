// The resident process only reads local scheduling metadata. It cannot start a
// worker, execute repository code, access the network or write to tracked files.
import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const interval = 30 * 60_000;
export const overdue = 2 * 60 * 60_000;

export function blockedPaths(state, now) {
  return new Set(
    Object.values(state.visits)
      .filter((v) => v.retryAfter > now)
      .flatMap((v) => v.paths),
  );
}

// A decision made against an older checkout must never authorize the new owner.
export function decisionsFor(state, units) {
  if (!state.decisions.length) return [];
  const byPath = new Map();
  for (const item of units)
    for (const path of item.paths) byPath.set(path, item);
  return state.decisions.map((d) => ({
    ...d,
    stale:
      byPath.get(d.path)?.unit !== d.unit ||
      d.paths.some((path) => byPath.get(path)?.roleId !== d.roleId),
  }));
}

// Take each unit once per round. Among the remaining units prefer the owner
// who has waited longest, then pages, then the stable order of the Git index.
export function nextUnit(state, units, now) {
  if (state.paused) return { phase: 'paused' };
  if (state.active)
    return {
      phase: now - state.active.started >= overdue ? 'inspect' : 'busy',
    };
  const decisions = decisionsFor(state, units);
  const waiting = new Map(decisions.map((item) => [item.unit, item]));
  const blocked = blockedPaths(state, now);
  const candidates = units.filter((item) => {
    if ((state.visits[item.unit]?.retryAfter ?? 0) > now) return false;
    const decision = waiting.get(item.unit);
    if (decision)
      return (
        decision.answer &&
        !decision.stale &&
        !decision.paths.some((p) => blocked.has(p))
      );
    if (item.paths.some((p) => blocked.has(p))) return false;
    return !state.decisions.some((d) =>
      item.paths.some((p) => d.paths.includes(p)),
    );
  });
  const rank = (item) => [
    waiting.has(item.unit) ? 0 : 1,
    state.visits[item.unit]?.turn ?? 0,
    state.owners[item.roleId] ?? 0,
    item.kind === 'page' || item.kind === 'astro' ? 0 : 1,
  ];
  candidates.sort((a, b) => {
    const left = rank(a),
      right = rank(b);
    for (let i = 0; i < left.length; i++)
      if (left[i] !== right[i]) return left[i] - right[i];
    return 0;
  });
  if (!candidates.length) return { phase: 'waiting' };
  const { unit, roleId, paths } = candidates[0];
  const decision = waiting.get(unit);
  return {
    phase: 'ready',
    unit,
    roleId,
    path: decision?.path ?? paths[0],
    paths: decision?.paths ?? paths,
    ...(decision && { decision }),
  };
}

function read(file) {
  const fd = openSync(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size > 5_000_000)
      throw new Error('Invalid patrol metadata');
    return JSON.parse(readFileSync(fd, 'utf8'));
  } finally {
    closeSync(fd);
  }
}

export function pulse(directory, now = Date.now()) {
  const state = read(join(directory, 'patrol.json'));
  const { units, head } = read(join(directory, 'units.json'));
  const next = nextUnit(state, units, now);
  const report = {
    pid: process.pid,
    at: now,
    head,
    turn: state.turn,
    missed:
      !state.paused && !state.active && now - state.lastContact > interval * 2,
    pending: decisionsFor(state, units).filter(
      (item) => !item.answer || item.stale,
    ).length,
    ...next,
  };
  const temp = join(directory, '.pulse-' + randomUUID());
  writeFileSync(temp, JSON.stringify(report), { mode: 0o600, flag: 'wx' });
  renameSync(temp, join(directory, 'pulse.json'));
  return report;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const directory = process.argv[2];
  if (!directory) throw new Error('Private scheduling directory required');
  const tick = () => {
    try {
      pulse(directory);
    } catch {
      console.error('AMC: cannot refresh local queue. Check patrol status.');
    }
  };
  tick();
  setInterval(tick, 60_000);
}
