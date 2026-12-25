/**
 * 負の台帳の保存と入口（task 153 の 6。docs/services/agent-engineering-rules.md の 8 章）。
 *
 * GET  /api/noah/pain-ledger          台帳（欲しい成果の型ごとの行。中に試した道が成績の順で並ぶ）。人は載せない（人数だけ）。
 * GET  /api/noah/pain-ledger?want=…   作る前に引く 1 行（evePainLookup: 通った道があれば reuse、無ければ build）。reuse の時は、その道の違う人の数（people）と、
 *                                     そのうち、一番新しい答えが「消えた」の人の数（solvedPeople）も返す。
 * GET  /api/noah/pain-ledger?view=open  みんなに公開する表（lib/noah-open-data.ts）。設定 NOAH_OPEN_DATA が on の時だけ。閉じている間は 404。
 *                                     &uses=1 を付けると、1 枚目に「こう使えます」の文の全部（uses）も入る。文も集計と一緒に作る。
 * GET  /api/noah/pain-ledger?view=mine  サインインした本人の記録（新しい順）と、今の epoch。NOAH_OPEN_DATA には関係しない。
 *                                     1 回に 200 件（候補）まで。まだある時は more: true と next を返し、&before=<next> で続きを読める。
 * POST /api/noah/pain-ledger          サインインした本人だけ。本文で 3 つに分かれる。
 *                                     記録: want・routeKey・accepted・expectedMinor と、あってもよい openConsent・epoch。
 *                                     { "action": "withdraw-open-consent" } … その人の公開の同意を、全部取り消す。
 *                                     { "action": "delete-record", want, routeKey, day } … その人の記録を 1 行だけ消す。
 *
 * 決まり:
 *  - 保存先は D1 の表 noah_pain_records（W-noah-data-commons-1）。1 人・1 日（日本時間）・1 つの道につき 1 行で、最後の答えが残る。
 *  - D1 が無い所と、表をまだ足していない所では、前の置き場所（R2 の 1 つの物 noah/pain-ledger/v1.json）を使う。R2 には公開の同意を残さない（同意なしと同じ）。
 *    R2 だけの時は、記録の消去（delete-record）と自分の記録（?view=mine）は 503。していない事を、したと言わないため。取り消しは、外す同意が無いので成功。
 *  - R2 に書く時は、読んだ時の版（etag）と同じ時だけ書く。違えば読み直して 1 回だけやり直す。
 *  - 人は、本人の id の hash（noah-pain-ledger/1 の前置き付き SHA-256）だけを持ち、応答には出さない（人数を数えるためだけ）。
 *  - 同じ人が同じ道を 1 日に何度押しても、最後の 1 件だけを残す。台帳の行は、新しい 5,000 件から作る（D1 の古い記録は、本人が消した時だけ消える）。
 *  - 本番の入口は、公開に同意した記録だけを数える（requireConsent。W-noah-data-commons-13）。印なしの GET・?want=・POST の後の rows・?view=open は、
 *    どれも openRecords を通る。同意を読めない時は「同意なし」と数え、前の置き場所の記録を代わりに出さない。NOAH_OPEN_DATA にもサインインにも関係しない。
 *  - 同意で絞った時は、期待総額（expectedMinor）をどの応答でも 0 にする。行の値は、だれか 1 人の額そのもので、同意した「表に出る物」に入っていないため。
 *  - 本番の入口は、同じ型・同じ道に違う人が 3 人（候補）以上いる物だけを返す（minPeople）。NOAH_OPEN_DATA には関係なく効く。
 *  - 本番の入口は、型も道も今ある部品のカードにある物だけを返す（knownOnly）。道の鍵に書き込まれた連絡先などを、外へ出さないため。
 *  - 公開の設定が閉じている間は、同意が送られて来ても残さない（同意なしで記録する）。
 *  - 同意は、最後の送信の印に従う（R-noah-data-commons-13）。表 noah_pain_consent_epochs の epoch は、取り消し・消去・同意の外れのたびに増える数。
 *    送信に付いた epoch が今と違えば、記録はしても同意なし。最後に消去した時の数（erase_epoch）より古ければ、記録もしない（409）。
 *  - 公開の集計には、全員の epoch の合計（同意の版）を付けて置く。読むたびに版を引き、違えば作り直すので、取り消しと消去は次の読み取りで効く。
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
/** 自分の記録（?view=mine）を 1 回に返す数（候補）。 */
export const NOAH_PAIN_MINE_ROWS = 200;
/** 公開の集計を 1 つが作っている間と、失敗した後に、同じ同意の版で次を始めない時間（候補）。 */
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

