// Mac での推論一回分。候補は実行側が作る。依頼文・ZIP・モデルの返答に経路を決めさせない。
import { chooseShelfModel } from './eve-model-shelf.ts';
import { shelfCandidates, type ShelfLedger } from './eve-shelf-ledger.ts';
import { NOAH_MODELS, NOAH_UNFILTERED_CONSENT } from './noah-model-catalog.mjs';
import { engineeringModels } from './eve-agent-engineering.ts';
import { engineReason } from './eve-engine-reason.ts';
// 操作ごとの、仕事の種類。表は lib/eve-crew.ts の 1 つだけ（W-eve-engine-router-1）。ここは、同じ表をそのまま渡す。
import { EVE_OPERATIONS, OPERATION_WORK, WORK_OPERATION, type EveOperation } from './eve-crew.ts';
export { EVE_OPERATIONS, OPERATION_WORK, WORK_OPERATION };
export type { EveOperation };

export type OperationProvider = 'local' | 'huihui' | 'claude' | 'codex';
// 何も指定しない時は、役割表の席のモデル（端末内の通常版）だけ。
export const SEAT_PROVIDERS = ['local'] as const satisfies readonly OperationProvider[];
// 呼び出し側が候補に含めた時の並び順。対話用コマンドは、送信の許可を別に確かめる。
const ownerChosen: Record<EveOperation, { before: OperationProvider[]; after: OperationProvider[] }> = {
  classify: { before: [], after: ['claude', 'codex'] },
  extract: { before: [], after: ['claude', 'codex'] },
  reformat: { before: [], after: ['claude', 'codex'] },
  code: { before: ['codex', 'claude'], after: [] },
  plan: { before: ['claude', 'codex'], after: [] },
  synthesize: { before: ['claude'], after: ['codex'] },
  creative: { before: ['huihui', 'claude'], after: ['codex'] },
  revise: { before: ['codex', 'claude'], after: [] },
};
export function operationProviders(operation: EveOperation, policy: OperationPolicy = {}): OperationProvider[] {
  const chosen = (provider: OperationProvider) => provider === 'huihui' ? policy.huihui === true
    : provider !== 'local' && !policy.localOnly && policy[provider] === true;
  const { before, after } = ownerChosen[operation];
  return [...before.filter(chosen), ...SEAT_PROVIDERS, ...after.filter(chosen)];
}
export type OperationPolicy = {
  codex?: boolean;
  claude?: boolean;
  huihui?: boolean;
  localOnly?: boolean;
  maxMedianMs?: number;
  maxMilliYenPerAccepted?: number;
};
type Inventory = {
  installed: readonly { name: string; digest: string; consent?: string }[];
  maxModelBytes: number;
  codex: boolean;
  claude: boolean;
};
type Target = { provider: OperationProvider; model: string; digest?: string };
type RecordSet = { ledger: ShelfLedger; onDate: string };
export function isEveOperation(value: unknown): value is EveOperation {
  return typeof value === 'string' && Object.hasOwn(OPERATION_WORK, value);
}

// Only the owner's one-shot creative work may use the specifically named, consented
// build. Never add it to the shared shelf, background jobs or correction route.
export function chooseOperationModel(
  operation: EveOperation,
  policy: OperationPolicy,
  live: Inventory,
  records?: RecordSet | null,
) {
  if (!isEveOperation(operation)) throw Error('推論の対象外の操作です。');
  const { maxMedianMs, maxMilliYenPerAccepted } = policy;
  for (const limit of [maxMedianMs, maxMilliYenPerAccepted]) {
    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0))
      throw Error('比較の上限を確認してください。');
  }
  const models: Target[] = [];
  for (const provider of operationProviders(operation, policy)) {
    if (provider === 'codex' || provider === 'claude') {
      if (live[provider] === true)
        models.push({ provider, model: provider });
      continue;
    }
    const huihui = provider === 'huihui';
    const small = OPERATION_WORK[operation] === 'chores';
    const catalog = huihui ? NOAH_MODELS.filter(m => 'unfiltered' in m && m.unfiltered && m.id.startsWith('huihui-')) : engineeringModels;
    for (const m of [...catalog].sort((a, b) => small ? a.bytes - b.bytes : b.bytes - a.bytes)) {
      if (m.bytes <= live.maxModelBytes && live.installed.some(row =>
        row.name === m.id && (!huihui || row.consent === NOAH_UNFILTERED_CONSENT) && (row.digest === m.digest || row.digest === 'sha256:' + m.digest)))
        models.push({ provider, model: m.id, digest: m.digest });
    }
  }

  // Reuse Eve's quality band and cost/latency comparison. Never promote missing
  // data to a free or instantaneous run, or retry a failed exam as unmeasured.
  const measured = records ? (['device', 'cloud'] as const).flatMap(place =>
    shelfCandidates(records.ledger, operation, place, records.onDate).filter(c =>
      models.some(m => m.provider !== 'huihui' && m.model === c.modelRef &&
        (m.provider === 'local' ? 'device' : 'cloud') === place))) : [];
  // The shelf uses rounded seconds for ranking. Keep milliseconds for a caller's limit.
  function meetsLatency(model: string) {
    if (maxMedianMs === undefined) return true;
    const place = models.find(m => m.model === model)?.provider === 'local' ? 'device' : 'cloud';
    const row = records?.ledger.rows.find(r => r.modelRef === model && r.stepRef === operation && r.place === place);
    const ms = row?.medianMs30d || row?.exam?.medianMs || 0;
    return ms > 0 && ms <= maxMedianMs;
  }
  const withinLimits = measured.filter(c =>
    meetsLatency(c.modelRef) &&
    (maxMilliYenPerAccepted === undefined || (c.accepted30d > 0 &&
      Math.ceil(c.costMilliYen30d / c.accepted30d) <= maxMilliYenPerAccepted)));
  const choice = chooseShelfModel(withinLimits, { sponsorOpen: false });
  const picked = choice.chosen
    ? models.find(m => m.model === choice.chosen?.modelRef)
    : maxMedianMs === undefined && maxMilliYenPerAccepted === undefined
      ? models.find(m => !measured.some(c => c.modelRef === m.model))
      : undefined;
  if (!picked) throw Error('この操作で許可・準備・比較条件を満たすモデルがありません。');
  return {
    operation, ...picked,
    candidates: models.map(m => m.model),
    basis: choice.chosen ? 'measured' : 'preference',
    reason: choice.chosen
      ? engineReason('measured', '品質、検収済み単価、応答時間で比較')
      : engineReason('preference', picked.provider === 'local' ? '役割表の席のモデルで、今使える物'
        : picked.provider === 'huihui' ? '本人が起動時に選んだモデルで、今使える物'
          : 'この端末でログインを確認できたモデル'),
  };
}
