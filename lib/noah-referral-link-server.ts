/** 紹介リンク（作業票 402）の、本番のつなぎ。開いているかは lib/noah-referral-server.ts が決める。閉じている時は D1 に触らない。 */
import { env, waitUntil } from 'cloudflare:workers';
import { requestUser } from './fund-store';
import type { NoahLinkUseRecorder } from './noah-link-use';
import { noahIsOperator, type NoahOperatorConfig } from './noah-operator';
import { createNoahReferralArrivalApi, createNoahReferralStopApi } from './noah-referral-link';
import { noahReferralLinkStore } from './noah-referral-server';

const viewer = (request: Request) => requestUser(request).catch(() => null);
/** 詳細の返事が「紹介リンクを出してよい」と言う Agent だけ。 */
async function allowed(agentId: string) {
  // 依頼の入口もこの file を読むので、一覧の入口は、要る時だけ読み込む。
  const { GET: getIntake } = await import('@/app/api/noah/intake/route');
  const response = await getIntake(new Request(`https://avoado.si/api/noah/intake?${new URLSearchParams({ id: agentId })}`));
  return response.ok && ((await response.json()) as { referralLink?: boolean }).referralLink === true;
}
export const noahReferralArrivalApi = () => createNoahReferralArrivalApi({ link: noahReferralLinkStore(), viewer, allowed });
export const noahReferralStopApi = () => createNoahReferralStopApi({ link: noahReferralLinkStore(),
  operator: async (request) => { const owner = await viewer(request); return !!owner && noahIsOperator(owner, env as unknown as NoahOperatorConfig); } });

function later(work: Promise<unknown>) {
  const quiet = work.catch(() => undefined);
  try { waitUntil(quiet); } catch { /* 数えられないだけ。元の操作は成功のまま。 */ }
}
/** つないだ・頼んだ、の応答の後に数える。数えられなくても、元の応答は変えない。 */
export async function noahReferralCounted(request: Request, kind: 'connected' | 'used', handle: (request: Request) => Promise<Response>) {
  const link = request.method === 'POST' && request.headers.get('cookie')?.includes('noah_ref=') ? noahReferralLinkStore() : null;
  const response = await handle(request);
  if (!link || !response.ok) return response;
  const copy = response.clone();
  later((async () => {
    const [owner, reply] = [await viewer(request), await copy.json() as { id?: unknown }];
    if (!owner || typeof reply.id !== 'string') return;
    const agentId = await link.first(owner, kind, reply.id);
    if (agentId) await link.count(request, { owner, agentId, kind });
  })());
  return response;
}
/** 公開した版への依頼（launch と delegation）。1 人・1 つの Agent につき 1 回。lib/noah-link-use-server.ts が、リンクのページの数と一緒に呼ぶ。 */
export const noahReferralUseRecorder: NoahLinkUseRecorder = async (request, read) => {
  const link = request.headers.get('cookie')?.includes('noah_ref=') ? noahReferralLinkStore() : null;
  if (!link) return;
  later((async () => {
    const use = await read(), agentId = use && await link.released(use);
    if (use && agentId) await link.count(request, { owner: use.user, agentId, kind: 'used' });
  })());
};
