/**
 * 負の台帳の保存と入口（task 148 の 6。docs/services/agent-engineering-rules.md の 8 章）。
 *
 * GET  /api/noah/pain-ledger          台帳（欲しい成果の型ごとの行。中に試した道が成績の順で並ぶ）。人は載せない（人数だけ）。
 * GET  /api/noah/pain-ledger?want=…   作る前に引く 1 行（evePainLookup: 通った道があれば reuse、無ければ build）。
 * POST /api/noah/pain-ledger          本人が「この道で困りごとが消えた／消えなかった」を 1 件記録する（サインインした本人だけ）。
 *
 * 決まり:
 *  - 保存先は R2 の 1 つの物（noah/pain-ledger/v1.json）。D1 の表は足さない（本番 D1 への migration を要らなくするため）。
 *  - 書く時は、読んだ時の版（etag）と同じ時だけ書く。違えば読み直して 1 回だけやり直す。
 *  - 人は、本人の id の hash（noah-pain-ledger/1 の前置き付き SHA-256）だけを持ち、応答には出さない（人数を数えるためだけ）。
 *  - 同じ人が同じ道を 1 日に何度押しても、最後の 1 件だけを残す。全体は新しい 5,000 件まで。
 *  - 証拠の種類は、この入口では「本人の採否（owner-accept）」だけ。外の記録・機械の判定は、それを見た所が書く（まだ無い）。
 *  - 記録は、実行の承認にも、分け前の計算にも使わない（Wallet・台帳には、つながない）。
 */

import { evePainLedger, evePainLookup, type EvePainRecord, type EvePainRow } from './eve-agent-ecosystem.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';

export const NOAH_PAIN_LEDGER_KEY = 'noah/pain-ledger/v1.json';
export const NOAH_PAIN_LEDGER_LIMITS = { records: 5_000, rows: 50, bodyBytes: 2_048, sameRouteMs: 86_400_000 };

type StoredRecord = EvePainRecord & { at: number };
type LedgerFile = { schema: 'noah-pain-ledger/1'; records: StoredRecord[] };

/** R2 のうち、使う所だけ（試験では、Map で作った物を渡す）。 */
export type NoahPainBucket = {
  get(key: string): Promise<{ etag: string; text(): Promise<string> } | null>;
  put(key: string, value: string, options: { onlyIf: { etagMatches: string } | { etagDoesNotMatch: string }; httpMetadata?: { contentType: string } }): Promise<unknown>;
};

const MATERIAL = /^[a-z][a-z0-9-]{0,47}$/u;
const ROUTE = /^[\x21-\x7e]{3,400}$/u;

/** 人の印。本人の id そのものは持たない。 */
export const noahPainPerson = (owner: string) => sha256Hex(`noah-pain-ledger/1:${owner}`);

function parseFile(text: string | null): LedgerFile {
  if (!text) return { schema: 'noah-pain-ledger/1', records: [] };
  try {
    const value = JSON.parse(text) as Partial<LedgerFile>;
    return { schema: 'noah-pain-ledger/1', records: Array.isArray(value.records) ? value.records.filter((row): row is StoredRecord =>
      !!row && typeof row === 'object' && typeof row.want === 'string' && typeof row.routeKey === 'string' && typeof row.person === 'string' && typeof row.at === 'number') : [] };
  } catch { return { schema: 'noah-pain-ledger/1', records: [] }; }
}

/** 1 件を足した後の記録（同じ人・同じ道の 1 日以内の物は置き換える。新しい順に上限まで）。 */
export function noahPainAppend(records: readonly StoredRecord[], record: StoredRecord): StoredRecord[] {
  const kept = records.filter((row) => !(row.person === record.person && row.routeKey === record.routeKey && record.at - row.at < NOAH_PAIN_LEDGER_LIMITS.sameRouteMs));
  return [...kept, record].sort((a, b) => b.at - a.at).slice(0, NOAH_PAIN_LEDGER_LIMITS.records);
}

/** 台帳の行を、応答の形にする（人の印を落とし、行の数を切る）。evePainLedger は、もともと人を人数にしか出さない。 */
export function noahPainLedgerView(records: readonly EvePainRecord[]): EvePainRow[] {
  return evePainLedger(records).slice(0, NOAH_PAIN_LEDGER_LIMITS.rows);
}

