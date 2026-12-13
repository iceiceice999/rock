import assert from "node:assert/strict";
import test from "node:test";
import {
  addPoint, buildOutputs, escapeMd, findUncoveredLines, normalizeData, renderAreaPage, renderIndex,
  renderReadmeSection, renderSvg, replaceSection, sourceKeyOf, uncoveredMessage, validateData, MARK_START, MARK_END, AREAS,
} from "../scripts/spec-timeline.mjs";

const src = { file: "docs/structure/07-decisions-from-minutes.md", key: "2026-12-13 本人指示" };
const mk = (date, time, area, title, status, evidence = "") => ({ date, time, area, title, detail: `${title}の説明`, source: src, status, evidence });
const sample = () => normalizeData({ points: [
  mk("2026-12-13", "18:54", "eve", "Eve の最初", "docs", "docs/a.md"),
  mk("2026-12-11", "17:59", "market", "名義の手数料", "code", "lib/x.ts"),
  mk("2026-12-11", null, "market", "未確認の話", "unchecked"),
  mk("2026-10-02", null, "eve", "まだ無い話", "none"),
  mk("2026-09-15", "09:00", "eve", "置き換えた話", "replaced"),
] });

void test("見本のデータから、README の節・分野のページ・SVG が決まった形になる", () => {
  const d = sample();
  assert.deepEqual(validateData(d), []);
  assert.equal(d.points[0].title, "Eve の最初"); // 新しい順
  assert.equal(d.points[1].time, "17:59"); // 同じ日は時刻の新しい順
  assert.equal(d.points[2].time, null); // 時刻の無い物は後
  const sec = renderReadmeSection(d.points);
  assert.ok(sec.startsWith(MARK_START) && sec.endsWith(MARK_END));
  assert.ok(sec.includes("<summary><b>Eve の仕様</b>　点 3・最新 2026-12-13</summary>"));
  assert.ok(sec.includes("◐ 2026-12-13 18:54　**Eve の最初**　— Eve の最初の説明<br>\n│<br>\n○ 2026-10-02"));
  assert.ok(sec.includes("[この分野の全部の点（2）](docs/timeline/market.md)"));
  assert.ok(!sec.includes("<summary><b>チャット"));
  const page = renderAreaPage(AREAS[6], d.points.filter((p) => p.area === "market"), () => 13);
  assert.ok(page.includes("## 2026-12"));
  assert.ok(page.includes("〔コードあり: `lib/x.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L13)"));
  const svg = renderSvg(d.points);
  assert.ok(svg.includes("<title") && svg.includes("<desc"));
  assert.ok(svg.includes('fill="#1D9E75"') && svg.includes('fill="#EF9F27"') && svg.includes('fill="#E24B4A"') && svg.includes('fill="#B3B3B3"'));
  assert.ok(svg.includes('fill="none" stroke="#878787"'));
  assert.ok(svg.includes("2026-09") && svg.includes("2026-12"));
  assert.ok(renderIndex(d.points).includes("| 合計 | 5 |"));
});

void test("sync を 2 回続けても 2 回目は何も変わらない", () => {
  const d = sample();
  const readme = `前の文\n\n</details>\n`;
  const once = buildOutputs(d, readme);
  const twice = buildOutputs(normalizeData(d), once["README.md"]);
  assert.deepEqual(twice, once);
  assert.ok(once["README.md"].startsWith(readme));
  assert.equal(replaceSection(once["README.md"], "X"), `${readme}\nX\n`.replace("\n\nX\n", "\n\nX\n"));
});

void test("題に | や < が入っても出力が壊れない", () => {
  const d = normalizeData({ points: [mk("2026-12-13", null, "eve", "a|b <script> *強調* _x_", "code", "lib/a.ts")] });
  const sec = renderReadmeSection(d.points);
  assert.ok(sec.includes("a\\|b &lt;script&gt; \\*強調\\* \\_x\\_"));
  assert.ok(!sec.includes("<script>"));
  assert.equal(escapeMd("a|b"), "a\\|b");
  const svg = renderSvg(d.points);
  assert.ok(!svg.includes("<script>"));
});

void test("add が id を付けて並べ直し、同じ題の 2 回目に -2 を付ける", () => {
  let d = sample();
  const input = { date: "2026-12-14", time: "10:00", area: "chat", title: "新しい点", detail: "d", status: "docs", evidence: "", sourceFile: src.file, sourceKey: src.key };
  d = addPoint(d, input);
  d = addPoint(d, input);
  assert.equal(d.points.length, 7);
  const added = d.points.filter((p) => p.title === "新しい点");
  assert.match(added[0].id, /^2026-12-14-chat-[0-9a-f]{6}$/);
  assert.ok(added.some((p) => p.id.endsWith("-2")));
  assert.equal(d.points[0].date, "2026-12-14");
  assert.deepEqual(validateData(d), []);
});

void test("検査 3: 点の無い新しい行を見つける", () => {
  const d = sample();
  const text = ["# 07", "- 2026-12-13 本人指示（18:54）。点がある行", "- 2026-12-14 新しい決定。点が無い", "- 2026-12-12 古い行。数えない"].join("\n");
  const bad = findUncoveredLines(text, d.points);
  assert.equal(bad.length, 1);
  assert.equal(bad[0].line, 3);
  // 落ちた時の文だけで直せる: 行番号と、足す命令の例（行の最初の 40 字を source-key に）が出る
  const msg = uncoveredMessage(bad[0]);
  assert.ok(msg.includes("3 行目"));
  assert.ok(msg.includes('node scripts/spec-timeline.mjs add --date 2026-12-14 --area <分野の id>'));
  assert.ok(msg.includes('--source-file docs/structure/07-decisions-from-minutes.md --source-key "2026-12-14 新しい決定。点が無い"'));
  const long = "- 2026-12-15 本人指示（9:05。$HOME）。`a|b` と \"引用\" が入る、四十字を超える長い行の試しです。ここは切れる。";
  const [u] = findUncoveredLines(long, d.points);
  assert.equal(u.key, sourceKeyOf(long));
  assert.equal([...u.key].length, 40);
  assert.ok(long.includes(u.key));
  assert.ok(uncoveredMessage(u).includes("--time 09:05"));
  assert.ok(uncoveredMessage(u).includes('\\`a|b\\`') && uncoveredMessage(u).includes('\\$HOME') && uncoveredMessage(u).includes('\\"引用\\"'));
});

void test("検査 1: 形の違いを落とす", () => {
  const d = sample();
  d.points[0].area = "nowhere";
  d.points[1].date = "12/11";
  d.points[2].id = d.points[3].id;
  assert.equal(validateData(d).length, 3);
});