/** 記録 1 件の入力。openConsent（無い時は同意なし）と epoch（画面を開いた時の数。無い時は 0）は、あってもよい項目。 */
export type NoahPainInput = Omit<EvePainRecord, 'person' | 'evidence'> & { openConsent?: boolean; epoch?: number };
/** 消す 1 行を指す物。 */
export type NoahPainPlace = { want: string; routeKey: string; day: string };
/** 自分の記録 1 件。open は、公開の同意が残っているか。 */
export type NoahPainMine = NoahPainPlace & { accepted: boolean; open: boolean };
/** 自分の記録の 1 回分。more と next は、まだ古い記録がある時だけ付く。next を before に渡すと、続きを読める。 */
export type NoahPainMinePage = { epoch: number; records: NoahPainMine[]; more?: true; next?: number };

const MATERIAL = /^[a-z][a-z0-9-]{0,47}$/u;
const ROUTE = /^[\x21-\x7e]{3,400}$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;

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
const FIELDS = 'person, want, route_key AS routeKey, accepted, evidence, expected_minor AS expectedMinor, at';
type PainRow = Omit<StoredRecord, 'accepted'> & { accepted: number };
type OpenRecord = StoredRecord & { openConsentVersion: string };
type Epochs = { epoch: number; eraseEpoch: number };

// 文の中の番号は、どの文でも ?1 が person、?2 が want、?3 が route_key、?4 が day。
const EPOCH = 'coalesce((SELECT epoch FROM noah_pain_consent_epochs WHERE person = ?1), 0)';
const ERASE_EPOCH = 'coalesce((SELECT erase_epoch FROM noah_pain_consent_epochs WHERE person = ?1), 0)';
const READ_EPOCHS = `SELECT ${EPOCH} AS epoch, ${ERASE_EPOCH} AS eraseEpoch`;
/** 書いてよいか（?5 は送られた epoch）。消去より前の画面からの送信と、その日の上限を超えた新しい道は、書かない。 */
const MAY_SAVE = `?5 >= ${ERASE_EPOCH} AND ((SELECT count(*) FROM noah_pain_records WHERE person = ?1 AND day = ?4) < ${NOAH_PAIN_DAILY_ROUTES}
  OR EXISTS (SELECT 1 FROM noah_pain_records WHERE person = ?1 AND want = ?2 AND route_key = ?3 AND day = ?4))`;
/**
 * 同意が残らない送信（?6 の印が 0 か、epoch が今と違う）で、同じ型・道の前の同意が外れる時に、epoch を増やす。記録を書く前に流す。
 * 今より 1 大きい epoch が送られて来た時（正しい画面では起きない）は 2 増やす。1 だけ増やすと、次の文でその epoch が「今」になり、同意が残ってしまうため。
 */
const BUMP_ON_LOST_CONSENT = `INSERT INTO noah_pain_consent_epochs (person, epoch, erase_epoch)
  SELECT ?1, CASE WHEN ?5 = 1 THEN 2 ELSE 1 END, 0
  WHERE ${MAY_SAVE} AND (?6 = 0 OR ?5 <> ${EPOCH})
    AND EXISTS (SELECT 1 FROM noah_pain_records WHERE person = ?1 AND want = ?2 AND route_key = ?3 AND open_consent_version IS NOT NULL)
  ON CONFLICT (person) DO UPDATE SET epoch = epoch + CASE WHEN ?5 = epoch + 1 THEN 2 ELSE 1 END`;
