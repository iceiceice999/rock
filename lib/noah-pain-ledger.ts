/**
 * 負の台帳の保存と入口（task 153 の 6。docs/services/agent-engineering-rules.md の 8 章）。
 *
 * GET  /api/noah/pain-ledger          台帳（欲しい成果の型ごとの行。中に試した道が成績の順で並ぶ）。人は載せない（人数だけ）。
 * GET  /api/noah/pain-ledger?want=…   作る前に引く 1 行（evePainLookup: 通った道があれば reuse、無ければ build）。reuse の時は、その道の違う人の数（people）と、
 *                                     そのうち、一番新しい答えが「消えた」の人の数（solvedPeople）も返す。
 * GET  /api/noah/pain-ledger?view=open  みんなに公開する表（lib/noah-open-data.ts）。設定 NOAH_OPEN_DATA が on の時だけ。閉じている間は 404。
 *                                     &uses=1 を付けると、1 枚目に「こう使えます」の文の全部（uses）も入る。文も 10 分の集計と一緒に作る。
 * POST /api/noah/pain-ledger          本人が「この道で困りごとが消えた／消えなかった」を 1 件記録する（サインインした本人だけ）。
 *                                     本文が { "action": "withdraw-open-consent" } なら、その人の公開の同意を全部取り消す。
 *
 * 決まり:
 *  - 保存先は D1 の表 noah_pain_records（W-noah-data-commons-1）。1 人・1 日（日本時間）・1 つの道につき 1 行で、最後の答えが残る。
 *  - D1 が無い所と、表をまだ足していない所では、前の置き場所（R2 の 1 つの物 noah/pain-ledger/v1.json）を使う。R2 には公開の同意を残さない（同意なしと同じ）。
 *  - R2 に書く時は、読んだ時の版（etag）と同じ時だけ書く。違えば読み直して 1 回だけやり直す。
 *  - 人は、本人の id の hash（noah-pain-ledger/1 の前置き付き SHA-256）だけを持ち、応答には出さない（人数を数えるためだけ）。
 *  - 同じ人が同じ道を 1 日に何度押しても、最後の 1 件だけを残す。台帳の行は、新しい 5,000 件から作る（D1 の古い記録は消さない）。
 *  - 本番の入口は、同じ型・同じ道に違う人が 3 人（候補）以上いる物だけを返す（minPeople）。NOAH_OPEN_DATA には関係なく効く。
 *  - 本番の入口は、型も道も今ある部品のカードにある物だけを返す（knownOnly）。道の鍵に書き込まれた連絡先などを、外へ出さないため。
 *  - 公開の設定が閉じている間は、同意が送られて来ても残さない（同意なしで記録する）。
 *  - 証拠の種類は、この入口では「本人の採否（owner-accept）」だけ。外の記録・機械の判定は、それを見た所が書く（まだ無い）。
 *  - 記録は、実行の承認にも、分け前の計算にも使わない（Wallet・台帳には、つながない）。
 */

import { EVE_EVIDENCE_KINDS, evePainLedger, evePainLookup, type EvePainRecord, type EvePainRow } from './eve-agent-ecosystem.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { NOAH_OPEN_CONSENT_VERSION, NOAH_OPEN_DATA_LIMITS, NOAH_OPEN_DATA_TERMS, noahDataUses, noahLaterAnswer, noahOpenKnown, noahOpenPainTable, type NoahDataUse, type NoahOpenRecord, type NoahOpenRow } from './noah-open-data.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';

export const NOAH_PAIN_LEDGER_KEY = 'noah/pain-ledger/v1.json';
export const NOAH_PAIN_LEDGER_LIMITS = { records: 5_000, rows: 50, bodyBytes: 2_048, sameRouteMs: 86_400_000 };
/** 1 人が 1 日（日本時間）に記録できる道の数（候補）。同じ道の答え直しは数えない。 */
export const NOAH_PAIN_DAILY_ROUTES = 50;
/** 公開の集計を 1 つが作っている間と、失敗した後に、次を始めない時間（候補）。 */
const OPEN_RETRY_MS = 10_000;

type StoredRecord = EvePainRecord & { at: number };
type LedgerFile = { schema: 'noah-pain-ledger/1'; records: StoredRecord[] };

