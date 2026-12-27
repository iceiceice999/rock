/** 作業票 415 束 2。優先順は設計図の既存の点数だけで決める。 */
import { NOAH_ACCOUNTS, noahPlanBlueprints } from './noah-business.ts';
import { eveCreates, eveCreateOfficial } from './eve-earn-create.ts';
import { EVE_VERIFIED } from './eve-combination-catalog.ts';
import { EVE_EARN_LIMIT } from './eve-earn-plan.ts';
import type { EarnPayload } from './eve-earn-engine.ts';
import type { EveEarnRow } from './eve-earn-store.ts';
import type { EveStep } from './eve-combination.ts';
import { hasCurrentProfileConsent, type NoahProfile } from './noah-profile-contract.ts';
import type { ConfiguredRegistration } from './noah-registration.ts';
import type { RegistrationAvailability } from './noah-registration-contract.ts';

export type EarnHistory = EarnPayload & { row: EveEarnRow };
export const eveEarnActive = (row: EveEarnRow) => row.state !== 'finished' && row.state !== 'stopped';

type RegistrationStates = {
  providers: ConfiguredRegistration[];
  accountStates(request: Request, providers: ConfiguredRegistration[]): Promise<Record<string, RegistrationAvailability>>;
};

/** 登録の置き場が本人について確認した接続先だけ。値や表示名、似た名前から推測しない。 */
export async function eveEarnConnections(
  owner: string, profile: NoahProfile | null,
  sns: (owner: string) => Promise<readonly { status: string; provider: string }[]>,
  registration: (owner: string) => RegistrationStates,
) {
  if (!profile?.reuseEnabled || profile.paused || !hasCurrentProfileConsent(profile)) return [];
  const active = new Set((await sns(owner)).filter((a) => a.status === 'active').map((a) => a.provider));
  const runtime = registration(owner);
  const providers = runtime.providers.filter((p) => p.requiresAccount && NOAH_ACCOUNTS.some((a) => a.id === p.id));
  if (providers.length) {
    // 既存の availability 判定をサーバー内で呼ぶだけで登録やログインはしない。
    const states = await runtime.accountStates(new Request('https://internal.invalid/api/noah/registration'), providers);
    for (const { id } of providers) if (states[id] === 'ready') active.add(id);
  }
  return [...active];
}

/** 暗号を開くのは同じ本人・同じ運転の履歴だけ。値を移さず、本人の登録完了の印だけを使う。 */
export function eveEarnOwned(connected: readonly string[], history: readonly EarnHistory[]) {
  const owned = new Set(connected);
  for (const { combination, run } of history) {
    for (const step of combination.steps) {
      if (step.kind === 'human' && step.account && step.id === 'signup:' + step.account &&
          run.steps[step.id]?.state === 'done' && run.owner.some((answer) => answer.step === step.id)) {
        owned.add(step.account);
      }
    }
  }
  return owned;
}

/** 空いた分だけ。試した結果止めたもの、途中で失敗・結果不明になったものは再開しない。 */
export function eveEarnChoices(owned: ReadonlySet<string>, rows: readonly EveEarnRow[] = [], allowGig = true, revoked = new Set<string>(), createOpen = false) {
  const active = rows.filter(eveEarnActive);
  const free = EVE_EARN_LIMIT - active.length;
  if (free <= 0) return [];
  const used = new Set(rows.filter((r) => r.state !== 'finished' && !revoked.has(r.id)).map((r) => r.blueprintId));
  return noahPlanBlueprints(EVE_VERIFIED, new Set(owned))
    .filter((plan) => !plan.finance && !plan.hold && (allowGig || plan.model !== 'gig') && plan.gaps.length === 0 && !used.has(plan.id))
    .filter((plan) => !eveCreates(plan.id) || (createOpen === true && eveCreateOfficial() !== 'never'))
    .slice(0, free);
}

// ASP の口と、そこに登録した掲載先は別。ブログの登録で SNS の登録や個別の提携を済ませない。
export function registrationKey(step: EveStep, blueprint: string) {
  if (!step.account) return null;
  if (step.kind === 'human' && step.id === 'signup:' + step.account) return step.id;
  if (step.kind !== 'tap' || step.id !== 'media:' + step.account) return null;
  const [model, , channel] = blueprint.split(':');
  return model === 'affiliate' && channel ? step.id + ':' + channel : null;
}

/** 先に頼んだ回を優先。まだなら、作成順と回の番号で同じ登録の担当を 1 つに決める。 */
export function eveEarnRegistration(step: EveStep, row: EveEarnRow, history: readonly EarnHistory[], owned: ReadonlySet<string>) {
  const key = registrationKey(step, row.blueprintId);
  if (key === null) return 'other';
  if (step.kind === 'human' && step.account && owned.has(step.account)) return 'reuse';
  const related = history.filter((h) => h.combination.steps.some((s) => registrationKey(s, h.row.blueprintId) === key));
  if (related.some((h) => h.run.steps[step.id]?.state === 'done' && h.run.owner.some((item) => item.step === step.id))) return 'reuse';
  const needs = related.filter((h) => eveEarnActive(h.row));
  const first = needs.find((h) => h.run.steps[step.id]?.state === 'owner') ?? needs[0];
  return first && first.row.id !== row.id ? 'defer' : 'ask';
}

/** 取り消しを本人から返された回だけ、次に同じ設計図を試してよい。通常の停止は従来どおり。 */
export const eveEarnRevokedRows = (history: readonly EarnHistory[]) =>
  new Set(history.filter(h => h.retryAfterRevoked === true).map(h => h.row.id));

/** 設計図ごとの最後の提携印。取り消された印を飛ばして古い承認へ戻らない。 */
export function eveEarnApprovalRows(history: readonly EarnHistory[]) {
  const latest = new Map<string, EarnHistory>();
  for (const item of history) {
    if (!item.row.blueprintId.startsWith('affiliate:')) continue;
    const applied = item.run.steps.apply;
    const output = applied?.output as { status?: string } | undefined;
    if (applied?.state === 'done' && output?.status === 'approved') latest.set(item.row.blueprintId, item);
  }
  return [...latest.values()].filter(h => !h.approvalRevoked);
}