const SAVE = `INSERT INTO noah_pain_records (${COLUMNS})
  SELECT ?1, ?2, ?3, ?4, ?7, 'owner-accept', ?8, ?9, CASE WHEN ?6 = 1 AND ?5 = ${EPOCH} THEN ?10 END
  WHERE ${MAY_SAVE}
  ON CONFLICT (person, want, route_key, day) DO UPDATE SET accepted = excluded.accepted, evidence = excluded.evidence,
    expected_minor = excluded.expected_minor, at = excluded.at, open_consent_version = excluded.open_consent_version`;
/** 今日の答えが同意なしなら、同じ型・道の前の日の同意も外す。後で今日の行だけを消した時に、前の同意が戻らないようにするため。 */
const DROP_OLD_CONSENT = `UPDATE noah_pain_records SET open_consent_version = NULL
  WHERE person = ?1 AND want = ?2 AND route_key = ?3 AND open_consent_version IS NOT NULL
    AND EXISTS (SELECT 1 FROM noah_pain_records WHERE person = ?1 AND want = ?2 AND route_key = ?3 AND day = ?4 AND open_consent_version IS NULL)`;

/** D1 の表に置く保存の層。同意に関わる書き込みは、どれも batch の 1 回（全部が入るか、1 つも入らないか）で行う。 */
export function createNoahPainRecordStore(db: NoahPainDatabase, now: () => number = Date.now) {
  /** 文を 1 回の batch で流し、終わった後の epoch を読む。 */
  async function write(statements: D1PreparedStatement[], person: string) {
    const results = await db.batch<Epochs>([...statements, db.prepare(READ_EPOCHS).bind(person)]);
    const epochs = results.at(-1)?.results[0];
    if (!epochs) throw new Error('同意の数を読めません。');
    return { results, ...epochs };
  }
  /** 1 件を記録する。limit はその日の上限、stale は消去より前の画面からの送信で、どちらも書いていない。 */
  async function record(owner: string, input: NoahPainInput): Promise<{ result: 'saved' | 'limit' | 'stale'; epoch: number }> {
    const person = await noahPainPerson(owner);
    const at = now(), day = noahPainDay(at), sent = input.epoch ?? 0, mark = input.openConsent ? 1 : 0;
    const place = [person, input.want, input.routeKey, day] as const;
    const { results, epoch, eraseEpoch } = await write([
      db.prepare(BUMP_ON_LOST_CONSENT).bind(...place, sent, mark),
      db.prepare(SAVE).bind(...place, sent, mark, input.accepted ? 1 : 0, input.expectedMinor, at, NOAH_OPEN_CONSENT_VERSION),
      db.prepare(DROP_OLD_CONSENT).bind(...place),
    ], person);
    return { result: results[1].meta.changes > 0 ? 'saved' : sent < eraseEpoch ? 'stale' : 'limit', epoch };
  }
  /** 新しい順の記録（上限まで）。want を渡すと、その型だけ。同意を見ないので、本番の入口の応答には使わない。 */
  async function records(want?: string): Promise<StoredRecord[]> {
    const query = db.prepare(`SELECT ${FIELDS} FROM noah_pain_records ${want === undefined ? '' : 'WHERE want = ? '}ORDER BY at DESC LIMIT ?`);
    const { results } = await (want === undefined ? query.bind(NOAH_PAIN_LEDGER_LIMITS.records) : query.bind(want, NOAH_PAIN_LEDGER_LIMITS.records)).all<PainRow>();
    return results.map((row) => ({ ...row, accepted: row.accepted === 1 }));
  }
  /**
   * 公開してよい記録だけに絞る、ただ 1 つの所。外へ返す入口は、全部ここを通す。
   * 人・型・道ごとに一番新しい記録で、それに同意がある物。後の日に同意なしで答え直した人は、前の日の同意ありの記録も出さない（day の大きい方が新しい）。
   * filter を渡すと、新しい順に上限まで（want があれば、その型だけ）。渡さない時は全部。
   */
  async function openRecords(filter?: { want?: string }): Promise<OpenRecord[]> {
    const want = filter?.want;
    const query = db.prepare(`SELECT ${FIELDS}, open_consent_version AS openConsentVersion
      FROM noah_pain_records AS record WHERE open_consent_version IS NOT NULL AND NOT EXISTS (SELECT 1 FROM noah_pain_records AS later
        WHERE later.person = record.person AND later.want = record.want AND later.route_key = record.route_key AND later.day > record.day)
      ${want === undefined ? '' : 'AND want = ? '}${filter ? `ORDER BY at DESC LIMIT ${NOAH_PAIN_LEDGER_LIMITS.records}` : ''}`);
    const { results } = await (want === undefined ? query : query.bind(want)).all<PainRow & { openConsentVersion: string }>();
    return results.map((row) => ({ ...row, accepted: row.accepted === 1 }));
  }
  /** 同意の版。全員の epoch の合計で、同意が減るたびに増える。 */
  async function consentVersion(): Promise<number> {
    const { results } = await db.prepare('SELECT coalesce(sum(epoch), 0) AS version FROM noah_pain_consent_epochs').all<{ version: number }>();
    if (!Number.isSafeInteger(results[0]?.version)) throw new Error('同意の版を読めません。');
    return results[0].version;
  }
  /** その人の全部の記録の、公開の同意を取り消す。記録は残る。何回呼んでも、同意は 0 のまま。 */
  async function withdrawOpenConsent(owner: string): Promise<number> {
    const person = await noahPainPerson(owner);
    return (await write([
      db.prepare('UPDATE noah_pain_records SET open_consent_version = NULL WHERE person = ?1 AND open_consent_version IS NOT NULL').bind(person),
      db.prepare(`INSERT INTO noah_pain_consent_epochs (person, epoch, erase_epoch) VALUES (?1, 1, 0)
        ON CONFLICT (person) DO UPDATE SET epoch = epoch + 1`).bind(person),
    ], person)).epoch;
  }
  /** その人の、その 1 行だけを消す。行が無くても成功。前の画面からの送信は、この後は記録されない。 */
  async function deleteRecord(owner: string, place: NoahPainPlace): Promise<number> {
    const person = await noahPainPerson(owner);
    return (await write([
      db.prepare('DELETE FROM noah_pain_records WHERE person = ?1 AND want = ?2 AND route_key = ?3 AND day = ?4').bind(person, place.want, place.routeKey, place.day),
      db.prepare(`INSERT INTO noah_pain_consent_epochs (person, epoch, erase_epoch) VALUES (?1, 1, 1)
        ON CONFLICT (person) DO UPDATE SET epoch = epoch + 1, erase_epoch = epoch + 1`).bind(person),
    ], person)).epoch;
  }
  /**
   * 本人の記録だけ（新しい順）。人の印は返さない。epoch を先に読むので、間に取り消しが入っても、古い epoch の側（同意なし）に倒れる。
   * before を渡すと、その時刻より前の記録だけ。続きがあるかは、1 件多く引いて見る。
   */
  async function mine(owner: string, before?: number): Promise<NoahPainMinePage> {
    const person = await noahPainPerson(owner);
    const epochs = await db.prepare(READ_EPOCHS).bind(person).all<Epochs>();
    const { results } = await db.prepare(`SELECT want, route_key AS routeKey, day, at, accepted, open_consent_version IS NOT NULL AS open
      FROM noah_pain_records WHERE person = ?1 AND at < ?2 ORDER BY at DESC LIMIT ${NOAH_PAIN_MINE_ROWS + 1}`)
      .bind(person, before ?? Number.MAX_SAFE_INTEGER).all<NoahPainPlace & { at: number; accepted: number; open: number }>();
    let shown = results.slice(0, NOAH_PAIN_MINE_ROWS);
    const rest = results.at(NOAH_PAIN_MINE_ROWS);
    // 続きは時刻で指すので、同じ時刻の記録がページの境で割れたら、その時刻の分を全部次へ回す（抜けないように）。1 日の上限があるので、1 ページの全部が同じ時刻にはならない。
    if (rest && shown[0].at !== rest.at) shown = shown.filter((row) => row.at !== rest.at);
    return { epoch: epochs.results[0].epoch, records: shown.map((row) => ({ want: row.want, routeKey: row.routeKey, day: row.day, accepted: row.accepted === 1, open: row.open === 1 })),
      ...(rest ? { more: true as const, next: shown[shown.length - 1].at } : {}) };
  }
  return { record, records, openRecords, consentVersion, withdrawOpenConsent, deleteRecord, mine };
}

