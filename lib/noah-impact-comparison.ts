/** Local evidence only. No job title, file names, file contents or external calls. */
type Sample = { bytes: number; digest: string; at: number };
type Mode = 'manual' | 'assisted';
export type Comparison = {
  manual: number | null; assisted: number | null;
  running: { mode: Mode; since: number } | null;
  comparable: boolean; used: number | null;
  before: Sample | null; after: Sample | null;
};
export const impactPrefix = 'noah:impact:v1:';
export const impactKey = (owner: string, work: string, revision: number) => impactPrefix + JSON.stringify([owner, work, revision]);
export const emptyComparison = (): Comparison => ({
  manual: null, assisted: null, running: null, comparable: false, used: null, before: null, after: null,
});
const maxSize = 16 * 1024 * 1024;
const day = 86400000;
const valid = (v: number, max = 8640000000000000) => Number.isSafeInteger(v) && v >= 0 && v <= max;
export function savedTime(r: Comparison) {
  return r.comparable && !r.running && r.manual !== null && r.assisted !== null ? r.manual - r.assisted : null;
}
export function fileDelta({ before, after }: Comparison) {
  return before && after ? { bytes: after.bytes - before.bytes, same: before.bytes === after.bytes && before.digest === after.digest } : null;
}
export async function sampleFile(file: Blob, at = Date.now()): Promise<Sample> {
  if (!valid(file.size, maxSize)) throw Error('size');
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return { bytes: file.size, digest: Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join(''), at };
}
export function parseComparison(raw: string | null): Comparison {
  if (raw === null) return emptyComparison();
  if (raw.length > 1500) throw Error('invalid');
  const r = JSON.parse(raw) as Comparison;
  for (const ms of [r.manual, r.assisted]) if (ms !== null && !valid(ms, day)) throw Error('duration');
  if (r.running !== null && (!valid(r.running.since) || !['manual', 'assisted'].includes(r.running.mode))) throw Error('timer');
  if (typeof r.comparable !== 'boolean' || (r.comparable && savedTime(r) === null)) throw Error('incomplete');
  if (r.used !== null && (!valid(r.used) || r.used > (savedTime(r) ?? -1))) throw Error('used');
  for (const s of [r.before, r.after]) {
    if (s !== null && (!valid(s.bytes, maxSize) || !valid(s.at) || typeof s.digest !== 'string' || !/^[0-9a-f]{64}$/u.test(s.digest))) throw Error('file');
  }
  return r;
}
export function toggleTimer(r: Comparison, mode: Mode, now = Date.now()): Comparison {
  if (!valid(now) || (r.running && r.running.mode !== mode)) throw Error('timer');
  const elapsed = r.running ? now - r.running.since : null;
  if (elapsed !== null && !valid(elapsed, day)) throw Error('duration');
  return { ...r, [mode]: elapsed, running: r.running ? null : { mode, since: now }, comparable: false, used: null };
}
// Called under one Web Lock for the work revision. Reject a stale edit even if
// the other tab's storage event has not reached this document yet.
export function commitComparison(storage: Storage, key: string, prior: string | null, next: Comparison | null) {
  if (storage.getItem(key) !== prior) throw Error('conflict');
  const raw = next === null ? null : JSON.stringify(next);
  if (raw === null) storage.removeItem(key);
  else { parseComparison(raw); storage.setItem(key, raw); }
  return raw;
}
