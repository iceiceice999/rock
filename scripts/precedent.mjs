#!/usr/bin/env node
// 発言の辞書（data/precedents/）を、探す・審議の下ごしらえをする・検査する道具。
// 決まりは docs/precedents/README.md、作り方は codex/tasks/362-precedent-dictionary.md。外の物は使わない（Node だけ）。
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { STATUS_WORD as TIMELINE_WORD } from "./spec-timeline.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_DIR = "data/precedents";
export const POINTS_PATH = `${DATA_DIR}/points.jsonl`;
export const UTTERANCES_PATH = `${DATA_DIR}/utterances.jsonl`;
export const LINKS_PATH = `${DATA_DIR}/links.jsonl`;
export const REQUIREMENTS_PATH = `${DATA_DIR}/requirements.jsonl`;
export const DISPOSITIONS_PATH = `${DATA_DIR}/dispositions.jsonl`;
export const SUBJECTS_PATH = `${DATA_DIR}/subjects.json`;
export const ALIASES_PATH = `${DATA_DIR}/aliases.json`;
export const LOCAL_PATH = `${DATA_DIR}/local/points.full.jsonl`; // Git に入れない原文。sync と check は読まない
export const TIMELINE_PATH = "data/spec-timeline.json";
export const DOCS_DIR = "docs/precedents";
export const RULINGS_DIR = `${DOCS_DIR}/rulings`;
export const PRINCIPLES_PATH = `${DOCS_DIR}/principles.md`;
export const DICTIONARY_DIR = `${DOCS_DIR}/dictionary`;

export const PRECEDENT_KINDS = ["決定", "指示", "希望", "案", "却下"];
export const KINDS = [...PRECEDENT_KINDS, "理由", "不満", "問い", "事実", "未決"];
export const SPEAKER_WORD = { N: "本人が打った", V1: "音声（1 人）", V2: "音声（2 人の会話。話し手は未確認）", R: "記録から" };
export const LINK_TYPES = ["置き換える", "狭める", "広げる", "くり返す", "ぶつかる", "答える"];
export const REQUIREMENT_WORD = {
  code: "コードあり", partial: "一部あり", docs: "設計書だけ", task: "作業票あり",
  none: "まだ無い", hold: "保留", rejected: "採らない", unchecked: "未調査",
};
export const ORIGINS = ["本人", "読み", "Claudeの案"];
export const STATES = ["置き換え", "採らない", "保留", "対象外", "記録だけ"];
const NEAR_RATIO = 0.25; // 問いの語のうち、これだけ入っていれば「近い先例」
const POINT_ID = /^P-\d{8}-[0-9a-f]{6}(-\d+)?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const USAGE = `使い方: node scripts/precedent.mjs <命令> …
  search <言葉…> [--subject <主題>] [--kind <種類>] [--since <YYYY-MM-DD>] [--speaker N|V1|V2|R]
                 [--limit 20] [--no-timeline] [--all] [--full] [--json]   言葉で探す（--all: くり返しも出す）
  brief <主題 | P-番号 | "案の文"> [--full] [--json]                 審議の下ごしらえ
  ask "<問い>" [--all] [--json]                                       本人に聞く前の照会
  show <P-番号 | R-番号 | T-番号 | 主題>                             1 件を全部の項目で出す
  add --file <jsonl> [--dry-run]                                     論点を足す
  check [--strict] [--json]                                          検査
  sync                                                               主題ごとの辞書を書き直す
  stamp [--refresh R-…]                                              決まりに、引いた論点の指紋を入れる
  coverage [--json]                                                  主題ごとの行き先の数
種類: ${KINDS.join("・")}
決まりは docs/precedents/README.md。`;

class UsageError extends Error {}

// ---------- 純粋な関数（ファイルを読み書きしない） ----------

const sha1 = (value) => createHash("sha1").update(value).digest("hex");
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sum = (values) => values.reduce((a, b) => a + b, 0);
const flat = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const list = (value) => (Array.isArray(value) ? value : []);
/** 先例か。くり返し（dupOf のある論点）は、もとの論点だけを数える。 */
const isPrecedent = (p) => PRECEDENT_KINDS.includes(p.kind) && !p.dupOf;
const citeId = (cite) => (typeof cite === "string" ? cite : cite?.point);
const labelOf = (subjects, id) => (Object.hasOwn(subjects, id) ? subjects[id]?.label ?? id : id);

export const normalize = (value) => String(value ?? "").normalize("NFKC").toLowerCase();

/** 英数字の並びは 1 語。かな・漢字は 2 文字ずつずらした組。1 文字だけなら、その 1 文字。記号は区切り。 */
export function tokenize(value) {
  const out = [];
  for (const [run, japanese] of normalize(value).matchAll(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+)|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー])[\p{L}\p{M}\p{N}])+/gu)) {
    const chars = Array.from(run);
    if (!japanese || chars.length === 1) out.push(run);
    else for (let i = 0; i + 1 < chars.length; i += 1) out.push(chars[i] + chars[i + 1]);
  }
  return out;
}

/** 問いに形が出ているか。英数字の並びは 1 語なので、`MA` は `Mac` の中では出たと数えない。 */
function mentions(question, form) {
  const alnum = /[a-z0-9]/;
  for (let i = question.indexOf(form); i !== -1; i = question.indexOf(form, i + 1)) {
    const before = question[i - 1] ?? "";
    const after = question[i + form.length] ?? "";
    if (!(alnum.test(form[0]) && alnum.test(before)) && !(alnum.test(form.at(-1)) && alnum.test(after))) return true;
  }
  return false;
}

/** 使ってよい 2 字の形。問いの 1 語と完全に同じ時だけ言い換える。ほかの 2 字の形は、表にあっても使わない。 */
export const SHORT_FORMS = ["イブ", "リブ", "イボ", "ノア", "黒田", "売買", "月１", "ダヴ", "系統", "配給"];
const SHORT = new Set(SHORT_FORMS.map(normalize));

/** 使ってよい形か。かな・漢字の入った 2 字以下の形は、別の語に当たるので、上の表の物だけ。 */
function usableForm(form) {
  const chars = Array.from(normalize(form));
  return chars.length > 0 && (chars.length > 2 || SHORT.has(normalize(form)) || !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/u.test(normalize(form)));
}

/** 問いに出た組の、全部の形。 */
export function expandAliases(question, aliases) {
  const q = normalize(question);
  const words = new Set(q.split(/\s+/));
  const appears = (form) => (SHORT.has(form) ? words.has(form) : mentions(q, form));
  const forms = new Set();
  for (const group of list(aliases?.groups).map((g) => list(g).filter(usableForm))) {
    if (group.some((form) => appears(normalize(form)))) for (const form of group) forms.add(form);
  }
  return [...forms];
}

export function timelineEntries(timeline) {
  return list(timeline?.points).map((p) => ({ ...p, id: `T-${p.id}`, timeline: true }));
}

