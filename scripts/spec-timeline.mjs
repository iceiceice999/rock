#!/usr/bin/env node
// 仕様の年表（data/spec-timeline.json）から、README の節・docs/timeline/・全体図を書き直す道具。
// 使い方は docs/timeline/README.md と codex/tasks/277-spec-timeline.md。外の物は使わない（Node だけ）。
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_PATH = "data/spec-timeline.json";
export const README_PATH = "README.md";
export const TIMELINE_DIR = "docs/timeline";
export const SVG_PATH = "docs/assets/spec-timeline.svg";
export const DECISIONS_PATH = "docs/structure/07-decisions-from-minutes.md";
export const MARK_START = "<!-- spec-timeline:start -->";
export const MARK_END = "<!-- spec-timeline:end -->";

export const AREAS = [
  ["eve", "Eve の仕様"],
  ["noah-find", "Noah の棚・検索・集める仕組み"],
  ["noah-detail", "Agent の詳細（ディテール）"],
  ["noah-connect", "つなげる・動かす・クラウド"],
  ["chat", "チャット・音声"],
  ["token", "トークン（ニューロン・計算枠）"],
  ["market", "マーケットプレイス（売り買い・評価額・予測）"],
  ["money", "お金（決済・払い出し・定期便）"],
  ["character", "キャラクター・遺伝子"],
  ["esim", "eSIM・料金・本人確認"],
  ["compute", "みんなの計算・端末の LLM"],
  ["earn", "稼ぐ仕組み"],
  ["device", "mii・RockstarOS"],
  ["safety", "安全・法律・規約"],
  ["brand", "見た目・ブランド・入口"],
  ["ops", "進め方・リポジトリの決まり"],
  ["external", "取り入れた外の仕組み"],
  ["other", "そのほか"],
].map(([id, label]) => ({ id, label }));
export const STATUSES = ["code", "docs", "none", "unchecked", "replaced"];
export const STATUS_MARK = { code: "●", docs: "◐", none: "○", unchecked: "◌", replaced: "✕" };
export const STATUS_WORD = { code: "コードあり", docs: "設計書だけ", none: "まだ無い", unchecked: "未確認", replaced: "置き換え済み" };
/** 説明が「設定 ○○ は閉」と言っている点。印（use）を付け忘れると、「使える」と読まれる。 */
const SAYS_CLOSED = /設定[^。]{0,40}閉|(?:NOAH|EVE)_[A-Z_]+ は閉/u;
const USE_WORD = { open: "使える", gated: "設定で閉じている", partial: "途中", "not-default": "既定の画面ではない" };
const STATUS_COLOR = { code: "#1D9E75", docs: "#EF9F27", none: "#E24B4A", unchecked: "#B3B3B3", replaced: "#878787" };
const SORT_NOTE = "手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。";

// ---------- 純粋な関数（ファイルを読み書きしない） ----------

export function makeId(date, area, title) {
  return `${date}-${area}-${createHash("sha1").update(title).digest("hex").slice(0, 6)}`;
}

