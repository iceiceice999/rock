import { genreKeys, targetKeys, type Genre, type Target } from './eve-game-project.ts';
import { orderEveBuildCandidates } from './eve-build-model-select.ts';
import { readOwnerScope } from './owner-intent.ts';

export type StageContext = { index: number; target: Target; genre: Genre };
export type StageSample = StageContext & { model: string; valid: boolean; elapsedMs: number };
type Entry = StageSample & { owner: string; recordedAt: number };
type LocalHistory = Pick<Storage, 'getItem' | 'setItem'>;

const storageKey = 'rock-eve-game-selection-v1';
const maxEntries = 120;
const maxStoredCharacters = 32_000;
const maxPerModel = 12;
const maxAge = 30 * 24 * 60 * 60 * 1000;
const minimumSamples = 3;
const automaticModels = orderEveBuildCandidates({ workload: 'extract', place: 'cloud' });

function browserStorage(): LocalHistory | undefined {
  try { return typeof window === 'undefined' ? undefined : window.localStorage; }
  catch { return undefined; }
}

function isSample(value: unknown): value is StageSample {
  if (!value || typeof value !== 'object') return false;
  const row = value as StageSample;
  return Number.isInteger(row.index) && row.index >= 0 && row.index < 3 &&
    targetKeys.includes(row.target) && genreKeys.includes(row.genre) &&
    automaticModels.includes(row.model) && typeof row.valid === 'boolean' &&
    Number.isInteger(row.elapsedMs) && row.elapsedMs >= 0 && row.elapsedMs <= 120_000;
}

function sameStage(left: StageContext, right: StageContext) {
  return left.index === right.index && left.target === right.target && left.genre === right.genre;
}

function acceptedEntry(value: unknown, now: number): Entry | null {
  if (!isSample(value)) return null;
  const { owner, recordedAt, target, genre, index, model, valid, elapsedMs } = value as Entry;
  if (!readOwnerScope(owner) || !Number.isSafeInteger(recordedAt) || recordedAt > now || recordedAt <= now - maxAge) return null;
  return { owner, recordedAt, target, genre, index, model, valid, elapsedMs };
}

function readRows(storage: LocalHistory, now: number) {
  try {
    const raw = storage.getItem(storageKey);
    if (!raw || raw.length > maxStoredCharacters) return [];
    const saved: unknown = JSON.parse(raw);
    if (!Array.isArray(saved) || saved.length > maxEntries) return [];
    return saved.map(item => acceptedEntry(item, now)).filter((row): row is Entry => row !== null);
  } catch {
    return [];
  }
}

function metrics(samples: Entry[]) {
  const passed = samples.filter(row => row.valid);
  return {
    rate: passed.length / samples.length,
    time: passed.length ? passed.reduce((total, row) => total + row.elapsedMs, 0) / passed.length : Infinity,
  };
}

export type GameSelection = {
  readonly owner: string;
  pick: (scope: StageContext, eligible: readonly string[], baseline: string) => string | undefined;
  record: (sample: StageSample) => void;
};

export function createGameSelection(owner: string, storage = browserStorage()): GameSelection {
  return {
    owner,
    pick(scope, eligible, baseline) {
      if (!storage || !readOwnerScope(owner) || !eligible.includes(baseline) || eligible.length < 2) return;
      const rows = readRows(storage, Date.now()).filter(row => row.owner === owner && sameStage(row, scope));
      const comparable = eligible.flatMap(model => {
        const samples = rows.filter(row => row.model === model).slice(-maxPerModel);
        return samples.length >= minimumSamples ? [{ model, ...metrics(samples) }] : [];
      });
      const incumbent = comparable.find(row => row.model === baseline);
      if (!incumbent || comparable.length < 2) return;
      // Compare successful replies at similar reliability before considering speed.
      const selected = comparable.reduce((best, row) =>
        row.rate > best.rate || (row.rate === best.rate && row.time < best.time) ? row : best, incumbent);
      return selected.rate > 0 ? selected.model : undefined;
    },
    record(sample) {
      if (!storage || !readOwnerScope(owner) || !isSample(sample)) return;
      const now = Date.now();
      const entry = acceptedEntry({ ...sample, owner, recordedAt: now }, now);
      if (!entry) return;
      const rows = readRows(storage, now);
      const same = rows.filter(row => row.owner === owner && row.model === entry.model && sameStage(row, entry));
      const expired = new Set(same.slice(0, Math.max(0, same.length - maxPerModel + 1)));
      const next = [...rows.filter(row => !expired.has(row)), entry].slice(-maxEntries);
      try { storage.setItem(storageKey, JSON.stringify(next)); }
      catch { /* Selection still works when storage is unavailable or full. */ }
    },
  };
}