/** 公開の原文か、手元の原文。どちらも無ければ null。 */
export function quoteOf(point, data) {
  return point.quote ?? data.local?.get(point.id)?.quote ?? null;
}

function searchText(entry, data) {
  const parts = entry.timeline
    ? [entry.title, entry.detail]
    : [quoteOf(entry, data), entry.reading, entry.answersTo, entry.reason, labelOf(data.subjects, entry.subject)];
  return normalize(parts.filter(Boolean).join("\n"));
}

/** BM25（k1=1.2、b=0.75）で探す。同じ入力なら、いつも同じ並び。 */
export function search(data, question, options = {}) {
  const words = [...new Set(normalize(question).split(/\s+/).filter(Boolean))];
  const expanded = expandAliases(question, data.aliases);
  const terms = new Set(tokenize(question));
  for (const form of expanded) for (const term of tokenize(form)) terms.add(term);

  const docs = [...data.points, ...timelineEntries(data.timeline)].map((entry) => {
    const body = searchText(entry, data);
    const tokens = tokenize(body);
    const counts = new Map();
    for (const token of tokens) if (terms.has(token)) counts.set(token, (counts.get(token) ?? 0) + 1);
    return { entry, body, counts, length: tokens.length };
  });
  const average = sum(docs.map((doc) => doc.length)) / (docs.length || 1) || 1;
  const idf = new Map();
  for (const term of terms) {
    const n = docs.filter((doc) => doc.counts.has(term)).length;
    idf.set(term, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5)));
  }

  const { subject, kind, since, speaker, limit = 20, noTimeline = false, all = false } = options;
  const hits = [];
  for (const { entry, body, counts, length } of docs) {
    if (entry.dupOf && !all) continue; // くり返しは、もとの論点だけを出す
    if (entry.timeline && (noTimeline || subject || kind || speaker)) continue; // 年表の点は、主題・種類・話し手を持たない
    if ((subject && entry.subject !== subject) || (kind && entry.kind !== kind) || (speaker && entry.speaker !== speaker)) continue;
    if (since && !(entry.date >= since)) continue;
    let score = 0;
    for (const term of terms) {
      const tf = counts.get(term);
      if (tf) score += (idf.get(term) * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * length) / average));
    }
    for (const word of words) if (body.includes(word)) score += 3;
    if (!entry.timeline) {
      const name = normalize(`${labelOf(data.subjects, entry.subject)}\n${entry.subject}`);
      if (words.some((word) => name.includes(word))) score += 2;
    }
    if (score > 0) hits.push({ entry, score: Math.round(score * 1e6) / 1e6 });
  }
  hits.sort((a, b) => b.score - a.score || cmp(b.entry.date ?? "", a.entry.date ?? "") || cmp(a.entry.id, b.entry.id));
  return { hits: hits.slice(0, limit), total: hits.length, words, expanded };
}

/** 古い順。同じ時刻（または時刻なし）の論点は、会話の中で出た順にする。 */
export function compareFlow(a, b) {
  const key = (p) => [p.date ?? "", p.time ?? "99:99", p.source?.chat ?? p.source?.line ?? "", p.source?.turn ?? 0, p.source?.span?.[0] ?? 0, p.id ?? ""];
  const [x, y] = [key(a), key(b)];
  for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return cmp(x[i], y[i]);
  return 0;
}

/** 論点の指紋。原文は入れない（原文を後から公開の版に足しても変わらない）。 */
export function fingerprint(point) {
  return sha1(`${point.reading}|${point.kind}|${point.subject}`).slice(0, 8);
}

const isChat = (point) => point.source?.type === "claude-chat";
const isRecord = (point) => point.source?.type === "record";

function originKey(point) {
  const s = point.source ?? {};
  if (isRecord(point)) return `record|${s.line}|${s.span?.[0]}`;
  return isChat(point) ? `${s.chat}#${s.turn}|${s.span?.[0]}` : `${s.type ?? ""}|${s.note ?? ""}`;
}

export function baseId(point) {
  return `P-${point.date.replaceAll("-", "")}-${sha1(`${originKey(point)}|${point.quote ?? ""}`).slice(0, 6)}`;
}

/** 番号の元が同じ 2 つが、本当に同じ論点か（違えば、番号がたまたまぶつかった）。 */
function samePoint(old, row) {
  if (originKey(old) !== originKey(row)) return false;
  if (old.quote && row.quote) return old.quote === row.quote;
  if (isChat(row) || isRecord(row) || row.quote) return true; // 今ある行の原文は伏せてあり、番号は原文から作ってある
  return ["subject", "kind", "reading", "time"].every((key) => (old[key] ?? "") === (row[key] ?? ""));
}

/** 番号を決める。byId は今ある論点（番号 → 論点）。同じ論点があれば exists が true。 */
export function assignId(row, byId) {
  const base = baseId(row);
  let id = base;
  for (let n = 2; byId.has(id); n += 1) {
    if (samePoint(byId.get(id), row)) return { id, exists: true };
    id = `${base}-${n}`;
  }
  return { id, exists: false };
}

/** 論点・決まり・関係・行き先を引く表。 */
export function indexData(data) {
  const push = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));
  const points = new Map(data.points.map((p) => [p.id, p]));
  const cited = new Map();
  for (const r of data.requirements) for (const id of new Set(list(r.cites).map(citeId))) push(cited, id, r);
  const replaced = new Map();
  for (const l of data.links) if (l.type === "置き換える") push(replaced, l.to, l.from);
  const disposed = new Map();
  for (const d of data.dispositions) push(disposed, d.point, d);
  const repeats = new Map();
  for (const p of data.points) if (p.dupOf) push(repeats, p.dupOf, p);
  return { points, cited, replaced, disposed, repeats };
}

/** 論点の行き先。無ければ空の配列。先頭が、数える時に使う行き先。 */
export function destinations(point, index) {
  const out = (index.cited.get(point.id) ?? []).map((r) => ({ state: "決まり", text: r.id }));
  const by = new Set(index.replaced.get(point.id));
  const rest = [];
  for (const d of index.disposed.get(point.id) ?? []) {
    if (d.state === "置き換え") by.add(d.by);
    else rest.push({ state: d.state, text: `${d.state}: ${flat(d.reason)}` });
  }
  for (const id of by) out.push({ state: "置き換え", text: `${id} に置き換え` });
  return [...out, ...rest];
}

/** 読み直しが要る理由。無ければ空の配列。 */
export function rereadReasons(requirement, index) {
  const out = [];
  const cited = new Set(list(requirement.cites).map(citeId));
  for (const cite of list(requirement.cites)) {
    const id = citeId(cite);
    const point = index.points.get(id);
    if (!point) continue;
    if (cite.fp && cite.fp !== fingerprint(point)) out.push(`${id} の中身が、引いた時と違う`);
    for (const from of index.replaced.get(id) ?? []) {
      if (!cited.has(from)) out.push(`${id} は ${from} に置き換えられたが、${from} を引いていない`);
    }
  }
  return out;
}