/**
 * R2 の古い記録を D1 へ写す（表を足した後に、運営が 1 回だけ流す。入口からは呼ばない）。
 * 公開の同意は NULL（前の同意に「公開」は入っていない）。R2 の物は読むだけで、消さない。
 * もうある行は変えないので、何回流しても行は増えず、D1 に入った新しい答えも消えない。
 * 自分の記録を消した事がある人の物は写さない（どの行を消したかは残していないので、消した記録が戻らない側に倒す）。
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
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL WHERE ${ERASE_EPOCH} = 0 ON CONFLICT (person, want, route_key, day) DO NOTHING`)
      .bind(row.person, row.want, row.routeKey, noahPainDay(row.at), row.accepted ? 1 : 0, row.evidence, row.expectedMinor, row.at)));
    added += results.reduce((sum, result) => sum + result.meta.changes, 0);
  }
  return { read: file.records.length, added, skipped: file.records.length - good.length };
}

/** 公開の表 1 回分。period は、表に出ている記録の最初の日と最後の日（日本時間のその日の 0 時）。1 人の押した時刻が分からないように、日までにする。 */
type OpenTable = { rows: NoahOpenRow[]; uses: NoahDataUse[]; period: { from: number | null; to: number | null }; generatedAt: number };
/**
 * 公開の集計の置き場所。consent は、その表を作り始める前に読んだ同意の版。
 * attempt は、最後に作り始めた（か失敗した）1 回。making は作っている最中の時だけある。retryAt までは、同じ版で次を始めない。
 */