export function comparePoints(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  const ta = a.time ?? "";
  const tb = b.time ?? "";
  if (ta !== tb) return ta < tb ? 1 : -1; // 時刻の無い物は後
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** id の無い点に id を付ける（重なったら -2, -3）。元の配列は変えない。 */
export function ensureIds(points) {
  const used = new Set(points.filter((p) => p.id).map((p) => p.id));
  return points.map((p) => {
    if (p.id) return p;
    const base = makeId(p.date, p.area, p.title);
    let id = base;
    for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
    used.add(id);
    return { ...p, id };
  });
}

export function sortPoints(points) {
  return [...points].sort(comparePoints);
}

export function normalizeData(data) {
  return { version: 1, areas: AREAS, points: sortPoints(ensureIds(data.points)) };
}

export function addPoint(data, input) {
  const p = {
    date: input.date,
    time: input.time ?? null,
    area: input.area,
    title: input.title,
    detail: input.detail,
    source: { file: input.sourceFile, key: input.sourceKey },
    status: input.status,
    ...(input.use !== undefined ? { use: input.use } : {}),
    evidence: input.evidence ?? "",
    ...(input.also?.length ? { also: input.also } : {}),
  };
  const merged = ensureIds([...data.points, p]);
  return normalizeData({ ...data, points: merged });
}

export function escapeMd(text) {
  return String(text ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/([|*_`[\]])/g, "\\$1")
    .replace(/\r?\n/g, " ");
}

const dash = (p) => (p.detail ? `　— ${escapeMd(p.detail)}` : "");
const labelOf = (id) => AREAS.find((a) => a.id === id)?.label ?? id;
/** 2 つ目の分野として出る行の最後に付ける文。主な分野のページでは付けない。 */
const mainNote = (p, areaId) => (p.area === areaId ? "" : `　（主な分野: ${escapeMd(labelOf(p.area))}）`);
const statusWord = (p) => `${STATUS_WORD[p.status]}${p.use === undefined ? "" : `（${USE_WORD[p.use]}）`}`;
/** 「コードあり」の点を、使える範囲ごとに数えた文。 */
const countByUse = (points) => {
  const code = points.filter((p) => p.status === "code");
  return [...Object.entries(USE_WORD).map(([use, word]) => `${word} ${code.filter((p) => p.use === use).length}`), `使えるかは未確認 ${code.filter((p) => p.use === undefined).length}`].join("・");
};
const when = (p) => `${p.date}${p.time ? ` ${p.time}` : ""}`;

function groupByArea(points) {
  const map = new Map(AREAS.map((a) => [a.id, []]));
  for (const p of sortPoints(points)) {
    map.get(p.area)?.push(p);
    for (const id of p.also ?? []) if (id !== p.area) map.get(id)?.push(p);
  }
  return map;
}

function statusCounts(points) {
  const c = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const p of points) c[p.status] += 1;
  return c;
}

export function renderReadmeSection(points) {
  const by = groupByArea(points);
  const out = [];
  out.push(MARK_START, '<a name="timeline"></a>', "## 仕様の年表", "");
  out.push(
    "話して決めた仕様を、分野ごとに、日付の点で並べた物です。● コードあり　◐ 設計書だけ　○ まだ無い　◌ 未確認　✕ 置き換え済み。状態は、言葉の検索で付けた粗い物です。全部の点は[年表の入口](docs/timeline/README.md)にあります。",
    "",
    "![仕様の年表の全体図](docs/assets/spec-timeline.svg)",
    ""
  );
  for (const a of AREAS) {
    const list = by.get(a.id);
    if (!list.length) continue;
    out.push("<details>", `<summary><b>${escapeMd(a.label)}</b>　点 ${list.length}・最新 ${list[0].date}</summary>`, "");
    const shown = list.slice(0, 10);
    shown.forEach((p, i) => {
      const use = p.use === undefined ? "" : `　〔${statusWord(p)}〕`;
      out.push(`${STATUS_MARK[p.status]} ${when(p)}　**${escapeMd(p.title)}**${dash(p)}${use}${mainNote(p, a.id)}<br>`);
      if (i < shown.length - 1) out.push("│<br>");
    });
    out.push("", `[この分野の全部の点（${list.length}）](docs/timeline/${a.id}.md)`, "", "</details>", "");
  }
  out.push(MARK_END);
  return out.join("\n");
}

/** lineOf(point) は、出どころの行番号（見つからなければ null）を返す。 */
export function renderAreaPage(area, list, lineOf = () => null) {
  const out = [`# ${area.label}の年表`, "", `<!-- ${SORT_NOTE} -->`, "", `[年表の入口](README.md)　点 ${list.length}`, ""];
  let month = "";
  list.forEach((p, i) => {
    if (p.date.slice(0, 7) !== month) {
      if (i > 0) out.push("");
      month = p.date.slice(0, 7);
      out.push(`## ${month}`, "");
    } else {
      out.push("│<br>");
    }
    const ev = p.evidence ? `〔${statusWord(p)}: \`${p.evidence.replace(/`/g, "")}\`〕` : `〔${statusWord(p)}〕`;
    const line = lineOf(p);
    const rel = path.posix.relative(TIMELINE_DIR, p.source.file);
    out.push(`${STATUS_MARK[p.status]} ${when(p)}　**${escapeMd(p.title)}**${dash(p)}　${ev}　[出どころ](${rel}${line ? `#L${String(line)}` : ""})${mainNote(p, area.id)}<br>`);
  });
  out.push("");
  return out.join("\n");
}

export function renderIndex(points) {
  const by = groupByArea(points);
  const out = [
    "# 仕様の年表（入口）",
    "",
    `<!-- ${SORT_NOTE} -->`,
    "",
    "質問する前に、まずここで、その分野の年表を読んでください。決まっている事は聞き直しません。",
    "",
    "印の意味: ● コードあり　◐ 設計書だけ　○ まだ無い　◌ 未確認　✕ 置き換え済み。状態は、言葉の検索で付けた粗い物です。",
    "",
    "| 分野 | 点 | ● | ◐ | ○ | ◌ | ✕ | 最新 | ページ |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |",
  ];
  for (const a of AREAS) {
    const list = by.get(a.id);
    if (!list.length) continue;
    const c = statusCounts(list);
    out.push(`| ${escapeMd(a.label)} | ${list.length} | ${c.code} | ${c.docs} | ${c.none} | ${c.unchecked} | ${c.replaced} | ${list[0].date} | [${a.id}.md](${a.id}.md) |`);
  }
  const t = statusCounts(points);
  out.push(`| 合計 | ${points.length} | ${t.code} | ${t.docs} | ${t.none} | ${t.unchecked} | ${t.replaced} | | |`, "");
  out.push("1 つの点が 2 つの分野に出る事があります。合計は、点を 1 回だけ数えた数です。", "");
  out.push(
    "全体図は [spec-timeline.svg](../assets/spec-timeline.svg)。",
    "",
    "## 使える範囲の読み方",
    "",
    "「コードあり」の点で `use` が無いものは、使えるかは未確認です。",
    `今の「コードあり」${t.code} 点の内訳: ${countByUse(points)}。`,
    "使える範囲を確かめた点には、`open`（使える）、`gated`（設定で閉じている）、`partial`（途中）、`not-default`（既定の画面ではない）のいずれかを記録します。",
    "`open` を付ける場合は、使えた環境と条件を説明に残します。本番への配備や本番での動作は、それぞれの検証記録で確認します。",
    "",
    "## 点の足し方",
    "",
    "会話で仕様が決まったら、決定の記録（`docs/structure/07-decisions-from-minutes.md`）に 1 行足し、次の命令で点を足します。決定 1 つに 1 点です。",
    "",
    "```",
    'node scripts/spec-timeline.mjs add --date 2026-12-13 --time 18:54 --area market \\',
    '  --title "題" --detail "説明" --status docs --evidence "docs/…" [--also <分野の id>,<分野の id>] \\',
    '  --source-file docs/structure/07-decisions-from-minutes.md --source-key "行の最初の 40 字"',
    "npm run timeline:sync",
    "```",
    "",
    "## 状態の直し方",
    "",
    "コードが入ったら、`data/spec-timeline.json` の点の `status` と `evidence` を直し、`npm run timeline:sync` を実行します。",
    "コードがある点の使える範囲を記録するには、`use` を直します。点を足す時は `--status code --use gated` のように指定できます。",
    "まだコードになっていない決定は `node scripts/spec-timeline.mjs open [分野の id]` で見られます。",
    "決定の記録に足した行に点を足し忘れても、`npm run timeline:sync` が、その行に仮の点を足します。",
    "仮の点は「そのほか」の分野に、「未確認」の状態で出ます（説明が「仮の点（自動）」で始まります）。",
    "仮の点を見つけた人が、行を読んで、題・分野・状態を直し、`npm run timeline:sync` を実行します。",
    "`npm run timeline:check` は、点が無い行を知らせるだけです。`node scripts/spec-timeline.mjs check --strict` で、足し忘れを失敗にできます。",
    ""
  );
  return out.join("\n");
}

const xmlEsc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const dayNum = (d) => Math.floor(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000);
const r1 = (n) => Math.round(n * 10) / 10;
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** 12px の字で書いた時の、おおよその幅（全角 12・半角 7）。 */
const labelWidth = (t) => [...t].reduce((w, ch) => w + (ch.charCodeAt(0) < 0x2000 ? 7 : 12), 0);

export function renderSvg(points) {
  const by = groupByArea(points);
  const rows = AREAS.filter((a) => by.get(a.id).length);
  const W = 1000, LABEL = 250, ROW = 28, TOP = 40, LEFT = LABEL + 10, RIGHT = W - 20;
  const dates = points.map((p) => p.date).sort(byText);
  const first = dates[0] ?? "2026-01-01";
  const last = dates[dates.length - 1] ?? first;
  const [fy, fm] = [+first.slice(0, 4), +first.slice(5, 7)];
  const [ly, lm] = [+last.slice(0, 4), +last.slice(5, 7)];
  const t0 = dayNum(`${fy}-${String(fm).padStart(2, "0")}-01`);
  const endY = lm === 12 ? ly + 1 : ly, endM = lm === 12 ? 1 : lm + 1;
  const t1 = dayNum(`${endY}-${String(endM).padStart(2, "0")}-01`);
  const x = (d) => r1(LEFT + ((dayNum(d) - t0) / (t1 - t0)) * (RIGHT - LEFT));
  const H = TOP + rows.length * ROW + 40;
  const o = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t d" font-family="sans-serif" font-size="12">`);
  o.push(`<title id="t">仕様の年表の全体図</title>`);
  o.push(`<desc id="d">分野ごとに、決めた日を丸で並べた図。${first} から ${last} まで、点は ${points.length}。丸の色は、その日で一番多い状態。</desc>`);
  // 月の目盛り
  for (let y = fy, m = fm; y < endY || (y === endY && m < endM); m === 12 ? ((y += 1), (m = 1)) : (m += 1)) {
    const d = `${y}-${String(m).padStart(2, "0")}-01`;
    o.push(`<line x1="${x(d)}" y1="${TOP - 8}" x2="${x(d)}" y2="${TOP + rows.length * ROW}" stroke="#878787" stroke-width="0.5" stroke-opacity="0.35"/>`);
    o.push(`<text x="${x(d) + 3}" y="${TOP - 14}" fill="#878787">${y}-${String(m).padStart(2, "0")}</text>`);
  }
  rows.forEach((a, i) => {
    const list = by.get(a.id);
    const cy = TOP + i * ROW + ROW / 2;
    // 名前は切らない。幅 240 に入らない長い名前だけ、字の幅を縮めて入れる。
    const fit = labelWidth(a.label) > 240 ? ' textLength="240" lengthAdjust="spacingAndGlyphs"' : "";
    o.push(`<text x="${LABEL}" y="${cy + 4}" text-anchor="end" fill="#878787"${fit}>${xmlEsc(a.label)}</text>`);
    const ds = list.map((p) => p.date).sort(byText);
    o.push(`<line x1="${x(ds[0])}" y1="${cy}" x2="${x(ds[ds.length - 1])}" y2="${cy}" stroke="#878787" stroke-width="1"/>`);
    const byDay = new Map();
    for (const p of list) (byDay.get(p.date) ?? byDay.set(p.date, []).get(p.date)).push(p);
    for (const [d, ps] of [...byDay].sort((p, q) => (p[0] < q[0] ? -1 : 1))) {
      const c = statusCounts(ps);
      const top = STATUSES.filter((s) => c[s] === Math.max(...Object.values(c))).sort((p, q) => STATUSES.indexOf(p) - STATUSES.indexOf(q))[0];
      const r = r1(Math.min(10, 3 + 1.5 * Math.sqrt(ps.length)));
      const fill = top === "replaced" ? 'fill="none" stroke="#878787" stroke-width="1.5"' : `fill="${STATUS_COLOR[top]}"`;
      o.push(`<circle cx="${x(d)}" cy="${cy}" r="${r}" ${fill}><title>${xmlEsc(`${a.label} ${d}: ${ps.length} 点`)}</title></circle>`);
    }
  });
  const ly0 = TOP + rows.length * ROW + 24;
  let lx = LEFT;
  for (const s of STATUSES) {
    const fill = s === "replaced" ? 'fill="none" stroke="#878787" stroke-width="1.5"' : `fill="${STATUS_COLOR[s]}"`;
    o.push(`<circle cx="${lx}" cy="${ly0 - 4}" r="5" ${fill}/>`);
    o.push(`<text x="${lx + 10}" y="${ly0}" fill="#878787">${STATUS_WORD[s]}</text>`);
    lx += 130;
  }
  o.push("</svg>", "");
  return o.join("\n");
}

export function validateData(data) {
  const errs = [];
  if (!data || data.version !== 1) errs.push("version が 1 ではありません。");
  if (!Array.isArray(data?.points)) return [...errs, "points が配列ではありません。"];
  const areaIds = new Set(AREAS.map((a) => a.id));
  const ids = new Set();
  data.points.forEach((p, i) => {
    const w = `点 ${i + 1}（${p?.title ?? "題なし"}）`;
    for (const k of ["id", "date", "area", "title", "status", "source"]) if (p[k] === undefined || p[k] === null || p[k] === "") errs.push(`${w}: ${k} がありません。`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date ?? "")) errs.push(`${w}: date が YYYY-MM-DD ではありません（${p.date}）。`);
    if (p.time !== null && !/^\d{2}:\d{2}$/.test(p.time ?? "")) errs.push(`${w}: time が HH:MM でも null でもありません。`);
    if (!areaIds.has(p.area)) errs.push(`${w}: area「${p.area}」が表にありません。`);
    if (!STATUSES.includes(p.status)) errs.push(`${w}: status「${p.status}」が 5 つのどれでもありません。`);
    if (p.use !== undefined) {
      if (typeof p.use !== "string" || !Object.hasOwn(USE_WORD, p.use)) {
        errs.push(`${w}: use は ${Object.keys(USE_WORD).join("・")} のいずれかです。`);
      } else if (p.status !== "code") {
        errs.push(`${w}: use は status が code の点だけに付けられます。`);
      }
    } else if (p.status === "code" && typeof p.detail === "string" && SAYS_CLOSED.test(p.detail)) {
      errs.push(`${w}: 説明に「設定は閉」とあるのに、use がありません。閉じていれば gated、開けた後なら open を付け、説明も直します。`);
    }
    if (typeof p.detail !== "string") errs.push(`${w}: detail が文字列ではありません。`);
    if (p.also !== undefined) {
      if (!Array.isArray(p.also)) errs.push(`${w}: also が配列ではありません。`);
      else {
        if (p.also.length > 3) errs.push(`${w}: also は 3 個までです。`);
        for (const id of p.also) {
          if (!areaIds.has(id)) errs.push(`${w}: also「${id}」が表にありません。`);
          else if (id === p.area) errs.push(`${w}: also に area と同じ「${id}」は入れません。`);
        }
        if (new Set(p.also).size !== p.also.length) errs.push(`${w}: also が重なっています。`);
      }
    }
    if (typeof p.evidence !== "string") errs.push(`${w}: evidence が文字列ではありません。`);
    if (!p.source || !p.source.file || !p.source.key) errs.push(`${w}: source.file と source.key が要ります。`);
    if (ids.has(p.id)) errs.push(`${w}: id が重なっています（${p.id}）。`);
    ids.add(p.id);
  });
  return errs;
}

/** 決定の記録の行から、source.key に使う文字（先頭の「- 」か「| 」を除いた最初の 40 字）を作る。 */
export function sourceKeyOf(line) {
  return [...line.replace(/^(- |\| )/, "")].slice(0, 40).join("");
}

const shellQuote = (s) => `"${String(s).replace(/(["\\$`])/g, "\\$1")}"`;

