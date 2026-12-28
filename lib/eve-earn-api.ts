/**
 * 「稼ぎたい」の答えを返す口（GET /api/eve/earn。W-eve-earn-phrase-2）と、送った時に動かす操作（W-eve-earn-phrase-3）。
 *
 * - 登録情報を読むのは、この中だけ。外へ出すのは「ある・無い」から選んだ答えだけで、氏名・番号・住所・書類の中身は返さない。記録にも書かない。
 * - GET /api/eve/earn は読むだけ。何も保存しない・起こさない。この口に POST は無い（今までと同じ 405）。
 * - 動かす操作（createEveEarnAction）は、「続けて任せる」の口（POST /api/noah/standing の操作 earn）から呼ぶ。利用者の運転を、その 1 つの仕組みに寄せるため。
 *   送った本人の「稼ぐ」の Agent（1 人 1 つ）を作る・起こす・また始める・目的を替える（lib/eve-earn-agent.ts）。
 *   Agent の番号は受け取らない。動かすのは、確かめた本人の物だけ。応募・公開・登録・支払いは、1 つもしない。
 * - 続けて任せる仕組み（NOAH_STANDING）が閉じている時と、印の列（drizzle/0142_noah_standing_purpose.sql）がまだ無い時は、
 *   GET の返事は今までと 1 文字も変わらず、動かす操作は「知らない操作」と同じ返事になる。設定 EVE_EARN_PHRASE が、その人に閉じている時も同じ。
 * - 設定 EVE_EARN_PHRASE。無い時・知らない値の時は閉じる。
 *     operator            … 運営の人だけ
 *     operator,owner-v1:… … 運営の人と、書いた本人の印の人だけ
 *     on                  … 全員
 */
import { EVE_EARN_SEND_ID, type EveEarnAgent, type EveEarnAgentView } from './eve-earn-agent.ts';
import type { EarnButtonView, EveButtonFlow } from './eve-earn-button-flow.ts';
import { EVE_EARN_PICKS, EVE_EARN_UNKNOWN, eveEarnPlan, type EveEarnFacts, type EveEarnPlan } from './eve-earn-plan.ts';
import { revenueSkills } from './eve-revenue-cloud.ts';
import { hasCurrentProfileConsent, type NoahProfile, type ProfileField } from './noah-profile-contract.ts';
import { ownerScopeFor } from './owner-intent.ts';
import { earnButtonOpen, earnSheet, earnState, type EarnSheet } from './eve-earn-button.ts';
import { NOAH_VENUES } from './noah-hands.ts';

/** 本人の運転の記録（「稼ぐ」の印の、続けて任せる Agent）。画面は、これが動いている時だけ「下書きを作っています」を出す。 */
export type EveEarnRun = { state: 'running' | 'stopped'; updatedAt: number };
/** earn は、運転につなげる時だけ付く。無い時は、選び出しだけ（今までと同じ返事）。 */
export type EveEarnView = { open: false } | { open: true; plan: EveEarnPlan; run: EveEarnRun | null; earn?: EveEarnAgentView; sheetAvailable?: true; buttonAvailable?: true };
export type EveEarnSheetView = { open: true; sheet: EarnSheet; state: 'setup' };
export type EveEarnDependencies = {
  setting: string | undefined;
  buttonSetting?: string;
  button?: EveButtonFlow;
  /** 本人。サインインしていない時は、Error('UNAUTHORIZED')。 */
  authenticate(request: Request): Promise<string>;
  operator: (owner: string) => Promise<boolean>;
  profile(owner: string): Promise<NoahProfile | null>;
  /** つながっている売り場・場所の番号。 */
  accounts(owner: string): Promise<readonly string[]>;
  run?(owner: string): Promise<EveEarnRun | null>;
  /** 続けて任せる仕組みへのつなぎ（W-eve-earn-phrase-3）。閉じている時は、渡さないか null。 */
  agent?: EveEarnAgent | null;
  /** 続けて任せる仕組みが、その人に開いているか。人を限っている時だけ渡る（作業票 412 の D7）。 */
  agentAllows?(owner: string): Promise<boolean>;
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
  // 全部の停止をした人は、登録情報が空でも止まる（何も作らない・始めない）。
  return { reuse: stored || profile?.paused ? 'stopped' : 'ok', has: { email: false, phone: false, address: false, bank: false, identity: false }, roles: [], accounts: [] };
}

const json = (body: EveEarnView | EveEarnSheetView | EarnButtonView | { error: string }, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});

/** 運転につなげるか。続けて任せる仕組みが閉じている時・その人に開いていない時・印の列が無い時・読めない時は null（選び出しだけにする）。 */
async function agentOf(deps: Pick<EveEarnDependencies, 'agent' | 'agentAllows'>, owner: string): Promise<EveEarnAgent | null> {
  if (!deps.agent) return null;
  try { return (!deps.agentAllows || await deps.agentAllows(owner)) && await deps.agent.ready() ? deps.agent : null; } catch { return null; }
}
const pickOf = (value: unknown) => (EVE_EARN_PICKS.some((item) => item.id === value) ? value as string : null);

