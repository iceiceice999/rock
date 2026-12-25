/**
 * One runner at a time on this Mac (R-noah-letting-go: 同じ Mac で同時に 2 つ動かさない).
 *
 * The mark is one small file in ~/.noah-letting-go/lock whose NAME is the
 * state: "free" or "busy-<pid>-<time>-<id>". Taking it and giving it back are
 * a rename, which only one runner can win, so nothing is ever deleted. A mark
 * left by a runner that stopped half way is taken over when that process is
 * no longer there, or when the Mac was started again since.
 */
import { randomUUID } from 'node:crypto';
import { readdir, rename, writeFile } from 'node:fs/promises';
import { uptime } from 'node:os';
import { join } from 'node:path';
import { ensureState, stateDirectory } from './state.mjs';

const BUSY = /^busy-(\d+)-(\d+)-[0-9a-f-]{36}$/;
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

/** Whether a runner that is still there holds this mark. */
function inUse(name, isAlive) {
  const match = BUSY.exec(name);
  if (!match) return false;
  const pid = Number(match[1]);
  if (pid === process.pid) return held.has(name);
  // After a restart another program may have the same pid. One minute is left for a corrected clock.
  if (Number(match[2]) < Date.now() - uptime() * 1000 - 60_000) return false;
  return isAlive(pid);
}

/** @returns {Promise<null | (() => Promise<void>)>} the release, or null when another runner has it */
export async function takeLock({ dir = stateDirectory(), isAlive = alive } = {}) {
  const folder = await ensureState(dir, 'lock');
  const mine = `busy-${process.pid}-${Date.now()}-${randomUUID()}`;
  const names = await readdir(folder);
  if (names.some((name) => inUse(name, isAlive))) return null;
  let from = names.includes('free') ? 'free' : names.find((name) => BUSY.test(name));
  if (!from) {
    // The first runner makes the mark.
    await writeFile(join(folder, 'free'), '', { flag: 'wx', mode: 0o600 }).catch(() => {});
    from = 'free';
  }
  held.add(mine);
  const giveBack = async () => {
    await rename(join(folder, mine), join(folder, 'free')).catch(() => {});
    held.delete(mine);
  };
  try {
    await rename(join(folder, from), join(folder, mine));
  } catch {
    held.delete(mine);
    return null;
  }
  // Two first runners can each make a mark. Whoever sees another runner's mark gives its own back.
  if ((await readdir(folder)).some((name) => name !== mine && inUse(name, isAlive))) {
    await giveBack();
    return null;
  }
  return giveBack;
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
