import { GET as getIntake } from '@/app/api/noah/intake/route';
import type { NoahAgentCard, NoahAgentCardSource } from './noah-agent-card';
import { noahAgentCardOf } from './noah-agent-card-server';
import { noahShareId } from './noah-agent-share';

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
