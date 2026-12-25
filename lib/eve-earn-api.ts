/**
 * 「稼ぎたい」の答えを返す口（GET /api/eve/earn。W-eve-earn-phrase-2）。
 *
 * - 登録情報を読むのは、この口の中だけ。外へ出すのは「ある・無い」から選んだ答えだけで、氏名・番号・住所・書類の中身は返さない。記録にも書かない。
 * - 読むだけ。応募・公開・登録・支払い・保存を、1 つもしない。
 * - 設定 EVE_EARN_PHRASE。無い時・知らない値の時は閉じる。
 *     operator            … 運営の人だけ
 *     operator,owner-v1:… … 運営の人と、書いた本人の印の人だけ
 *     on                  … 全員
 */
import { EVE_EARN_UNKNOWN, eveEarnPlan, type EveEarnFacts, type EveEarnPlan } from './eve-earn-plan.ts';
import { revenueSkills } from './eve-revenue-cloud.ts';
import { hasCurrentProfileConsent, type NoahProfile, type ProfileField } from './noah-profile-contract.ts';
import { ownerScopeFor } from './owner-intent.ts';
import { earnButtonOpen, earnSheet, earnState, type EarnSheet } from './eve-earn-button.ts';
import { NOAH_VENUES } from './noah-hands.ts';

/** 本人の運転の記録（次の組 W-eve-earn-phrase-3 が作る）。画面は、これが動いている時だけ「探しています」を出す。 */
export type EveEarnRun = { state: 'running' | 'stopped'; updatedAt: number };
export type EveEarnView = { open: false } | { open: true; plan: EveEarnPlan; run: EveEarnRun | null; sheetAvailable?: true };
export type EveEarnSheetView = { open: true; sheet: EarnSheet; state: 'setup' };
export type EveEarnDependencies = {
  setting: string | undefined;
  buttonSetting?: string;
  /** 本人。サインインしていない時は、Error('UNAUTHORIZED')。 */
  authenticate(request: Request): Promise<string>;
  operator: (owner: string) => Promise<boolean>;
  profile(owner: string): Promise<NoahProfile | null>;
  /** つながっている売り場・場所の番号。 */
  accounts(owner: string): Promise<readonly string[]>;
  run?(owner: string): Promise<EveEarnRun | null>;
  now(): number;
};

/** 本人に開いているか。 */
export async function eveEarnOpen(setting: string | undefined, owner: string | null, operator: (owner: string) => Promise<boolean>): Promise<boolean> {
  const allow = (setting ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  if (allow.includes('on')) return true;
  if (!owner || !allow.length) return false;
  if (allow.includes('operator') && await operator(owner)) return true;
  return allow.includes(await ownerScopeFor(owner));
}

/** 登録情報を「ある・無い」の印にする。中身は、ここから先へ渡さない。 */
export function eveEarnFacts(profile: NoahProfile | null, accounts: readonly string[], now: number): EveEarnFacts {
  const filled = (...fields: ProfileField[]) => fields.every((field) => Boolean(profile?.fields[field]?.trim()));
  const stored = Boolean(profile && (profile.documents.length || Object.values(profile.fields).some((value) => value?.trim())));
  const reusable = Boolean(profile && profile.reuseEnabled && !profile.paused && hasCurrentProfileConsent(profile));
  const expiry = profile?.fields.identityExpiry?.trim();
  const has = {
    email: filled('email'), phone: filled('phone'), address: filled('address'),
    bank: filled('bankName', 'bankBranch', 'bankType', 'bankNumber', 'bankHolder'),
    identity: Boolean(profile?.documents.length) && !(expiry && expiry < new Date(now).toISOString().slice(0, 10)),
  };
  if (reusable) return { reuse: 'ok', has, roles: revenueSkills(profile), accounts };
  return { reuse: stored ? 'stopped' : 'ok', has: { email: false, phone: false, address: false, bank: false, identity: false }, roles: [], accounts: [] };
}

const json = (body: EveEarnView | EveEarnSheetView | { error: string }, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});

export function createEveEarnApi(deps: EveEarnDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'GET') return json({ error: '対応しない操作です。' }, 405);
    try {
      const params = new URL(request.url).searchParams;
      const sheetRequested = params.get('action') === 'sheet';
      if (sheetRequested ? !deps.buttonSetting?.trim() : !deps.setting?.trim()) return json({ open: false });
      let owner: string | null = null;
      try { owner = await deps.authenticate(request); }
      catch (error) { if (!(error instanceof Error && error.message === 'UNAUTHORIZED')) throw error; }
      if (sheetRequested) {
        const state = earnState(await earnButtonOpen(deps.buttonSetting, owner, deps.operator));
        if (state.kind !== 'setup' || !owner) return json({ open: false });
        const [profile, accounts] = await Promise.all([deps.profile(owner), deps.accounts(owner)]);
        const facts = eveEarnFacts(profile, accounts, deps.now());
        const plan = eveEarnPlan(facts, params.get('pick'));
        return json({ open: true, state: state.kind, sheet: await earnSheet(facts, plan, NOAH_VENUES['upwork-jobs']) });
      }
      if (!await eveEarnOpen(deps.setting, owner, deps.operator)) return json({ open: false });
      const [profile, accounts, run] = owner
        ? await Promise.all([deps.profile(owner), deps.accounts(owner), deps.run?.(owner) ?? null])
        : [null, [], null];
      const plan = eveEarnPlan(owner ? eveEarnFacts(profile, accounts, deps.now()) : EVE_EARN_UNKNOWN, params.get('pick'));
      return json({ open: true, plan, run: run && { state: run.state, updatedAt: run.updatedAt },
        ...(await earnButtonOpen(deps.buttonSetting, owner, deps.operator) ? { sheetAvailable: true as const } : {}) });
    } catch {
      // 読めなかった時に「登録情報が無い」とは言わない。画面は、今までの棚の検索のまま動く。
      return json({ error: '登録情報を読めませんでした。' }, 503);
    }
  };
}
