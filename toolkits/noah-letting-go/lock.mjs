/**
 * One runner at a time on this Mac (R-noah-letting-go: 同じ Mac で同時に 2 つ動かさない).
 *
 * The mark is one small file in ~/.noah-letting-go/lock whose NAME is the
 * state: "free" or "busy-<pid>-<id>". Taking it and giving it back are a
 * rename, which only one runner can win, so nothing is ever deleted. A mark
 * left by a runner that stopped half way is taken over when that process is
 * no longer there.
 */
import { randomUUID } from 'node:crypto';
import { readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ensureState, stateDirectory } from './state.mjs';

const BUSY = /^busy-(\d+)-[0-9a-f-]{36}$/;
export const BUSY_MESSAGE = '同じ Mac で、前の見分けか移動がまだ動いています。終わるか止めてから、もう一度押してください。';
/** Ids of marks this process holds now: a mark with our pid that is not here was left by an earlier process. */
const held = new Set();

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

/** @returns {Promise<null | (() => Promise<void>)>} the release, or null when another runner has it */
export async function takeLock({ dir = stateDirectory(), isAlive = alive } = {}) {
  const folder = await ensureState(dir, 'lock');
  // The first runner makes the mark. "wx" lets only one of two runners make it.
  await writeFile(join(folder, 'made'), '', { flag: 'wx', mode: 0o600 }).then(
    () => writeFile(join(folder, 'free'), '', { mode: 0o600 }),
    () => {},
  );
  const mine = `busy-${process.pid}-${randomUUID()}`;
  const names = await readdir(folder);
  let from = names.includes('free') ? 'free' : names.find((name) => {
    const match = BUSY.exec(name);
    if (!match) return false;
    const pid = Number(match[1]);
    return pid === process.pid ? !held.has(name) : !isAlive(pid);
  });
  // A runner that stopped between the two writes above left no mark at all.
  if (!from && !names.some((name) => BUSY.test(name))) {
    await writeFile(join(folder, 'free'), '', { flag: 'wx', mode: 0o600 }).catch(() => {});
    from = 'free';
  }
  if (!from) return null;
  held.add(mine);
  try {
    await rename(join(folder, from), join(folder, mine));
  } catch {
    held.delete(mine);
    return null;
  }
  return async () => {
    await rename(join(folder, mine), join(folder, 'free')).catch(() => {});
    held.delete(mine);
  };
}

/** Runs `action` while holding the mark. Waits a little for a runner that is just finishing. */
export async function withLock(action, { dir = stateDirectory(), waitMs = 2_000, isAlive } = {}) {
  const until = Date.now() + waitMs;
  let release = await takeLock({ dir, isAlive });
  while (!release && Date.now() < until) {
    await new Promise((done) => setTimeout(done, 50));
    release = await takeLock({ dir, isAlive });
  }
  if (!release) return { status: 'already-running', writes: 'none', message: BUSY_MESSAGE };
  try {
    return await action();
  } finally {
    await release();
  }
}
