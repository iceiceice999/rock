/**
 * Eve のモデルの棚の、環境変数を読むただ 1 つの所（task 249。設計: docs/noah/model-shelf-wiring-20261211.md の 4 章と 5 章）。
 *
 * - EVE_SHELF_SELECT（既定は閉）: 新しく作る自分用 Agent の「つなげる LLM」を棚から選ぶ。
 * - EVE_SHELF_SPONSOR（既定は閉）: 掲載の段を、選ぶ順の 4 段目に入れる。
 * 影の計算の記録は、task 247（PR #268）の表 eve_step_shadow を使う（lib/eve-step-shadow*.ts）。ここでは扱わない。
 * 閉じている間は、台帳を読まず、今の動きと今の記録を 1 バイトも変えない。
 * 中身の計算は全部 lib/ の純関数（eve-shelf-select.ts）。ここは cloudflare:workers を読むので、Node の試験からは import しない。
 */
import { env } from 'cloudflare:workers';
import { parseEveShelfFlags } from './eve-shelf-flags';
import { eveShelfCurrent } from './eve-shelf-current';
import { eveShelfRunChoice, parseEveShelfSelect, type EveShelfChoiceRecord } from './eve-shelf-select';
import { eveShelfNotice, type EveShelfNotice } from './eve-shelf-notice';
import type { PersonalPlan } from './eve-personal-build';
import type { NoahPersonalModel } from './noah-cloud-contract';

export function eveShelfServer(): {
  /** 画面に知らせる設定の状態。閉じている時は null（返事に何も足さない）。 */
  notice: () => EveShelfNotice | null;
  choose: (plan: PersonalPlan, namedByUser: boolean) => Promise<{ model: NoahPersonalModel; record: EveShelfChoiceRecord } | null>;
} {
  const config = () => env as unknown as Record<string, string | undefined>;
  return {
    notice: () => eveShelfNotice(config()),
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
  };
}
