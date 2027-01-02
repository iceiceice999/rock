/**
 * Internal, material-only action routing for Eve.
 *
 * This module turns an already verified set of action parts into an immutable
 * route.  It does not discover, register, verify, execute, pay for, or send
 * anything.  The caller must supply the parts and their verification state.
 * Business demand, price, delivery, payment, and receipt steps deliberately do
 * not belong here; this is the reusable route underneath those workflows.
 */

import { RECIPE_MAX_STEPS, planRecipes, type RecipeCapability } from './sky-recipe-planner.ts';

export type EveActionPart = {
  id: string;
  /** The exact version selected for this route. */
  version: string;
  tool: string;
  capability: string;
  consumes: string[];
  produces: string;
  verified: boolean;
  /** Internal cost in the part's supplied minor unit. No currency is inferred. */
  cost: number;
};

export type EveActionRejection = { id: string; reason: string };

export type EveActionPlan = {
  /** Cloned parts in executable dependency order. */
  steps: EveActionPart[];
  /** Material keys that still block a route. */
  missing: string[];
  /** Supplied parts which were intentionally not made available to the planner. */
  rejected: EveActionRejection[];
};

export type EveActionRouteInput = {
  have: string[];
  want: string;
  parts: EveActionPart[];
  /** Part IDs to exclude, for example a failed version during recovery. */
  exclude?: string[];
};

export type EveActionRebuildInput = EveActionRouteInput & { failed?: string };

const MAX_MATERIAL_CHARS = 120;
const MAX_TEXT_CHARS = 120;
// Keep the planner's accumulated cost within Number.MAX_SAFE_INTEGER for its
// ten-step search. This is a constraint, not a business budget or a payment.
const MAX_PART_COST = Math.floor(Number.MAX_SAFE_INTEGER / RECIPE_MAX_STEPS);
const partIdPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{1,95}$/u;

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const hasControl = (value: string) => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
};

/** Stable material identity shared by all route inputs and outputs. */
export const eveActionMaterial = (value: string): string => value.trim().normalize('NFC').toLowerCase();

function fail(message: string): never {
  throw new TypeError(`eve_action_route:${message}`);
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string') fail(`${field}_string`);
  const result = value.trim();
  if (!result || result.length > MAX_TEXT_CHARS || hasControl(result)) fail(`${field}_invalid`);
  return result;
}

function material(value: unknown, field: string): string {
  if (typeof value !== 'string') fail(`${field}_string`);
  const result = eveActionMaterial(value);
  if (!result || result.length > MAX_MATERIAL_CHARS || hasControl(result)) fail(`${field}_invalid`);
  return result;
}

function stringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) fail(`${field}_array`);
  return value.map((item, index) => text(item, `${field}_${index}`));
}

function normalizePart(input: EveActionPart): EveActionPart {
  if (!input || typeof input !== 'object') fail('part_object');
  const id = text(input.id, 'part_id');
  if (!partIdPattern.test(id)) fail('part_id_invalid');
  const version = text(input.version, 'part_version');
  const tool = text(input.tool, 'part_tool');
  const capability = text(input.capability, 'part_capability');
  if (typeof input.verified !== 'boolean') fail('part_verified_boolean');
  if (!Number.isSafeInteger(input.cost) || input.cost < 0 || input.cost > MAX_PART_COST) fail('part_cost_invalid');
  if (!Array.isArray(input.consumes) || input.consumes.length < 1 || input.consumes.length > 6) fail('part_consumes_count');
  const consumes = input.consumes.map((item, index) => material(item, `part_consumes_${index}`));
  if (new Set(consumes).size !== consumes.length) fail('part_consumes_duplicate');
  const produces = material(input.produces, 'part_produces');
  if (consumes.includes(produces)) fail('part_self_producing');
  return { id, version, tool, capability, consumes, produces, verified: input.verified, cost: input.cost };
}

function clonePart(part: EveActionPart): EveActionPart {
  return { ...part, consumes: [...part.consumes] };
}

function toRecipeCapability(part: EveActionPart, materialId: (name: string) => string, available: boolean): RecipeCapability {
  return {
    id: part.id,
    name: `${part.capability} (${part.id}@${part.version})`,
    kind: 'tool',
    consumes: part.consumes.map(materialId),
    produces: materialId(part.produces),
    available,
    costMinor: part.cost,
    ownerMinutes: 0,
    waitMinutes: 0,
    setupMinor: 0,
    setupOwnerMinutes: 0,
    installed: true,
  };
}

function sortedRejections(rejected: readonly EveActionRejection[]): EveActionRejection[] {
  return [...rejected].sort((a, b) => compare(a.id, b.id) || compare(a.reason, b.reason));
}