/** 検査 3 で落ちた行を、直し方（足す命令の例）つきの文にする。 */
export function uncoveredMessage(u) {
  const time = /（(\d{1,2}:\d{2})/.exec(u.text)?.[1];
  return [
    `決定の記録（${DECISIONS_PATH}）の ${u.line} 行目に、年表の点がありません: ${u.text}…`,
    "  直し方: 行を読み、決定 1 つに 1 点で、次の命令で点を足してから `npm run timeline:sync` を実行する。",
    "  --area は 18 の分野の id（docs/timeline/README.md の表）。--status は code・docs・none・unchecked・replaced（コードを確かめていなければ unchecked）。",
    `  node scripts/spec-timeline.mjs add --date ${u.date}${time ? ` --time ${time.padStart(5, "0")}` : ""} --area <分野の id> --title "<題>" --detail "<説明>" --status unchecked --source-file ${DECISIONS_PATH} --source-key ${shellQuote(u.key)}`,
  ].join("\n");
}

/** 決定の記録の、新しい日付（since 以降）の行で、どの点の source.key も含まない行を返す。 */
export function findUncoveredLines(decisionsText, points, since = "2026-12-13") {
  const keys = points.map((p) => p.source?.key).filter(Boolean);
  const bad = [];
  decisionsText.split("\n").forEach((line, i) => {
    const m = /^- (\d{4}-\d{2}-\d{2})/.exec(line);
    if (!m || m[1] < since) return;
    if (!keys.some((k) => line.includes(k))) bad.push({ line: i + 1, date: m[1], text: line.slice(0, 60), key: sourceKeyOf(line) });
  });
  return bad;
}

