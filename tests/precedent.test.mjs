import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  ask, assignId, barePath, baseId, briefSubject, buildDictionary, checkData, compareFlow, contentTerms, expandAliases, fingerprint, indexData, main, rereadReasons, search, tokenize,
  ALIASES_PATH, DICTIONARY_DIR, LINKS_PATH, LOCAL_PATH, POINTS_PATH, REQUIREMENTS_PATH, RULINGS_DIR, SUBJECTS_PATH, TIMELINE_PATH,
} from "../scripts/precedent.mjs";

const aliases = { groups: [["Eve", "イブ", "イヴさん", "eve.si"], ["Qwen", "クエン"], ["M&A", "MA", "売買"]] };
const subjects = { "model-a": { label: "端末で動くモデル" }, "port-day": { label: "お金の出し入れの日" }, empty: { label: "まだ論点の無い主題" } };
const SECRET = "ひみつの原文はここにある";

let turn = 0;
function mk(input) {
  turn += 1;
  const row = { date: "2026-12-13", source: { type: "claude-chat", chat: "abcd1234", turn, span: [0, 10], utterance: "0" }, speaker: "N", kind: "決定", subject: "port-day", quote: "見本の原文", reading: "見本の読み", ...input };
  return { id: row.id ?? baseId(row), ...row };
}
function sample(over = {}) {
  return { points: [], utterances: [], links: [], requirements: [], dispositions: [], subjects, aliases, timeline: { points: [] }, local: null, bad: [], ...over };
}
const requirement = (input) => ({ id: "R-port-day-01", subject: "port-day", text: "月に 1 回だけ", cites: [], timeline: [], origin: "本人", status: "none", evidence: [], tests: [], task: null, reviewed: "2026-12-20", ...input });
const has = (list, part) => list.some((e) => e.includes(part));
const notice = (result, part) => result.notices.find((n) => n.title.includes(part));

