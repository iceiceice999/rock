import {
  EVE_AGENT_SHA256,
  EVE_WORKLOAD,
  normalizeEveRecipe,
  runEveAgents,
} from './noah-eve-participant.ts';
import {
  SIGNATURE_WORKLOAD,
  normalizeSignatureInput,
  normalizeSignatureResult,
  runSignature,
  sampleSignatureInput,
  signatureUnits,
} from '../public/noah-shared-compute/pool-programs.mjs';
import { POOL_PROGRAMS_SHA256 } from './noah-compute-pool-digest.ts';
import { NoahAgentError, noahSha256 } from './noah-agent-upload.ts';

// A pool workload is a fixed, side-effect-free program. Devices receive one "lot" of
// input and return one result. `reference` is the same program on the server: it is
// used only to verify (disagreement, a lot nobody else took, spot checks, known-answer
// lots), never as the main computation.
export type PoolWorkload = {
  id: string;
  /** SHA-256 of the program file that devices load. */
  artifactSha256: string;
  title: string;
  /** Validate and canonicalise one lot of input. Throws on anything else. */
  normalize(input: unknown): unknown;
  /** Points for one lot. A function of the input size only, never of device time. */
  cost(input: unknown): number;
  reference(input: unknown): unknown;
  /** Validate and canonicalise a device result. Throws on anything else. */
  result(value: unknown): unknown;
  /** A synthetic lot with a known answer. */
  sample(seed: number): unknown;
  maxInputBytes: number;
  maxResultBytes: number;
  /** Time a device may spend on one lot. */
  lotMs: number;
};

const LOT_POINTS = 10;
const bytes = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value)).length;

function eveResult(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('結果の形式を確認できません。');
  const v = value as Record<string, unknown>;
  const keys = Object.keys(v).sort();
  if (
    keys.length !== 2 ||
    keys[0] !== 'steps' ||
    keys[1] !== 'text' ||
    typeof v.text !== 'string' ||
    !Array.isArray(v.steps) ||
    v.steps.length < 1 ||
    v.steps.length > 4 ||
    !v.steps.every((s) => typeof s === 'string' && s.length <= 80)
  )
    throw new Error('結果の形式を確認できません。');
  return { text: v.text, steps: [...v.steps] };
}

function eveSample(seed: number) {
  // A small public CSV with duplicate rows and untrimmed cells.
  const rows = ['name,qty,note'];
  for (let i = 0; i < 12; i++) {
    const n = (seed + i * 7) % 5;
    rows.push(`item${n} , ${10 + n},${i % 2 ? ' checked' : 'open '}`);
  }
  return {
    agents: ['market:tool:rockstar-csv-cleanup'],
    source: rows.join('\n'),
  };
}

const WORKLOADS: readonly PoolWorkload[] = Object.freeze([
  {
    id: EVE_WORKLOAD,
    artifactSha256: EVE_AGENT_SHA256,
    title: 'EveのAgentの組み合わせ',
    normalize: normalizeEveRecipe,
    cost: () => LOT_POINTS,
    reference: runEveAgents,
    result: eveResult,
    sample: eveSample,
    maxInputBytes: 8 * 1024,
    maxResultBytes: 16 * 1024,
    lotMs: 2_000,
  },
  {
    id: SIGNATURE_WORKLOAD,
    artifactSha256: POOL_PROGRAMS_SHA256,
    title: '公開文章の署名づくり',
    normalize: normalizeSignatureInput,
    cost: (input) => LOT_POINTS * signatureUnits(input),
    reference: runSignature,
    result: normalizeSignatureResult,
    sample: (seed) => sampleSignatureInput(seed),
    maxInputBytes: 256 * 1024,
    maxResultBytes: 192 * 1024,
    lotMs: 10_000,
  },
]);

export const POOL_WORKLOAD_IDS: readonly string[] = WORKLOADS.map((w) => w.id);
export function poolWorkload(id: unknown): PoolWorkload {
  const found = WORKLOADS.find((w) => w.id === id);
  if (!found) throw new NoahAgentError('この種類の仕事は扱っていません。');
  return found;
}

/** Canonical JSON: object keys sorted, so equal values hash equally on every device. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  const record = value as Record<string, unknown>;
  return (
    '{' +
    Object.keys(record)
      .sort()
      .map((key) => JSON.stringify(key) + ':' + canonicalJson(record[key]))
      .join(',') +
    '}'
  );
}
export const poolHash = (value: unknown) =>
  noahSha256(new TextEncoder().encode(canonicalJson(value)));

/** Normalise one lot of a submission, with size limits and readable errors. */
export function prepareLot(workload: PoolWorkload, raw: unknown) {
  let input: unknown;
  try {
    input = workload.normalize(raw);
  } catch (error) {
    throw new NoahAgentError(
      error instanceof Error ? error.message : '依頼内容を確認してください。',
    );
  }
  if (bytes(input) > workload.maxInputBytes)
    throw new NoahAgentError('1つのロットに入る大きさを超えています。', 413);
  return { input, cost: workload.cost(input) };
}

/** Normalise a device result. A malformed result is a wrong result. */
export function prepareResult(workload: PoolWorkload, raw: unknown) {
  try {
    const result = workload.result(raw);
    if (bytes(result) > workload.maxResultBytes) return null;
    return result;
  } catch {
    return null;
  }
}
