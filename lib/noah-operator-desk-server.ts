/** 運転の画面の、運営者だけの口の組み立て（lib/noah-operator-desk.ts）。環境変数・D1・運営者の確かめをつなぐ。設定は開けない。 */
import { env } from 'cloudflare:workers';
import { revenueAccount } from './eve-revenue-identity';
import { readRevenueState } from './eve-revenue-server';
import { database } from './fund-store';
import { createNoahAgentStageStore } from './noah-agent-stages';
import { noahRevenueSwitch, noahStandingSwitch } from './noah-automation-status';
import { noahIsOperator, type NoahOperatorConfig } from './noah-operator';
import { createNoahOperatorDesk } from './noah-operator-desk';
import { profilePublishedAgents } from './noah-profile-agent-view';
import { noahStandingService } from './noah-standing-server';
import { skyToolPackageStore } from './sky-tool-package-store';
import { noahXDraft, type NoahXPart } from './noah-x-agent-post';

export function operatorDeskRequest(request: Request): Promise<Response> {
  const config = env as unknown as NoahOperatorConfig & { NOAH_STANDING?: string; DB?: D1Database };
  return createNoahOperatorDesk({
    operator: async (input) => {
      const owner = await revenueAccount(input);
      return owner && await noahIsOperator(owner, config) ? owner : null;
    },
    automation: () => Promise.all([
      noahStandingSwitch({ setting: config.NOAH_STANDING, ready: () => noahStandingService().open, db: config.DB ?? null }),
      noahRevenueSwitch(readRevenueState),
    ]),
    // 一覧を読む道具は大きいので、下書きを開いた時だけ読む。絵は、今ふつうの共有に出る物と同じ。
    xDraft: async () => {
      const [parts, { publicNoahAgentCard }, { noahAgentCardOpen }, { noahAgentCardTags }] = await Promise.all([
        import('@/data/noah-part-cards.json'), import('./noah-agent-card-public'), import('./noah-agent-card-server'), import('./noah-agent-card'),
      ]);
      return noahXDraft({
        parts: parts.default.cards as NoahXPart[], now: Date.now(), card: publicNoahAgentCard,
        image: (card) => `/api/noah/share-image?${new URLSearchParams(noahAgentCardOpen() ? noahAgentCardTags(card).image : { id: card.id, v: '2' })}`,
      });
    },
    store: () => createNoahAgentStageStore({ db: database() }),
    // 今の掲載の検査: 検査済みで、有効な審査がある Agent だけが返る。
    listed: async (packageKey) => profilePublishedAgents(await skyToolPackageStore(database()).listRegistry({ packageKey })).length > 0,
  })(request);
}