export type NoahOpenPainCache = {
  made: { consent: number; table: OpenTable } | null;
  attempt: { consent: number; retryAt: number; making: Promise<OpenTable> | null } | null;
};
export const createNoahOpenPainCache = (): NoahOpenPainCache => ({ made: null, attempt: null });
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
 * 公開の表を返す。読むたびに、先に同意の版だけを引く。版が同じ間は、表を作るのは 10 分（候補）に 1 回だけ。版が違えば、置いた表を使わずに作り直す。
 * 版を記録より先に読むので、間に取り消しが入っても、古い版の印が付くだけで、次の読み取りで作り直される。
 * 作れない時は、同じ版の前の表だけを stale: true で返す。版が違うか、版を読めない時は失敗（前の表は出さない）。
 * 同じ版の表をほかの人が作っている間は、前の表があればそれを返し、無ければ、その 1 回を分け合う。失敗した後の待ちの間は、同じ版では集計を引かない。
 */
async function openPainTable(cache: NoahOpenPainCache, store: { consentVersion(): Promise<number>; openRecords(): Promise<NoahOpenRecord[]> }, clock: () => number): Promise<OpenTable & { stale?: true }> {
  const consent = await store.consentVersion(), now = clock();
  const before = cache.made?.consent === consent ? cache.made.table : null;
  if (before && now - before.generatedAt < NOAH_OPEN_DATA_LIMITS.cacheMs) return before;
  const last = cache.attempt;
  if (last && last.consent === consent && now < last.retryAt) {
    if (before) return { ...before, stale: true };
    if (last.making) return waitForOpenTable(last.making);
    throw new Error('みんなの表を作れなかったので、少し待っています。');
  }
  const making = store.openRecords().then((records) => makeOpenTable(records, now));
  const attempt: NonNullable<NoahOpenPainCache['attempt']> = { consent, retryAt: now + OPEN_RETRY_MS, making };
  cache.attempt = attempt;
  try {
    const table = await making;
    // 作っている間に、後の版の表ができていたら、そちらを残す（版は増えるだけ）。
    if (!cache.made || cache.made.consent <= consent) cache.made = { consent, table };
    return table;
  } catch (error) {
    attempt.retryAt = clock() + OPEN_RETRY_MS;
    if (before) return { ...before, stale: true };
    throw error;
  } finally {
    attempt.making = null;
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

/** 記録の本文を読む。項目は want・routeKey・accepted・expectedMinor と、あってもよい openConsent・epoch だけ。 */
export function noahPainInput(value: unknown): NoahPainInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new NoahAgentError('入力形式を確認してください。');
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input).filter((key) => key !== 'openConsent' && key !== 'epoch').sort().join(',');
  if (keys !== 'accepted,expectedMinor,routeKey,want') throw new NoahAgentError('項目を確認してください（want・routeKey・accepted・expectedMinor）。');
  if (typeof input.want !== 'string' || !MATERIAL.test(input.want)) throw new NoahAgentError('欲しい成果の型を確認してください。');
  if (typeof input.routeKey !== 'string' || !ROUTE.test(input.routeKey)) throw new NoahAgentError('道の鍵を確認してください。');
  if (typeof input.accepted !== 'boolean') throw new NoahAgentError('消えたかどうか（true / false）を確認してください。');
  if (typeof input.expectedMinor !== 'number' || !Number.isSafeInteger(input.expectedMinor) || input.expectedMinor < 0 || input.expectedMinor > 100_000_000)
    throw new NoahAgentError('期待総額を確認してください。');
  if ('openConsent' in input && typeof input.openConsent !== 'boolean') throw new NoahAgentError('公開への同意（true / false）を確認してください。');
  if ('epoch' in input && (typeof input.epoch !== 'number' || !Number.isSafeInteger(input.epoch) || input.epoch < 0)) throw new NoahAgentError('画面の番号（epoch）を確認してください。');
  return { want: input.want, routeKey: input.routeKey, accepted: input.accepted, expectedMinor: input.expectedMinor,
    ...(typeof input.openConsent === 'boolean' ? { openConsent: input.openConsent } : {}),
    ...(typeof input.epoch === 'number' ? { epoch: input.epoch } : {}) };
}

