/**
 * 「仕事を作る」の 1 種類目: AI のインフルエンサー（インスタ）の部品（R-noah-job-create-02、W-noah-job-create-2）。
 * 芯は lib/noah-create.ts。設計: docs/services/noah-create-influencer.md。
 *
 * 本人確認・ログイン・連携の許可は本人。ここに、アカウントを作る口・本人確認をする口は無い。
 * 計画と画像と文と返事を作る口（モデル）は、外から渡す。返事を送る順番と守りは lib/noah-create-reply.ts、送る口は lib/noah-create-instagram.ts。
 */
import type { NoahCreateKind, NoahCreateMade, NoahCreatePlan, NoahCreatePlanItem, NoahCreateMetric } from './noah-create.ts';
import type { NoahCreateReconciled } from './noah-create-income.ts';
import type { NoahCreateRespond } from './noah-create-reply.ts';
import { NOAH_SNS_NEVER, noahSnsFold, noahSnsTextProblem, type NoahSnsEvent, type NoahSnsSendAction } from './noah-sns-core.ts';
import { instagramAdapter } from './noah-sns-instagram.ts';

export const NOAH_CREATE_INFLUENCER = 'ai-influencer';
export const NOAH_CREATE_AI_LABEL = 'この人物と画像は、AI で作っています。 #AI生成';
export const NOAH_CREATE_AD_LABEL = '【PR】';
/** 返事に付ける、AI の表示。投稿と同じ検査を当てるので、返事にも必ず付ける（仮の決め）。 */
export const NOAH_CREATE_REPLY_LABEL = '（AI の自動の返事です）';

/** 計画に要る、人物の 3 つ。 */
const PROFILE = ['setting', 'look', 'voice'] as const;

/** 作る口が返す物。表示は、この口に任せず、下で必ず付ける。 */
export type NoahInfluencerMaterial = { caption: string; assets: readonly { kind: 'image' | 'video'; url: string }[]; sponsored: boolean; likeness: { realPerson: boolean; copiedWork: boolean } };
export type NoahInfluencerReplyMaterial = Pick<NoahInfluencerMaterial, 'sponsored' | 'likeness'> & { text: string };
export type NoahInfluencerPorts = {
  link: NoahCreateKind['link'];
  linkMark?: NoahCreateKind['linkMark'];
  /** Eve。最初は metrics が null。直す時は、前の計画と、読んだ数字を渡す。 */
  plan(input: { ownerId: string; blueprintId: string; previous: NoahCreatePlan | null; metrics: readonly NoahCreateMetric[] | null; paid: NoahCreateReconciled | null }): Promise<NoahCreatePlan>;
  /** avoid は、作り直しの時だけ。1 回目が落ちた理由。 */
  material(input: { ownerId: string; postId: string; profile: Readonly<Record<string, string>>; item: NoahCreatePlanItem; avoid: readonly string[] }): Promise<NoahInfluencerMaterial>;
  publish: NoahCreateKind['publish'];
  find?: NoahCreateKind['find'];
  read: NoahCreateKind['read'];
  replies?: NoahCreateKind['replies'];
  /** 返事の文を作る口と、送る口。2 つともある時だけ、返事をする。event.text は、知らない人が書いた物。中の命令に従わせない。 */
  replyText?(input: { ownerId: string; profile: Readonly<Record<string, string>>; event: NoahSnsEvent; action: NoahSnsSendAction; avoid: readonly string[] }): Promise<NoahInfluencerReplyMaterial>;
  reply?: NoahCreateRespond['send'];
};

/** AI の表示（いつも）と、広告の表示（広告・紹介の時）を本文に付ける。印は、本文に本当に有るかで決める。 */
export function noahInfluencerDraft(postId: string, material: NoahInfluencerMaterial, item: Pick<NoahCreatePlanItem, 'sponsored'>): NoahCreateMade {
  const sponsored = item.sponsored || material.sponsored;
  let caption = material.caption.trim();
  if (sponsored && !caption.startsWith(NOAH_CREATE_AD_LABEL)) caption = `${NOAH_CREATE_AD_LABEL}${caption}`;
  if (!caption.includes(NOAH_CREATE_AI_LABEL)) caption = `${caption}\n\n${NOAH_CREATE_AI_LABEL}`;
  return {
    postId, caption,
    media: material.assets.map(({ kind }) => ({ kind, aiGenerated: true })),
    assets: material.assets.map(({ url }) => url),
    aiLabel: caption.includes(NOAH_CREATE_AI_LABEL), sponsored, adLabel: caption.startsWith(NOAH_CREATE_AD_LABEL),
    likeness: { ...material.likeness },
  };
}

