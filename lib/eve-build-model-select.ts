import { LEGACY_PIXEL_PROFILE, type RockstarDeviceProfile } from './rockstar-device-profile.ts';
import { isNoahUnfilteredModelName, noahModel } from './noah-model-catalog.mjs';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_REASONING_MODEL } from './noah-cloud-contract.ts';

export const EVE_REASONING_MODELS = ['@cf/openai/gpt-oss-120b', 'qwen3:4b'] as const;
const eveCloudBuildModels = [NOAH_CLOUD_MODEL, NOAH_CLOUD_REASONING_MODEL] as const;
const eveLocalBuildModels = ['qwen2.5:1.5b', 'qwen3:4b'] as const;

export type EveBuildCandidate = string | { id: string; digest?: string; sha256?: string; bytes?: number };
export type EveBuildSelection = { model: string; reason: string; measured: boolean };

const cloudBytes: Record<string, number> = {
  '@cf/openai/gpt-oss-20b': 20_000_000_000,
  '@cf/openai/gpt-oss-120b': 120_000_000_000,
};

function idOf(candidate: EveBuildCandidate) {
  return typeof candidate === 'string' ? candidate : candidate?.id;
}

function digestOf(candidate: EveBuildCandidate) {
  return typeof candidate === 'string' ? undefined : candidate?.digest ?? candidate?.sha256;
}

function bytesOf(id: string, candidate: EveBuildCandidate) {
  const catalogBytes = noahModel(id)?.bytes;
  if (catalogBytes !== undefined) return catalogBytes;
  if (typeof candidate === 'object' && Number.isSafeInteger(candidate.bytes)) return candidate.bytes as number;
  return cloudBytes[id] ?? Number.MAX_SAFE_INTEGER;
}

function candidateRows(place: 'cloud' | 'device', candidates: readonly EveBuildCandidate[] | undefined, preferredModel?: string) {
  const source = candidates ?? (place === 'cloud'
    ? [...eveCloudBuildModels]
    : eveLocalBuildModels.map(id => ({ id, digest: noahModel(id)?.digest })));
  const seen = new Set<string>();
  return source.flatMap(candidate => {
    const id = idOf(candidate);
    if (typeof id !== 'string' || seen.has(id)) return [];
    seen.add(id);
    const model = noahModel(id);
    const explicitlyChosen = preferredModel === id;
    if (place === 'cloud' && !eveCloudBuildModels.includes(id as typeof eveCloudBuildModels[number])) return [];
    if (place === 'device' && (!model || (!eveLocalBuildModels.includes(id as typeof eveLocalBuildModels[number]) && !explicitlyChosen))) return [];
    const digest = digestOf(candidate);
    if (place === 'device' && model && (digest === undefined || digest !== model.digest)) return [];
    if (isNoahUnfilteredModelName(id) && !explicitlyChosen) return [];
    return [{ id, candidate, bytes: bytesOf(id, candidate) }];
  });
}

/** Return the deterministic candidate order; this function never measures or starts a model. */
export function orderEveBuildCandidates({
  workload,
  place,
  profile = LEGACY_PIXEL_PROFILE,
  candidates,
  preferredModel,
  smallestFirst = false,
}: {
  workload: 'extract' | 'classify' | 'synthesize' | 'plan' | 'reformat';
  place: 'cloud' | 'device';
  profile?: RockstarDeviceProfile;
  candidates?: readonly EveBuildCandidate[];
  preferredModel?: string;
  smallestFirst?: boolean;
}) {
  const rows = candidateRows(place, candidates, preferredModel).filter(row =>
    (!preferredModel || row.id === preferredModel) &&
    (place !== 'device' || row.bytes <= profile.compute.maxModelBytes),
  );
  if (preferredModel) {
    if (rows.length !== 1 || rows[0].id !== preferredModel) throw new Error('指定したモデルが利用できない場合はエラー');
    return [preferredModel];
  }
  const sorted = [...rows].sort((a, b) => a.bytes - b.bytes || a.id.localeCompare(b.id));
  if (!smallestFirst && (workload === 'synthesize' || workload === 'plan')) {
    const reasoning = sorted.filter(row => EVE_REASONING_MODELS.includes(row.id as typeof EVE_REASONING_MODELS[number]));
    const other = sorted.filter(row => !EVE_REASONING_MODELS.includes(row.id as typeof EVE_REASONING_MODELS[number]));
    return [...reasoning, ...other].map(row => row.id);
  }
  return sorted.map(row => row.id);
}

function passedMeasurement(value: unknown, expected: number): boolean {
  const allPassed = (rows: unknown[]) => rows.length === expected && Array.from(rows).every(item => item === true ||
    (item && typeof item === 'object' && (item as { passed?: unknown }).passed === true));
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) return allPassed(value);
  if (!value || typeof value !== 'object') return false;
  const result = value as { passed?: unknown; results?: unknown; total?: unknown };
  if (result.results !== undefined) {
    return Array.isArray(result.results) && allPassed(result.results) && (result.total === undefined || result.total === expected) &&
      (result.passed === undefined || result.passed === true || result.passed === expected);
  }
  if (typeof result.passed === 'boolean') return result.passed && (result.total === undefined || result.total === expected);
  return result.passed === expected && result.total === expected;
}

function measurementReason(value: unknown) {
  return value && typeof value === 'object' && typeof (value as { reason?: unknown }).reason === 'string'
    ? (value as { reason: string }).reason
    : '例題の条件を満たしませんでした。';
}

/** Measure the fixed examples in deterministic candidate order and stop at the first passing model. */
export function selectEveBuildModel({
  workload,
  place,
  profile = LEGACY_PIXEL_PROFILE,
  candidates,
  preferredModel,
  examples,
  measure,
}: {
  workload: 'extract' | 'classify' | 'synthesize' | 'plan' | 'reformat';
  place: 'cloud' | 'device';
  profile?: RockstarDeviceProfile;
  candidates?: readonly EveBuildCandidate[];
  preferredModel?: string;
  examples?: readonly unknown[];
  measure?: (model: string, examples: readonly unknown[]) => unknown;
}): EveBuildSelection {
  const ordered = orderEveBuildCandidates({ workload, place, profile, candidates, preferredModel });
  if (!ordered.length) throw new Error('比較できる固定版がありません。Noahのモデル管理で準備してください。');
  if (!examples?.length) return { model: ordered[0], reason: '例題で未計測', measured: false };
  if (typeof measure !== 'function') throw new Error('例題を測る関数を指定してください。');
  const failures: string[] = [];
  for (const model of ordered) {
    try {
      const result = measure(model, examples);
      if (passedMeasurement(result, examples.length)) return { model, reason: '固定例題の条件を満たした最初の候補', measured: true };
      failures.push(`${model}: ${measurementReason(result)}`);
    } catch (error) {
      failures.push(`${model}: ${error instanceof Error ? error.message : '計測に失敗しました。'}`);
    }
  }
  throw new Error(`全例の条件を満たすモデルがありません。${failures.join('、')}`);
}

