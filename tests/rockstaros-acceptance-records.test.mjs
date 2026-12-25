// 作業票 306 の「試験の結果」の表を検査する（R-misc-03）。
// 仮想機の合格を実機の合格として記録しないための検査で、OS の試験そのものではない。
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const TICKET = new URL("../codex/tasks/306-rockstaros-android-acceptance.md", import.meta.url);
const COLUMNS = [
  "試験 ID", "環境", "結果", "入力", "期待値", "実測値", "日時", "実行者", "独立検収者",
  "ソース SHA", "OS イメージ", "機種・条件・版", "証拠", "未解決点",
];
const ENVIRONMENTS = ["仮想機", "実機", "設計の点"];
const RESULTS = ["合格", "不合格", "未検査", "未実施"];
const PHYSICAL_PASS = /実機(?:の|で|でも|OS|\s|　|・|：|:|に|は|を|も)*合格/u;

const cells = (line) => line.trim().replace(/^\||\|$/gu, "").split("|").map((cell) => cell.trim());
const blank = (value) => !value || value === "—" || value === "-";

function section(markdown, id) {
  const parts = markdown.split(`<a id="${id}"></a>`);
  assert.equal(parts.length, 2, `節 ${id} が一つだけある`);
  // 印の直後の見出しから、次の見出しの前まで。
  return parts[1].split(/^## /mu)[1];
}

function tableLines(markdown, id) {
  return section(markdown, id).split("\n").filter((line) => line.trim().startsWith("|"));
}

function caseIds(markdown) {
  return tableLines(markdown, "cases").slice(2).map((line) => cells(line)[0]);
}

function problems(markdown) {
  const [header, , ...lines] = tableLines(markdown, "results");
  assert.deepEqual(cells(header ?? ""), COLUMNS, "結果の表の列");
  const known = new Set(caseIds(markdown));
  const expected = new Map();
  const found = [];
  lines.forEach((line, index) => {
    const at = `${index + 1} 行目`;
    const values = cells(line);
    if (values.length !== COLUMNS.length) {
      found.push(`${at}: 列の数が違う`);
      return;
    }
    const row = Object.fromEntries(COLUMNS.map((name, column) => [name, values[column]]));
    const environment = row["環境"];
    const result = row["結果"];
    if (!known.has(row["試験 ID"])) found.push(`${at}: 試験 ID が受入条件にない`);
    if (!ENVIRONMENTS.includes(environment)) found.push(`${at}: 環境の印がない`);
    if (!RESULTS.includes(result)) found.push(`${at}: 結果の語が違う`);
    if (environment !== "実機" && PHYSICAL_PASS.test(line)) found.push(`${at}: 実機でない行に実機合格`);

    const judged = result === "合格" || result === "不合格";
    if (environment === "設計の点") {
      if (judged) found.push(`${at}: 設計の点を試験の合否にしている`);
      return;
    }
    if (blank(row["入力"]) || blank(row["期待値"])) found.push(`${at}: 入力か期待値が空`);
    const key = `${row["試験 ID"]}\n${row["入力"]}`;
    if (expected.has(key) && expected.get(key) !== row["期待値"]) found.push(`${at}: 同じ入力で期待値が違う`);
    if (!expected.has(key)) expected.set(key, row["期待値"]);
    if (!judged) return;
    for (const name of ["実測値", "日時", "実行者", "機種・条件・版", "証拠"]) {
      if (blank(row[name])) found.push(`${at}: ${name}が空`);
    }
    if (!/^[0-9a-f]{40}$/u.test(row["ソース SHA"])) found.push(`${at}: ソース SHA が 40 桁でない`);
    if (!/^[0-9a-f]{64}$/u.test(row["OS イメージ"])) found.push(`${at}: OS イメージの SHA-256 がない`);
    if (result === "合格" && (blank(row["独立検収者"]) || row["独立検収者"] === row["実行者"])) {
      found.push(`${at}: 独立検収者がいない`);
    }
  });
  return found;
}

const markdown = await readFile(TICKET, "utf8");

// 検査の確かめに使う作り物の行。実際の試験の結果ではない。
const sample = (changes = {}) => {
  const row = {
    "試験 ID": "OS-02", "環境": "仮想機", "結果": "合格", "入力": "合成資料", "期待値": "30/30 で復帰",
    "実測値": "30/30", "日時": "2026-01-01T00:00Z", "実行者": "甲", "独立検収者": "乙",
    "ソース SHA": "a".repeat(40), "OS イメージ": "b".repeat(64), "機種・条件・版": "見本", "証拠": "見本",
    "未解決点": "—", ...changes,
  };
  return `| ${COLUMNS.map((name) => row[name]).join(" | ")} |`;
};
function withRows(...rows) {
  const [, divider] = tableLines(markdown, "results");
  const start = markdown.indexOf(divider, markdown.indexOf('<a id="results"></a>'));
  const end = start + divider.length;
  return `${markdown.slice(0, end)}\n${rows.join("\n")}${markdown.slice(end)}`;
}

void test("306 の結果の全部の行に環境の印があり、実機でない行に実機合格がない", () => {
  assert.deepEqual(caseIds(markdown), Array.from({ length: 12 }, (_, i) => `OS-${String(i + 1).padStart(2, "0")}`));
  assert.deepEqual(problems(markdown), []);
});

void test("正しい行は、仮想機と実機を同じ入力・同じ期待値で並べられる", () => {
  assert.deepEqual(problems(withRows(
    sample(),
    sample({ "環境": "実機", "結果": "未実施", "実測値": "—", "日時": "—", "実行者": "—", "独立検収者": "—", "ソース SHA": "—", "OS イメージ": "—", "証拠": "—" }),
    sample({ "環境": "設計の点", "結果": "未検査", "実測値": "5 点" }),
  )), []);
});

/** @type {[string, string[], RegExp][]} */
const badRows = [
  ["印のない行", [sample({ "環境": "" })], /環境の印がない/u],
  ["ホストの行", [sample({ "環境": "ホスト" })], /環境の印がない/u],
  ["二つの印を持つ行", [sample({ "環境": "仮想機・実機" })], /環境の印がない/u],
  ["仮想機の結果が実機合格", [sample({ "結果": "実機合格" })], /実機でない行に実機合格/u],
  ["仮想機のほかの欄に実機合格", [sample({ "未解決点": "実機でも合格とみなす" })], /実機でない行に実機合格/u],
  ["設計の点が合格", [sample({ "環境": "設計の点" })], /設計の点を試験の合否/u],
  ["OS イメージのない仮想機の合格", [sample({ "OS イメージ": "—" })], /OS イメージの SHA-256 がない/u],
  ["実行者が自分で検収", [sample({ "独立検収者": "甲" })], /独立検収者がいない/u],
  ["環境で期待値が違う", [sample(), sample({ "環境": "実機", "期待値": "29/30 で復帰" })], /期待値が違う/u],
  ["受入条件にない試験 ID", [sample({ "試験 ID": "OS-13" })], /試験 ID が受入条件にない/u],
  ["列の足りない行", ["| OS-02 | 仮想機 |"], /列の数が違う/u],
];
for (const [name, rows, message] of badRows) {
  void test(`検査が見つける: ${name}`, () => assert.match(problems(withRows(...rows)).join("\n"), message));
}