function countKinds(points) {
  return KINDS.map((kind) => [kind, points.filter((p) => p.kind === kind).length]).filter(([, n]) => n).map(([kind, n]) => `${kind} ${n}`).join("・");
}

/** 主題ごとの数。 */
export function coverage(data) {
  const index = indexData(data);
  return Object.keys(data.subjects).sort().map((subject) => {
    const points = data.points.filter((p) => p.subject === subject);
    const precedents = points.filter(isPrecedent).sort(compareFlow);
    const states = Object.fromEntries(["決まり", ...STATES].map((state) => [state, 0]));
    const open = [];
    for (const p of precedents) {
      const [first] = destinations(p, index);
      if (!first) open.push(p.id);
      else if (Object.hasOwn(states, first.state)) states[first.state] += 1;
    }
    const requirements = Object.fromEntries(Object.keys(REQUIREMENT_WORD).map((status) => [status, data.requirements.filter((r) => r.subject === subject && r.status === status).length]));
    return {
      subject, label: labelOf(data.subjects, subject), points: points.length, private: points.filter((p) => p.private).length,
      precedents: precedents.length, routed: precedents.length - open.length, states, open, requirements,
    };
  });
}

const requirementCount = (row) => sum(Object.values(row.requirements));

// ----- 検査 -----

const missing = (row, keys) => keys.filter((key) => row[key] === undefined || row[key] === null || row[key] === "");

/** 道筋の後ろの `#見出し` と `:行`（`:12`・`:12-30`・`:12,40`）を外す。 */
export const barePath = (value) => String(value).split("#")[0].replace(/:L?\d[\dL,\-–〜~ ]*$/, "");

/** 1 つの論点の形の誤り。 */
export function pointErrors(point, subjects) {
  const errs = missing(point, ["date", "speaker", "kind", "subject", "reading"]).map((key) => `${key} が無い`);
  if (point.date && !DAY.test(point.date)) errs.push(`date の形が違う: ${point.date}`);
  if (point.kind && !KINDS.includes(point.kind)) errs.push(`種類が決まりの外: ${point.kind}`);
  if (point.speaker && !Object.hasOwn(SPEAKER_WORD, point.speaker)) errs.push(`話し手が決まりの外: ${point.speaker}`);
  if (point.subject && !Object.hasOwn(subjects, point.subject)) errs.push(`主題が subjects.json に無い: ${point.subject}`);
  return errs;
}

/** くり返し（dupOf）と、同じ発言（sameAs）の番号の誤り。つながりは 1 段だけ。 */
function repeatErrors(point, byId) {
  const errs = [];
  if (point.dupOf && !byId.has(point.dupOf)) errs.push(`dupOf の論点が無い: ${point.dupOf}`);
  else if (point.dupOf && byId.get(point.dupOf).dupOf) errs.push(`dupOf の先が、さらに dupOf を持つ: ${point.dupOf}`);
  if (point.sameAs !== undefined && !Array.isArray(point.sameAs)) errs.push("sameAs が番号の配列ではない");
  for (const id of list(point.sameAs)) if (!byId.has(id)) errs.push(`sameAs の論点が無い: ${id}`);
  return errs;
}

/**
 * 検査する。files は { exists(道筋), rulings: [{ file, text }], dictionary: { 道筋: 中身 } }。
 * 手元の原文（data.local）は使わない。
 */
export function checkData(data, files = {}) {
  const exists = files.exists ?? (() => true);
  const errors = data.bad.map((b) => `${b.file}: ${b.line ? `${b.line} 行目が` : "中身が"}読めない`);
  const index = indexData(data);
  const at = (file, id, message) => errors.push(`${file}: ${id ?? "（番号なし）"}: ${message}`);
  const hasPoint = (file, id, key, value) => { if (value && !index.points.has(value)) at(file, id, `${key} の論点が無い: ${value}`); };
  const duplicates = (file, rows) => {
    const seen = new Set();
    for (const { id } of rows) {
      if (id && seen.has(id)) at(file, id, "番号が重なっている");
      seen.add(id);
    }
  };

  duplicates(POINTS_PATH, data.points);
  for (const p of data.points) {
    const bad = (message) => at(POINTS_PATH, p.id, message);
    if (!POINT_ID.test(p.id ?? "")) bad("番号の形が違う");
    pointErrors(p, data.subjects).forEach(bad);
    repeatErrors(p, index.points).forEach(bad);
    if (p.private || p.quoteHeld) {
      if (p.quote) bad("公開しない、または原文を置かない論点に、原文が入っている");
    } else if (!p.quote) bad("原文が空");
  }

  for (const l of data.links) {
    const id = `${l.from} → ${l.to}`;
    for (const key of missing(l, ["from", "to", "type"])) at(LINKS_PATH, id, `${key} が無い`);
    if (l.type && !LINK_TYPES.includes(l.type)) at(LINKS_PATH, id, `関係の種類が決まりの外: ${l.type}`);
    hasPoint(LINKS_PATH, id, "from", l.from);
    hasPoint(LINKS_PATH, id, "to", l.to);
  }

  duplicates(REQUIREMENTS_PATH, data.requirements);
  for (const r of data.requirements) {
    const bad = (message) => at(REQUIREMENTS_PATH, r.id, message);
    for (const key of missing(r, ["id", "subject", "text", "cites", "origin", "status", "reviewed"])) bad(`${key} が無い`);
    if (r.subject && !Object.hasOwn(data.subjects, r.subject)) bad(`主題が subjects.json に無い: ${r.subject}`);
    const head = `R-${r.subject}-`;
    if (r.id && !(r.id.startsWith(head) && /^\d{2}$/.test(r.id.slice(head.length)))) bad("番号の形が違う（R-<主題>-<2桁>）");
    if (r.status && !Object.hasOwn(REQUIREMENT_WORD, r.status)) bad(`状態が決まりの外: ${r.status}`);
    if (r.origin && !ORIGINS.includes(r.origin)) bad(`origin が決まりの外: ${r.origin}`);
    if (!list(r.cites).length && r.origin !== "Claudeの案") bad("根拠（cites）が空");
    for (const cite of list(r.cites)) {
      if (!citeId(cite)) bad("根拠（cites）に論点の番号が無い");
      hasPoint(REQUIREMENTS_PATH, r.id, "cites", citeId(cite));
    }
    if (["code", "partial"].includes(r.status) && !list(r.evidence).length) bad(`${REQUIREMENT_WORD[r.status]}なのに、evidence が空`);
    if (r.status === "task" && !r.task) bad("作業票ありなのに、task が無い");
    for (const file of [...list(r.evidence), ...list(r.tests), ...(r.task ? [r.task] : [])]) {
      if (!barePath(file) || !exists(barePath(file))) bad(`ファイルが無い: ${file}`);
    }
  }

  for (const d of data.dispositions) {
    const bad = (message) => at(DISPOSITIONS_PATH, d.point, message);
    for (const key of missing(d, ["point", "state", "reason"])) bad(`${key} が無い`);
    if (d.state && !STATES.includes(d.state)) bad(`行き先が決まりの外: ${d.state}`);
    if (d.state === "置き換え" && !d.by) bad("置き換えなのに、by が無い");
    hasPoint(DISPOSITIONS_PATH, d.point, "point", d.point);
    hasPoint(DISPOSITIONS_PATH, d.point, "by", d.by);
  }

  const requirementIds = new Set(data.requirements.map((r) => r.id));
  const rulings = files.rulings ?? [];
  for (const { file, text } of rulings) {
    for (const id of new Set(text.match(/(?<![A-Za-z0-9-])P-\d{8}-[0-9a-f]{6}(-\d+)?/g))) if (!index.points.has(id)) at(file, id, "データに無い論点の番号");
    for (const id of new Set(text.match(/(?<![A-Za-z0-9-])R-[a-z0-9-]+-\d{2}/g))) if (!requirementIds.has(id)) at(file, id, "データに無い決まりの番号");
  }

  // 並行する枝が両方とも論点を足して main に入ると、辞書は必ずずれる。main を落とさないため、知らせにする。
  const stale = [];
  if (files.dictionary) {
    const expected = buildDictionary(data, exists);
    for (const file of [...new Set([...Object.keys(expected), ...Object.keys(files.dictionary)])].sort()) {
      if (expected[file] === files.dictionary[file]) continue;
      stale.push(file in expected ? `${file}: データと合っていない。\`npm run precedent:sync\` を実行する` : `${file}: 主題に無い辞書のページ。手で消す`);
    }
  }

  const rows = coverage(data);
  const notices = [];
  const notice = (title, count, lines) => { if (count) notices.push({ title, count, lines }); };
  const open = rows.filter((row) => row.open.length);
  notice("行き先の無い先例", sum(open.map((row) => row.open.length)), open.flatMap((row) => [`${row.subject}: ${row.open.length} 件`, ...row.open.map((id) => `  ${id}`)]));
  const reread = data.requirements.map((r) => [r.id, rereadReasons(r, index)]).filter(([, reasons]) => reasons.length);
  notice("読み直しが要る決まり", reread.length, reread.map(([id, reasons]) => `${id}: ${reasons.join("、")}`));
  const unasked = rulings.filter(({ text }) => asksWithoutLookup(text)).map(({ file }) => file);
  notice("今のデータと違う辞書のページ", stale.length, stale);
  notice("本人に聞く事に、照会の行が無い審議の記録", unasked.length, unasked);
  const unruled = rows.filter((row) => row.precedents && !exists(`${RULINGS_DIR}/${row.subject}.md`)).map((row) => row.subject);
  notice("先例があるのに、審議の記録が無い主題", unruled.length, unruled);

  return {
    errors, notices,
    counts: { points: data.points.length, precedents: sum(rows.map((row) => row.precedents)), routed: sum(rows.map((row) => row.routed)), requirements: data.requirements.length },
  };
}