/** R2 のうち、使う所だけ（試験では、Map で作った物を渡す）。 */
export type NoahPainBucket = {
  get(key: string): Promise<{ etag: string; text(): Promise<string> } | null>;
  put(key: string, value: string, options: { onlyIf: { etagMatches: string } | { etagDoesNotMatch: string }; httpMetadata?: { contentType: string } }): Promise<unknown>;
};

/** D1 のうち、使う所だけ（試験では、メモリの SQLite を包んだ物を渡す）。 */
export type NoahPainDatabase = Pick<D1Database, 'prepare' | 'batch'>;

/** 記録 1 件の入力。openConsent は、あってもよい項目（無い時は同意なし）。 */
export type NoahPainInput = Omit<EvePainRecord, 'person' | 'evidence'> & { openConsent?: boolean };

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

const pairKey = (row: { want: string; routeKey: string }) => `${row.want} ${row.routeKey}`;

/** 同じ型・同じ道に、違う人が minPeople 人以上いる記録だけを残す。足りない道は、人数にも入れない。 */
export function noahPainEnoughPeople<T extends EvePainRecord>(records: readonly T[], minPeople: number): T[] {
  if (minPeople <= 1) return [...records];
  const people = new Map<string, Set<string>>();
  for (const row of records) {
    const key = pairKey(row);
    const set = people.get(key) ?? new Set<string>();
    set.add(row.person);
    people.set(key, set);
  }
  return records.filter((row) => (people.get(pairKey(row))?.size ?? 0) >= minPeople);
}

/** その道で消えたと答えた、違う人の数。公開の表と同じく、1 人につき一番新しい 1 件だけを数える。records は 1 つの型の物。 */
export function noahPainSolvedPeople(records: readonly StoredRecord[], routeKey: string): number {
  const latest = new Map<string, StoredRecord>();
  for (const row of records) {
    if (row.routeKey !== routeKey) continue;
    const before = latest.get(row.person);
    if (!before || noahLaterAnswer(row, before)) latest.set(row.person, row);
  }
  return [...latest.values()].filter((row) => row.accepted).length;
}

/** 台帳の行を、応答の形にする（人の印を落とし、行の数を切る）。evePainLedger は、もともと人を人数にしか出さない。 */
export function noahPainLedgerView(records: readonly EvePainRecord[], minPeople = 1): EvePainRow[] {
  return evePainLedger(noahPainEnoughPeople(records, minPeople)).slice(0, NOAH_PAIN_LEDGER_LIMITS.rows);
}

