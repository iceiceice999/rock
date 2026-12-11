export type NoahInPlacePhase = 'before' | 'working' | 'entered' | 'refused';
export type NoahInPlaceTool = {
  id: string;
  name: string;
  origin: string;
  state: NoahInPlacePhase;
  line: string;
  done: number;
  total: number | null;
  reason: string | null;
};

export const NOAH_IN_PLACE_PHASE_LABELS = {
  before: '入る前',
  working: '作業中',
  entered: '入りました',
  refused: '入れませんでした',
} as const satisfies Record<NoahInPlacePhase, string>;

const transitions: Readonly<Record<NoahInPlacePhase, readonly NoahInPlacePhase[]>> = {
  before: ['working', 'refused'],
  working: ['working', 'entered', 'refused'],
  entered: [],
  refused: [],
};

export function noahInPlaceTool(tool: Pick<NoahInPlaceTool, 'id' | 'name' | 'origin'>): NoahInPlaceTool {
  return { id: tool.id, name: tool.name, origin: tool.origin, state: 'before', line: '', done: 0, total: null, reason: null };
}

/** 受け取った処理の結果だけを反映する。時計から件数は作らない。 */
export function noahInPlaceUpdate(
  tool: NoahInPlaceTool,
  result: Pick<NoahInPlaceTool, 'state' | 'line' | 'done' | 'total' | 'reason'>,
): NoahInPlaceTool {
  if (!transitions[tool.state].includes(result.state)) throw new RangeError('道具の状態を戻したり飛ばしたりできません。');
  if (!Number.isSafeInteger(result.done) || result.done < tool.done || result.done < 0
    || (result.total !== null && (!Number.isSafeInteger(result.total) || result.total < result.done))) {
    throw new RangeError('道具が処理した件数を確かめてください。');
  }
  const reason = result.state === 'refused' ? result.reason?.trim() : null;
  if (result.state === 'refused' && !reason) throw new RangeError('入れなかった理由を入れてください。');
  return { ...tool, state: result.state, line: result.line, done: result.done, total: result.total, reason: reason ?? null };
}

export function noahInPlaceProgress(tool: Pick<NoahInPlaceTool, 'done' | 'total'>): string {
  return tool.total === null ? '確認中' : tool.done + ' / ' + tool.total;
}

/** Noah 自身と、ブラウザー内のページは共有ボタンの対象外。権限は呼ぶ側で都度確かめる。 */
export function noahInPlaceCanSharePage(value: string): boolean {
  try {
    const url = new URL(value);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return false;
    const host = url.hostname.replace(/\.$/u, '');
    return host !== 'avoado.si' && !host.endsWith('.avoado.si');
  } catch {
    return false;
  }
}
