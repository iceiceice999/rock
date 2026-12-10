/**
 * Eve のモデルの棚の、環境変数を読むただ 1 つの所（task 247。設計: docs/noah/model-shelf-wiring-20261211.md の 4 章と 5 章）。
 *
 * - EVE_SHELF_SELECT（既定は閉）: 新しく作る自分用 Agent の「つなげる LLM」を棚から選ぶ。
 * - EVE_SHELF_SPONSOR（既定は閉）: 掲載の段を、選ぶ順の 4 段目に入れる。
 * - EVE_STEP_PRICE_SHADOW（既定は閉）: 影の計算を、仕事の記録に残す。請求は変えない。
 * 閉じている間は、台帳を読まず、今の動きと今の記録を 1 バイトも変えない。
 * 中身の計算は全部 lib/ の純関数（eve-shelf-select.ts・eve-shelf-shadow.ts）。ここは cloudflare:workers を読むので、Node の試験からは import しない。
 */
import { env } from 'cloudflare:workers';
import { parseEveShelfFlags } from './eve-shelf-flags';
import { eveShelfCurrent } from './eve-shelf-current';
import { eveShelfRunChoice, parseEveShelfSelect, type EveShelfChoiceRecord } from './eve-shelf-select';
import { eveShelfShadow, type EveShelfShadow } from './eve-shelf-shadow';
import type { PersonalPlan } from './eve-personal-build';
import type { NoahCloudUsage, NoahPersonalModel } from './noah-cloud-contract';

export function eveShelfServer(): {
  choose: (plan: PersonalPlan, namedByUser: boolean) => Promise<{ model: NoahPersonalModel; record: EveShelfChoiceRecord } | null>;
  shelfShadow: { open: () => boolean; quote: (input: { stepRef: string; modelRef: string; usage: NoahCloudUsage; atMs: number }) => Promise<EveShelfShadow | null> };
} {
  const config = () => env as unknown as Record<string, string | undefined>;
  return {
    choose: async (plan, namedByUser) => {
      const { select } = parseEveShelfSelect(config());
      // 閉じている間は、台帳を読まない。
      if (!select) return null;
      const current = await eveShelfCurrent(Date.now());
      return eveShelfRunChoice({
        plan, namedByUser, select, sponsorOpen: parseEveShelfFlags(config()).sponsor,
        ledger: current?.ledger ?? null, ledgerSha256: current?.sha256 ?? null, onDate: current?.onDate ?? '',
      });
    },
    shelfShadow: {
      open: () => parseEveShelfFlags(config()).stepPriceShadow,
      quote: async ({ stepRef, modelRef, usage, atMs }) => {
        const current = await eveShelfCurrent(atMs);
        return eveShelfShadow({ ledger: current?.ledger ?? null, stepRef, modelRef, usage });
      },
    },
  };
}