export function createNoahPainLedgerStore(bucket: NoahPainBucket, now: () => number = Date.now) {
  async function read() {
    const object = await bucket.get(NOAH_PAIN_LEDGER_KEY);
    return { etag: object?.etag ?? null, file: parseFile(object ? await object.text() : null) };
  }
  async function record(owner: string, input: NoahPainInput) {
    const { want, routeKey, accepted, expectedMinor } = input;
    const entry: StoredRecord = { want, routeKey, accepted, expectedMinor, evidence: 'owner-accept', person: await noahPainPerson(owner), at: now() };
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

const JST_MS = 9 * 60 * 60 * 1000;
/** その時刻の日（日本時間。YYYY-MM-DD）。 */
export const noahPainDay = (at: number) => new Date(at + JST_MS).toISOString().slice(0, 10);

const COLUMNS = 'person, want, route_key, day, accepted, evidence, expected_minor, at, open_consent_version';
type PainRow = { person: string; want: string; routeKey: string; accepted: number; evidence: EvePainRecord['evidence']; expectedMinor: number; at: number };

/** D1 の表に置く保存の層。 */
export function createNoahPainRecordStore(db: NoahPainDatabase, now: () => number = Date.now) {
  /** 1 件を記録する。その日の上限を超えた時は、書かずに false。数えるのと書くのを 1 つの文にして、同時に押されても上限を超えない。 */
  async function record(owner: string, input: NoahPainInput): Promise<boolean> {
    const person = await noahPainPerson(owner);
    const at = now(), day = noahPainDay(at);
    const saved = await db.prepare(`INSERT INTO noah_pain_records (${COLUMNS})
      SELECT ?, ?, ?, ?, ?, 'owner-accept', ?, ?, ?
      WHERE (SELECT count(*) FROM noah_pain_records WHERE person = ? AND day = ?) < ?
        OR EXISTS (SELECT 1 FROM noah_pain_records WHERE person = ? AND want = ? AND route_key = ? AND day = ?)
      ON CONFLICT (person, want, route_key, day) DO UPDATE SET accepted = excluded.accepted, evidence = excluded.evidence,
        expected_minor = excluded.expected_minor, at = excluded.at, open_consent_version = excluded.open_consent_version`)
      .bind(person, input.want, input.routeKey, day, input.accepted ? 1 : 0, input.expectedMinor, at, input.openConsent ? NOAH_OPEN_CONSENT_VERSION : null,
        person, day, NOAH_PAIN_DAILY_ROUTES, person, input.want, input.routeKey, day).run();
    return saved.meta.changes > 0;
  }
  /** 新しい順の記録（上限まで）。want を渡すと、その型だけ。 */
  async function records(want?: string): Promise<StoredRecord[]> {
    const query = db.prepare(`SELECT person, want, route_key AS routeKey, accepted, evidence, expected_minor AS expectedMinor, at
      FROM noah_pain_records ${want === undefined ? '' : 'WHERE want = ? '}ORDER BY at DESC LIMIT ?`);
    const { results } = await (want === undefined ? query.bind(NOAH_PAIN_LEDGER_LIMITS.records) : query.bind(want, NOAH_PAIN_LEDGER_LIMITS.records)).all<PainRow>();
    return results.map((row) => ({ ...row, accepted: row.accepted === 1 }));
  }
  /**
   * 公開してよい記録だけ。人・型・道ごとに一番新しい記録で、それに同意がある物。
   * 後の日に同意なしで答え直した人は、前の日の同意ありの記録も出さない（day は at の日なので、day の大きい方が新しい）。
   */
  async function openRecords(): Promise<NoahOpenRecord[]> {
    const { results } = await db.prepare(`SELECT person, want, route_key AS routeKey, accepted, open_consent_version AS openConsentVersion, at
      FROM noah_pain_records AS record WHERE open_consent_version IS NOT NULL AND NOT EXISTS (SELECT 1 FROM noah_pain_records AS later
        WHERE later.person = record.person AND later.want = record.want AND later.route_key = record.route_key AND later.day > record.day)`).all<Omit<NoahOpenRecord, 'accepted'> & { accepted: number }>();
    return results.map((row) => ({ ...row, accepted: row.accepted === 1 }));
  }
  /** その人の全部の記録の、公開の同意を取り消す。記録は残る。何回呼んでも同じ結果。 */
  async function withdrawOpenConsent(owner: string): Promise<void> {
    await db.prepare('UPDATE noah_pain_records SET open_consent_version = NULL WHERE person = ? AND open_consent_version IS NOT NULL').bind(await noahPainPerson(owner)).run();
  }
  return { record, records, openRecords, withdrawOpenConsent };
}

/**
 * R2 の古い記録を D1 へ写す（表を足した後に、運営が 1 回だけ流す。入口からは呼ばない）。
 * 公開の同意は NULL（前の同意に「公開」は入っていない）。R2 の物は読むだけで、消さない。
 * もうある行は変えないので、何回流しても行は増えず、D1 に入った新しい答えも消えない。
 * 返すのは、読んだ数（read）・足した数（added）・形が合わず写さなかった数（skipped）。
 */
export async function copyNoahPainLedgerToDatabase(bucket: NoahPainBucket, db: NoahPainDatabase): Promise<{ read: number; added: number; skipped: number }> {
  const { file } = await createNoahPainLedgerStore(bucket).read();
  const good = file.records.filter((row) => /^[a-f0-9]{64}$/u.test(row.person) && MATERIAL.test(row.want) && ROUTE.test(row.routeKey) && typeof row.accepted === 'boolean'
    && EVE_EVIDENCE_KINDS.includes(row.evidence) && Number.isSafeInteger(row.expectedMinor) && row.expectedMinor >= 0 && Number.isSafeInteger(row.at) && row.at >= 0)
    .sort((a, b) => b.at - a.at); // 同じ日に 2 件ある時は、新しい方が先に入って残る。
  let added = 0;
  for (let start = 0; start < good.length; start += 50) {
    const results = await db.batch(good.slice(start, start + 50).map((row) => db.prepare(`INSERT INTO noah_pain_records (${COLUMNS})
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL) ON CONFLICT (person, want, route_key, day) DO NOTHING`)
      .bind(row.person, row.want, row.routeKey, noahPainDay(row.at), row.accepted ? 1 : 0, row.evidence, row.expectedMinor, row.at)));
    added += results.reduce((sum, result) => sum + result.meta.changes, 0);
  }
  return { read: file.records.length, added, skipped: file.records.length - good.length };
}

/** 公開の表 1 回分。period は、表に出ている記録の最初の日と最後の日（日本時間のその日の 0 時）。1 人の押した時刻が分からないように、日までにする。 */
type OpenTable = { rows: NoahOpenRow[]; uses: NoahDataUse[]; period: { from: number | null; to: number | null }; generatedAt: number };
/** 公開の集計の置き場所。making は、作っている最中の 1 回。 */
export type NoahOpenPainCache = { table: OpenTable | null; retryAt: number; making?: Promise<OpenTable> | null };
export const createNoahOpenPainCache = (): NoahOpenPainCache => ({ table: null, retryAt: 0 });
/** 本番の置き場所。リクエストをまたいで、入口と「需要の地図」の頁が同じ物を使う（Worker の 1 つの実体ごとに 1 つ）。 */
export const noahOpenPainShared = createNoahOpenPainCache();

const dayStart = (at: number) => Math.floor((at + JST_MS) / 86_400_000) * 86_400_000 - JST_MS;

function makeOpenTable(records: readonly NoahOpenRecord[], generatedAt: number): OpenTable {
  const rows = noahOpenPainTable(records);
  const shown = new Set(rows.flatMap((row) => row.routes.map((route) => pairKey({ want: row.want, routeKey: route.routeKey }))));
  let from: number | null = null, to: number | null = null;
  for (const record of records) {
    if (!shown.has(pairKey(record))) continue;
    const day = dayStart(record.at);
    if (from === null || day < from) from = day;
    if (to === null || day > to) to = day;
  }
  return { rows, uses: noahDataUses(rows, undefined, Infinity), period: { from, to }, generatedAt };
}

/**
 * ほかの人が作っている最中の 1 回を待つ。Worker では、作っている人の通信が切れると、その Promise は終わらない事がある。
 * だから、自分の時計で打ち切る（長さは OPEN_RETRY_MS と同じ。候補）。
 */
async function waitForOpenTable(making: Promise<OpenTable>): Promise<OpenTable> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('みんなの表を、まだ作れていません。')), OPEN_RETRY_MS); });
  try { return await Promise.race([making, late]); } finally { clearTimeout(timer); }
}