function asksWithoutLookup(ruling) {
  const section = ruling.split(/^(?=## )/m).find((part) => part.startsWith("## 9."));
  if (!section || /照会[:：]/.test(section)) return false;
  return section.split("\n").some((line) => /^\s*(- |\d+\. )/.test(line) && !/^\s*(- |\d+\. )\s*(無し|なし)/.test(line));
}

// ----- 出す形 -----

function cut(value, full) {
  const chars = Array.from(flat(value));
  return full || chars.length <= 120 ? chars.join("") : `${chars.slice(0, 120).join("")}…`;
}

const dayTime = (entry) => `${(entry.date ?? "").slice(5).replace("-", "/")}${entry.time ? ` ${entry.time}` : ""}`;

const noQuote = (point) => (point.private ? "（公開しない。審議の記録を見る）" : point.quoteHeld ? "（原文は手元の辞書）" : "（原文なし）");

export function entryLines(entry, data, full = false) {
  if (entry.timeline) return [`${entry.id}  ${dayTime(entry)} [年表/${TIMELINE_WORD[entry.status] ?? entry.status}] ${flat(entry.title)}`, `    ${cut(entry.detail, full)}`];
  const quote = quoteOf(entry, data);
  return [`${entry.id} ${dayTime(entry)} [${entry.kind}/${entry.speaker}] ${entry.subject}  ${flat(entry.reading)}`, `    ${quote ? `「${cut(quote, full)}」` : noQuote(entry)}`];
}

const citeList = (r) => list(r.cites).map(citeId).join(", ") || "なし";
const linkLine = (l) => `${l.from} —${l.type}→ ${l.to}${l.note ? `: ${flat(l.note)}` : ""}`;

function requirementLine(r, index) {
  const reasons = rereadReasons(r, index);
  return `${r.id} [${REQUIREMENT_WORD[r.status] ?? r.status}] ${flat(r.text)}（根拠 ${citeList(r)}）${reasons.length ? ` ⚠ 読み直し（${reasons.join("、")}）` : ""}`;
}

/** もとの論点に付ける札。 */
function repeatMark(point, index) {
  const repeats = index.repeats.get(point.id) ?? [];
  const others = repeats.filter((p) => !isRecord(p)).length;
  return `${others < repeats.length ? "（記録あり）" : ""}${others ? `（くり返し ${others} 回）` : ""}`;
}

const repeatLine = (p) => `くり返し: ${p.id}（${isRecord(p) ? "記録から" : "別の会話"}）`;
const repeatLines = (point, index) => [...(index.repeats.get(point.id) ?? [])].sort(compareFlow).map(repeatLine);

/** その主題の流れに並べる論点。くり返しは、もとの論点の下に出すので外す（もとが別の主題の時だけ残す）。 */
const flowPoints = (points, index) => points.filter((p) => !p.dupOf || index.points.get(p.dupOf)?.subject !== p.subject);

/** もとが別の主題にある、くり返しの 1 行。 */
const strayLine = (p, index) => `${repeatLine(p)}。もとは ${p.dupOf}（主題 ${index.points.get(p.dupOf)?.subject ?? "不明"}）`;

/** 主題ごとに上位 top 件の点数をまとめて（mean が真なら平均、偽なら合計）、高い順に並べる。 */
function groupBySubject(hits, top, mean = false) {
  const groups = new Map();
  for (const hit of hits) {
    if (hit.entry.timeline) continue;
    const { subject } = hit.entry;
    if (!groups.has(subject)) groups.set(subject, { subject, score: 0, hits: [] });
    const group = groups.get(subject);
    if (group.hits.length >= top) continue;
    group.hits.push(hit);
    group.score += hit.score;
  }
  if (mean) for (const group of groups.values()) group.score /= group.hits.length;
  return [...groups.values()].sort((a, b) => b.score - a.score || cmp(a.subject, b.subject));
}

/** 1 つの主題の、審議の下ごしらえ。 */
export function briefSubject(data, subject, hasRuling = false) {
  const points = data.points.filter((p) => p.subject === subject).sort(compareFlow);
  const ids = new Set(points.map((p) => p.id));
  const question = points.filter((p) => !p.dupOf).map((p) => [p.reading, quoteOf(p, data)].filter(Boolean).join(" ")).join("\n");
  const { hits } = search(data, question, { limit: Infinity });
  return {
    subject, label: labelOf(data.subjects, subject), points,
    requirements: data.requirements.filter((r) => r.subject === subject).sort((a, b) => cmp(a.id, b.id)),
    links: data.links.filter((l) => ids.has(l.from) || ids.has(l.to)),
    near: groupBySubject(hits.filter(({ entry }) => entry.subject !== subject && entry.subject !== "misc"), 3, true).slice(0, 5),
    timeline: hits.filter(({ entry }) => entry.timeline).slice(0, 10),
    ruling: hasRuling ? `${RULINGS_DIR}/${subject}.md` : null,
  };
}

function countLine(points) {
  const repeats = points.filter((p) => p.dupOf).length;
  return `論点 ${points.length} 件${points.length ? `（${countKinds(points)}）` : ""}。${repeats ? `そのうち、くり返し ${repeats} 件。` : ""}公開しない論点 ${points.filter((p) => p.private).length} 件。`;
}

function flowMark(point, index) {
  const dest = destinations(point, index);
  const shown = dest.filter((d) => d.state !== "決まり").map((d) => ` → ${d.text}`);
  if (!dest.length && isPrecedent(point)) shown.push(" → 行き先なし");
  return shown.join("");
}

export function renderBrief(brief, data, full = false) {
  const { points } = brief;
  const index = indexData(data);
  const flow = flowPoints(points, index).flatMap((p) => {
    if (p.dupOf) return [`${dayTime(p)} ${strayLine(p, index)}`];
    const [first, second] = entryLines(p, data, full);
    return [first + repeatMark(p, index) + flowMark(p, index), second, ...repeatLines(p, index).map((line) => `    ${line}`)];
  });
  const section = (title, lines, empty) => ["", `## ${title}`, ...(lines.length ? lines : [empty])];
  return [
    `# ${brief.subject}  ${brief.label}`,
    countLine(points),
    ...section("現在の決まり", brief.requirements.map((r) => requirementLine(r, index)), "まだ無い"),
    ...section("発言の流れ（古い順）", flow, "論点が無い"),
    ...section("関係", brief.links.map(linkLine), "まだ無い"),
    ...section("近い主題", brief.near.flatMap((g) => [`${g.subject}  ${labelOf(data.subjects, g.subject)}`, ...entryLines(g.hits[0].entry, data, full).map((line) => `  ${line}`)]), "無い"),
    ...section("年表の点", brief.timeline.flatMap(({ entry }) => entryLines(entry, data, full)), "無い"),
    ...section("審議の記録", brief.ruling ? [brief.ruling] : [], "まだ無い。docs/precedents/README.md の 5 章の形で作る"),
  ];
}

/** 割合の分母にする語。聞く言葉と、ひらがなだけの 2 字の組は、中身を表さないので外す。言い換えは足さない。 */
export function contentTerms(question) {
  const rest = normalize(question).replace(/でしょうか|ですか|ますか|いくら|どこ|いつ|どれ|どう|なぜ|何|誰/g, " ");
  return [...new Set(tokenize(rest))].filter((term) => !/^\p{Script=Hiragana}{2}$/u.test(term));
}

export function ask(data, question, { all = false } = {}) {
  const { hits } = search(data, question, { limit: 8, all });
  const ids = hits.map(({ entry }) => entry.id);
  const terms = contentTerms(question);
  const found = new Set(hits.length ? tokenize(searchText(hits[0].entry, data)) : []);
  const ratio = terms.length ? terms.filter((term) => found.has(term)).length / terms.length : 0;
  return { hits, ratio, near: ratio >= NEAR_RATIO, lookup: sha1(`${question}|${ids.join(",")}`).slice(0, 10), nearest: ids[0] ?? null };
}

// ----- 主題ごとの辞書 -----

const md = (value) => flat(value).replaceAll("<", "&lt;");
const cell = (value) => md(value).replaceAll("|", "\\|");
const SYNC_NOTE = "<!-- 手で直さない。`npm run precedent:sync` が data/precedents/ から書き直します。 -->";

/** 話し手の呼び名。記録は、だれの言葉として書かれているか（who）も出す。 */
const speakerName = (p) => `${SPEAKER_WORD[p.speaker] ?? p.speaker}${p.speaker === "R" && p.who ? `（${p.who}）` : ""}`;

function dictionaryEntry(p, index) {
  if (p.dupOf) return [`- ${strayLine(p, index)}`];
  const out = [`- **${p.id}**${p.time ? ` ${p.time}` : ""}［${p.kind}・${md(speakerName(p))}］${md(p.reading)}${repeatMark(p, index)}`];
  out.push(...repeatLines(p, index).map((line) => `  - ${line}`));
  if (p.private) out.push("  > （公開しない）");
  else if (p.quote && !p.quoteHeld) out.push(`  > ${md(p.quote)}`);
  const dest = destinations(p, index).map((d) => md(d.text));
  const notes = [
    !p.private && p.answersTo && `何への答えか: ${md(p.answersTo)}`,
    !p.private && p.reason && `理由: ${md(p.reason)}`,
    dest.length ? `行き先: ${dest.join("、")}` : isPrecedent(p) && "行き先: まだ無い",
  ].filter(Boolean);
  if (notes.length) out.push(`  - ${notes.join("／")}`);
  return out;
}

/** 辞書の全部のページ（道筋 → 中身）。手元の原文と、公開しない論点の原文は、決して入れない。 */
export function buildDictionary(data, exists = () => false) {
  const index = indexData(data);
  const rows = coverage(data);
  const files = {};
  for (const { subject, label } of rows) {
    const points = data.points.filter((p) => p.subject === subject).sort(compareFlow);
    const requirements = data.requirements.filter((r) => r.subject === subject).sort((a, b) => cmp(a.id, b.id));
    const ruling = exists(`${RULINGS_DIR}/${subject}.md`) ? `[rulings/${subject}.md](../rulings/${subject}.md)` : "まだ無い";
    const flow = flowPoints(points, index);
    const days = [...new Set(flow.map((p) => p.date))];
    files[`${DICTIONARY_DIR}/${subject}.md`] = [
      `# ${md(label)}（${subject}）`, "", SYNC_NOTE, "",
      `${countLine(points)}審議の記録: ${ruling}。`, "",
      "## 現在の決まり", "",
      ...(requirements.length ? requirements.map((r) => `- ${r.id}［${REQUIREMENT_WORD[r.status] ?? r.status}］${md(r.text)}（根拠 ${citeList(r)}）`) : ["まだ無い"]), "",
      "## 発言（古い順）", "",
      ...(points.length ? days.flatMap((day) => [`### ${day}`, "", ...flow.filter((p) => p.date === day).flatMap((p) => dictionaryEntry(p, index)), ""]) : ["まだ無い", ""]),
    ].join("\n");
  }
  files[`${DICTIONARY_DIR}/README.md`] = [
    "# 発言の辞書（主題ごと）", "", SYNC_NOTE, "",
    "決まりは [docs/precedents/README.md](../README.md)。先例は、決定・指示・希望・案・却下の論点。", "",
    "| 主題 | 呼び名 | 論点 | 先例 | 行き先なし | 決まり | 審議の記録 |",
    "| --- | --- | ---: | ---: | ---: | ---: | --- |",
    ...rows.map((row) => `| [${row.subject}](${row.subject}.md) | ${cell(row.label)} | ${row.points} | ${row.precedents} | ${row.open.length} | ${requirementCount(row)} | ${exists(`${RULINGS_DIR}/${row.subject}.md`) ? `[ある](../rulings/${row.subject}.md)` : "まだ無い"} |`),
    `| 合計 | | ${sum(rows.map((r) => r.points))} | ${sum(rows.map((r) => r.precedents))} | ${sum(rows.map((r) => r.open.length))} | ${sum(rows.map(requirementCount))} | |`, "",
  ].join("\n");
  return files;
}

// ----- 論点を足す・指紋を入れる -----

/** 今ある行と同じ形（`, ` と `: ` で区切る）の 1 行の JSON。 */
export function toLine(value) {
  if (Array.isArray(value)) return `[${value.map(toLine).join(", ")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => `${JSON.stringify(k)}: ${toLine(v)}`).join(", ")}}`;
  return JSON.stringify(value);
}

export function parseJsonl(content, file) {
  const rows = [];
  const bad = [];
  content.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    let row = null;
    try {
      row = JSON.parse(line);
    } catch {
      // 下で bad に入れる
    }
    if (row && typeof row === "object" && !Array.isArray(row)) rows.push(row);
    else bad.push({ file, line: i + 1 });
  });
  return { rows, bad };
}