export function createNoahPainLedgerStore(bucket: NoahPainBucket, now: () => number = Date.now) {
  async function read() {
    const object = await bucket.get(NOAH_PAIN_LEDGER_KEY);
    return { etag: object?.etag ?? null, file: parseFile(object ? await object.text() : null) };
  }
  async function record(owner: string, input: Omit<EvePainRecord, 'person' | 'evidence'>) {
    const entry: StoredRecord = { ...input, evidence: 'owner-accept', person: await noahPainPerson(owner), at: now() };
    for (let attempt = 0; attempt < 2; attempt++) {
      const { etag, file } = await read();
      const next: LedgerFile = { schema: 'noah-pain-ledger/1', records: noahPainAppend(file.records, entry) };
      const saved = await bucket.put(NOAH_PAIN_LEDGER_KEY, JSON.stringify(next), {
        onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: '*' }, httpMetadata: { contentType: 'application/json' },
      });
      if (saved) return true;
    }
    return false;
  }
  async function rows() { return noahPainLedgerView((await read()).file.records); }
  return { read, record, rows };
}

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

/** POST の本文を読む。項目は want・routeKey・accepted・expectedMinor だけ。 */
export function noahPainInput(value: unknown): Omit<EvePainRecord, 'person' | 'evidence'> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new NoahAgentError('入力形式を確認してください。');
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input).sort().join(',');
  if (keys !== 'accepted,expectedMinor,routeKey,want') throw new NoahAgentError('項目を確認してください（want・routeKey・accepted・expectedMinor）。');
  if (typeof input.want !== 'string' || !MATERIAL.test(input.want)) throw new NoahAgentError('欲しい成果の型を確認してください。');
  if (typeof input.routeKey !== 'string' || !ROUTE.test(input.routeKey)) throw new NoahAgentError('道の鍵を確認してください。');
  if (typeof input.accepted !== 'boolean') throw new NoahAgentError('消えたかどうか（true / false）を確認してください。');
  if (typeof input.expectedMinor !== 'number' || !Number.isSafeInteger(input.expectedMinor) || input.expectedMinor < 0 || input.expectedMinor > 100_000_000)
    throw new NoahAgentError('期待総額を確認してください。');
  return { want: input.want, routeKey: input.routeKey, accepted: input.accepted, expectedMinor: input.expectedMinor };
}

export function createNoahPainLedgerApi(deps: { authenticate: (request: Request) => Promise<string>; bucket: NoahPainBucket | null | undefined; now?: () => number }) {
  return async (request: Request) => {
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      if (!deps.bucket) return json({ error: '負の台帳は、まだ使えません。' }, 503);
      const store = createNoahPainLedgerStore(deps.bucket, deps.now);
      const url = new URL(request.url);
      if (request.method === 'GET') {
        const want = url.searchParams.get('want');
        const rows = await store.rows();
        if (want !== null) {
          if (!MATERIAL.test(want)) return json({ error: '欲しい成果の型を確認してください。' }, 400);
          return json({ want, ...evePainLookup(rows, want) });
        }
        return json({ rows });
      }
      if (request.headers.get('origin') !== url.origin) return json({ error: '同じNoahから操作してください。' }, 403);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで操作してください。' }, 415);
      let owner: string;
      try { owner = await deps.authenticate(request); } catch { return json({ error: '記録するには、Noah を開き直してください。' }, 401); }
      if (request.headers.get(OWNER_SCOPE_HEADER) !== await ownerScopeFor(owner)) return json({ error: 'アカウントが変わりました。再読込してください。' }, 409);
      const input = noahPainInput(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, NOAH_PAIN_LEDGER_LIMITS.bodyBytes))));
      if (!await store.record(owner, input)) return json({ error: '同時に記録されたので、少し待ってからもう一度押してください。' }, 409);
      return json({ recorded: true, rows: await store.rows() });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: '入力形式を確認してください。' }, 400);
      return json({ error: '負の台帳を開けません。少し待ってから再試行してください。' }, 503);
    }
  };
}
