import { env } from 'cloudflare:workers';
import { GET as getIntake } from '@/app/api/noah/intake/route';
import lineData from '@/data/noah-card-lines.json';
import partData from '@/data/noah-part-cards.json';
import { noahAgentCard, type NoahAgentCard, type NoahAgentCardSource, type NoahCardLine, type NoahPartCard } from './noah-agent-card';
import { noahShareId } from './noah-agent-share';

/** 新しいカードを、ふつうの共有に出すか（設定 NOAH_AGENT_CARD。読むのはここだけ。既定は閉。開けるのは本人）。 */
export const noahAgentCardOpen = () => (env as unknown as { NOAH_AGENT_CARD?: string }).NOAH_AGENT_CARD === 'on';

const LINES: Readonly<Record<string, NoahCardLine>> = lineData.lines;
const PARTS = new Map((partData.cards as (NoahPartCard & { server: string })[]).map((card) => [card.server, card]));
/** 同梱の言葉を合わせて、カードの中身を作る。 */
export const noahAgentCardOf = (detail: NoahAgentCardSource): NoahAgentCard =>
  noahAgentCard(detail, { line: Object.hasOwn(LINES, detail.id) ? LINES[detail.id] : null, partCard: PARTS.get(detail.id) ?? null });

/** 公開の一覧に載っている Agent だけ。詳細の画面と同じ入口を、本人なしで読む（絵の中の数が、詳細と違わない）。 */
export async function publicNoahAgentCard(id: unknown): Promise<NoahAgentCard | null> {
  const wanted = noahShareId(id);
  if (!wanted) return null;
  try {
    const response = await getIntake(new Request(`https://avoado.si/api/noah/intake?${new URLSearchParams({ id: wanted })}`));
    if (!response.ok) return null;
    const detail = await response.json() as NoahAgentCardSource & { listed?: boolean };
    return detail.id === wanted && detail.listed === true ? noahAgentCardOf(detail) : null;
  } catch { return null; }
}