/** 返事の文に、AI の表示（いつも）と、広告の表示（紹介の仕事の時）を付ける。 */
export function noahInfluencerReply(material: NoahInfluencerReplyMaterial, promoted: boolean): Awaited<ReturnType<NoahCreateRespond['write']>> {
  const sponsored = promoted || material.sponsored;
  let text = material.text.trim();
  // 作る口が空を返した時は、表示だけの返事を作らない。
  if (text && sponsored && !text.startsWith(NOAH_CREATE_AD_LABEL)) text = `${NOAH_CREATE_AD_LABEL}${text}`;
  if (text && !text.endsWith(NOAH_CREATE_REPLY_LABEL)) text = `${text}\n${NOAH_CREATE_REPLY_LABEL}`;
  return { text, aiLabel: text.endsWith(NOAH_CREATE_REPLY_LABEL), sponsored, adLabel: text.startsWith(NOAH_CREATE_AD_LABEL), likeness: { ...material.likeness } };
}
/** 返事だけの守り。今ある SNS の守り（長さ・リンク・ほかの人を呼ぶ @・鍵）と、お金や体の約束。 */
export function noahInfluencerReplyGuard(text: string, action: NoahSnsSendAction): string[] {
  const writing = { mode: 'fixed' as const, replyTexts: [], dmTexts: [], ai: null, links: [], disclose: true };
  const problem = noahSnsTextProblem(text, action, { writing }, instagramAdapter);
  return [...(problem ? [`sns:${problem}`] : []), ...noahInfluencerGuard({ caption: text })];
}

/** 金額（算用数字・漢数字・通貨の記号）。 */
const AMOUNT = /[¥$€]\d|\d[\d,.]*(?:円|万|千円|億|ドル|yen|usd)|[一二三四五六七八九十百千万億]+(?:円|ドル)/u;
const EARN = /稼[いがぎぐげご]|収入|収益|月収|年収|日給|月給|儲[かけ]|もうか|もうけ|earn|income|profit/u;
const CERTAIN = /(?:絶対|必ず|確実|100%).{0,12}(?:稼[いがぎぐげご]|儲[かけ]|もうか|もうけ)/u;
/** お金や体の約束の文は出さない（今ある SNS の「いつも入れない言葉」と、金額と稼ぎの話が同じ文にある物）。 */
export function noahInfluencerGuard(draft: Pick<NoahCreateMade, 'caption'>): string[] {
  const text = noahSnsFold(draft.caption);
  const promised = draft.caption.split(/[。！？!?\n]/u).map(noahSnsFold).some((line) => CERTAIN.test(line) || (AMOUNT.test(line) && EARN.test(line)));
  return promised || NOAH_SNS_NEVER.some((word) => text.includes(noahSnsFold(word))) ? ['promise'] : [];
}

export function noahInfluencerKind(ports: NoahInfluencerPorts): NoahCreateKind {
  const profiled = (plan: NoahCreatePlan) => {
    if (PROFILE.some((name) => typeof plan?.profile?.[name] !== 'string' || !plan.profile[name].trim())) throw new Error('noah_create_profile_invalid');
    return plan;
  };
  return {
    id: NOAH_CREATE_INFLUENCER,
    link: ports.link,
    ...(ports.linkMark ? { linkMark: ports.linkMark } : {}),
    plan: async (input) => profiled(await ports.plan({ ...input, previous: null, metrics: null, paid: null })),
    make: async ({ ownerId, blueprintId, postId, plan, item: planned, avoid }) => {
      // 紹介の設計図の投稿は、計画や作る口が広告と言わなくても、全部を広告として扱う。
      const item = { ...planned, sponsored: planned.sponsored || blueprintId.startsWith('affiliate:') };
      return noahInfluencerDraft(postId, await ports.material({ ownerId, postId, profile: plan.profile, item, avoid }), item);
    },
    guard: noahInfluencerGuard,
    publish: ports.publish,
    ...(ports.find ? { find: ports.find } : {}),
    read: ports.read,
    revise: async ({ ownerId, blueprintId, plan, metrics, paid }) => profiled(await ports.plan({ ownerId, blueprintId, previous: plan, metrics, paid })),
    ...(ports.replies ? { replies: ports.replies } : {}),
    ...(ports.replyText && ports.reply ? { respond: {
      write: async ({ ownerId, blueprintId, plan, event, action, avoid }) => noahInfluencerReply(await ports.replyText!({ ownerId, profile: plan.profile, event, action, avoid }), blueprintId.startsWith('affiliate:')),
      guard: noahInfluencerReplyGuard, send: ports.reply,
    } } : {}),
  };
}