export function createEveEarnApi(deps: EveEarnDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'GET') return json({ error: '対応しない操作です。' }, 405);
    try {
      const params = new URL(request.url).searchParams;
      const sheetRequested = params.get('action') === 'sheet';
      const publicationRequested = params.get('action') === 'publication';
      if (sheetRequested ? !deps.buttonSetting?.trim() : !deps.setting?.trim()) return json({ open: false });
      let owner: string | null = null;
      try { owner = await deps.authenticate(request); }
      catch (error) { if (!(error instanceof Error && error.message === 'UNAUTHORIZED')) throw error; }
      if (publicationRequested) {
        const revision = Number(params.get('revision')), runId = params.get('runId'), stepId = params.get('stepId');
        if (!owner || !deps.button || !Number.isSafeInteger(revision) || revision < 1 || !runId || !stepId
          || !await eveEarnOpen(deps.setting, owner, deps.operator)
          || !await earnButtonOpen(deps.buttonSetting, owner, deps.operator)
          || !await deps.button.available(owner) || !await agentOf(deps, owner)) return json({ open: false }, 404);
        const zip = await deps.button.publication(owner, revision, runId, stepId);
        if (!zip) return json({ open: false }, 404);
        return new Response(new Uint8Array(zip), { headers: { 'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="eve-publication.zip"', 'Cache-Control': 'private, no-store',
          Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' } });
      }
      if (sheetRequested) {
        const state = earnState(await earnButtonOpen(deps.buttonSetting, owner, deps.operator));
        if (state.kind !== 'setup' || !owner) return json({ open: false });
        if (deps.button) {
          if (!await eveEarnOpen(deps.setting, owner, deps.operator)) return json({ open: false });
          return json(await deps.button.view(owner) ?? { open: false });
        }
        const [profile, accounts] = await Promise.all([deps.profile(owner), deps.accounts(owner)]);
        const facts = eveEarnFacts(profile, accounts, deps.now());
        const plan = eveEarnPlan(facts, params.get('pick'));
        return json({ open: true, state: state.kind, sheet: await earnSheet(facts, plan, NOAH_VENUES['upwork-jobs']) });
      }
      if (!await eveEarnOpen(deps.setting, owner, deps.operator)) return json({ open: false });
      const [profile, accounts, run] = owner
        ? await Promise.all([deps.profile(owner), deps.accounts(owner), deps.run?.(owner) ?? null])
        : [null, [], null];
      const facts = owner ? eveEarnFacts(profile, accounts, deps.now()) : EVE_EARN_UNKNOWN;
      const plan = eveEarnPlan(facts, params.get('pick'));
      // 運転の様子。つなげない時・読めない時は、選び出しだけを返す（運転の様子を、推し量って出さない）。
      const agent = owner ? await agentOf(deps, owner) : null;
      const seen = owner && agent ? await agent.view(owner, await ownerScopeFor(owner), facts.accounts).catch(() => null) : null;
      // 「任せる事の紙」（lib/eve-earn-button.ts。見せるだけで、何も動かさない）を読める本人にだけ付ける印。運転の様子がある時も、無い時も同じ。
      const sheet = !owner || !await earnButtonOpen(deps.buttonSetting, owner, deps.operator) ? {}
        : !deps.button ? { sheetAvailable: true as const }
        : agent && await deps.button.available(owner) ? { buttonAvailable: true as const } : {};
      if (seen) return json({ open: true, plan, run: seen.run, earn: seen.earn, ...sheet });
      return json({ open: true, plan, run: run && { state: run.state, updatedAt: run.updatedAt }, ...sheet });
    } catch {
      // 読めなかった時に「登録情報が無い」とは言わない。画面は、今までの棚の検索のまま動く。
      return json({ error: '登録情報を読めませんでした。' }, 503);
    }
  };
}

const OPS = ['start', 'resume', 'switch'] as const;
/**
 * 送った時に動かす操作（「続けて任せる」の口の操作 earn が呼ぶ。本人は、その口が確かめた物）。
 * body: { op: start（「稼ぎたい」を送った）・resume（本人が「また始める」を押した）・switch（別の候補を押した）, sendId, timeZone?, pick?, optionId?, revision? }。revision は、resume の時だけ（画面が見ていた行の版）。
 * 返すのは結果の符号。その人に開いていない時・運転につなげない時・形の合わない求めには null（呼んだ口が「知らない操作」と同じ返事をする）。
 */
export function createEveEarnAction(deps: Pick<EveEarnDependencies, 'setting' | 'operator' | 'profile' | 'accounts' | 'agent' | 'agentAllows' | 'now' | 'buttonSetting' | 'button'>) {
  return async (owner: string, body: Record<string, unknown>): Promise<string | null> => {
    if (!owner || !deps.setting?.trim() || !await eveEarnOpen(deps.setting, owner, deps.operator)) return null;
    if (typeof body.op === 'string' && body.op.startsWith('button-')) {
      if (!deps.button || !await earnButtonOpen(deps.buttonSetting, owner, deps.operator)) return null;
      return deps.button.act(owner, body);
    }
    const agent = await agentOf(deps, owner);
    const op = OPS.find((item) => item === body.op);
    if (!agent || !op || typeof body.sendId !== 'string' || !EVE_EARN_SEND_ID.test(body.sendId)
      || (body.pick !== undefined && body.pick !== null && pickOf(body.pick) === null)
      || (body.timeZone !== undefined && typeof body.timeZone !== 'string')
      || (body.revision !== undefined && !(op === 'resume' && Number.isSafeInteger(body.revision) && (body.revision as number) >= 1))
      || ((op === 'switch') !== (typeof body.optionId === 'string' && body.optionId.length > 0 && body.optionId.length <= 120))) return null;
    const [profile, accounts] = await Promise.all([deps.profile(owner), deps.accounts(owner)]);
    const facts = eveEarnFacts(profile, accounts, deps.now());
    const send = { sendId: body.sendId, ...(body.revision === undefined ? {} : { revision: body.revision as number }), timeZone: body.timeZone, facts, plan: eveEarnPlan(facts, pickOf(body.pick)) };
    return op === 'switch' ? agent.switchTo(owner, { ...send, optionId: body.optionId as string }) : agent.start(owner, send, op === 'resume');
  };
}
