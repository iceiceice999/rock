// 掲載中の系列の説明の日本語の 1 行（noah_intake_candidates.summary_ja）を、収集機が書く（spec-85 の「日本語の 1 行説明」）。
// 同梱の写し（data/noah-summary-ja.json）が今の説明に合う系列は書かない。画面は写しを使い、取り込みの 1 日の上限も使わない。
// 説明が変わったら、前の訳はその回で消す（古い訳を出さない）。訳し直すのは次の回から。
// モデルと鍵は図解ピンと同じ（NOAH_PIN_MODEL・NOAH_PIN_OPENAI_API_KEY）。月の見積もりの上限と、1 日に書き換える系列の数の上限は別に置く。
// 1 日の上限は、取り込みの 1 日 400 系列（NOAH_COLLECTOR_IMPORT）を新しい掲載に残すため。
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { looksLikeNoahSecret } from '../lib/noah-connect-requirements.ts';
import { NOAH_COLLECTION_SOCIAL } from '../lib/noah-collection.ts';
import { noahProjectUrl } from '../lib/noah-agent-directory.ts';
import { noahBundledSummaryJa } from '../lib/noah-summary-ja.ts';
import { NOAH_PIN_MODEL } from './noah-collector-pins.mjs';

export const NOAH_SUMMARY_JA_MODEL = NOAH_PIN_MODEL;
export const NOAH_SUMMARY_JA_LIMITS = { perRun: 20, perDay: 120, monthMicroUsd: 10_000_000, outputTokens: 700, seconds: 40 };
/** 見つかった物（紹介の束の項目）の分。取り込みの上限とは関係が無いので、1 日の数は費用で決める。 */
export const NOAH_SUMMARY_JA_ITEM_LIMITS = { perRun: 20, perDay: 150, monthMicroUsd: 20_000_000, outputTokens: 700, seconds: 30 };
/** 同梱の写しと同じ、1 行の字数の上限。 */
export const NOAH_SUMMARY_JA_MAX = 90;
const RESPONSES = 'https://api.openai.com/v1/responses';
const DAY = 86_400_000;
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen',
  'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
// 同梱の写しから選んだ例（数の無い、短い説明）。例の訳も、同じ決まりで書いた物。
const EXAMPLE_IDS = ['mcp-registry:ai.augmap/maps', 'mcp-registry:ai.cybernative/pdf-check', 'mcp-registry:ai.hostlo/hostlo', 'mcp-registry:ai.keenable/web-search'];

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const numbers = (text) => text.normalize('NFKC').replace(/(\d)[ ,](?=\d{3}\b)/g, '$1').match(/\d+(?:\.\d+)?/g) ?? [];

/** 訳が要る説明か（空でも、もとから日本語（かなを含む）でもない）。 */
export const noahSummaryNeedsJa = (summary) => typeof summary === 'string' && summary.trim() !== '' && !KANA.test(summary);

export function noahSummaryJaInstructions() {
  const series = JSON.parse(readFileSync(new URL('../data/noah-summary-ja.json', import.meta.url), 'utf8')).series;
  const examples = EXAMPLE_IDS.filter((id) => Object.hasOwn(series, id))
    .map((id) => `${JSON.stringify({ name: id.split('/').pop(), summary: series[id].summary })} → ${JSON.stringify({ ja: series[id].ja })}`);
  return [
    'AI の道具（MCP サーバー）の一覧に載せる、説明の日本語の 1 行を書きます。入力は JSON の {"name","summary"} です。',
    `- summary の中身だけを、自然な日本語の 1 文か 2 文にします。${NOAH_SUMMARY_JA_MAX} 字以内。`,
    '- 製品・会社・道具の名前は、元の綴りのまま書きます。',
    '- summary に無い事（数・料金・使い方・評価）を足しません。数は summary にある物だけを使います。',
    '- 宣伝の言い回しは、落ち着いた言い方にします。文の終わりは「〜します。」「〜できます。」の形にします。',
    '- summary が説明になっていない時（意味の取れない文字・名前だけ）は {"skip":"unclear"} を返します。',
    'JSON を 1 つだけ返します: {"ja":"…"} か {"skip":"unclear"}。',
    '例:', ...examples,
  ].join('\n');
}