/**
 * 公開の表を、10 分（候補）に 1 回だけ作る。作れない時は、前の表を stale: true で返す。前の表も無ければ失敗。
 * ほかの人の分を作っている間は、前の表があればそれを返し、無ければ、その 1 回を分け合う。失敗した後の待ちの間は、DB を引かない。
 */
async function openPainTable(cache: NoahOpenPainCache, read: () => Promise<NoahOpenRecord[]>, clock: () => number): Promise<OpenTable & { stale?: true }> {
  const before = cache.table, now = clock();
  if (before && now - before.generatedAt < NOAH_OPEN_DATA_LIMITS.cacheMs) return before;
  if (now < cache.retryAt) {
    if (before) return { ...before, stale: true };
    if (cache.making) return waitForOpenTable(cache.making);
    throw new Error('みんなの表を作れなかったので、少し待っています。');
  }
  cache.retryAt = now + OPEN_RETRY_MS;
  const making = read().then((records) => makeOpenTable(records, now));
  cache.making = making;
  try {
    const table = await making;
    cache.table = table;
    return table;
  } catch (error) {
    cache.retryAt = clock() + OPEN_RETRY_MS;
    if (before) return { ...before, stale: true };
    throw error;
  } finally {
    if (cache.making === making) cache.making = null;
  }
}

