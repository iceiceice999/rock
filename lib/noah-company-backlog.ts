import type { ComputePoolStore } from './noah-compute-pool-store.ts';
import {
  poolHash,
  poolWorkload,
  prepareLot,
} from './noah-compute-pool-workloads.ts';
import type { NoahShelfCard } from './noah-shelf-view.ts';
import { decideExecutionPlacement } from './sky-company-order.ts';

/** The only shelf data that may enter a company backlog source. */
export type PublishedShelfDescription = Readonly<{
  id: string;
  description: string;
}>;

/** The public result shape returned by the canonical Noah shelf catalog. */
export type PublishedShelfCatalog = Readonly<{
  shelves: readonly Readonly<{
    cards: readonly Pick<NoahShelfCard, 'id' | 'promise'>[];
  }>[];
}>;

export type PublishedShelfCatalogSource = (
  now: number,
) => PublishedShelfCatalog | Promise<PublishedShelfCatalog>;

export type CompanyBacklogLot = Readonly<{
  requestId: string;
  /** One normalized public description is deliberately one workload lot. */
  lots: readonly unknown[];
}>;

export type CompanyBacklogSource = Readonly<{
  name: string;
  workloadId: string;
  buildLots: (
    descriptions: readonly PublishedShelfDescription[],
  ) => CompanyBacklogLot[] | Promise<CompanyBacklogLot[]>;
  valueExplanation: string;
  deadlineClass: 'now' | 'morning' | 'day';
}>;

export type CompanyBacklogPumpResult = Readonly<{
  submitted: number;
  already: number;
  stopped: 'disabled' | 'backlog-full' | 'funds' | null;
}>;

/** The fixed workload is intentionally not caller-selectable for this source. */
export const PUBLIC_TEXT_SIGNATURE_WORKLOAD = 'public-text-signature-v1' as const;

/**
 * Normalize only the public description text. The existing signature workload
 * normalizer, called by prepareLot below, remains the authority for its bounds.
 */
export function normalizePublicDescription(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (!normalized || /[\u0000-\u001f\u007f]/u.test(normalized)) return null;
  return normalized;
}

/**
 * Build deterministic, de-duplicated one-description lots from the adapter.
 * The request ID is the same normalized input hash the pool store calculates.
 */
export async function buildPublishedShelfDescriptionLots(
  descriptions: readonly PublishedShelfDescription[],
): Promise<CompanyBacklogLot[]> {
  const workload = poolWorkload(PUBLIC_TEXT_SIGNATURE_WORKLOAD);
  const seen = new Set<string>();
  const lots: CompanyBacklogLot[] = [];
  for (const item of descriptions) {
    const description = normalizePublicDescription(item.description);
    if (!description) continue;
    const prepared = prepareLot(workload, { docs: [description] });
    const inputHash = await poolHash({ workload: workload.id, lots: [prepared.input] });
    if (seen.has(inputHash)) continue;
    seen.add(inputHash);
    lots.push({ requestId: inputHash, lots: [prepared.input] });
  }
  return lots;
}

/** The first public-only company source from task 180. */
export const COMPANY_BACKLOG_SOURCES: readonly CompanyBacklogSource[] = Object.freeze([
  {
    name: '棚の説明の署名づくり',
    workloadId: PUBLIC_TEXT_SIGNATURE_WORKLOAD,
    buildLots: buildPublishedShelfDescriptionLots,
    valueExplanation: '公開棚の説明の重複を見つけ、棚の保守に使える結果を作る。',
    deadlineClass: 'day',
  },
]);

export type CompanyBacklogDependencies = Readonly<{
  /**
   * Must be bound to `createNoahShelfStore(...).list({owner:null,...})` (or the
   * same public GET route). Only the published card id and promise are mapped.
   */
  publishedShelfCatalog: PublishedShelfCatalogSource;
  submitCompany: ComputePoolStore['submitCompany'];
}>;

function statusOf(error: unknown): number | null {
  if (!error || typeof error !== 'object' || !('status' in error)) return null;
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' ? status : null;
}

function descriptionsFromCatalog(catalog: PublishedShelfCatalog): PublishedShelfDescription[] {
  return catalog.shelves.flatMap((shelf) => shelf.cards.map((card) => ({
    id: card.id,
    description: card.promise,
  })));
}

/**
 * Create a manually-pumped company backlog. The fixed registry and the store
 * remain the authorities for source selection, enabled state, funds, and cap.
 */
export function createCompanyBacklog(deps: CompanyBacklogDependencies) {
  if (typeof deps?.publishedShelfCatalog !== 'function')
    throw new TypeError('publishedShelfCatalog must be a function');
  if (typeof deps?.submitCompany !== 'function')
    throw new TypeError('submitCompany must be a function');

  async function pumpCompanyBacklog(now: number): Promise<CompanyBacklogPumpResult> {
    if (!Number.isFinite(now)) throw new TypeError('now must be finite');
    const catalog = await deps.publishedShelfCatalog(now);
    const descriptions = descriptionsFromCatalog(catalog);
    let submitted = 0;
    let already = 0;

    for (const source of COMPANY_BACKLOG_SOURCES) {
      const requests = await source.buildLots(descriptions);
      for (const request of requests) {
        const placement = decideExecutionPlacement({
          aiUse: 'allowed',
          dataMayLeaveCompany: true,
          containsPersonalOrSecretData: false,
          humanReviewRequired: false,
        });
        try {
          const result = await deps.submitCompany({
            requestId: request.requestId,
            workloadId: source.workloadId,
            lots: request.lots,
            placement,
            dataScope: 'public',
            deadlineClass: source.deadlineClass,
            now,
          });
          if (result.already) already++;
          else submitted++;
        } catch (error) {
          const status = statusOf(error);
          if (status === 503) return { submitted, already, stopped: 'disabled' };
          if (status === 429) return { submitted, already, stopped: 'backlog-full' };
          if (status === 409) return { submitted, already, stopped: 'funds' };
          throw error;
        }
      }
    }
    return { submitted, already, stopped: null };
  }

  return { pumpCompanyBacklog };
}
