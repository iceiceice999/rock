/**
 * 負の台帳の保存と入口（task 153 の 6。docs/services/agent-engineering-rules.md の 8 章）。
 *
 * GET  /api/noah/pain-ledger          台帳（欲しい成果の型ごとの行。中に試した道が成績の順で並ぶ）。人は載せない（人数だけ）。
 * GET  /api/noah/pain-ledger?want=…   作る前に引く 1 行（evePainLookup: 通った道があれば reuse、無ければ build）。
 * GET  /api/noah/pain-ledger?view=open みんなの困りごとの表（設定 NOAH_OPEN_DATA が開いている時だけ。lib/noah-open-data.ts）。
 * PATCH /api/noah/pain-ledger         本人の全部の記録を、みんなの表から外す（{"openConsent":null}）。設定が閉じていてもできる。
 * POST /api/noah/pain-ledger          本人が「この道で困りごとが消えた／消えなかった」を 1 件記録する（サインインした本人だけ）。
 *
 * 決まり:
 *  - 保存先は D1 の表 noah_pain_records（lib/noah-pain-ledger-db.ts）。表がまだ無い間だけ、前からの R2 の 1 つの物（noah/pain-ledger/v1.json）を使う。
 *  - D1 で読む時の集計は、10 分ごとに 1 回だけ作る。作れなかった時は、前の集計を、作った日時と一緒に出す。
 *  - 応答に出すのは、同じ型と同じ道に minPeople 人以上いる行だけ（本番の入口は 3 を渡す）。
 *  - R2 に書く時は、読んだ時の版（etag）と同じ時だけ書く。違えば読み直して 1 回だけやり直す。
 *  - 人は、本人の id の hash（noah-pain-ledger/1 の前置き付き SHA-256）だけを持ち、応答には出さない（人数を数えるためだけ）。
 *  - 同じ人が同じ道を 1 日に何度押しても、最後の 1 件だけを残す。R2 の全体は新しい 5,000 件まで。
 *  - 証拠の種類は、この入口では「本人の採否（owner-accept）」だけ。外の記録・機械の判定は、それを見た所が書く（まだ無い）。
 *  - 記録は、実行の承認にも、分け前の計算にも使わない（Wallet・台帳には、つながない）。
 */

import { evePainLookup, type EvePainRecord, type EvePainRoute, type EvePainRow } from './eve-agent-ecosystem.ts';
import { NOAH_OPEN_CACHE_MS, NOAH_OPEN_CONSENT_VERSION, NOAH_OPEN_MIN_PEOPLE, NOAH_OPEN_PAGE_ROWS, NOAH_OPEN_TERMS, noahOpenCardIndex, noahOpenTableOf, noahPainGroups } from './noah-open-data.ts';
import { createNoahPainDb, noahPainTableMissing, NOAH_PAIN_ROUTES_PER_DAY, type NoahPainCounts } from './noah-pain-ledger-db.ts';
import type { NoahPartCard } from './noah-part-cards.ts';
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

/** 台帳の行。道ごとの人数（people）と、消えた人の数（solvedPeople）を足した形。 */
export type NoahPainRow = Omit<EvePainRow, 'routes'> & { routes: (EvePainRoute & { people: number; solvedPeople: number })[] };

/** 数え終わった組を、台帳の行にする（人は人数だけ）。並びは evePainLedger と同じ: 合格の見込みの高い順、同じなら期待総額の小さい順。 */
export function noahPainLedgerView(counts: NoahPainCounts): NoahPainRow[] {
  const rows = new Map<string, NoahPainRow>();
  for (const group of counts.groups) {
    const row = rows.get(group.want) ?? { want: group.want, people: counts.people.get(group.want) ?? group.people, routes: [] };
    row.routes.push({ key: group.routeKey, runs: group.runs, accepted: group.accepted, evidence: group.evidence, expectedMinor: group.expectedMinor, people: group.people, solvedPeople: group.solvedPeople });
    rows.set(group.want, row);
  }
  const rate = (route: EvePainRoute) => (route.accepted + 1) / (route.runs + 2);
  for (const row of rows.values()) row.routes.sort((a, b) => rate(b) - rate(a) || a.expectedMinor - b.expectedMinor || a.key.localeCompare(b.key));
  return [...rows.values()].sort((a, b) => b.people - a.people || a.want.localeCompare(b.want));
}

type Counting = { min: number; consentedOnly: boolean; allowed: { wants: string[]; routes: string[] } | null };

