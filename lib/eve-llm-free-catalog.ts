// ローカル比較。カタログから設定、見積、許可、送信先を作らない。
// 一覧の family は検索用。測定と利用枠は、事業者とモデル ID の両方が同じ時だけ照合する。
import { chooseShelfModel } from './eve-model-shelf.ts';
import { shelfCandidates, type ShelfLedger } from './eve-shelf-ledger.ts';
import { NOAH_FREE_CLOUD_LIMITS as limits, noahCloudCallNeuronsCap, isNoahPersonalModel } from './noah-cloud-contract.ts';
import { isNoahUnfilteredModelName } from './noah-model-catalog.mjs';
import { textModelProviderDefinition } from './llm-providers.ts';
import { freeTierRecords } from './eve-workshop.ts';

type FreeProvider = {
  provider: string;
  tier: 'permanent' | 'renewable' | 'trial';
  checked: string;
  card: boolean;
  flags: string[];
  chatV1: boolean;
  models: [id: string, family: string, contextTokens: number | null][];
};
type Snapshot = { source: { revision: string; attribution: string; license: string }; providers: FreeProvider[] };
type CurrentShelf = { ledger: ShelfLedger; sha256: string; onDate: string };
type Options = {
  step: string; inputBytes: number;
  provider?: string; model?: string; family?: string; tier?: string; noCard?: boolean;
  accountLeft?: number; ownerLeft?: number;
};
const workers = 'cloudflare-workers-ai';
const tiers = ['permanent', 'renewable', 'trial'];

function remaining(value: number | undefined, max: number) {
  if (value === undefined) return null;
  if (!Number.isSafeInteger(value) || value < 0 || value > max) throw Error('残りの neuron を確認してください。');
  return value;
}

export function compareFreeCatalog(snapshot: Snapshot, current: CurrentShelf | null, options: Options) {
  const { step, inputBytes, tier } = options;
  if (!Number.isSafeInteger(inputBytes) || inputBytes < 1 || inputBytes > limits.modelInputBytes)
    throw Error('入力全体のバイト数を確認してください。');
  if (tier !== undefined && !tiers.includes(tier)) throw Error('無料枠の種類を確認してください。');
  if (!/^[a-z0-9-]{1,64}$/.test(step) || (current && !current.ledger.steps.some(s => s.stepRef === step)))
    throw Error('モデルの棚にある工程を指定してください。');

  // The worker reserves a full job before the first call, regardless of the estimate.
  const accountLeft = remaining(options.accountLeft, limits.dailyNeurons);
  const ownerLeft = remaining(options.ownerLeft, limits.ownerDailyNeurons);
  const reservation = [accountLeft, ownerLeft].some(n => n !== null && n < limits.jobNeurons)
    ? 'insufficient' : accountLeft === null || ownerLeft === null ? 'unknown' : 'fits';
  const exam = current?.ledger.steps.find(s => s.stepRef === step);
  const measured = current && exam ? shelfCandidates(current.ledger, step, 'cloud', current.onDate).filter(c =>
    current.ledger.rows.some(r => r.place === 'cloud' && r.stepRef === step && r.providerRef === workers &&
      r.ownerKind === 'provider' && r.modelRef === c.modelRef &&
      r.exam && r.exam.measuredOn <= current.onDate && r.exam.examSet === exam.examSet &&
      r.exam.examSetSha256 === exam.examSetSha256)) : [];
  const routes = snapshot.providers.flatMap(p => {
    // R-company-credits-03 の残りの列。null は未確認。画面と同じ記録を読む。
    const { limit, until, page, confirmed } = Object.hasOwn(freeTierRecords, p.provider)
      ? freeTierRecords[p.provider] : { limit: null, until: null, page: null, confirmed: null };
    if ((options.provider !== undefined && p.provider !== options.provider) ||
        (tier !== undefined && p.tier !== tier) || (options.noCard && p.card)) return [];
    return p.models.flatMap(([id, family, context]) => {
      if ((options.model !== undefined && id !== options.model) ||
          (options.family !== undefined && options.family !== family) ||
          [p.provider, id, family].some(isNoahUnfilteredModelName)) return [];
      const contextFit = context === null ? 'unknown' : inputBytes + limits.outputTokens <= context ? 'fits' : 'check';
      const cap = p.provider === workers && isNoahPersonalModel(id)
        ? noahCloudCallNeuronsCap(inputBytes, limits.outputTokens, id) : null;
      const measurement = cap === null ? null : measured.find(m => m.modelRef === id);
      const adapter = p.provider === 'google-ai-studio' ? 'google' : p.chatV1 ? 'openai-compatible' : null;
      return [{
        provider: p.provider, model: id, family, tier: p.tier, card: p.card, checked: p.checked,
        limit, until, page, confirmed, flags: p.flags, context, contextFit,
        adapterHint: cap !== null ? 'noah-personal' : adapter && textModelProviderDefinition(adapter).id,
        callNeuronsCap: cap, examPassed: measurement?.examPassed ?? null,
        costMilliYenPerAccepted: measurement?.accepted30d
          ? Math.ceil(measurement.costMilliYen30d / measurement.accepted30d) : null,
        medianSeconds: measurement?.medianSeconds || null,
      }];
    });
  }).sort((a, b) => tiers.indexOf(a.tier) - tiers.indexOf(b.tier) || Number(a.card) - Number(b.card));
  const candidates = measured.filter(c => c.medianSeconds > 0 && routes.some(r => r.callNeuronsCap !== null && r.model === c.modelRef &&
    r.tier === 'permanent' && !r.flags.length && r.contextFit === 'fits' &&
    r.callNeuronsCap <= limits.jobNeurons && reservation === 'fits'));
  const choice = chooseShelfModel(candidates, { sponsorOpen: false });
  return {
    source: snapshot.source, mode: 'offline-comparison',
    note: '接続・無料提供・残量を保証しません。枠は手入力の試算です。送信、予約、設定変更は行いません。',
    step, inputBytes, outputTokens: limits.outputTokens, ledgerSha256: current?.sha256 ?? null,
    workersBudget: { accountLeft, ownerLeft, jobReservation: limits.jobNeurons, reservation },
    shelfComparison: choice.chosen?.modelRef ?? null,
    shelfDate: current?.onDate ?? null,
    reason: !routes.some(r => r.callNeuronsCap !== null) ? '絞り込みの結果にNoahの試算対象がありません。'
      : reservation === 'unknown' ? '全体と本人の残り枠を両方指定してください。'
      : reservation === 'insufficient' ? '1件分を取り置けません。'
      : !candidates.length ? 'この条件で測定記録と照合できるNoahの経路がありません。'
      : choice.chosen ? '棚の例題と品質、実費、応答時間の比較結果です。' : choice.reasonJa,
    providerCount: new Set(routes.map(r => r.provider)).size,
    routeCount: routes.length, familyCount: new Set(routes.map(r => r.family)).size, routes,
  };
}