export const AUTO_DETAIL = "仮の点（自動）。行を読んで、題・分野・状態を直す。";
const AUTO_PREFIX_HEADS = ["本人", "Claude", "訂正", "補足", "追記", "Fable", "Codex", "Opus", "Sonnet"];

/** 行の日付の後ろの文から、前置き（「本人指示。」「Claude の決め（…）。」など）を除いた題を作る。 */
export function autoTitleOf(fullLine) {
  const body = fullLine.replace(/^(- |\| )/, "").replace(/^\d{4}-\d{2}-\d{2}\s*/, "");
  let rest = body;
  if (AUTO_PREFIX_HEADS.some((h) => body.startsWith(h))) {
    // 括弧の中の「:」（03:52 など）では切らない。
    let depth = 0;
    const chars = [...body];
    for (let i = 0; i < chars.length && i <= 40; i += 1) {
      const ch = chars[i];
      if (ch === "（" || ch === "(") depth += 1;
      else if ((ch === "）" || ch === ")") && depth > 0) depth -= 1;
      else if (depth === 0 && (ch === "。" || ch === ":" || ch === "：")) {
        rest = chars.slice(i + 1).join("");
        break;
      }
    }
  }
  const clean = (t) => [...t.replace(/\s+/g, " ").trim()].slice(0, 40).join("").trim();
  return clean(rest) || clean(fullLine.replace(/^(- |\| )/, ""));
}

