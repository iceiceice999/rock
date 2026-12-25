/**
 * Sky300 の調査台帳を、クラウド側で読むだけの口（作業票 357）。
 * 外へは何も送らない。操作（sky300_icon など）は PC の接続だけにあり、ここからは呼べない。
 */
import catalogDocument from '../toolkits/sky-mcp-connector/sky300/catalog.json' with { type: 'json' };
import { eveInput, LEDGER_MODES, LEDGER_PAGE, ledgerForRequest, matchLedger, normalize } from '../toolkits/sky-mcp-connector/sky300/search.mjs';
import { validEveMessages, type EveChatMessage } from './eve-chat.ts';

export type LedgerRow = {
  id: number; name: string; category: string; purpose: string; api: string; commercial: string; automation: string;
  conditions: string; sources: string[]; checked: string; tools: string[]; url?: string; excluded?: boolean;
};
const catalog = catalogDocument as LedgerRow[];
export class LedgerQueryError extends Error {}

export function searchSky300(params: URLSearchParams) {
  const query = params.get('q') ?? '', mode = params.get('mode') ?? 'review', offset = Number(params.get('offset') ?? 0);
  if (!normalize(query) || query.length > 100 || !LEDGER_MODES.includes(mode) || !Number.isSafeInteger(offset) || offset < 0 || offset > 299)
    throw new LedgerQueryError('検索の言葉（100字まで）と条件を確認してください。');
  const matches = matchLedger(catalog, { query, mode }) as LedgerRow[];
  const candidates = matches.slice(offset, offset + LEDGER_PAGE);
  return {
    total: matches.length, candidates, eveInput: eveInput(candidates),
    next: matches.length > offset + LEDGER_PAGE ? offset + LEDGER_PAGE : null,
    executionStarted: false,
  };
}

/**
 * 本人が最後の依頼に「Sky300」と書いた時だけ、その依頼に台帳の抜粋を添える。前の発言に書いてあっても、後の別の依頼には添えない。
 * 会話の大きさの上限を超える時は、候補を減らす。1 件も入らない時と、当たりが無い時は、元の会話のまま。
 */
export function withSky300Ledger(messages: EveChatMessage[], source: EveChatMessage[] = messages): EveChatMessage[] {
  const last = messages.at(-1)!;
  const request = source.findLast(m => m.role === 'user')?.content ?? '';
  if (last.role !== 'user' || !/(?<![a-z0-9])sky\s*300(?![a-z0-9])/i.test(request.normalize('NFKC')) || request.includes('Sky300調査台帳の抜粋です。')) return messages;
  const rows = ledgerForRequest(catalog, request) as LedgerRow[];
  for (let count = rows.length; count > 0; count--) {
    const next = [...messages.slice(0, -1), { role: last.role, content: last.content + '\n\n' + eveInput(rows.slice(0, count)) }];
    if (validEveMessages(next)) return next;
  }
  return messages;
}