function cleanRow(row, id) {
  const hidden = row.private || row.quoteHeld;
  const out = {
    id, date: row.date, time: row.time, dateNote: row.dateNote, source: row.source, speaker: row.speaker, who: row.who, kind: row.kind, subject: row.subject, areas: row.areas,
    quote: hidden ? null : row.quote ?? null, private: row.private ? true : undefined, quoteHeld: row.quoteHeld && !row.private ? true : undefined,
    reading: row.reading, answersTo: row.answersTo, reason: row.reason, marker: row.marker,
    verbatim: row.verbatim, dupOf: row.dupOf, sameAs: row.sameAs,
  };
  return Object.fromEntries(Object.entries(out).filter(([key, value]) => key === "quote" || (value !== undefined && value !== null)));
}

/** 足す行を確かめて、番号を付ける。errors があれば、1 件も足さない。 */
export function planAdd(data, rows) {
  const byId = new Map(data.points.map((p) => [p.id, p]));
  /** @type {{ errors: string[], added: object[], skipped: string[], withQuote: string[] }} */
  const plan = { errors: [], added: [], skipped: [], withQuote: [] };
  rows.forEach((row, i) => {
    const errs = pointErrors(row, data.subjects);
    if (!row.quote && !row.private && !row.quoteHeld) errs.push("quote が無い（公開しない時は private: true）");
    if (isChat(row) && (!row.source.chat || row.source.turn === undefined || !Array.isArray(row.source.span))) errs.push("source に chat・turn・span が要る");
    if (isRecord(row) && (!row.source.file || !row.source.line || !Array.isArray(row.source.span))) errs.push("source に file・line・span が要る");
    if (errs.length) {
      plan.errors.push(...errs.map((e) => `${i + 1} 件目: ${e}`));
      return;
    }
    const { id, exists } = assignId(row, byId);
    if (exists) {
      plan.skipped.push(id);
      return;
    }
    const clean = cleanRow(row, id);
    byId.set(id, { ...clean, quote: row.quote ?? null }); // 同じ回の中の重なりは、元の原文で見分ける
    plan.added.push(clean);
    if (clean.quote && !isRecord(clean)) plan.withQuote.push(id); // 記録の文は、もう公開されている
  });
  for (const p of plan.added) plan.errors.push(...repeatErrors(p, byId).map((e) => `${p.id}: ${e}`));
  return plan;
}