/** 前からの R2 の置き場所。D1 の表がまだ無い間だけ使う。公開の同意は、ここには残せない。 */
export function createNoahPainLedgerStore(bucket: NoahPainBucket, now: () => number = Date.now) {
  async function read() {
    const object = await bucket.get(NOAH_PAIN_LEDGER_KEY);
    return { etag: object?.etag ?? null, file: parseFile(object ? await object.text() : null) };
  }
  async function record(entry: StoredRecord) {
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
  async function counts({ min, consentedOnly, allowed }: Counting): Promise<NoahPainCounts> {
    if (consentedOnly) return { groups: [], people: new Map() };
    const { records } = (await read()).file;
    return noahPainGroups(allowed ? records.filter((row) => allowed.wants.includes(row.want) && allowed.routes.includes(row.routeKey)) : records, min);
  }
  return { read, record, counts };
}

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

/** POST の本文を読む。項目は want・routeKey・accepted・expectedMinor と、あってもよい openConsent（読んだ同意の文の版）だけ。無い時は、公開の同意なし。 */
export function noahPainInput(value: unknown): Omit<EvePainRecord, 'person' | 'evidence'> & { openConsent?: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new NoahAgentError('入力形式を確認してください。');
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input).filter((key) => key !== 'openConsent').sort().join(',');
  if (keys !== 'accepted,expectedMinor,routeKey,want') throw new NoahAgentError('項目を確認してください（want・routeKey・accepted・expectedMinor）。');
  if (typeof input.want !== 'string' || !MATERIAL.test(input.want)) throw new NoahAgentError('欲しい成果の型を確認してください。');
  if (typeof input.routeKey !== 'string' || !ROUTE.test(input.routeKey)) throw new NoahAgentError('道の鍵を確認してください。');
  if (typeof input.accepted !== 'boolean') throw new NoahAgentError('消えたかどうか（true / false）を確認してください。');
  if (typeof input.expectedMinor !== 'number' || !Number.isSafeInteger(input.expectedMinor) || input.expectedMinor < 0 || input.expectedMinor > 100_000_000)
    throw new NoahAgentError('期待総額を確認してください。');
  if (input.openConsent !== undefined && input.openConsent !== NOAH_OPEN_CONSENT_VERSION) throw new NoahAgentError('同意の文が変わりました。画面を開き直してください。');
  return { want: input.want, routeKey: input.routeKey, accepted: input.accepted, expectedMinor: input.expectedMinor, ...(input.openConsent === undefined ? {} : { openConsent: input.openConsent }) };
}

export type NoahPainLedgerDeps = {
  authenticate: (request: Request) => Promise<string>;
  bucket: NoahPainBucket | null | undefined;
  db?: Pick<D1Database, 'prepare' | 'batch'> | null;
  now?: () => number;
  /** 応答に出す行に要る、違う人の数。既定は 1。本番の入口は 3 を渡す。 */
  minPeople?: number;
  /** 部品のカード。渡すと、カードにある型と道だけを応答に出す。みんなの表には必ず要る。 */
  cards?: readonly NoahPartCard[];
  /** 設定 NOAH_OPEN_DATA が開いているか。閉じている間は、view=open は 404 で、公開の同意も残さない。 */
  openData?: () => boolean;
};
/** 集計が作れなかった時に、次に作り直すまでの間。 */
const RETRY_MS = 60_000;
type Tally = { counts: NoahPainCounts; at: number; until: number; stale: boolean };

/**
 * 入口を作る。集計（tally）は、この入口の中に 10 分置く。だから、本番では入口を 1 回だけ作って使い回す。
 */
