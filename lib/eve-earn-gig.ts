/** 作業票415。既存の、続けて任せた実行の手だけを借りる。新しい委任状や送信口は持たない。 */
import type { StandingHands } from './noah-hands-runner.ts';
import type { SavedPersonalPlan } from './noah-personal-agents.ts';
import { handArgs, NOAH_VENUES, readableVenue } from './noah-hands.ts';
import { EVE_GIG_DESTINATIONS } from './eve-earn-mandate.ts';
import type { GigPosting } from './sky-gig-desk.ts';

export function eveGigSource(blueprint: string) {
  return EVE_GIG_DESTINATIONS.find((id) => readableVenue(id) && blueprint === 'gig:writing:' + NOAH_VENUES[id].account);
}

type Context = { ownerId: string; agentId: string; runId: string; plan: SavedPersonalPlan };
export type GigCapture = (posting: GigPosting, today: string) => void;

/** 結果の短い表示文を命令として読まない。手が許可した同一実行の募集だけをその場で渡す。 */
export async function eveReadGig(blueprint: string, ctx: Context, live: () => Promise<boolean>,
  runner: (capture: GigCapture) => StandingHands | undefined) {
  const source = eveGigSource(blueprint);
  const args = handArgs('earn.sources.read', { source, max: 1 });
  if (!source || !args || !ctx.runId || !await live()) return null;
  let found: { posting: GigPosting; today: string } | null = null;
  const hands = runner((posting, today) => { found ??= { posting, today }; });
  if (!hands || !await hands.prepare(ctx) || !await live()) return null;
  const { events } = await hands.act({ ...ctx, uses: [{ hand: 'earn.sources.read', args }] });
  if (events.length !== 1 || !found || !await live()) return null;
  let receipt;
  try { receipt = JSON.parse(events[0].text); } catch { return null; }
  if (receipt?.hand !== 'earn.sources.read' || receipt.destination !== source || receipt.state !== 'sent') return null;
  return publicConditions(source, found);
}

function publicConditions(source: string, { posting, today }: { posting: GigPosting; today: string }) {
  const { id, channel, title, body, closesOn, deliveryOn, budgetMinYen, budgetMaxYen, clientRequiresNda } = posting;
  return { source, today, posting: { id, channel, title, body, closesOn, deliveryOn, budgetMinYen, budgetMaxYen, clientRequiresNda } };
}
