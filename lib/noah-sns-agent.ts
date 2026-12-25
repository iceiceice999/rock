/**
 * 今ある Agent を、SNS のルールの「反応の文を作る役」にする時の、純粋な関数（R-eve-sns-extension-12）。
 * 通信も保存もしない。本人が使える Agent かは、サーバー（lib/noah-sns-agent-store.ts）が確かめる。
 */
import type { NoahAgentManifest } from './noah-agent-upload.ts';
import { NOAH_SNS_LIMITS, noahSnsHasControl, type NoahSnsAgentRef, type NoahSnsRuleSpec } from './noah-sns-core.ts';
import { looksLikeNoahSecret } from './noah-connect-requirements.ts';
import { noahSnsBlankSpec, type NoahSnsWishView } from './noah-sns-wish.ts';

/** 下書きに入れる Agent。purpose は「何のための返事か」の欄に入れる文。 */
export type NoahSnsAgent = NoahSnsAgentRef & { purpose: string };
export type NoahSnsAgentCandidate =
  | { source: 'upload'; uploadState: string; manifest: Pick<NoahAgentManifest, 'adapter' | 'permissions'> }
  | { source: 'personal'; trial?: string; hands?: readonly string[] };

/**
 * SNS の反応に使える Agent か。文を受け取って文を返すと、データから言える物だけを通す。
 * - 自分用 Agent: 文を返すだけの物。試験に通っていない物と、外へ働きかける手を持つ物は通さない。
 * - 登録した Agent: 文のやり取りの口（A2A）で、外へ書く・お金を動かす権限を求めない物。ツール（MCP）・Web の画面・Mac で動く物は、文を返すと言い切れない。
 */
export function noahSnsAgentUsable(agent: NoahSnsAgentCandidate): boolean {
  if (agent.source === 'personal') return agent.trial !== 'untested' && !agent.hands?.length;
  return agent.uploadState === 'ready' && agent.manifest.adapter === 'a2a' && !agent.manifest.permissions.some((permission) => permission === 'external_write' || permission === 'financial');
}

export const noahSnsAgentHref = (source: NoahSnsAgentRef['source'], id: string) => `/noah/sns?agent=${encodeURIComponent(`${source}:${id}`)}`;
export function parseNoahSnsAgentKey(value: unknown): Pick<NoahSnsAgentRef, 'source' | 'id'> | null {
  const found = typeof value === 'string' ? /^(upload|personal):([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/u.exec(value) : null;
  return found ? { source: found[1] as NoahSnsAgentRef['source'], id: found[2] } : null;
}

const clip = (value: string, max: number) => Array.from(Array.from(value.normalize('NFC')).filter((char) => char === '\n' || !noahSnsHasControl(char)).join('').replace(/\s+/gu, ' ').trim()).slice(0, max).join('').trim();
/** Agent の名前と説明を、ルールの欄に入る形にする。鍵のような文字列がある説明は使わない。 */
export function noahSnsAgentOf(source: NoahSnsAgentRef['source'], id: string, name: string, summary: string): NoahSnsAgent {
  const safeName = clip(name, NOAH_SNS_LIMITS.agentNameMax), purpose = clip(summary, NOAH_SNS_LIMITS.purposeMax);
  const named = safeName && !looksLikeNoahSecret(safeName) ? safeName : 'Agent';
  return { source, id, name: named, purpose: purpose && !looksLikeNoahSecret(purpose) ? purpose : named };
}

/** Agent を「反応の文を作る役」に入れた下書き。1 対 1 で返せるきっかけ（DM・メール）を先に選ぶ。モデルの文を送れない SNS は null。 */
export function noahSnsAgentSpec(agent: NoahSnsAgent, view: NoahSnsWishView & { aiReplyAllowed?: boolean }): NoahSnsRuleSpec | null {
  if (view.provider === 'x' && view.aiReplyAllowed !== true) return null;
  const receives = (kind: NoahSnsWishView['triggers'][number]) => view.triggers.includes(kind);
  const dm = receives('dm') && view.actions.includes('dm'), kind = dm ? 'dm' as const : (['mail', 'comment', 'reply'] as const).find(receives);
  if (!kind || (!dm && !view.actions.includes('reply'))) return null;
  const base = noahSnsBlankSpec({});
  return {
    ...base, name: Array.from(`${agent.name} が返す`).slice(0, NOAH_SNS_LIMITS.nameMax).join(''),
    trigger: { kinds: [kind], posts: 'all' }, action: dm ? 'dm' : 'reply',
    limits: { ...base.limits, ...(view.provider === 'youtube' ? { daily: 10 } : {}) },
    writing: {
      mode: 'ai', replyTexts: [], dmTexts: [], links: [], disclose: true,
      ai: { purpose: agent.purpose, tone: '', mustInclude: '', avoid: [], fallbackReply: '', fallbackDm: '' },
      agent: { source: agent.source, id: agent.id, name: agent.name },
    },
  };
}