/** 続きの印は「前のページの最後の行の人数と型」。表が作り直されても、同じ所から続く。 */
const CURSOR = /^(\d{1,9})~([a-z][a-z0-9-]{0,47})$/u;
function openPage(table: OpenTable & { stale?: true }, cursor: string | null, withUses: boolean) {
  let rest = table.rows;
  if (cursor !== null) {
    const match = CURSOR.exec(cursor);
    if (!match) throw new NoahAgentError('続きの印を確認してください。');
    const people = Number(match[1]), want = match[2];
    rest = rest.filter((row) => row.people < people || (row.people === people && row.want > want));
  }
  const rows = rest.slice(0, NOAH_OPEN_DATA_LIMITS.pageRows);
  const last = rows.at(-1);
  return { rows, ...(withUses && cursor === null ? { uses: table.uses } : {}), period: table.period, terms: NOAH_OPEN_DATA_TERMS, generatedAt: table.generatedAt,
    ...(table.stale ? { stale: true } : {}), ...(last && rest.length > rows.length ? { next: `${last.people}~${last.want}` } : {}) };
}

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

/** POST の本文を読む。項目は want・routeKey・accepted・expectedMinor と、あってもよい openConsent だけ。 */
export function noahPainInput(value: unknown): NoahPainInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new NoahAgentError('入力形式を確認してください。');
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input).filter((key) => key !== 'openConsent').sort().join(',');
  if (keys !== 'accepted,expectedMinor,routeKey,want') throw new NoahAgentError('項目を確認してください（want・routeKey・accepted・expectedMinor）。');
  if (typeof input.want !== 'string' || !MATERIAL.test(input.want)) throw new NoahAgentError('欲しい成果の型を確認してください。');
  if (typeof input.routeKey !== 'string' || !ROUTE.test(input.routeKey)) throw new NoahAgentError('道の鍵を確認してください。');
  if (typeof input.accepted !== 'boolean') throw new NoahAgentError('消えたかどうか（true / false）を確認してください。');
  if (typeof input.expectedMinor !== 'number' || !Number.isSafeInteger(input.expectedMinor) || input.expectedMinor < 0 || input.expectedMinor > 100_000_000)
    throw new NoahAgentError('期待総額を確認してください。');
  if ('openConsent' in input && typeof input.openConsent !== 'boolean') throw new NoahAgentError('公開への同意（true / false）を確認してください。');
  return { want: input.want, routeKey: input.routeKey, accepted: input.accepted, expectedMinor: input.expectedMinor,
    ...(typeof input.openConsent === 'boolean' ? { openConsent: input.openConsent } : {}) };
}

/** 同意の取り消しの本文か（項目は action だけ）。 */
function isWithdraw(value: unknown): boolean {
  return !!value && typeof value === 'object' && Object.keys(value).join(',') === 'action' && (value as { action: unknown }).action === 'withdraw-open-consent';
}

/** 設定 NOAH_OPEN_DATA。'on' の時だけ開く。既定は閉。 */
export const noahOpenDataEnabled = (env: { NOAH_OPEN_DATA?: string }) => env.NOAH_OPEN_DATA === 'on';

/** 表をまだ足していない（migration の前）か。この時だけ、前の置き場所（R2）を使う。 */
const tableMissing = (error: unknown) => error instanceof Error && /no such table: noah_pain_records\b/u.test(error.message);

export type NoahPainLedgerApiDeps = {
  authenticate: (request: Request) => Promise<string>;
  bucket: NoahPainBucket | null | undefined;
  db?: NoahPainDatabase | null;
  /** 同じ型・同じ道に、違う人が何人いれば返すか。既定は 1（今までどおり）。本番の入口は 3 を渡す。 */
  minPeople?: number;
  /** 型も道も、今ある部品のカードにある物だけを返すか（GET・?want=・POST の rows）。既定は絞らない。本番の入口は true を渡す。 */
  knownOnly?: boolean;
  /** 公開の表の入口を開くか（NOAH_OPEN_DATA）。既定は閉。閉じている間は、公開の同意も残さない。 */
  openData?: boolean;
  openCache?: NoahOpenPainCache;
  now?: () => number;
};