/** 同意の取り消しの本文か（項目は action だけ）。 */
function isWithdraw(value: unknown): boolean {
  return !!value && typeof value === 'object' && Object.keys(value).join(',') === 'action' && (value as { action: unknown }).action === 'withdraw-open-consent';
}

/** 消去の本文なら、消す 1 行を返す。消去でなければ null。項目は action・want・routeKey・day だけ。 */
function deletePlace(value: unknown): NoahPainPlace | null {
  if (!value || typeof value !== 'object' || (value as { action?: unknown }).action !== 'delete-record') return null;
  const { want, routeKey, day } = value as Record<string, unknown>;
  if (Object.keys(value).sort().join(',') !== 'action,day,routeKey,want' || typeof want !== 'string' || !MATERIAL.test(want)
    || typeof routeKey !== 'string' || !ROUTE.test(routeKey) || typeof day !== 'string' || !DAY.test(day)) throw new NoahAgentError('消す記録を確認してください（want・routeKey・day）。');
  return { want, routeKey, day };
}

/** 自分の記録の続きの印（&before=）。無ければ undefined。0 以上の安全な整数だけ。 */
function mineBefore(value: string | null): number | undefined {
  if (value === null) return undefined;
  const before = /^\d{1,16}$/u.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(before)) throw new NoahAgentError('続きの印を確認してください。');
  return before;
}