/** 点が無い行（findUncoveredLines の 1 つ）から、仮の点（その他・未確認）の入力を作る。同じ入力なら、いつも同じ物。 */
export function autoPointFor(u, fullLine) {
  const time = /（(\d{1,2}:\d{2})/.exec(fullLine)?.[1];
  return {
    date: u.date,
    time: time ? time.padStart(5, "0") : null,
    area: "other",
    title: autoTitleOf(fullLine),
    detail: AUTO_DETAIL,
    status: "unchecked",
    evidence: "",
    sourceFile: DECISIONS_PATH,
    sourceKey: u.key,
  };
}

export const isAutoPoint = (p) => p.area === "other" && p.status === "unchecked" && String(p.detail ?? "").startsWith("仮の点（自動）");

/** 点が無い行それぞれに、仮の点を足す。もう点がある行には足さない。 */
export function healData(data, decisionsText) {
  const lines = decisionsText.split("\n");
  let next = data;
  let added = 0;
  for (const u of findUncoveredLines(decisionsText, data.points)) {
    if (findUncoveredLines(lines[u.line - 1], next.points).length === 0) continue; // 同じ key の行が前にあった
    next = addPoint(next, autoPointFor(u, lines[u.line - 1]));
    added += 1;
  }
  return { data: normalizeData(next), added };
}

