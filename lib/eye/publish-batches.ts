/**
 * たまった変更を、何回かに分けて公開する決まり（R-noah-eye-06）。DOM を使わない（試験: tests/noah-eye-review-fixes-ui.test.mjs）。
 * 上限の数は、サーバーと同じ定数（publish.ts）から読む。
 */
import { EYE_KEY_RATE, EYE_PUBLISH_BATCH, EYE_PUBLISH_BODY_BYTES } from './publish.ts';

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

/**
 * 古い順の並びを、1 回に送る分ずつに分ける。1 回は EYE_PUBLISH_BATCH 件まで、中身は EYE_PUBLISH_BODY_BYTES まで。
 * 鍵の人は、10 分の上限（EYE_KEY_RATE.perWindow）までだけを入れる（残りは、次に押した時）。
 * wire は、送る形に直す関数（大きさを数えるため）。
 */
export function eyePublishBatches<T>(ops: readonly T[], keyed: boolean, wire: (op: T) => unknown = op => op): T[][] {
  const empty = bytes({ action: 'publish', ops: [] }), out: T[][] = [];
  let batch: T[] = [], size = empty;
  for (const op of keyed ? ops.slice(0, EYE_KEY_RATE.perWindow) : ops) {
    const more = bytes(wire(op)) + 1; // 1 は、間の「,」
    if (batch.length && (batch.length >= EYE_PUBLISH_BATCH || size + more > EYE_PUBLISH_BODY_BYTES)) { out.push(batch); batch = []; size = empty; }
    batch.push(op); size += more;
  }
  if (batch.length) out.push(batch);
  return out;
}

/** 1 回ずつ順に送る。失敗したら（status が null でない）、そこで止める。passed は、サーバーに入った数の合計。 */
export async function eyePublishAll<T>(batches: readonly T[][], send: (batch: T[]) => Promise<{ status: number | null; passed: number }>): Promise<{ passed: number; failed: number | null }> {
  let passed = 0;
  for (const batch of batches) {
    const done = await send(batch);
    passed += done.passed;
    if (done.status !== null) return { passed, failed: done.status };
  }
  return { passed, failed: null };
}