/** 設定 NOAH_OPEN_DATA。'on' の時だけ開く。既定は閉。 */
export const noahOpenDataEnabled = (env: { NOAH_OPEN_DATA?: string }) => env.NOAH_OPEN_DATA === 'on';

/** 表をまだ足していない（migration の前）か。この時だけ、前の置き場所（R2）を使う。 */
const tableMissing = (error: unknown) => error instanceof Error && /no such table: noah_pain_(?:records|consent_epochs)\b/u.test(error.message);

export type NoahPainLedgerApiDeps = {
  authenticate: (request: Request) => Promise<string>;
  bucket: NoahPainBucket | null | undefined;
  db?: NoahPainDatabase | null;
  /** 同じ型・同じ道に、違う人が何人いれば返すか。既定は 1（今までどおり）。本番の入口は 3 を渡す。 */
  minPeople?: number;
  /**
   * 公開に同意した記録だけを返すか（GET・?want=・POST の rows）。既定は絞らない。本番の入口は true を渡す。
   * 真の時は、期待総額も 0 にそろえる（だれか 1 人の額を出さない）。同意を読めなければ（D1 が無い・表が無い・読みの失敗）、同意なし＝ 0 件と数える。?view=open は、これに関係なくいつも絞る。
   */
  requireConsent?: boolean;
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
  const consented = async (want?: string): Promise<StoredRecord[]> => {
    if (!table) return [];
    try { return (await table.openRecords({ want })).map((row) => ({ ...row, expectedMinor: 0 })); } catch { return []; }
  };
  const records = async (want?: string) => {
    const found = deps.requireConsent ? await consented(want) : await either<StoredRecord[]>(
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
        let found: Awaited<ReturnType<typeof openPainTable>>;
        try { found = await openPainTable(openCache, table, now); } catch { return json({ error: '今は表を出せません。' }, 503); }
        return json(openPage(found, url.searchParams.get('cursor'), url.searchParams.get('uses') === '1'));
      }
      if (request.method === 'GET' && url.searchParams.get('view') === 'mine') {
        let owner: string;
        try { owner = await deps.authenticate(request); } catch { return json({ error: '自分の記録を見るには、Noah を開き直してください。' }, 401); }
        const before = mineBefore(url.searchParams.get('before'));
        return json(await either((store) => store.mine(owner, before), async () => { throw new NoahAgentError('自分の記録は、まだ読めません。', 503); }));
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
        // R2 には同意も epoch も残していないので、R2 だけの時は取り消す物が無い。
        return json({ withdrawn: true, epoch: await either((store) => store.withdrawOpenConsent(owner), async () => 0) });
      }
      const place = deletePlace(body);
      if (place) return json({ deleted: true, epoch: await either((store) => store.deleteRecord(owner, place),
        async () => { throw new NoahAgentError('まだ消せません。少し待ってから、もう一度押してください。', 503); }) });
      const sent = noahPainInput(body);
      const input = deps.openData ? sent : { ...sent, openConsent: false };
      const { result, epoch } = await either<{ result: 'saved' | 'limit' | 'stale' | 'busy'; epoch: number }>(
        (store) => store.record(owner, input),
        async (store) => ({ result: await store.record(owner, input) ? 'saved' : 'busy', epoch: 0 }),
      );
      if (result === 'stale') return json({ error: '記録を消す前の画面から送られたので、記録していません。画面を開き直してください。', stale: true, epoch }, 409);
      if (result === 'limit') return json({ error: `1 日に記録できるのは ${NOAH_PAIN_DAILY_ROUTES} 道までです。明日また押せます。` }, 429);
      if (result === 'busy') return json({ error: '同時に記録されたので、少し待ってからもう一度押してください。' }, 409);
      return json({ recorded: true, rows: await rows(), epoch });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: '入力形式を確認してください。' }, 400);
      return json({ error: '負の台帳を開けません。少し待ってから再試行してください。' }, 503);
    }
  };
}