/** 一時フォルダに見本を書いて使い、終わったら消す。 */
function withRoot(data, body) {
  const root = mkdtempSync(path.join(os.tmpdir(), "precedent-"));
  const put = (file, content) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  };
  const jsonl = (rows) => rows.map((row) => `${JSON.stringify(row)}\n`).join("");
  const run = (...argv) => {
    const [out, err] = [[], []];
    const code = main(argv, { root, out: (s) => out.push(...s.split("\n")), err: (s) => err.push(...s.split("\n")) });
    return { code, out, err };
  };
  try {
    put(POINTS_PATH, jsonl(data.points));
    put(LINKS_PATH, jsonl(data.links));
    put(REQUIREMENTS_PATH, jsonl(data.requirements));
    put(SUBJECTS_PATH, JSON.stringify(data.subjects));
    put(ALIASES_PATH, JSON.stringify(data.aliases));
    put(TIMELINE_PATH, JSON.stringify(data.timeline));
    return body({ root, put, run, read: (file) => readFileSync(path.join(root, file), "utf8") });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

void test("1. 文字の切り方: 英数字は 1 語、かな・漢字は 2 文字ずつの組", () => {
  assert.deepEqual(tokenize("Eveのモデル"), ["eve", "のモ", "モデ", "デル"]);
  assert.deepEqual(tokenize("月１回、16%"), ["月", "1", "回", "16"]);
  assert.deepEqual(tokenize(" ・、。"), []);
});

void test("2. 言い換え: 組の中のどの形で聞いても見つかる", () => {
  const qwen = mk({ subject: "model-a", quote: "最初は Qwen でいい", reading: "最初に使う物を決めた" });
  const eve = mk({ quote: "Eve に頼む", reading: "頼む相手" });
  const data = sample({ points: [qwen, eve, mk({})] });
  assert.deepEqual(search(data, "クエン").hits.map((h) => h.entry.id), [qwen.id]);
  assert.deepEqual(search(data, "イヴさん").hits.map((h) => h.entry.id), [eve.id]);
  assert.deepEqual(search(data, "イブ").hits.map((h) => h.entry.id), [eve.id]);
  assert.deepEqual(expandAliases("ライブ配信", aliases), []); // 2 字の形は、1 語と完全に同じ時だけ
  assert.deepEqual(expandAliases("ギフ", { groups: [["GIF", "ギフ"]] }), []); // 使ってよい 2 字の形ではない
  assert.deepEqual(expandAliases("ドライブと売買", aliases), []);
  assert.deepEqual(expandAliases("クエン", { groups: [["Qwen", "クエン", "久遠"]] }), ["Qwen", "クエン"]);
  assert.deepEqual(expandAliases("Macで動かす", aliases), []); // `MA` は `Mac` の中では出たと数えない
  assert.deepEqual(expandAliases("maの話", aliases), ["M&A", "MA", "売買"]);
});

void test("3. 並びが決まっている: 同じ点数は新しい日付が先、次に番号の順", () => {
  const same = { quote: "入金の日", reading: "入金の日を決める" };
  const points = [mk({ ...same, date: "2026-12-10" }), mk({ ...same, date: "2026-12-12" }), mk({ ...same, date: "2026-12-12" })];
  const ids = (p) => search(sample({ points: p }), "入金").hits.map((h) => h.entry.id);
  const expected = [...(points[1].id < points[2].id ? [points[1].id, points[2].id] : [points[2].id, points[1].id]), points[0].id];
  assert.deepEqual(ids(points), expected);
  assert.deepEqual(ids(points), expected);
  assert.deepEqual(ids([...points].reverse()), expected);
});

void test("絞り込みと年表: --subject・--kind は年表を外す。年表の点は T- の番号で出る", () => {
  const timeline = { points: [{ id: "2026-12-13-money-ab12cd", date: "2026-12-13", time: null, area: "money", title: "入金の日", detail: "月に 1 回", status: "code" }] };
  const p = mk({ quote: "入金", reading: "入金の日" });
  withRoot(sample({ points: [p], timeline }), ({ run }) => {
    const all = run("search", "入金").out.join("\n");
    assert.ok(all.includes("T-2026-12-13-money-ab12cd  12/13 [年表/コードあり] 入金の日") && all.includes(`${p.id} 12/13 [決定/N] port-day`));
    assert.ok(!run("search", "入金", "--no-timeline").out.join("\n").includes("T-"));
    assert.ok(!run("search", "入金", "--kind", "決定").out.join("\n").includes("T-"));
    assert.equal(run("show", "T-2026-12-13-money-ab12cd").code, 0);
    const none = run("search", "zzz");
    assert.equal(none.code, 0);
    assert.ok(none.out[0].startsWith("0 件。探した言葉: zzz"));
  });
});

void test("4. 番号: 同じ入力から同じ番号。別の論点とぶつかったら -2、その次は -3", () => {
  const { id, ...row } = mk({});
  assert.equal(baseId(row), id);
  assert.match(id, /^P-20261213-[0-9a-f]{6}$/);
  const other = { ...row, id, quote: "別の原文" };
  const byId = new Map([[id, other]]);
  assert.deepEqual(assignId(row, byId), { id: `${id}-2`, exists: false });
  byId.set(`${id}-2`, { ...other, id: `${id}-2` });
  assert.deepEqual(assignId(row, byId), { id: `${id}-3`, exists: false });
  byId.set(`${id}-3`, row);
  assert.deepEqual(assignId(row, byId), { id: `${id}-3`, exists: true });
  assert.equal(assignId(row, new Map([[id, { ...row, quote: null, quoteHeld: true }]])).exists, true); // 原文を伏せた行とも、同じと分かる
});

void test("5. check の誤り", () => {
  const p = mk({});
  const errors = (over) => checkData(sample({ points: [p], ...over }), { exists: (file) => file === "lib/a.ts" }).errors;
  assert.deepEqual(errors({}), []);
  assert.ok(has(errors({ points: [p, p] }), "番号が重なっている"));
  assert.ok(has(errors({ points: [mk({ subject: "nai" })] }), "主題が subjects.json に無い"));
  assert.ok(has(errors({ points: [mk({ private: true, quote: SECRET })] }), "原文が入っている"));
  assert.ok(has(errors({ points: [mk({ quoteHeld: true })] }), "原文が入っている"));
  assert.ok(has(errors({ points: [mk({ quote: null })] }), "原文が空"));
  assert.ok(has(errors({ points: [mk({ kind: "うわさ" })] }), "種類が決まりの外"));
  assert.ok(has(errors({ points: [mk({ reading: undefined })] }), "reading が無い"));
  assert.ok(has(errors({ links: [{ from: p.id, to: "P-20261201-000000", type: "広げる" }] }), "to の論点が無い"));
  assert.ok(has(errors({ dispositions: [{ point: p.id, state: "置き換え", reason: "後の話" }] }), "by が無い"));
  assert.ok(has(errors({ dispositions: [{ point: p.id, state: "保留" }] }), "reason が無い"));
  assert.ok(has(errors({ bad: [{ file: POINTS_PATH, line: 3 }] }), "3 行目が読めない"));
  const req = (input) => errors({ requirements: [requirement({ cites: [p.id], ...input })] });
  assert.deepEqual(req({ status: "code", evidence: ["lib/a.ts:12-30", "lib/a.ts#見出し"] }), []);
  assert.deepEqual(req({ status: "unchecked" }), []);
  for (const status of ["code", "partial"]) assert.ok(has(req({ status }), "evidence が空"));
  assert.ok(has(req({ status: "code", evidence: ["lib/nai.ts"] }), "ファイルが無い: lib/nai.ts"));
  assert.ok(has(req({ status: "task" }), "task が無い"));
  assert.ok(has(req({ status: "done" }), "状態が決まりの外"));
  assert.ok(has(req({ cites: ["P-20261201-000000"] }), "cites の論点が無い"));
  const ruling = checkData(sample({ points: [p] }), { rulings: [{ file: "r.md", text: `${p.id} と P-20261201-000000 と R-port-day-09` }] }).errors;
  assert.equal(ruling.length, 2);
  assert.equal(barePath("docs/a.md:3#b"), "docs/a.md");
});

void test("6. check の知らせ: 行き先の無い先例と、読み直しが要る決まり", () => {
  const kinds = ["決定", "指示", "希望", "案", "却下", "理由", "事実", "問い", "不満", "未決"].map((kind) => mk({ kind }));
  const all = checkData(sample({ points: kinds }));
  assert.equal(all.counts.precedents, 5);
  assert.equal(notice(all, "行き先の無い先例").count, 5);

  const [cited, replaced, disposed] = kinds;
  const newer = mk({ date: "2026-12-24", kind: "事実" });
  const done = checkData(sample({
    points: [cited, replaced, disposed, newer],
    requirements: [requirement({ cites: [{ point: cited.id, fp: fingerprint(cited) }] })],
    links: [{ from: newer.id, to: replaced.id, type: "置き換える" }],
    dispositions: [{ point: disposed.id, state: "採らない", reason: "見本" }],
  }), { exists: () => true });
  assert.deepEqual(done.notices, []);
  assert.equal(done.counts.routed, 3);

  const reasons = (points, links, r) => rereadReasons(r, indexData(sample({ points, links, requirements: [r] })));
  const r = requirement({ cites: [{ point: cited.id, fp: fingerprint(cited) }] });
  assert.deepEqual(reasons([cited], [], r), []);
  assert.deepEqual(reasons([{ ...cited, quote: "原文を後から足した" }], [], r), []); // 原文は指紋に入らない
  assert.equal(reasons([{ ...cited, reading: "読みが変わった" }], [], r).length, 1);
  const links = [{ from: newer.id, to: cited.id, type: "置き換える" }];
  assert.equal(reasons([cited, newer], links, r).length, 1);
  assert.equal(reasons([cited, newer], links, { ...r, reviewed: "2026-12-31" }).length, 1); // 日付では決めない
  assert.deepEqual(reasons([cited, newer], links, { ...r, cites: [...r.cites, newer.id] }), []); // 置き換えた方も引いている
  assert.deepEqual(reasons([cited, newer], [{ ...links[0], type: "広げる" }], r), []);
});

void test("check の知らせ: 照会の行が無い質問。--strict の時だけ落ちる", () => {
  const text = (body) => ({ rulings: [{ file: "r.md", text: `# 審議\n## 9. 本人に聞く事\n${body}\n` }] });
  assert.ok(notice(checkData(sample(), text("- 日はいつですか")), "照会の行が無い"));
  assert.equal(notice(checkData(sample(), text("- 日はいつですか\n  照会: 0123456789 | …")), "照会の行が無い"), undefined);
  assert.equal(notice(checkData(sample(), text("無し")), "照会の行が無い"), undefined);
  withRoot(sample({ points: [mk({})] }), ({ run }) => {
    run("sync");
    const plain = run("check");
    assert.equal(plain.code, 0);
    assert.equal(plain.out.at(-1), "precedent: 論点 1・先例 1・行き先あり 0・決まり 0・誤り 0・知らせ 2");
    assert.equal(run("check", "--strict").code, 1);
  });
});

void test("7. sync: 2 回書いても同じ。公開しない原文と、手元の原文は出ない", () => {
  const held = mk({ quote: null, quoteHeld: true, reading: "伏せた論点の読み" });
  const hidden = mk({ quote: null, private: true, reading: "公開しない" });
  const open = mk({ quote: "公開してよい\n原文 <b>", reading: "読み" });
  withRoot(sample({ points: [held, hidden, open] }), ({ root, put, run, read }) => {
    put(LOCAL_PATH, [held, hidden].map((p) => JSON.stringify({ id: p.id, quote: SECRET })).join("\n"));
    const pages = () => readdirSync(path.join(root, DICTIONARY_DIR)).sort().map((name) => [name, read(`${DICTIONARY_DIR}/${name}`)]);
    assert.equal(run("sync").code, 0);
    const first = pages();
    run("sync");
    assert.deepEqual(pages(), first);
    assert.deepEqual(first.map(([name]) => name), ["README.md", "empty.md", "model-a.md", "port-day.md"]);
    const all = first.map(([, body]) => body).join("\n");
    assert.ok(!all.includes(SECRET));
    assert.ok(all.includes("（公開しない）") && all.includes("伏せた論点の読み") && all.includes("> 公開してよい 原文 &lt;b>"));
    assert.ok(run("search", "ひみつの原文").out.join("\n").includes(SECRET)); // 画面には、手元の原文を出す
    assert.equal(run("check").code, 0);
    assert.ok(!run("check", "--json").out.join("\n").includes(SECRET));
    put(`${DICTIONARY_DIR}/port-day.md`, "手で直した");
    const stale = run("check");
    assert.equal(stale.code, 0); // 辞書のずれは、誤りではなく知らせ
    assert.ok(has(stale.out, "今のデータと違う辞書のページ 1 件") && has(stale.out, "誤り 0"));
    assert.equal(run("check", "--strict").code, 1);
  });
  // 誤って原文が入った公開しない行でも、辞書には出さない
  const leaked = buildDictionary(sample({ points: [mk({ private: true, quote: SECRET, answersTo: SECRET, reason: SECRET }), mk({ quoteHeld: true, quote: SECRET })] }));
  assert.ok(!JSON.stringify(leaked).includes(SECRET));
});

void test("同じ時刻の論点は、会話の中で出た順に並ぶ", () => {
  const at = (span) => mk({ source: { type: "claude-chat", chat: "c", turn: 1, span } });
  const [a, b, c] = [at([0, 5]), at([20, 30]), at([100, 120])];
  assert.deepEqual([c, a, b].sort(compareFlow), [a, b, c]);
});

void test("8. ask: 最後の行は照会。同じ入力で同じ文字", () => {
  withRoot(sample({ points: [mk({ quote: "入金は月に一回", reading: "入金の日" })] }), ({ run }) => {
    const first = run("ask", "入金は月に何回ですか");
    assert.match(first.out.at(-1), /^照会: [0-9a-f]{10} \| 近い先例 1 件 \| 一番近い: P-/);
    assert.deepEqual(run("ask", "入金は月に何回ですか"), first);
    assert.match(run("ask", "zzz").out.at(-1), /^照会: [0-9a-f]{10} \| 近い先例 0 件 \| 一番近い: なし$/);
  });
});

void test("ask: 「近い先例があります」は、問いの語の 4 分の 1 以上が一番上の結果に入っている時だけ", () => {
  // 「入金の日は」→ 入金・金の・の日・日は の 4 つ
  const near = (quote, question) => {
    const data = sample({ points: [mk({ subject: "model-a", quote, reading: "見本" })] });
    return { near: ask(data, question).near, shown: withRoot(data, ({ run }) => has(run("ask", question).out, "近い先例があります")) };
  };
  assert.deepEqual(near("入金の日", "入金の日は"), { near: true, shown: true }); // 3/4
  assert.deepEqual(near("入金", "入金の日は"), { near: true, shown: true }); // 1/4。ちょうど境目
  assert.deepEqual(near("入金", "入金の日付は"), { near: false, shown: false }); // 1/5。見つかっていても出さない
  assert.deepEqual(near("Qwen の話", "クエン"), { near: false, shown: false }); // 言い換えでは数えない
});

void test("ask: 聞く言葉と、ひらがなだけの 2 字の組は、割合の分母に入れない", () => {
  assert.deepEqual(contentTerms("無料で使えるのはどこまでですか"), ["無料", "料で", "で使", "使え"]);
  assert.deepEqual(contentTerms("何ですか"), []);
  // 本物のデータの、公開してよい読み・題・呼び名を写した見本
  const real = {
    "noah-market-ma": { label: "Agentの売り買い（エージェントM&A・手数料16%・口数・持ち主が替わった後のロック・通し番号・評価額・写しと所有と貸す）" },
    "eve-local-llm": { label: "端末で動くLLM（Qwen・無検閲の扱い・ダウンロードを省く・すれ違いで配る・オフラインで動く）" },
    "noah-free-paid": { label: "無料と有料の線（稼ぐ体感まで無料・昭和の画面と2027年の画面・eSIMが基本の課金・月800円）" },
  };
  const held = { quote: null, quoteHeld: true };
  const points = [
    mk({ ...held, subject: "noah-market-ma", reading: "16% は、売買の時の手数料である。", answersTo: "16%は、売買の手数料ですか、管理料ですか、両方ですか" }),
    mk({ ...held, subject: "eve-local-llm", reading: "最初は Qwen でいい。" }),
    mk({ ...held, subject: "noah-free-paid", reading: "無料で使えるのは、お金を稼ぐ体感を得るまで。ココナラなどなら報酬 1 件目まで。", answersTo: "無料でも機能は全部使える形に変えますか（今は、無料は初回の体験まで）" }),
  ];
  const timeline = { points: [{ id: "2026-12-13-money-5620d1", date: "2026-12-13", time: "18:54", area: "money", title: "寄港日: お金の出し入れは月に 1 回、満月の日だけ", detail: "「月１だけ現金で入金したり出金できる日があって毎月その日にちが変わる」。小さい応援もこの日にまとめる。", status: "code" }] };
  const near = (question) => ask(sample({ points, timeline, subjects: real }), question).near;
  for (const question of ["入金と出金は月に何回ですか", "最初のモデルは Qwen でいいですか", "売買の手数料は何パーセントですか", "無料で使えるのはどこまでですか"]) assert.equal(near(question), true, question);
  for (const question of ["犬の散歩は誰がしますか", "明日の天気は晴れですか", "昼ごはんは何を食べますか", "東京駅までの電車は何分ですか", "会議室の予約はいつですか", "何ですか"]) assert.equal(near(question), false, question); // 最後の問いは、分母が 0
});

void test("くり返し: 先例に数えず、探す時は出さず、もとの論点の下に 1 行で出す", () => {
  const origin = mk({ quote: "入金の日を決める", reading: "もとの読み" });
  const pasted = mk({ quote: "入金の日を決める", reading: "貼った読み", dupOf: origin.id });
  const source = { type: "record", file: "docs/structure/07-decisions-from-minutes.md", line: "0123456789ab", span: [3, 9] };
  const record = mk({ speaker: "R", who: "本人決定", source, quote: "入金の日", reading: "記録の読み", dupOf: origin.id, sameAs: [origin.id] });
  const alone = mk({ speaker: "R", who: "本人決定", source: { ...source, span: [20, 30] }, quote: "払い出し", reading: "記録だけの読み" });
  const stray = mk({ subject: "model-a", reading: "別の主題の読み", dupOf: origin.id });
  const points = [origin, pasted, record, alone, stray];
  const result = checkData(sample({ points }));
  assert.deepEqual(result.errors, []);
  assert.deepEqual([result.counts.points, result.counts.precedents, notice(result, "行き先の無い先例").count], [5, 2, 2]);
  withRoot(sample({ points }), ({ run, read }) => {
    assert.ok(!has(run("search", "入金").out, pasted.id) && has(run("search", "入金", "--all").out, pasted.id));
    assert.ok(!has(run("ask", "入金").out, record.id) && has(run("ask", "入金", "--all").out, record.id));
    const { out } = run("brief", "port-day");
    const at = out.findIndex((line) => line.includes("もとの読み（記録あり）（くり返し 2 回）"));
    assert.ok(at > 0);
    assert.deepEqual(out.slice(at + 2, at + 5).map((line) => line.trim()).sort(), [`くり返し: ${pasted.id}（別の会話）`, `くり返し: ${stray.id}（別の会話）`, `くり返し: ${record.id}（記録から）`].sort());
    assert.ok(!has(out, "貼った読み"));
    assert.ok(has(run("brief", "model-a").out, `もとは ${origin.id}（主題 port-day）`));
    assert.ok(has(run("show", origin.id).out, `くり返し: ${record.id}（記録から）`));
    assert.ok(run("show", record.id).out.includes("行き先: 要らない（くり返し）"));
    run("sync");
    const page = read(`${DICTIONARY_DIR}/port-day.md`);
    assert.ok(page.includes(`もとの読み（記録あり）（くり返し 2 回）\n  - くり返し: `));
    assert.ok(page.includes("［決定・記録から（本人決定）］記録だけの読み\n  > 払い出し"));
    assert.ok(run("coverage").out.at(-1).startsWith("| 合計 | 5 | 2 |"));
  });
  const errors = (input) => checkData(sample({ points: [origin, pasted, mk(input)] })).errors;
  assert.ok(has(errors({ dupOf: "P-20261201-000000" }), "dupOf の論点が無い"));
  assert.ok(has(errors({ sameAs: ["P-20261201-000000"] }), "sameAs の論点が無い"));
  assert.ok(has(errors({ dupOf: pasted.id }), "さらに dupOf を持つ"));
});

void test("記録の層の番号: 07 の行の指紋・位置・原文から作る", () => {
  const source = { type: "record", file: "docs/structure/07-decisions-from-minutes.md", line: "0123456789ab", span: [3, 9] };
  const row = { date: "2026-12-10", source, speaker: "R", who: "本人決定", kind: "決定", subject: "port-day", quote: "入金の日", reading: "読み", verbatim: true };
  assert.equal(baseId(row), `P-20261210-${createHash("sha1").update("record|0123456789ab|3|入金の日").digest("hex").slice(0, 6)}`);
  withRoot(sample(), ({ root, put, run, read }) => {
    put("in.jsonl", JSON.stringify(row));
    const added = run("add", "--file", path.join(root, "in.jsonl"));
    assert.deepEqual([added.code, added.err], [0, []]); // もう公開されている文なので、原文の注意は出さない
    assert.deepEqual(JSON.parse(read(POINTS_PATH)), { id: baseId(row), ...row });
    put("in.jsonl", JSON.stringify({ ...row, quote: "別", dupOf: "P-20261201-000000" }));
    assert.equal(run("add", "--file", path.join(root, "in.jsonl")).code, 1);
  });
});

void test("近い主題: 上位 3 件の平均の順。misc は出さない", () => {
  const all = { ...subjects, many: { label: "多い" }, few: { label: "少ない" }, misc: { label: "そのほか" } };
  const weak = Array.from({ length: 6 }, () => mk({ subject: "many", quote: "入金について長く話したが、ほとんどは別の話だった", reading: "別の話" }));
  const points = [mk({ quote: "入金の日", reading: "入金の日" }), ...weak, mk({ subject: "few", quote: "入金の日", reading: "入金の日" }), mk({ subject: "misc", quote: "入金の日", reading: "入金の日" })];
  assert.deepEqual(briefSubject(sample({ points, subjects: all }), "port-day").near.map((g) => g.subject), ["few", "many"]);
});

void test("9. add: 末尾に入る。2 回足しても 1 行。原文を伏せる行は、原文を書かない", () => {
  const old = mk({});
  withRoot(sample({ points: [old] }), ({ root, put, run, read }) => {
    const file = path.join(root, "in.jsonl");
    const row = { date: "2026-12-25", speaker: "N", kind: "指示", subject: "port-day", quote: "新しい発言", reading: "新しい読み" };
    const held = { ...row, quote: SECRET, quoteHeld: true, source: { type: "claude-chat", chat: "c", turn: 1, span: [0, 5] } };
    put("in.jsonl", `${JSON.stringify(row)}\n${JSON.stringify(row)}\n${JSON.stringify(held)}\n`);
    assert.equal(run("add", "--file", file, "--dry-run").code, 0);
    assert.equal(read(POINTS_PATH).trim().split("\n").length, 1);
    assert.equal(run("add", "--file", file).code, 0);
    const once = read(POINTS_PATH);
    const rows = once.trim().split("\n").map((line) => JSON.parse(line));
    assert.deepEqual(rows.map((r) => r.id), [old.id, baseId(row), baseId(held)]);
    assert.ok(!once.includes(SECRET));
    assert.equal(rows[2].quote, null);
    assert.ok(run("add", "--file", file).out.every((line) => line.startsWith("もうある: ")));
    assert.equal(read(POINTS_PATH), once);
    put("in.jsonl", `${JSON.stringify({ ...row, quote: "別" })}\n${JSON.stringify({ ...row, subject: "nai" })}\n`);
    assert.equal(run("add", "--file", file).code, 1);
    assert.equal(read(POINTS_PATH), once); // 1 件でも誤りがあれば、何も足さない
  });
});

void test("stamp: 指紋の無い根拠にだけ入れる。--refresh は、その決まりを全部入れ直す", () => {
  const p = mk({});
  const old = requirement({ id: "R-port-day-02", cites: [{ point: p.id, fp: "00000000" }] });
  withRoot(sample({ points: [p], requirements: [requirement({ cites: [p.id] }), old] }), ({ run, read }) => {
    const rows = () => read(REQUIREMENTS_PATH).trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(run("stamp").code, 0);
    assert.deepEqual(rows()[0].cites, [{ point: p.id, fp: fingerprint(p) }]);
    assert.deepEqual(rows()[1], old);
    assert.equal(run("stamp", "--refresh", old.id).code, 0);
    assert.equal(rows()[1].cites[0].fp, fingerprint(p));
    assert.match(rows()[1].reviewed, /^\d{4}-\d{2}-\d{2}$/);
    assert.notEqual(rows()[1].reviewed, old.reviewed);
    assert.equal(run("stamp", "--refresh", "R-nai-01").code, 1);
  });
});

void test("brief・show・coverage: 決まり・行き先・関係が出る", () => {
  const [a, b, c] = [mk({ date: "2026-12-01", reading: "古い話" }), mk({ reading: "新しい話" }), mk({ subject: "model-a", reading: "新しい話に近い" })];
  const data = sample({ points: [a, b, c], links: [{ from: b.id, to: a.id, type: "置き換える" }], requirements: [requirement({ cites: [{ point: b.id, fp: "00000000" }] })] });
  withRoot(data, ({ put, run }) => {
    const brief = run("brief", "port-day").out.join("\n");
    for (const title of ["現在の決まり", "発言の流れ", "関係", "近い主題", "年表の点", "審議の記録"]) assert.ok(brief.includes(`## ${title}`), title);
    assert.ok(brief.includes(`古い話 → ${b.id} に置き換え`) && brief.includes("⚠ 読み直し") && brief.includes("model-a  端末で動くモデル") && brief.includes("まだ無い。docs/precedents/README.md"));
    put(`${RULINGS_DIR}/port-day.md`, "# 審議\n");
    assert.equal(run("brief", a.id).out.at(-1), `${RULINGS_DIR}/port-day.md`);
    assert.ok(run("brief", "新しい話の案").out.at(-1).includes("次に `brief <主題>` を実行する"));
    assert.ok(run("show", b.id).out.includes("行き先: R-port-day-01"));
    assert.equal(run("show", "R-port-day-01").code, 0);
    assert.equal(run("show", "P-20261201-000000").code, 1);
    assert.ok(run("coverage").out.at(-1).startsWith("| 合計 | 3 | 3 | 2 | 1 | 1 |"));
  });
});

void test("壊れた 1 行があっても、ほかの命令は知らせて続ける。check だけが誤りにする", () => {
  withRoot(sample({ points: [mk({ quote: "入金の日" })] }), ({ put, run, read }) => {
    put(POINTS_PATH, `<<<<<<< 壊れた行\n${read(POINTS_PATH)}`);
    const found = run("search", "入金");
    assert.equal(found.code, 0);
    assert.equal(found.out.length, 2);
    assert.ok(found.err[0].includes("1 行目が読めない"));
    run("sync");
    assert.equal(run("check").code, 1);
  });
});

void test("知らない命令と、引数の間違いは、使い方を出して 2", () => {
  withRoot(sample(), ({ run }) => {
    for (const argv of [[], ["nani"], ["search"], ["search", "x", "--kind", "うわさ"], ["search", "x", "--limit", "0"], ["search", "x", "--nai"], ["sync", "x"], ["add"]]) {
      const { code, err } = run(...argv);
      assert.equal(code, 2, argv.join(" "));
      assert.ok(err.some((line) => line.startsWith("使い方: ")));
    }
  });
});