function noRoute(want: string, rejected: readonly EveActionRejection[], missing: readonly string[] = [want]): EveActionPlan {
  return {
    steps: [],
    missing: [...new Set(missing)].sort(compare),
    rejected: sortedRejections(rejected),
  };
}

function normalizeInput(input: EveActionRouteInput) {
  if (!input || typeof input !== 'object') fail('input_object');
  if (!Array.isArray(input.have)) fail('have_array');
  if (!Array.isArray(input.parts)) fail('parts_array');
  const have = [...new Set(input.have.map((item, index) => material(item, `have_${index}`)))].sort(compare);
  const want = material(input.want, 'want');
  const parts = input.parts.map(normalizePart).sort((a, b) => compare(a.id, b.id));
  const ids = new Set<string>();
  for (const part of parts) {
    if (ids.has(part.id)) fail('part_id_duplicate');
    ids.add(part.id);
  }
  const exclude = new Set<string>();
  for (const item of stringArray(input.exclude ?? [], 'exclude')) exclude.add(item);
  return { have, want, parts, exclude };
}

function missingMaterials(plan: ReturnType<typeof planRecipes>, materials: readonly string[]): string[] {
  const ids = plan.gap?.missingMaterials ?? [];
  const mapped = ids.map((id) => {
    const index = /^m-(\d+)$/u.exec(id)?.[1];
    return index === undefined ? undefined : materials[Number(index)];
  }).filter((value): value is string => Boolean(value));
  // A search/constraint gap has no concrete missing upstream material. Keep it
  // explicit as an empty list; callers must not be told a fabricated missing
  // part exists merely because the search was bounded.
  return [...new Set(mapped)].sort(compare);
}

/**
 * Find a pure material route from supplied verified parts.
 *
 * The recipe planner is used only as the deterministic graph/cost search. Its
 * MAX_SAFE_INTEGER budget is an algorithmic ceiling; this function never
 * creates an Eve demand or any money/payment step.
 */
export function planEveActions(input: EveActionRouteInput): EveActionPlan {
  const normalized = normalizeInput(input);
  const rejected: EveActionRejection[] = [];
  const available = normalized.parts.map((part) => {
    if (normalized.exclude.has(part.id)) {
      rejected.push({ id: part.id, reason: 'excluded' });
      return { part, available: false };
    }
    if (!part.verified) {
      rejected.push({ id: part.id, reason: 'not-verified' });
      return { part, available: false };
    }
    return { part, available: true };
  });

  if (normalized.have.includes(normalized.want)) return { steps: [], missing: [], rejected: sortedRejections(rejected) };
  if (!normalized.have.length || !available.length) return noRoute(normalized.want, rejected);

  const materials = [...new Set([
    ...normalized.have,
    normalized.want,
    ...normalized.parts.flatMap((part) => [...part.consumes, part.produces]),
  ])].sort(compare);
  const materialIds = new Map(materials.map((name, index) => [name, `m-${index}`]));
  const materialId = (name: string) => materialIds.get(name)!;
  const capabilities = available.map(({ part, available: isAvailable }) => toRecipeCapability(part, materialId, isAvailable));
  const plan = planRecipes({
    have: normalized.have.map(materialId),
    want: materialId(normalized.want),
    // This is deliberately only the safe search ceiling. Part.cost remains the
    // supplied deterministic cost and no price, demand, or payment is invented.
    budgetMinor: Number.MAX_SAFE_INTEGER,
    ownerMinuteValueMinor: 0,
    expectedRepeats: 1,
    keepForSelf: [],
  }, capabilities);
  const candidate = plan.candidates[0];
  if (!candidate) return noRoute(normalized.want, rejected, missingMaterials(plan, materials));
  const byId = new Map(available.map(({ part }) => [part.id, part]));
  const steps = candidate.steps.map((step) => byId.get(step.capabilityId));
  if (steps.some((step) => !step)) return noRoute(normalized.want, rejected);
  return { steps: steps.map((step) => clonePart(step!)), missing: [], rejected: sortedRejections(rejected) };
}

/**
 * Re-plan after a failed part/version. This is intentionally a route-only
 * recovery transition: it excludes the failed ID and reports a gap when no
 * supplied verified alternative exists. It never builds or executes a part.
 */
export function rebuildEveActions(input: EveActionRebuildInput): EveActionPlan {
  const failed = input.failed === undefined ? undefined : text(input.failed, 'failed');
  const exclude = [...(input.exclude ?? []), ...(failed === undefined ? [] : [failed])];
  return planEveActions({ ...input, exclude });
}