/** check の知らせ（失敗にしない時）の文。 */
export function uncoveredNotice(bad) {
  return [
    `知らせ: 決定の記録の ${bad.length} 行に、年表の点がありません。\`npm run timeline:sync\` を流すと、仮の点（その他・未確認）が足されます。`,
    ...bad.slice(0, 10).map((u) => `  ${u.line} 行目: ${u.text}`),
  ].join("\n");
}

/** 点の無い行の扱い。strict の時は失敗（errors）、そうでない時は知らせ（notice）だけ。 */
export function coverageReport(bad, strict = false) {
  if (strict) return { errors: bad.map(uncoveredMessage), notice: null };
  return { errors: [], notice: bad.length ? uncoveredNotice(bad) : null };
}

export function recentOpen(points, today, days = 14) {
  const lim = dayNum(today) - days;
  return sortPoints(points).filter((p) => dayNum(p.date) >= lim && (p.status === "none" || p.status === "docs"));
}

export function replaceSection(readme, section) {
  const s = readme.indexOf(MARK_START);
  const e = readme.indexOf(MARK_END);
  if (s === -1 || e === -1) return `${readme.replace(/\n*$/, "\n")}\n${section}\n`;
  return readme.slice(0, s) + section + readme.slice(e + MARK_END.length);
}

const TASK_LINK = /codex\/tasks\/\d[\w.-]*\.md/;
const DOC_PATH = /docs\/[\w./-]+\.md/g;
// どの票からも引かれる大きい文書は、「その点の票がある」根拠にならない。
const BROAD_DOC = /^docs\/(?:structure|timeline|products|README)/;

/**
 * 決めたのに、作業票もコードも無い点（作業票 417 の 3.13）。docs・none の点だけを見る。
 * 作業票があると言えるのは、次のどれかの時だけ: 点の根拠か、出どころの行が、作業票を指す。点の設計書を、作業票が引いている。
 * lineText(p) は、出どころの行の文（見つからなければ空）。tasks は { パス, 文 } の並び。
 */