export function createNoahPainLedgerApi(deps: NoahPainLedgerApiDeps) {
  const minPeople = deps.minPeople ?? 1;
  const openCache = deps.openCache ?? createNoahOpenPainCache();
  const now = deps.now ?? Date.now;
  const table = deps.db ? createNoahPainRecordStore(deps.db, now) : null;
  const old = deps.bucket ? createNoahPainLedgerStore(deps.bucket, now) : null;
  /** D1 の表で行う。D1 が無いか、表がまだ無い時だけ、R2 で行う。ほかの失敗では R2 に逃げない（記録が 2 か所に割れるため）。 */
  async function either<T>(onTable: (store: NonNullable<typeof table>) => Promise<T>, onOld: (store: NonNullable<typeof old>) => Promise<T>): Promise<T> {
    if (table) {
      try { return await onTable(table); } catch (error) { if (!old || !tableMissing(error)) throw error; }
    }
    if (!old) throw new Error('負の台帳の保存先がありません。');
    return onOld(old);
  }
  const records = async (want?: string) => {
    const found = await either<StoredRecord[]>(
      (store) => store.records(want),
      async (store) => { const all = (await store.read()).file.records; return want === undefined ? all : all.filter((row) => row.want === want); },
    );
    return deps.knownOnly ? found.filter((row) => noahOpenKnown(row)) : found;
  };
  const rows = async () => noahPainLedgerView(await records(), minPeople);
  return async (request: Request) => {
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      const url = new URL(request.url);
      const open = request.method === 'GET' && url.searchParams.get('view') === 'open';
      if (open && !deps.openData) return json({ error: '見つかりません。' }, 404);
      if (!table && !old) return json({ error: '負の台帳は、まだ使えません。' }, 503);
      if (open) {
        if (!table) return json({ error: 'みんなの表は、まだ使えません。' }, 503);
        return json(openPage(await openPainTable(openCache, table.openRecords, now), url.searchParams.get('cursor'), url.searchParams.get('uses') === '1'));
      }
      if (request.method === 'GET') {
        const want = url.searchParams.get('want');
        if (want === null) return json({ rows: await rows() });
        if (!MATERIAL.test(want)) return json({ error: '欲しい成果の型を確認してください。' }, 400);
        const enough = noahPainEnoughPeople(await records(want), minPeople);
        const lookup = evePainLookup(noahPainLedgerView(enough), want);
        if (lookup.action === 'build') return json({ want, ...lookup });
        return json({ want, ...lookup, people: new Set(enough.filter((row) => row.routeKey === lookup.route.key).map((row) => row.person)).size,
          solvedPeople: noahPainSolvedPeople(enough, lookup.route.key) });
      }
      if (request.headers.get('origin') !== url.origin) return json({ error: '同じNoahから操作してください。' }, 403);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで操作してください。' }, 415);
      let owner: string;
      try { owner = await deps.authenticate(request); } catch { return json({ error: '記録するには、Noah を開き直してください。' }, 401); }
      if (request.headers.get(OWNER_SCOPE_HEADER) !== await ownerScopeFor(owner)) return json({ error: 'アカウントが変わりました。再読込してください。' }, 409);
      const body: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, NOAH_PAIN_LEDGER_LIMITS.bodyBytes)));
      if (isWithdraw(body)) {
        // R2 には同意を残していないので、R2 だけの時は取り消す物が無い。
        await either((store) => store.withdrawOpenConsent(owner), async () => {});
        return json({ withdrawn: true });
      }
      const sent = noahPainInput(body);
      const input = deps.openData ? sent : { ...sent, openConsent: false };
      const result = await either<'saved' | 'limit' | 'busy'>(
        async (store) => await store.record(owner, input) ? 'saved' : 'limit',
        async (store) => await store.record(owner, input) ? 'saved' : 'busy',
      );
      if (result === 'limit') return json({ error: `1 日に記録できるのは ${NOAH_PAIN_DAILY_ROUTES} 道までです。明日また押せます。` }, 429);
      if (result === 'busy') return json({ error: '同時に記録されたので、少し待ってからもう一度押してください。' }, 409);
      return json({ recorded: true, rows: await rows() });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: '入力形式を確認してください。' }, 400);
      return json({ error: '負の台帳を開けません。少し待ってから再試行してください。' }, 503);
    }
  };
}
