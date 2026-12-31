import { env } from 'cloudflare:workers';
import partData from '@/data/noah-part-cards.json';
import { noahAgentCard, type NoahAgentCard, type NoahAgentCardSource, type NoahPartCard } from './noah-agent-card';
import { noahBundledCardLine } from './noah-card-lines';

/** 新しいカードを、ふつうの共有に出すか（設定 NOAH_AGENT_CARD。読むのはここだけ。既定は閉。開けるのは本人）。 */
export const noahAgentCardOpen = () => (env as unknown as { NOAH_AGENT_CARD?: string }).NOAH_AGENT_CARD === 'on';

const PARTS = new Map((partData.cards as (NoahPartCard & { server: string })[]).map((card) => [card.server, card]));
/** 同梱の言葉を合わせて、カードの中身を作る。 */
export const noahAgentCardOf = (detail: NoahAgentCardSource): NoahAgentCard =>
  noahAgentCard(detail, {
    line: noahBundledCardLine(detail.id, detail.summary, (detail.explanation?.steps ?? []).filter((step) => step.id.startsWith('tool:')).map((step) => step.label)), partCard: PARTS.get(detail.id) ?? null });