/** モデルの答えを確かめる。{ ja } か { skip } か { error }（直してもらう文）。 */
export function checkNoahSummaryJa(text, source) {
  let value;
  try { value = JSON.parse(text); } catch { return { error: '形式が違います。JSON の {"ja":"…"} か {"skip":"unclear"} だけを返してください。' }; }
  if (value && typeof value === 'object' && value.skip === 'unclear' && !('ja' in value)) return { skip: 'unclear' };
  const ja = value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 1 ? value.ja : undefined;
  if (typeof ja !== 'string') return { error: '形式が違います。JSON の {"ja":"…"} か {"skip":"unclear"} だけを返してください。' };
  const length = Array.from(ja).length;
  const control = Array.from(ja).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
  if (ja !== ja.trim() || control || length < 4) return { error: '1 行の日本語の文だけを書いてください。' };
  if (length > NOAH_SUMMARY_JA_MAX) return { error: `${NOAH_SUMMARY_JA_MAX} 字以内にしてください（今は ${length} 字）。` };
  if (!JAPANESE.test(ja)) return { error: '日本語で書いてください。' };
  if (ja === source.summary) return { error: '元の文のままです。日本語にしてください。' };
  if (/https?:|www\.|[<>`]/iu.test(ja) || looksLikeNoahSecret(ja)) return { error: 'URL・記号・鍵のような文字を入れないでください。' };
  const original = new Set(numbers(source.summary)), lower = source.summary.toLowerCase();
  for (const n of numbers(ja)) {
    if (original.has(n)) continue;
    const v = Number(n);
    if (v === 1 || v === 2 || (Number.isInteger(v) && v <= 20 && new RegExp(`\\b${WORDS[v]}\\b`, 'u').test(lower))) continue;
    return { error: `元の文に無い数（${n}）を書かないでください。` };
  }
  return { ja };
}

export function createNoahSummaryJaWriter(key, fetcher = fetch) {
  return async ({ instructions, source, error, signal }) => {
    const response = await fetcher(RESPONSES, {
      method: 'POST', redirect: 'error',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: NOAH_SUMMARY_JA_MODEL, store: false, max_output_tokens: NOAH_SUMMARY_JA_LIMITS.outputTokens,
        instructions: error ? `${instructions}\n前の答えの誤りを直してください。 ${error}` : instructions,
        input: JSON.stringify(source), text: { format: { type: 'json_object' } } }),
      signal: AbortSignal.any([AbortSignal.timeout(12_000), ...(signal ? [signal] : [])]),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw Error('summary_ja_provider_unavailable');
    }
    const body = await response.json();
    const output = body.output?.filter((item) => item.type === 'message').flatMap((item) => item.content)
      .filter((part) => part.type === 'output_text').map((part) => part.text).join('');
    return body.status === 'completed' && typeof output === 'string' ? output : '';
  };
}

/** 図解ピンと同じ、控えめな見積もり（再試行も含めて予約する）。 */
function requestEstimate(prefix, source, error, limits) {
  const bytes = Buffer.byteLength(prefix) + Buffer.byteLength(JSON.stringify(source)) + Buffer.byteLength(error ?? '') + 512;
  return Math.ceil(bytes * 0.75 + limits.outputTokens * 4.5);
}

/** 1 件をモデルに聞く（誤りなら理由を添えて 1 回だけ聞き直す）。月の見積もりの上限で止まった時は monthStopped を返す。 */
async function askOnce({ sql, local, writer, prefix, source, now, signal, limits, monthKey, status }) {
  const reserve = sql.prepare(`INSERT INTO _noah_summary_ja_budget VALUES (?, ?)
    ON CONFLICT(month) DO UPDATE SET reserved_micro_usd=reserved_micro_usd+excluded.reserved_micro_usd
    WHERE reserved_micro_usd+excluded.reserved_micro_usd <= ?`);
  let error;
  for (let attempt = 0; attempt < 2; attempt++) {
    local.assertLease();
    const at = now(), month = monthKey(new Date(at).toISOString().slice(0, 7)), cost = requestEstimate(prefix, source, error, limits);
    if (cost > limits.monthMicroUsd || !reserve.run(month, cost, limits.monthMicroUsd).changes) return { monthStopped: true };
    status.attempts++;
    status.reservedMicroUsd += cost;
    const checked = checkNoahSummaryJa(await writer({ instructions: prefix, source, error, signal }), source);
    if (!checked.error) return checked;
    error = checked.error;
  }
  return { skip: 'invalid' };
}

function tables(sql) {
  sql.exec(`CREATE TABLE IF NOT EXISTS _noah_summary_ja (id TEXT PRIMARY KEY, summary_sha256 TEXT NOT NULL, summary_ja TEXT, skip TEXT, model TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS _noah_summary_ja_budget (month TEXT PRIMARY KEY, reserved_micro_usd INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS _noah_summary_ja_days (day INTEGER PRIMARY KEY, families INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS _noah_summary_ja_items (key TEXT PRIMARY KEY, summary_sha256 TEXT NOT NULL, summary_ja TEXT, skip TEXT, model TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS _noah_summary_ja_item_days (day INTEGER PRIMARY KEY, items INTEGER NOT NULL);`);
}

/**
 * 1 回の巡回の分。writer が無い時（変数が無効・鍵が無い）も、説明が変わった系列の古い訳だけは消す（モデルは呼ばない）。
 * 書き換えた訳は、そのまま書き出し（noahIntakeExport）に乗り、取り込みで本番の summary_ja になる。
 */
export async function writeCollectorSummariesJa({ local, writer, now = Date.now, signal, limits = NOAH_SUMMARY_JA_LIMITS }) {
  local.assertLease();
  const sql = local.sql, started = now();
  tables(sql);
  const status = { status: writer ? 'ready' : 'off', written: 0, restored: 0, cleared: 0, skipped: 0, invalid: 0, bundled: 0, pending: 0,
    perRunStopped: 0, perDayStopped: 0, monthStopped: 0, waiting: 0, attempts: 0, reservedMicroUsd: 0 };
  const clear = sql.prepare('UPDATE noah_intake_candidates SET summary_ja=NULL WHERE id=?');
  const set = sql.prepare('UPDATE noah_intake_candidates SET summary_ja=? WHERE id=?');
  // 1. 収集機が書いた訳のうち、今の説明と合わない物を消す（どの系列でも。上限を待たない）。
  for (const row of sql.prepare(`SELECT c.id,c.summary,c.summary_ja,s.summary_sha256,s.summary_ja AS saved FROM noah_intake_candidates c
    LEFT JOIN _noah_summary_ja s ON s.id=c.id WHERE c.summary_ja IS NOT NULL`).all()) {
    if (row.summary_sha256 === sha256(row.summary ?? '') && row.saved === row.summary_ja) continue;
    clear.run(row.id);
    status.cleared++;
  }
  const day = Math.floor(started / DAY);
  let used = sql.prepare('SELECT families FROM _noah_summary_ja_days WHERE day=?').get(day)?.families ?? 0;
  const count = sql.prepare(`INSERT INTO _noah_summary_ja_days VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET families=families+1`);
  const apply = (id, ja) => { set.run(ja, id); count.run(day); used++; };
  const saved = sql.prepare('SELECT summary_sha256,summary_ja,skip FROM _noah_summary_ja WHERE id=?');
  const save = sql.prepare(`INSERT INTO _noah_summary_ja VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE
    SET summary_sha256=excluded.summary_sha256,summary_ja=excluded.summary_ja,skip=excluded.skip,model=excluded.model,at=excluded.at`);
  // 2. 掲載中の代表の候補。押すだけで試せる物から。
  const rows = sql.prepare(`SELECT f.id AS family_id,c.id,c.name,c.summary,c.summary_ja FROM noah_intake_families f
    JOIN noah_intake_candidates c ON c.id=f.representative_id
    WHERE f.listed=1 AND f.hidden_at IS NULL AND f.withdrawn_at IS NULL ORDER BY f.one_tap DESC, c.id`).all();
  const pending = [];
  for (const row of rows) {
    if (!noahSummaryNeedsJa(row.summary)) continue;
    if (noahBundledSummaryJa(row.family_id, row.summary)) { status.bundled++; continue; }
    const record = saved.get(row.id);
    if (record?.summary_sha256 === sha256(row.summary)) {
      // 前に訳した物（チェックポイントから戻した時など）。1 日の上限の中で、候補の行へ戻す。
      if (record.summary_ja && row.summary_ja !== record.summary_ja) {
        if (used < limits.perDay) { apply(row.id, record.summary_ja); status.restored++; } else status.perDayStopped++;
      }
      continue;
    }
    pending.push(row);
  }
  status.pending = pending.length;
  if (!writer || !pending.length) return status;
  const prefix = noahSummaryJaInstructions();
  for (const [index, row] of pending.entries()) {
    if (index >= limits.perRun) { status.perRunStopped = pending.length - index; break; }
    if (used >= limits.perDay) { status.perDayStopped += pending.length - index; break; }
    if (signal?.aborted || now() >= started + limits.seconds * 1000) { status.waiting = pending.length - index; break; }
    const source = { name: row.name, summary: row.summary };
    let output = { skip: 'secret' };
    if (!looksLikeNoahSecret(source.name) && !looksLikeNoahSecret(source.summary)) {
      try { output = await askOnce({ sql, local, writer, prefix, source, now, signal, limits, monthKey: (month) => month, status }); }
      catch {
        status.status = 'unavailable';
        status.waiting = pending.length - index;
        break;
      }
      if (output.monthStopped) { status.monthStopped = pending.length - index; break; }
    }
    local.assertLease();
    const ja = output.ja ?? null, skip = ja ? null : output.skip;
    save.run(row.id, sha256(row.summary), ja, skip, NOAH_SUMMARY_JA_MODEL, now());
    if (ja) { apply(row.id, ja); status.written++; }
    else if (skip === 'invalid') status.invalid++;
    else status.skipped++;
  }
  return status;
}

/**
 * 見つかった物（GitHub・npm・Hugging Face などの紹介の束）の項目に、説明の日本語の 1 行（summaryJa）を付ける。
 * 束（snapshots）をその場で書き換え、そのまま公開（publishCollection）に乗る。投稿（x・reddit・bluesky）の決まった説明と、
 * 同梱の写し（data/noah-project-summary-ja.json）が今の説明に合う物には付けない。前に訳した説明は、その訳を付け直す（モデルは呼ばない）。
 * 同じ説明の項目は、前の訳を使い回す。新しく出た物から訳す。writer が無い時は、前の訳を付け直すだけ。
 */
export async function addCollectorSummariesJa({ local, snapshots, writer, now = Date.now, signal, limits = NOAH_SUMMARY_JA_ITEM_LIMITS }) {
  local.assertLease();
  const sql = local.sql, started = now();
  tables(sql);
  const status = { status: writer ? 'ready' : 'off', written: 0, attached: 0, reused: 0, skipped: 0, invalid: 0, bundled: 0, pending: 0,
    perRunStopped: 0, perDayStopped: 0, monthStopped: 0, waiting: 0, attempts: 0, reservedMicroUsd: 0 };
  const saved = sql.prepare('SELECT summary_sha256,summary_ja,skip FROM _noah_summary_ja_items WHERE key=?');
  const sameSummary = sql.prepare('SELECT summary_ja FROM _noah_summary_ja_items WHERE summary_sha256=? AND summary_ja IS NOT NULL LIMIT 1');
  const save = sql.prepare(`INSERT INTO _noah_summary_ja_items VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE
    SET summary_sha256=excluded.summary_sha256,summary_ja=excluded.summary_ja,skip=excluded.skip,model=excluded.model,at=excluded.at`);
  const pending = [];
  for (const snapshot of snapshots) for (const item of snapshot.items) {
    delete item.summaryJa;
    if (NOAH_COLLECTION_SOCIAL.includes(item.source) || !noahSummaryNeedsJa(item.summary)) continue;
    const url = (() => { try { return noahProjectUrl(item.url) ?? item.url; } catch { return item.url; } })();
    if (noahBundledSummaryJa(`project-${sha256(url)}`, item.summary)) { status.bundled++; continue; }
    const key = `${item.source}:${item.id}`, digest = sha256(item.summary), record = saved.get(key);
    if (record?.summary_sha256 === digest) {
      if (record.summary_ja) { item.summaryJa = record.summary_ja; status.attached++; }
      continue;
    }
    const reuse = sameSummary.get(digest)?.summary_ja;
    if (reuse) {
      save.run(key, digest, reuse, null, NOAH_SUMMARY_JA_MODEL, now());
      item.summaryJa = reuse;
      status.reused++;
      continue;
    }
    pending.push({ key, digest, item });
  }
  status.pending = pending.length;
  if (!writer || !pending.length) return status;
  // 新しく出た物から（ホームの並びは新しい物が上）。
  pending.sort((a, b) => (b.item.createdAt ?? b.item.observedAt) - (a.item.createdAt ?? a.item.observedAt) || a.key.localeCompare(b.key));
  const day = Math.floor(started / DAY);
  let used = sql.prepare('SELECT items FROM _noah_summary_ja_item_days WHERE day=?').get(day)?.items ?? 0;
  const count = sql.prepare('INSERT INTO _noah_summary_ja_item_days VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET items=items+1');
  const prefix = noahSummaryJaInstructions();
  const asked = new Map();
  let requests = 0;
  for (const [index, { key, digest, item }] of pending.entries()) {
    if (asked.has(digest)) {
      const { ja, skip } = asked.get(digest);
      save.run(key, digest, ja, skip, NOAH_SUMMARY_JA_MODEL, now());
      if (ja) { item.summaryJa = ja; status.reused++; }
      continue;
    }
    const source = { name: item.name, summary: item.summary };
    let output = { skip: 'secret' };
    // 鍵のような説明は、送らずに見送る（上限を使わない）。
    if (!looksLikeNoahSecret(source.name) && !looksLikeNoahSecret(source.summary)) {
      if (requests >= limits.perRun) { status.perRunStopped = pending.length - index; break; }
      if (used >= limits.perDay) { status.perDayStopped = pending.length - index; break; }
      if (signal?.aborted || now() >= started + limits.seconds * 1000) { status.waiting = pending.length - index; break; }
      requests++;
      try { output = await askOnce({ sql, local, writer, prefix, source, now, signal, limits, monthKey: (month) => `items:${month}`, status }); }
      catch {
        status.status = 'unavailable';
        status.waiting = pending.length - index;
        break;
      }
      if (output.monthStopped) { status.monthStopped = pending.length - index; break; }
      count.run(day);
      used++;
    }
    local.assertLease();
    const ja = output.ja ?? null, skip = ja ? null : output.skip;
    save.run(key, digest, ja, skip, NOAH_SUMMARY_JA_MODEL, now());
    asked.set(digest, { ja, skip });
    if (ja) { item.summaryJa = ja; status.written++; }
    else if (output.skip === 'invalid') status.invalid++;
    else status.skipped++;
  }
  return status;
}
