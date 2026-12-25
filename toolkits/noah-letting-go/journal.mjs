/**
 * The record of every move, on this Mac (~/.noah-letting-go/moves.jsonl).
 * One line is written BEFORE a file moves (state "planned") and one after
 * ("done"); a move back writes "returning" and "returned". The last line of
 * an id is its state. When the agent stopped half way, `settle` compares the
 * record with the disk and writes what really happened, so a file is never
 * moved twice and the record never says something else than the disk.
 */
import { lstat, open } from 'node:fs/promises';
import { join } from 'node:path';
import { ensureState, readLines, stateDirectory } from './state.mjs';

export const MOVE_STATES = Object.freeze({ planned: 'planned', done: 'done', failed: 'failed', returning: 'returning', returned: 'returned' });

export async function onDisk(path) {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Adds one line and waits until it is on the disk. A line the agent only half
 * wrote when it stopped is closed first, so it cannot spoil the next one.
 */
async function appendDurable(path, value) {
  const handle = await open(path, 'a+', 0o600);
  try {
    const { size } = await handle.stat();
    const last = Buffer.alloc(1);
    if (size) await handle.read(last, 0, 1, size - 1);
    await handle.appendFile(`${size && last[0] !== 10 ? '\n' : ''}${JSON.stringify(value)}\n`);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function writeMove(entry, state, { dir = stateDirectory(), at = new Date() } = {}) {
  await ensureState(dir);
  const line = { moveId: entry.moveId, state, at: at.toISOString(), id: entry.id, root: entry.root, batch: entry.batch, reportId: entry.reportId ?? null, from: entry.from, to: entry.to, size: entry.size, sha256: entry.sha256 ?? null, reason: entry.reason, basis: entry.basis };
  await appendDurable(join(dir, 'moves.jsonl'), line);
  return line;
}

/** The latest line of every move, oldest move first. */
export async function readMoves({ dir = stateDirectory() } = {}) {
  const latest = new Map();
  for (const row of await readLines(join(dir, 'moves.jsonl'))) if (typeof row?.moveId === 'string') latest.set(row.moveId, row);
  return [...latest.values()];
}

/** Finishes the record of moves that stopped half way. Moves no file. */
export async function settle({ dir = stateDirectory() } = {}) {
  const rows = await readMoves({ dir });
  for (const [index, row] of rows.entries()) {
    if (row.state !== MOVE_STATES.planned && row.state !== MOVE_STATES.returning) continue;
    // A drive that is not connected says nothing about its files.
    if (!(await onDisk(row.root))) continue;
    const [atFrom, atTo] = [await onDisk(row.from), await onDisk(row.to)];
    if (atTo) rows[index] = await writeMove(row, MOVE_STATES.done, { dir });
    else if (atFrom) rows[index] = await writeMove(row, row.state === MOVE_STATES.planned ? MOVE_STATES.failed : MOVE_STATES.returned, { dir });
  }
  return rows;
}