/** requirements.jsonl の中身に指紋を入れる。読めない行と、変わらない行は、そのまま残す。 */
export function stampText(content, points, { refresh = null, today }) {
  const byId = new Map(points.map((p) => [p.id, p]));
  const changed = [];
  const unknown = [];
  const lines = content.split("\n").map((line) => {
    const [row] = parseJsonl(line, "").rows;
    if (!row || !Array.isArray(row.cites)) return line;
    const all = refresh !== null && refresh === row.id;
    const cites = row.cites.map((cite) => {
      if (cite?.fp && !all) return cite;
      const id = citeId(cite);
      if (byId.has(id)) return { ...(typeof cite === "string" ? {} : cite), point: id, fp: fingerprint(byId.get(id)) };
      unknown.push(`${row.id}: 論点が無い: ${id}`);
      return cite;
    });
    const next = { ...row, cites, ...(all ? { reviewed: today } : {}) };
    if (JSON.stringify(next) === JSON.stringify(row)) return line;
    changed.push(row.id);
    return toLine(next);
  });
  return { content: lines.join("\n"), changed, unknown };
}

// ---------- ファイルを読み書きする所 ----------

/** 毎回ファイルから読む。読めない所は bad に入れて続ける。 */
export function loadData(root, { local = false } = {}) {
  const bad = [];
  const abs = (file) => path.join(root, file);
  const jsonl = (file) => {
    if (!existsSync(abs(file))) return [];
    const parsed = parseJsonl(readFileSync(abs(file), "utf8"), file);
    bad.push(...parsed.bad);
    return parsed.rows;
  };
  const json = (file, fallback) => {
    if (!existsSync(abs(file))) return fallback;
    try {
      return JSON.parse(readFileSync(abs(file), "utf8")) ?? fallback;
    } catch {
      bad.push({ file });
      return fallback;
    }
  };
  return {
    points: jsonl(POINTS_PATH), utterances: jsonl(UTTERANCES_PATH), links: jsonl(LINKS_PATH), requirements: jsonl(REQUIREMENTS_PATH), dispositions: jsonl(DISPOSITIONS_PATH),
    subjects: json(SUBJECTS_PATH, {}), aliases: json(ALIASES_PATH, { groups: [] }), timeline: json(TIMELINE_PATH, { points: [] }),
    local: local ? new Map(jsonl(LOCAL_PATH).map((row) => [row.id, row])) : null,
    bad,
  };
}

function readPages(root, dir) {
  const full = path.join(root, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full).filter((name) => name.endsWith(".md")).sort().map((name) => ({ file: `${dir}/${name}`, text: readFileSync(path.join(full, name), "utf8") }));
}

const printJson = (io, value) => io.out(JSON.stringify(value, null, 2));
const plainHit = ({ entry, score }, data) => ({ ...entry, ...(entry.timeline ? {} : { quote: quoteOf(entry, data) }), score });