export function ticketGaps(points, lineText, tasks) {
  const cited = new Set(tasks.flatMap((t) => [...t.text.matchAll(DOC_PATH)].map((m) => m[0])));
  return sortPoints(points).filter((p) => {
    if (p.status !== "docs" && p.status !== "none") return false;
    if (TASK_LINK.test(p.evidence ?? "") || TASK_LINK.test(lineText(p))) return false;
    return ![...(p.evidence ?? "").matchAll(DOC_PATH)].some((m) => !BROAD_DOC.test(m[0]) && cited.has(m[0]));
  });
}

// ---------- ファイルを読み書きする所 ----------

const abs = (p) => path.join(ROOT, p);
const readText = (p) => readFileSync(abs(p), "utf8");
export const loadData = () => JSON.parse(readText(DATA_PATH));
const saveData = (d) => writeFileSync(abs(DATA_PATH), `${JSON.stringify(d, null, 2)}\n`);

function makeLineOf() {
  const cache = new Map();
  return (p) => {
    const f = p.source.file;
    if (!cache.has(f)) cache.set(f, existsSync(abs(f)) ? readText(f).split("\n") : []);
    const i = cache.get(f).findIndex((l) => l.includes(p.source.key));
    return i === -1 ? null : i + 1;
  };
}

export function buildOutputs(data, readme) {
  const lineOf = makeLineOf();
  const by = groupByArea(data.points);
  const files = {
    [README_PATH]: replaceSection(readme, renderReadmeSection(data.points)),
    [`${TIMELINE_DIR}/README.md`]: renderIndex(data.points),
    [SVG_PATH]: renderSvg(data.points),
  };
  for (const a of AREAS) if (by.get(a.id).length) files[`${TIMELINE_DIR}/${a.id}.md`] = renderAreaPage(a, by.get(a.id), lineOf);
  return files;
}

function sync() {
  const healed = healData(normalizeData(loadData()), readText(DECISIONS_PATH));
  const data = healed.data;
  if (healed.added) console.log(`知らせ: 仮の点を ${healed.added} 個足しました。`);
  saveData(data);
  const files = buildOutputs(data, readText(README_PATH));
  mkdirSync(abs(TIMELINE_DIR), { recursive: true });
  mkdirSync(abs(path.dirname(SVG_PATH)), { recursive: true });
  for (const [p, c] of Object.entries(files)) writeFileSync(abs(p), c);
  // 点が無くなった分野のページを消さない（手で消す）。作った数だけ知らせる。
  console.log(`年表を書き直しました: 点 ${data.points.length}、ファイル ${Object.keys(files).length}`);
}

