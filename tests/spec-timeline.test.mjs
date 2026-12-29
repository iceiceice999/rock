import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  addPoint, autoPointFor, autoTitleOf, buildOutputs, coverageReport, escapeMd, healData, isAutoPoint, findUncoveredLines, normalizeData, renderAreaPage, renderIndex,
  renderReadmeSection, renderSvg, replaceSection, sourceKeyOf, ticketGaps, uncoveredMessage, validateData, MARK_START, MARK_END, AREAS,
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

void test("コードありの点は使える範囲を省略でき、4 種類だけを受け付ける", () => {
  const uses = ["open", "gated", "partial", "not-default"];
  const point = sample().points.find((p) => p.status === "code");
  const validate = (extra) => validateData({ version: 1, points: [{ ...point, ...extra }] });
  assert.deepEqual(validate({}), []);
  for (const use of uses) assert.deepEqual(validate({ use }), []);
  for (const use of [null, "", "unknown", "constructor", 1, ["open"]]) {
    assert.match(validate({ use }).join("\n"), /use は open・gated・partial・not-default/);
  }
  for (const status of ["docs", "none", "unchecked", "replaced"]) {
    assert.match(validate({ status, use: "open" }).join("\n"), /use は status が code の点だけ/);
  }
});

void test("説明に「設定は閉」とあるのに印が無い点は落ちる。印があれば通る。関係の無い「閉」は落とさない", () => {
  const point = sample().points.find((p) => p.status === "code");
  const validate = (extra) => validateData({ version: 1, points: [{ ...point, ...extra }] }).join("\n");
  for (const detail of ["コードはある。設定 NOAH_X は閉。", "設定は既定で閉。", "NOAH_TRUST は閉じたまま。", "設定は閉じている。"]) {
    assert.match(validate({ detail }), /use がありません/, detail);
    for (const use of ["gated", "open"]) assert.equal(validate({ detail, use }), "");
    assert.equal(validate({ detail, status: "docs" }), "");
  }
  for (const detail of ["画面を閉じても続く。", "設定は開いた。閉じても続く。", ""]) assert.equal(validate({ detail }), "", detail);
});

void test("README と分野に利用条件を出し、入口は省略時と本番検証の読み方を示す", () => {
  const point = sample().points.find((p) => p.status === "code");
  const area = AREAS.find((a) => a.id === point.area);
  const labels = { open: "使える", gated: "設定で閉じている", partial: "途中", "not-default": "既定の画面ではない" };
  for (const [use, label] of Object.entries(labels)) {
    const annotated = { ...point, use };
    assert.ok(renderReadmeSection([annotated]).includes(`〔コードあり（${label}）〕`));
    assert.ok(renderAreaPage(area, [annotated]).includes(`〔コードあり（${label}）: \`lib/x.ts\`〕`));
  }
  assert.ok(renderAreaPage(area, [point]).includes("〔コードあり: `lib/x.ts`〕"));
  assert.match(renderIndex([point]), /使えるかは未確認/);
  assert.match(renderIndex([point]), /本番への配備や本番での動作は、それぞれの検証記録で確認/);
});

void test("CLI の add --use は有効な値だけを書き込む", (t) => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), "spec-timeline-use-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ["data", "scripts"]) mkdirSync(join(root, dir));
  const script = join(root, "scripts", "spec-timeline.mjs");
  const file = join(root, "data", "spec-timeline.json");
  copyFileSync(new URL("../scripts/spec-timeline.mjs", import.meta.url), script);
  const original = JSON.stringify(sample());
  writeFileSync(file, original);
  const add = (status, ...flags) => spawnSync(process.execPath, [
    script, "add", "--date", "2026-12-14", "--area", "chat", "--title", "新しい点", "--detail", "説明",
    "--status", status, "--source-file", src.file, "--source-key", src.key, ...flags,
  ], { encoding: "utf8" });

  const bad = add("code", "--use", "wrong");
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /use は open・gated・partial・not-default/);
  const misplaced = add("docs", "--use", "gated");
  assert.equal(misplaced.status, 1);
  assert.match(misplaced.stderr, /use は status が code の点だけ/);
  assert.equal(readFileSync(file, "utf8"), original);

  const valid = add("code", "--use", "gated");
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).points[0].use, "gated");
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

const withAlso = () => normalizeData({ points: [
  { ...mk("2026-12-13", "18:54", "eve", "Eve の相談欄", "docs", "docs/a.md"), also: ["chat"] },
  mk("2026-12-11", "17:59", "chat", "音声の入力", "code", "lib/x.ts"),
] });