function runSearch({ data, values, words, io }) {
  const question = words.join(" ");
  if (!question.trim()) throw new UsageError("探す言葉が要ります。");
  if (values.kind && !KINDS.includes(values.kind)) throw new UsageError(`種類が違います: ${values.kind}`);
  if (values.speaker && !Object.hasOwn(SPEAKER_WORD, values.speaker)) throw new UsageError(`話し手が違います: ${values.speaker}`);
  if (values.since && !DAY.test(values.since)) throw new UsageError(`日付の形が違います: ${values.since}`);
  if (values.subject && !Object.hasOwn(data.subjects, values.subject)) throw new UsageError(`主題がありません: ${values.subject}`);
  if (values.limit !== undefined && !/^[1-9]\d*$/.test(values.limit)) throw new UsageError(`--limit は 1 以上の数です: ${values.limit}`);
  const result = search(data, question, { ...values, limit: Number(values.limit ?? 20), noTimeline: values["no-timeline"] });
  if (values.json) printJson(io, { question, expanded: result.expanded, total: result.total, hits: result.hits.map((hit) => plainHit(hit, data)) });
  else if (!result.hits.length) io.out(`0 件。探した言葉: ${words.join("・")}（言い換え: ${result.expanded.join("・") || "なし"}）`);
  else for (const { entry } of result.hits) entryLines(entry, data, values.full).forEach((line) => io.out(line));
  return 0;
}

const detailLines = (object) => Object.entries(object).map(([key, value]) => `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`);

function pointLines(point, data) {
  const index = indexData(data);
  const links = data.links.filter((l) => l.from === point.id || l.to === point.id);
  const requirements = index.cited.get(point.id) ?? [];
  const dest = destinations(point, index).map((d) => d.text).join("、");
  return [
    ...detailLines({ ...point, quote: quoteOf(point, data) ?? noQuote(point) }),
    ...(point.dupOf ? [`この論点は、${point.dupOf} のくり返し`] : repeatLines(point, index)),
    ...(links.length ? ["関係:", ...links.map((l) => `  ${linkLine(l)}`)] : ["関係: まだ無い"]),
    `行き先: ${dest || (isPrecedent(point) ? "行き先なし" : point.dupOf ? "要らない（くり返し）" : "要らない（材料）")}`,
    ...(requirements.length ? ["引いている決まり:", ...requirements.map((r) => `  ${requirementLine(r, index)}`)] : ["引いている決まり: 無い"]),
  ];
}

function runBrief({ root, data, values, words, io }) {
  const target = words.join(" ").trim();
  if (!target) throw new UsageError("主題・番号・案の文のどれかが要ります。");
  if (!POINT_ID.test(target)) return Object.hasOwn(data.subjects, target) ? printSubject(root, data, target, null, values, io) : printProposal(data, target, values, io);
  const point = data.points.find((p) => p.id === target);
  if (point) return printSubject(root, data, point.subject, point, values, io);
  io.err(`論点が無い: ${target}`);
  return 1;
}

function printSubject(root, data, subject, point, values, io) {
  const brief = briefSubject(data, subject, existsSync(path.join(root, RULINGS_DIR, `${subject}.md`)));
  if (values.json) {
    const index = indexData(data);
    printJson(io, {
      ...(point ? { point: { ...point, quote: quoteOf(point, data) } } : {}), ...brief,
      points: brief.points.map((p) => ({ ...p, quote: quoteOf(p, data), destinations: destinations(p, index) })),
      requirements: brief.requirements.map((r) => ({ ...r, reread: rereadReasons(r, index) })),
      near: brief.near.map((g) => ({ ...g, label: labelOf(data.subjects, g.subject), hits: g.hits.map((hit) => plainHit(hit, data)) })),
      timeline: brief.timeline.map((hit) => plainHit(hit, data)),
    });
    return 0;
  }
  if (point) [...pointLines(point, data), ""].forEach((line) => io.out(line));
  renderBrief(brief, data, values.full).forEach((line) => io.out(line));
  return 0;
}

function printProposal(data, question, values, io) {
  const { hits } = search(data, question, { limit: 30, noTimeline: true });
  const groups = groupBySubject(hits, 30).slice(0, 5).map((g) => ({ ...g, label: labelOf(data.subjects, g.subject), hits: g.hits.slice(0, 3) }));
  if (values.json) {
    printJson(io, { question, subjects: groups.map((g) => ({ ...g, hits: g.hits.map((hit) => plainHit(hit, data)) })) });
    return 0;
  }
  io.out("# 関係しそうな主題");
  if (!groups.length) io.out("0 件");
  for (const g of groups) {
    io.out(`\n## ${g.subject}  ${g.label}`);
    for (const { entry } of g.hits) entryLines(entry, data, values.full).forEach((line) => io.out(line));
  }
  io.out("\n次に `brief <主題>` を実行する");
  return 0;
}

function runAsk({ data, values, words, io }) {
  const question = words.join(" ").trim();
  if (!question) throw new UsageError("問いが要ります。");
  const result = ask(data, question, values);
  if (values.json) {
    printJson(io, { question, ...result, hits: result.hits.map((hit) => plainHit(hit, data)) });
    return 0;
  }
  for (const { entry } of result.hits) entryLines(entry, data).forEach((line) => io.out(line));
  if (result.near) io.out("近い先例があります。先に読んで、自分で決めてください（docs/precedents/README.md 3 章の 9）。");
  io.out(`照会: ${result.lookup} | 近い先例 ${result.hits.length} 件 | 一番近い: ${result.nearest ?? "なし"}`);
  return 0;
}

function runShow({ root, data, words, io }) {
  if (words.length !== 1) throw new UsageError("番号か主題を 1 つ渡します。");
  const [target] = words;
  if (Object.hasOwn(data.subjects, target)) return printSubject(root, data, target, null, {}, io);
  const point = data.points.find((p) => p.id === target);
  const requirement = data.requirements.find((r) => r.id === target);
  const entry = list(data.timeline.points).find((p) => `T-${p.id}` === target);
  if (point) pointLines(point, data).forEach((line) => io.out(line));
  else if (requirement) {
    detailLines(requirement).forEach((line) => io.out(line));
    const reasons = rereadReasons(requirement, indexData(data));
    if (reasons.length) io.out(`⚠ 読み直し: ${reasons.join("、")}`);
  } else if (entry) detailLines({ ...entry, id: target }).forEach((line) => io.out(line));
  else {
    io.err(`見つからない: ${target}`);
    return 1;
  }
  return 0;
}

