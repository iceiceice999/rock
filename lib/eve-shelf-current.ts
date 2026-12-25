/**
 * 今使う、Eve のモデルの棚の台帳（task 249。設計: docs/noah/model-shelf-wiring-20261211.md の 2.6）。
 *
 * - 月のファイルを足した時は、下の FILES に 1 行足す（scripts/eve-shelf.mjs check が、足し忘れを見つける）。
 * - ファイルは、最初に呼ばれた時に 1 回だけ readShelfLedger に通す。落ちたファイルは投げずに外し、
 *   eveShelfFileWarnings() に理由を足す（運営に見える所へ出す。利用者には出さない）。
 *   import の時には投げない。投げると、Noah の全部の頁が落ちるため。
 * - その日の日本時間の月以前で、一番新しい月の台帳を使う。無ければ null（棚を使わない。今の動きのまま）。
 */
import ledger202612 from '../data/eve-model-shelf/2026-12.json' with { type: 'json' };
import { pickShelfLedger, readShelfLedger, shelfDateJst, shelfDigest, type ShelfLedger } from './eve-shelf-ledger.ts';

const FILES: readonly { name: string; value: unknown }[] = [
  { name: '2026-12.json', value: ledger202612 },
];

let loaded: { ledgers: ShelfLedger[]; warnings: string[] } | null = null;
const digests = new Map<string, Promise<string>>();

function load() {
  if (loaded) return loaded;
  const ledgers: ShelfLedger[] = [], warnings: string[] = [];
  for (const file of FILES) {
    try {
      const ledger = readShelfLedger(file.value);
      if (`${ledger.month}.json` !== file.name) throw new Error(`ファイル名と month（${ledger.month}）が違います。`);
      ledgers.push(ledger);
    } catch (error) {
      warnings.push(`棚の台帳 ${file.name} を使いません: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  loaded = { ledgers, warnings };
  return loaded;
}

/** その時刻に使う棚の台帳と、その中身の hash。使える台帳が無ければ null。 */
export async function eveShelfCurrent(atMs: number = Date.now()): Promise<{ ledger: ShelfLedger; sha256: string; onDate: string } | null> {
  const onDate = shelfDateJst(atMs);
  const ledger = pickShelfLedger(load().ledgers, onDate);
  if (!ledger) return null;
  let sha = digests.get(ledger.month);
  if (!sha) {
    sha = shelfDigest(ledger);
    digests.set(ledger.month, sha);
  }
  return { ledger, sha256: await sha, onDate };
}

/** 読み取りに落ちて外した台帳の理由。 */
export function eveShelfFileWarnings(): string[] {
  return [...load().warnings];
}