void test("also の点は両方の分野に出て、合計は 1 回だけ数える", () => {
  const d = withAlso();
  assert.deepEqual(validateData(d), []);
  const sec = renderReadmeSection(d.points);
  assert.ok(sec.includes("<summary><b>チャット・音声</b>　点 2・最新 2026-12-13</summary>"));
  assert.ok(sec.includes("**Eve の相談欄**　— Eve の相談欄の説明　（主な分野: Eve の仕様）<br>"));
  assert.ok(!sec.includes("**Eve の相談欄**　— Eve の相談欄の説明　（主な分野: Eve の仕様）<br>\n│<br>\n○")); // 主な分野の側には付かない
  const chatPage = renderAreaPage(AREAS[4], [d.points[0], d.points[1]]);
  assert.ok(chatPage.includes("（主な分野: Eve の仕様）"));
  const evePage = renderAreaPage(AREAS[0], [d.points[0]]);
  assert.ok(!evePage.includes("主な分野"));
  const idx = renderIndex(d.points);
  assert.ok(idx.includes("| Eve の仕様 | 1 |") && idx.includes("| チャット・音声 | 2 |"));
  assert.ok(idx.includes("| 合計 | 2 |"));
  assert.ok(idx.includes("1 つの点が 2 つの分野に出る事があります。合計は、点を 1 回だけ数えた数です。"));
  const svg = renderSvg(d.points);
  assert.equal((svg.match(/<circle cx="[^"]*" cy="[^"]*" r="[^"]*" fill="#EF9F27"><title>チャット・音声 2026-12-13/g) ?? []).length, 1);
  const once = buildOutputs(d, "前の文\n");
  assert.deepEqual(buildOutputs(normalizeData(d), once["README.md"]), once);
});

void test("悪い also は検査で落ちる", () => {
  const bad = (also) => {
    const d = withAlso();
    d.points[0].also = also;
    return validateData(d).length;
  };
  assert.equal(bad("chat"), 1); // 配列でない
  assert.equal(bad(["nowhere"]), 1); // 表に無い
  assert.equal(bad(["eve"]), 1); // area と同じ
  assert.equal(bad(["chat", "chat"]), 1); // 重複
  assert.equal(bad(["chat", "token", "money", "esim"]), 1); // 4 個
  assert.equal(bad([]), 0);
});

void test("add --also が also を付ける", () => {
  const input = { date: "2026-12-14", time: "10:00", area: "eve", title: "二つ目の分野", detail: "d", status: "docs", evidence: "", also: ["chat", "external"], sourceFile: src.file, sourceKey: src.key };
  const d = addPoint(sample(), input);
  assert.deepEqual(d.points[0].also, ["chat", "external"]);
  assert.deepEqual(validateData(d), []);
  const plain = addPoint(sample(), { ...input, also: [] });
  assert.equal("also" in plain.points[0], false);
});

void test("点の無い行: --strict の時だけ失敗、無い時は知らせだけ", () => {
  const text = ["# 07", "- 2026-12-14 新しい決定。点が無い"].join("\n");
  const bad = findUncoveredLines(text, sample().points);
  const strict = coverageReport(bad, true);
  assert.equal(strict.errors.length, 1);
  assert.equal(strict.errors[0], uncoveredMessage(bad[0]));
  const soft = coverageReport(bad, false);
  assert.deepEqual(soft.errors, []);
  assert.ok(soft.notice.includes("決定の記録の 1 行に、年表の点がありません"));
  assert.ok(soft.notice.includes("2 行目: - 2026-12-14 新しい決定。点が無い"));
  assert.deepEqual(coverageReport([], false), { errors: [], notice: null });
});

void test("仮の点は決まった形で出来て、同じ行からは同じ点になる", () => {
  const line = "- 2026-12-14 本人指示（10:05）。みんなの計算を収益Agentに使う";
  const [u] = findUncoveredLines(line, []);
  const a = autoPointFor(u, line);
  assert.deepEqual(a, {
    date: "2026-12-14", time: "10:05", area: "other", title: "みんなの計算を収益Agentに使う",
    detail: "仮の点（自動）。行を読んで、題・分野・状態を直す。", status: "unchecked", evidence: "",
    sourceFile: "docs/structure/07-decisions-from-minutes.md", sourceKey: sourceKeyOf(line),
  });
  assert.deepEqual(autoPointFor(u, line), a);
  const d1 = healData(sample(), line).data;
  const d2 = healData(sample(), line).data;
  assert.deepEqual(d1, d2);
  const p = d1.points.find(isAutoPoint);
  assert.match(p.id, /^2026-12-14-other-[0-9a-f]{6}$/);
  assert.deepEqual(validateData(d1), []);
});

void test("前置きの除き方と、題が空になる行", () => {
  assert.equal(autoTitleOf("- 2026-12-14 本人指示。棚を 3 列にする"), "棚を 3 列にする");
  assert.equal(autoTitleOf("- 2026-12-14 本人指示（C）。棚を 3 列にする"), "棚を 3 列にする");
  assert.equal(autoTitleOf("- 2026-12-14 本人の音声メモ（03:52）。棚を 3 列にする"), "棚を 3 列にする");
  assert.equal(autoTitleOf("- 2026-12-14 Claude の決め（ノエル不在。仮）。棚を 3 列にする"), "棚を 3 列にする");
  assert.equal(autoTitleOf("- 2026-12-14 訂正: 棚は 4 列"), "棚は 4 列");
  assert.equal(autoTitleOf("- 2026-12-14 棚を 3 列にする。理由は見やすさ"), "棚を 3 列にする。理由は見やすさ"); // 前置きが無い行は切らない
  const longHead = `- 2026-12-14 本人指示${"あ".repeat(45)}。残り`;
  assert.equal(autoTitleOf(longHead), `本人指示${"あ".repeat(36)}`); // 前置きが 40 字を超える時は切らない
  assert.equal(autoTitleOf(`- 2026-12-14 本人指示。${"い".repeat(60)}`), "い".repeat(40));
  assert.equal(autoTitleOf("- 2026-12-14 本人指示。"), "2026-12-14 本人指示。"); // 空になる時は行の最初の 40 字
});

void test("sync の仮の点: 2 回流しても増えず、点がある行には足さない", () => {
  const text = ["# 07", "- 2026-12-13 本人指示（18:54）。点がある行", "- 2026-12-14 本人指示。点が無い行 A", "- 2026-12-14 本人指示。点が無い行 B", "- 2026-12-12 古い行。数えない"].join("\n");
  const once = healData(sample(), text);
  assert.equal(once.added, 2);
  assert.equal(once.data.points.length, 7);
  assert.deepEqual(findUncoveredLines(text, once.data.points), []);
  const twice = healData(once.data, text);
  assert.equal(twice.added, 0);
  assert.deepEqual(twice.data, once.data);
  assert.equal(healData(sample(), "- 2026-12-13 本人指示（18:54）。点がある行").added, 0);
  assert.deepEqual(validateData(once.data), []);
});

void test("決めたのに作業票もコードも無い点だけを出す", () => {
  const p = (title, status, evidence = "") => mk("2026-12-13", null, "eve", title, status, evidence);
  const points = [
    p("票の無い設計", "docs", "docs/noah/a.md"), p("設計も無い話", "none"),
    p("根拠が票", "docs", "codex/tasks/417-x.md"), p("行が票を指す", "none"), p("票が設計書を引く", "docs", "docs/noah/b.md"),
    p("大きい文書だけ", "docs", "docs/structure/04-eve-noa-amc-sky.md"),
    p("コードあり", "code", "lib/x.ts"), p("未確認", "unchecked"), p("置き換え済み", "replaced"),
  ];
  const tasks = [{ path: "codex/tasks/9-y.md", text: "[設計](../../docs/noah/b.md) と [正本](../../docs/structure/04-eve-noa-amc-sky.md)" }];
  const got = ticketGaps(points, (x) => x.title === "行が票を指す" ? "- 2026-12-13 決めた。[票](../../codex/tasks/12-z.md)" : "- 2026-12-13 決めた。", tasks);
  assert.deepEqual(new Set(got.map((x) => x.title)), new Set(["票の無い設計", "設計も無い話", "大きい文書だけ"]));
});

void test("gaps は、件数を出して、止めずに終わる", () => {
  const run = spawnSync(process.execPath, ["scripts/spec-timeline.mjs", "gaps"], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const count = Number(/^決めたのに、作業票もコードも無い点: (\d+)$/m.exec(run.stdout)?.[1]);
  assert.equal(run.stdout.trim().split("\n").length, count + 2);
});