function runAdd({ root, data, values, io }) {
  if (!values.file) throw new UsageError("--file が要ります。");
  if (!existsSync(values.file)) {
    io.err(`ファイルが無い: ${values.file}`);
    return 1;
  }
  const { rows, bad } = parseJsonl(readFileSync(values.file, "utf8"), values.file);
  const plan = planAdd(data, rows);
  const errors = [...bad.map((b) => `${b.line} 行目が読めない`), ...plan.errors];
  if (errors.length) {
    [...errors, "1 件も足していません。"].forEach((e) => io.err(e));
    return 1;
  }
  for (const id of plan.skipped) io.out(`もうある: ${id}`);
  if (plan.added.length && !values["dry-run"]) {
    const file = path.join(root, POINTS_PATH);
    const now = existsSync(file) ? readFileSync(file, "utf8") : "";
    mkdirSync(path.dirname(file), { recursive: true });
    appendFileSync(file, `${now && !now.endsWith("\n") ? "\n" : ""}${plan.added.map(toLine).join("\n")}\n`);
  }
  for (const p of plan.added) io.out(`${values["dry-run"] ? "足す予定" : "足した"}: ${p.id}`);
  if (plan.withQuote.length) io.err(`知らせ: ${plan.withQuote.length} 件は原文つき。本人の許しが出るまで、原文は公開に置かない（docs/precedents/README.md 2.2。quoteHeld: true を付ける）。`);
  return 0;
}

function runCheck({ root, data, values, io }) {
  const exists = (file) => existsSync(path.join(root, file));
  const rulings = readPages(root, RULINGS_DIR);
  if (exists(PRINCIPLES_PATH)) rulings.push({ file: PRINCIPLES_PATH, text: readFileSync(path.join(root, PRINCIPLES_PATH), "utf8") });
  const dictionary = Object.fromEntries(readPages(root, DICTIONARY_DIR).map((page) => [page.file, page.text]));
  const { errors, notices, counts } = checkData(data, { exists, rulings, dictionary });
  if (values.json) printJson(io, { errors, notices, counts });
  else {
    for (const e of errors) io.err(`誤り: ${e}`);
    for (const n of notices) {
      io.out(`知らせ: ${n.title} ${n.count} 件`);
      for (const line of n.lines) io.out(`  ${line}`);
    }
    io.out(`precedent: 論点 ${counts.points}・先例 ${counts.precedents}・行き先あり ${counts.routed}・決まり ${counts.requirements}・誤り ${errors.length}・知らせ ${notices.length}`);
  }
  return errors.length || (values.strict && notices.length) ? 1 : 0;
}

function runSync({ root, data, io }) {
  const files = buildDictionary(data, (file) => existsSync(path.join(root, file)));
  mkdirSync(path.join(root, DICTIONARY_DIR), { recursive: true });
  for (const [file, content] of Object.entries(files)) writeFileSync(path.join(root, file), content);
  for (const { file } of readPages(root, DICTIONARY_DIR)) if (!files[file]) io.err(`知らせ: ${file} は、主題に無い辞書のページ。手で消す。`);
  io.out(`辞書を書き直しました: 論点 ${data.points.length}、ファイル ${Object.keys(files).length}`);
  return 0;
}

function runStamp({ root, data, values, io }) {
  const file = path.join(root, REQUIREMENTS_PATH);
  if (values.refresh !== undefined && !data.requirements.some((r) => r.id === values.refresh)) {
    io.err(`決まりが無い: ${values.refresh}`);
    return 1;
  }
  const before = existsSync(file) ? readFileSync(file, "utf8") : "";
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
  const { content, changed, unknown } = stampText(before, data.points, { refresh: values.refresh, today });
  if (changed.length) writeFileSync(file, content);
  io.out(`指紋を入れた決まり: ${changed.length} 件${changed.length ? `（${changed.join("・")}）` : ""}`);
  unknown.forEach((u) => io.err(u));
  return unknown.length ? 1 : 0;
}

function runCoverage({ data, values, io }) {
  const rows = coverage(data);
  if (values.json) {
    printJson(io, rows);
    return 0;
  }
  const states = ["決まり", ...STATES];
  const line = (name, picked) => {
    const n = (get) => sum(picked.map(get));
    const detail = Object.entries(REQUIREMENT_WORD).map(([s, word]) => [word, n((r) => r.requirements[s])]).filter(([, count]) => count).map(([word, count]) => `${word} ${count}`).join("・");
    return `| ${[name, n((r) => r.points), n((r) => r.precedents), n((r) => r.routed), ...states.map((s) => n((r) => r.states[s])), n((r) => r.open.length), `${n(requirementCount)}${detail ? `（${detail}）` : ""}`].join(" | ")} |`;
  };
  io.out(`| 主題 | 論点 | 先例 | 行き先あり | ${states.join(" | ")} | 行き先なし | 決まりの数 |`);
  io.out(`| --- |${" ---: |".repeat(states.length + 5)}`);
  for (const row of rows) io.out(line(row.subject, [row]));
  io.out(line("合計", rows));
  return 0;
}

const TEXT = { type: "string" };
const FLAG = { type: "boolean" };
// local: 手元の原文を読む命令。words: 言葉や番号を受け取る命令。
const COMMANDS = {
  search: { run: runSearch, local: true, words: true, options: { subject: TEXT, kind: TEXT, since: TEXT, speaker: TEXT, limit: TEXT, "no-timeline": FLAG, all: FLAG, full: FLAG, json: FLAG } },
  brief: { run: runBrief, local: true, words: true, options: { full: FLAG, json: FLAG } },
  ask: { run: runAsk, local: true, words: true, options: { all: FLAG, json: FLAG } },
  show: { run: runShow, local: true, words: true, options: {} },
  add: { run: runAdd, options: { file: TEXT, "dry-run": FLAG } },
  check: { run: runCheck, options: { strict: FLAG, json: FLAG } },
  sync: { run: runSync, options: {} },
  stamp: { run: runStamp, options: { refresh: TEXT } },
  coverage: { run: runCoverage, options: { json: FLAG } },
};

function parseCommand(argv) {
  const [name, ...args] = argv;
  if (!Object.hasOwn(COMMANDS, name ?? "")) throw new UsageError(name ? `知らない命令です: ${name}` : "命令が要ります。");
  const command = COMMANDS[name];
  try {
    const { values, positionals } = parseArgs({ args, options: command.options, allowPositionals: Boolean(command.words) });
    return { name, command, values, words: positionals };
  } catch (error) {
    throw new UsageError(error.message);
  }
}

/** 命令を 1 つ動かして、終了コードを返す。 */
export function main(argv, { root = ROOT, out = console.log, err = console.error } = {}) {
  if (argv[0] === "--help" || argv[0] === "help") {
    out(USAGE);
    return 0;
  }
  try {
    const { name, command, values, words } = parseCommand(argv);
    const data = loadData(root, { local: command.local });
    if (name !== "check") for (const b of data.bad) err(`知らせ: ${b.file} の${b.line ? ` ${b.line} 行目が` : "中身が"}読めない。飛ばして続ける。`);
    return command.run({ root, data, values, words, io: { out, err } });
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    err([error.message, USAGE].join("\n"));
    return 2;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.on("error", (error) => { if (error.code !== "EPIPE") throw error; }); // `| head` で先に閉じられても落ちない
  process.exitCode = main(process.argv.slice(2));
}