export function createNoahPainLedgerApi(deps: NoahPainLedgerDeps) {
  const now = deps.now ?? Date.now;
  const minPeople = deps.minPeople ?? 1;
  const cards = deps.cards ?? [];
  const index = deps.cards ? noahOpenCardIndex(cards) : null;
  const allowed = index ? { wants: [...index.wants.keys()], routes: [...index.routes.keys()] } : null;
  const db = deps.db ? createNoahPainDb(deps.db) : null;
  const old = deps.bucket ? createNoahPainLedgerStore(deps.bucket, now) : null;
  const tallies = new Map<string, Tally>();
  let copied = false;

  /** D1 で行う。表がまだ無い時は null（呼ぶ側が R2 を使う）。 */
  async function inDb<T>(run: (store: NonNullable<typeof db>) => Promise<T>): Promise<{ value: T } | null> {
    if (!db) return null;
    try {
      if (!copied && old) { await db.copyOnce(NOAH_PAIN_LEDGER_KEY, async () => (await old.read()).file.records, now()); copied = true; }
    } catch (error) {
      if (noahPainTableMissing(error)) return null;
      // 写せなくても、新しい記録と読み取りは続ける。次の時に、もう一度写す。
    }
    try { return { value: await run(db) }; } catch (error) {
      if (noahPainTableMissing(error)) return null;
      throw error;
    }
  }

  async function tally(consentedOnly: boolean): Promise<Tally | null> {
    const key = consentedOnly ? 'open' : 'rows', at = now(), before = tallies.get(key);
    if (before && at < before.until) return before;
    const counting = { min: consentedOnly ? NOAH_OPEN_MIN_PEOPLE : minPeople, consentedOnly, allowed };
    try {
      const found = await inDb((store) => store.counts(counting));
      // R2 の間は、前からの動きのまま、毎回読む。
      if (!found) return old ? { counts: await old.counts(counting), at, until: at, stale: false } : null;
      const next = { counts: found.value, at, until: at + NOAH_OPEN_CACHE_MS, stale: false };
      tallies.set(key, next);
      return next;
    } catch (error) {
      if (!before) throw error;
      const kept = { ...before, until: at + RETRY_MS, stale: true };
      tallies.set(key, kept);
      return kept;
    }
  }
  const rows = async () => noahPainLedgerView((await tally(false))?.counts ?? { groups: [], people: new Map() });

  async function open(url: URL) {
    const cursor = url.searchParams.get('cursor') ?? '0';
    if (!/^(?:0|[1-9]\d{0,5})$/u.test(cursor)) return json({ error: '続きの印を確認してください。' }, 400);
    const found = await tally(true);
    if (!found) return json({ error: 'みんなの困りごとの表は、まだ使えません。' }, 503);
    const table = noahOpenTableOf(found.counts, cards), offset = Number(cursor), end = offset + NOAH_OPEN_PAGE_ROWS;
    const seconds = Math.max(0, Math.floor((found.until - now()) / 1000));
    return Response.json({
      schema: 'noah-open-pain/1', rows: table.rows.slice(offset, end), total: table.rows.length, nextCursor: end < table.rows.length ? String(end) : null,
      from: table.from, to: table.to, madeAt: new Date(found.at).toISOString(), stale: found.stale, terms: NOAH_OPEN_TERMS,
    }, { headers: { 'Cache-Control': seconds ? `public, max-age=${seconds}` : 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  }

  return async (request: Request) => {
    try {
      if (!['GET', 'POST', 'PATCH'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      if (!old && !db) return json({ error: '負の台帳は、まだ使えません。' }, 503);
      const url = new URL(request.url);
      const openData = deps.openData?.() === true;
      if (request.method === 'GET') {
        const view = url.searchParams.get('view');
        if (view !== null) return view === 'open' && openData && index ? await open(url) : json({ error: '見つかりません。' }, 404);
        const want = url.searchParams.get('want');
        if (want !== null) {
          if (!MATERIAL.test(want)) return json({ error: '欲しい成果の型を確認してください。' }, 400);
          const all = await rows();
          return json({ want, people: all.find((row) => row.want === want)?.people ?? 0, ...evePainLookup(all, want) });
        }
        return json({ rows: (await rows()).slice(0, NOAH_PAIN_LEDGER_LIMITS.rows) });
      }
      if (request.headers.get('origin') !== url.origin) return json({ error: '同じNoahから操作してください。' }, 403);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで操作してください。' }, 415);
      let owner: string;
      try { owner = await deps.authenticate(request); } catch { return json({ error: '記録するには、Noah を開き直してください。' }, 401); }
      if (request.headers.get(OWNER_SCOPE_HEADER) !== await ownerScopeFor(owner)) return json({ error: 'アカウントが変わりました。再読込してください。' }, 409);
      const body: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, NOAH_PAIN_LEDGER_LIMITS.bodyBytes)));
      const person = await noahPainPerson(owner);
      if (request.method === 'PATCH') {
        if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).join() !== 'openConsent' || (body as { openConsent: unknown }).openConsent !== null) throw new NoahAgentError('項目を確認してください（openConsent）。');
        // 表がまだ無い間は、公開の同意が 1 件も残っていないので、外す物も無い。
        const removed = (await inDb((store) => store.withdraw(person)))?.value ?? 0;
        tallies.delete('open');
        return json({ withdrawn: true, removed });
      }
      const { openConsent, ...input } = noahPainInput(body);
      const entry: StoredRecord = { ...input, evidence: 'owner-accept', person, at: now() };
      const consent = openData && openConsent ? openConsent : null;
      const saved = await inDb((store) => store.record(entry, consent));
      if (saved?.value === false) return json({ error: `1 日に記録できるのは ${NOAH_PAIN_ROUTES_PER_DAY} 件までです。明日、また押せます。` }, 429);
      if (!saved && !(old && await old.record(entry))) return json({ error: '同時に記録されたので、少し待ってからもう一度押してください。' }, old ? 409 : 503);
      return json({ recorded: true, open: !!saved && consent !== null, rows: (await rows()).slice(0, NOAH_PAIN_LEDGER_LIMITS.rows) });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: '入力形式を確認してください。' }, 400);
      return json({ error: '負の台帳を開けません。少し待ってから再試行してください。' }, 503);
    }
  };
}