function check(strict = false) {
  const data = loadData();
  const errs = validateData(data);
  if (!errs.length) {
    const norm = normalizeData(data);
    if (JSON.stringify(norm) !== JSON.stringify(data)) errs.push("data/spec-timeline.json の並びか areas が決まりと違います。`npm run timeline:sync` を実行してください。");
    const files = buildOutputs(norm, readText(README_PATH));
    // 分野のページの「出どころ」の行番号（#L13）は、決定の記録に行が足されるとずれる。
    // ずれだけでは落とさない（別々の PR が 07 に行を足して main に入ると、main が落ちるため）。知らせて、sync で直す。
    const dropLines = (t) => t.replace(/#L\d+\)/g, ")");
    let drift = 0;
    for (const [p, c] of Object.entries(files)) {
      const now = existsSync(abs(p)) ? readText(p) : null;
      if (now === c) continue;
      if (now !== null && p.startsWith(`${TIMELINE_DIR}/`) && dropLines(now) === dropLines(c)) drift += 1;
      else errs.push(`${p} が、データと合っていません。\`npm run timeline:sync\` を実行してください。`);
    }
    if (drift) console.log(`知らせ: ${drift} 個の分野のページで、出どころの行番号がずれています。\`npm run timeline:sync\` で直ります。`);
    for (const f of existsSync(abs(TIMELINE_DIR)) ? readdirSync(abs(TIMELINE_DIR)) : []) {
      if (!files[`${TIMELINE_DIR}/${f}`]) errs.push(`${TIMELINE_DIR}/${f} は、データに無い分野のページです。`);
    }
    // 点の無い行は、だれかが sync を流せば仮の点で直る。--strict の時だけ失敗にする。
    const cov = coverageReport(findUncoveredLines(readText(DECISIONS_PATH), data.points), strict);
    errs.push(...cov.errors);
    if (cov.notice) console.log(cov.notice);
    const today = new Date().toISOString().slice(0, 10);
    const open = recentOpen(data.points, today);
    if (open.length) console.log(`知らせ: 直近 14 日で、まだコードになっていない点が ${open.length} 個。${open.slice(0, 10).map((p) => `「${p.title}」`).join("")}`);
  }
  if (errs.length) {
    console.error(`年表の検査: ${errs.length} 件だめでした。`);
    for (const e of errs.slice(0, 30)) console.error(`- ${e}`);
    process.exit(1);
  }
  console.log("年表の検査: 通りました。");
}

function open(areaId) {
  const data = loadData();
  const inArea = (p) => !areaId || p.area === areaId || (p.also ?? []).includes(areaId);
  const auto = sortPoints(data.points).filter((p) => isAutoPoint(p) && inArea(p));
  if (auto.length) {
    console.log(`先に直す仮の点: ${auto.length} 個`);
    for (const p of auto) console.log(`${STATUS_MARK[p.status]} ${when(p)} [${p.area}] ${p.title}（出どころ: ${p.source.key}）`);
  }
  const list = sortPoints(data.points).filter((p) => (p.status === "none" || p.status === "docs") && inArea(p));
  console.log(`まだコードになっていない決定: ${list.length}${areaId ? `（${areaId}）` : ""}`);
  for (const p of list) console.log(`${STATUS_MARK[p.status]} ${when(p)} [${p.area}] ${p.title}${p.evidence ? `（${p.evidence}）` : ""}`);
}

/** 票の無い決定を、分野ごとの数と一緒に並べる。知らせるだけで、検査は止めない。 */
function gaps(areaId) {
  const data = loadData(), lineOf = makeLineOf();
  const lineText = (p) => { const n = lineOf(p); return n === null ? "" : readText(p.source.file).split("\n")[n - 1]; };
  const dir = "codex/tasks";
  const tasks = readdirSync(abs(dir)).filter((f) => /^\d.*\.md$/.test(f) && f !== "00-index.md").map((f) => ({ path: `${dir}/${f}`, text: readText(`${dir}/${f}`) }));
  const list = ticketGaps(data.points, lineText, tasks).filter((p) => !areaId || p.area === areaId || (p.also ?? []).includes(areaId));
  console.log(`決めたのに、作業票もコードも無い点: ${list.length}${areaId ? `（${areaId}）` : ""}`);
  if (!areaId) {
    const n = Map.groupBy(list, (p) => p.area);
    console.log(AREAS.filter((a) => n.has(a.id)).map((a) => `${a.id} ${n.get(a.id).length}`).join("・"));
  }
  for (const p of list) console.log(`${STATUS_MARK[p.status]} ${when(p)} [${p.area}] ${p.title}${p.evidence ? `（${p.evidence}）` : ""}`);
}

function add(argv) {
  const { values: v } = parseArgs({
    args: argv,
    options: Object.fromEntries(["date", "time", "area", "title", "detail", "status", "use", "evidence", "also", "source-file", "source-key"].map((k) => [k, { type: "string" }])),
  });
  for (const k of ["date", "area", "title", "detail", "status", "source-file", "source-key"]) {
    if (!v[k]) { console.error(`--${k} が要ります。`); process.exit(1); }
  }
  const data = addPoint(loadData(), {
    date: v.date, time: v.time ?? null, area: v.area, title: v.title, detail: v.detail,
    status: v.status, use: v.use, evidence: v.evidence ?? "", also: v.also ? v.also.split(",").map((x) => x.trim()).filter(Boolean) : [], sourceFile: v["source-file"], sourceKey: v["source-key"],
  });
  const errs = validateData(data);
  if (errs.length) { console.error(errs.join("\n")); process.exit(1); }
  saveData(data);
  console.log("点を足しました。`npm run timeline:sync` を実行してください。");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === "sync") sync();
  else if (cmd === "check") check(rest.includes("--strict"));
  else if (cmd === "open") open(rest[0]);
  else if (cmd === "gaps") gaps(rest[0]);
  else if (cmd === "add") add(rest);
  else { console.error("使い方: node scripts/spec-timeline.mjs sync | check [--strict] | open [分野] | gaps [分野] | add --date …"); process.exit(1); }
}
