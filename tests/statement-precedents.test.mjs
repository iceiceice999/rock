import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Worker } from "node:worker_threads";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { deliberate } from "../scripts/statement-precedents.mjs";

const day = "2028-02-02";
const later = "2028-02-04";
const asOf = "2028-02-03T12:00:00+09:00";
const subject = "sample-catalog";
const scope = "museum preview";
const privateText = "架空の資料の原文🪴";
const script = fileURLToPath(new URL("../scripts/statement-precedents.mjs", import.meta.url));
const digest = (algorithm, value, length) => createHash(algorithm).update(value).digest("hex").slice(0, length);
const cite = (p) => ({ point: p.id, fp: digest("sha1", [p.reading, p.kind, p.subject].join("|"), 8) });

function statement(n, options = {}) {
  const date = options.date ?? day;
  const time = options.time ?? "09:00";
  const text = options.text ?? privateText;
  const source = { type: "claude-chat", chat: options.chat ?? "sample-chat", turn: n,
    span: options.span ?? [0, text.length], utterance: digest("sha256", text, 16) };
  const u = { id: "U-" + n, date, time, chat: source.chat, turn: n, chars: text.length,
    sha256: source.utterance, points: 1 };
  const p = { id: "P-" + n, date, time, source, speaker: "N", kind: "決定", subject,
    reading: "架空の取り扱い", quote: null, quoteHeld: true, ...options.point };
  return { u, p, text: { id: u.id, text } };
}

function corpus(rows, { links = [], replacements = [], requirements = [], timeline = [], recordLines = [] } = {}) {
  const cited = new Set(requirements.flatMap((requirement) => requirement.cites.map(({ point }) => point)));
  const disposed = new Set(replacements.map(({ point }) => point));
  const fixtureRequirements = rows.filter(({ p }) => !p.dupOf && !cited.has(p.id) && !disposed.has(p.id))
    .map(({ p }) => ({ id: "R-fixture-" + p.id, origin: "本人", subject: p.subject, cites: [cite(p)] }));
  return { utterances: rows.map((row) => row.u), utteranceText: rows.map((row) => row.text),
    points: rows.map((row) => row.p), links, requirements: [...requirements, ...fixtureRequirements], timeline, recordLines,
    dispositions: replacements };
}

function proposal(date = asOf, claims = [{}]) {
  return { id: "Q-1", asOf: date, claims: claims.map((claim, i) => ({
    id: "C-" + (i + 1), subject, scope, key: "catalog state", value: "display", requiresFacts: [], ...claim,
  })) };
}

function review(entries = [], facts = []) {
  return { id: "Q-1", matches: entries.map(([ref, relation, options]) => ({
    claim: "C-1", ref, relation, why: "架空の審査理由", ...options,
  })), facts };
}

void test("corrects after the effective date and assigns every point once per claim", () => {
  const rows = [
    statement(1),
    statement(2, { date: later }),
    statement(3, { point: { subject: "another-subject" } }),
    statement(4, { point: { kind: "理由" } }),
    statement(5, { point: { dupOf: "P-1" } }),
    statement(6),
  ];
  const data = corpus(rows, {
    links: [{ from: "P-2", to: "P-1", type: "置き換える" }],
    replacements: [{ by: "P-2", point: "P-1", state: "置き換え" }],
  });
  const matches = review([
    ["P-1", "support"], ["P-2", "opposition"], ["P-5", "support"],
    ["P-6", "opposition", { scope: "museum production" }],
  ]);
  const initial = deliberate(proposal(), matches, data);
  assert.equal(initial.claims[0].status, "supported");
  assert.deepEqual(initial.claims[0].support, ["P-1"]);
  assert.equal(initial.fullyChecked, true);
  assert.deepEqual(initial.claims[0].classification, {
    support: ["P-1"], opposition: [], superseded: [], context: ["P-4", "P-5"],
    unresolved: [], "out-of-scope": ["P-3", "P-6"], future: ["P-2"],
  });

  const updatedProposal = proposal("2028-02-05T00:00:00+09:00", [{}, { subject: "missing-subject" }]);
  const updated = deliberate(updatedProposal, matches, data);
  assert.equal(updated.claims[0].status, "conflict");
  assert.deepEqual(updated.claims[0].classification.superseded, ["P-1"]);
  assert.deepEqual(updated.claims[0].opposition, ["P-2"]);
  assert.equal(updated.claims[1].status, "uncovered");
  for (const claim of updated.claims) {
    assert.deepEqual(Object.values(claim.classification).flat().sort((a, b) => a.localeCompare(b)), rows.map((row) => row.p.id));
  }
  assert.deepEqual(updated.references.find(({ id }) => id === "P-5").claims, ["C-1", "C-2"]);
  assert.deepEqual(updated.references.find(({ id }) => id === "P-1").utterance, "U-1");
  assert.deepEqual(updated.utterances.find(({ id }) => id === "U-1").next, "U-2");
  assert.equal(updated.relations.filter(({ type }) => type === "correction").length, 1);
  assert.deepEqual(deliberate(updatedProposal, review([
    ["P-6", "opposition", { scope: "museum production" }], ["P-5", "support"], ["P-2", "opposition"], ["P-1", "support"],
  ]), corpus(rows.toReversed(), { links: data.links, replacements: [data.dispositions.at(-1)] })), updated);
});

void test("retains both references when two decisions collide or form a correction cycle", () => {
  const rows = [statement(1, { chat: "chat-a" }), statement(2, { chat: "chat-b" })];
  const matches = review([["P-1", "support"], ["P-2", "opposition"]]);
  const conflict = deliberate(proposal(), matches, corpus(rows, {
    links: [{ from: "P-2", to: "P-1", type: "ぶつかる" }],
  })).claims[0];
  assert.equal(conflict.status, "review");
  assert.deepEqual(conflict.classification.unresolved, ["P-1", "P-2"]);
  assert.deepEqual(conflict.unresolved, [
    { ref: "P-1", reasons: ["unresolved-conflict"] },
    { ref: "P-2", reasons: ["unresolved-conflict"] },
  ]);
  const cycle = deliberate(proposal(), matches, corpus(rows, {
    links: [
      { from: "P-2", to: "P-1", type: "置き換える" },
      { from: "P-1", to: "P-2", type: "置き換える" },
    ],
  })).claims[0];
  assert.deepEqual(cycle.classification.unresolved, ["P-1", "P-2"]);
  assert.deepEqual(cycle.unresolved.flatMap((entry) => entry.reasons), ["correction-cycle", "correction-cycle"]);
});

void test("follows cited cross-subject corrections and conflicts transitively within the claim scope", () => {
  const rows = [
    statement(1, { point: { subject: "shared" } }),
    statement(2, { date: later, point: { subject: "shared" } }),
    statement(3, { date: later, point: { subject: "shared" } }),
    statement(4, { point: { subject: "unrelated" } }),
  ];
  const q = proposal("2028-02-05T12:00:00+09:00");
  const requirement = { id: "R-shared", origin: "本人", subject: "shared", cites: [cite(rows[0].p)] };
  for (const grant of ["P-1", "R-shared"]) {
    const matches = review([[grant, "support"]]);
    for (const type of ["置き換える", "ぶつかる"]) {
      const links = [
        { from: "P-2", to: "P-1", type },
        { from: "P-2", to: "P-3", type: "ぶつかる" },
      ];
      const data = corpus(rows, { links, requirements: [requirement] });
      const report = deliberate(q, matches, data);
      assert.equal(report.claims[0].status, "review");
      assert.equal(report.fullyChecked, false);
      assert.deepEqual(report.claims[0].support, []);
      assert.deepEqual(report.claims[0].classification["out-of-scope"], ["P-4"]);
      const unresolved = type === "置き換える" ? ["P-2", "P-3"] : ["P-1", "P-2", "P-3"];
      assert.deepEqual(report.claims[0].classification.unresolved, unresolved);
      if (type === "置き換える") assert.deepEqual(report.claims[0].classification.superseded, ["P-1"]);

      const outside = deliberate(q, review([[grant, "support"], ["P-2", "out-of-scope"]]), data);
      assert.equal(outside.claims[0].status, "supported");
      assert.equal(outside.fullyChecked, true);
      assert.deepEqual(outside.claims[0].classification["out-of-scope"], ["P-2", "P-3", "P-4"]);

      const earlier = deliberate(proposal(), matches, data);
      assert.equal(earlier.claims[0].status, "supported");
      assert.deepEqual(earlier.claims[0].classification.future, ["P-2", "P-3"]);
    }
  }
});

void test("identifies Claude, Codex and ChatGPT turns within their own conversations", () => {
  const claude = statement(1, { chat: "demo" });
  const codex = statement(2, { chat: "codex-demo" });
  const chatgpt = statement(3, { chat: "chatgpt-demo" });
  for (const [row, type] of [[claude, "claude-chat"], [codex, "codex-chat"], [chatgpt, "chatgpt-chat"]]) {
    row.p.source.type = type;
    row.u.turn = row.p.source.turn = 1;
  }
  const report = deliberate(proposal(), review([
    ["P-1", "context"], ["P-2", "support"], ["P-3", "context"],
  ]), corpus([claude, codex, chatgpt]));
  assert.deepEqual(report.claims[0].support, ["P-2"]);
  assert.equal(report.manifest.originalChecked, 3);
  assert.ok(report.utterances.every((entry) => entry.next === null && entry.previous === null));
  assert.deepEqual(report.references.map(({ id, utterance }) => [id, utterance]),
    [["P-1", "U-1"], ["P-2", "U-2"], ["P-3", "U-3"]]);
  assert.equal(report.fullyChecked, true);

  codex.p.source.chat = claude.u.chat;
  const changed = deliberate(proposal(), review([["P-2", "support"]]), corpus([claude, codex, chatgpt]));
  assert.deepEqual(changed.claims[0].support, []);
  assert.ok(changed.issues.some(({ code, refs }) => code === "missing-utterance" && refs.includes("P-2")));
});

void test("checks exact citation fingerprints, previous records, and unique timeline references", () => {
  const [row] = [statement(1)];
  const recordFile = "docs/structure/07-decisions-from-minutes.md";
  const recordLine = "架空の記録から引いた例";
  const record = { id: "P-record", date: day, speaker: "R", kind: "決定", subject,
    reading: recordLine, quote: recordLine.slice(0, 5), source: {
      type: "record", file: recordFile, line: digest("sha1", recordLine, 12), span: [0, 5],
    } };
  const requirement = { id: "R-1", origin: "本人", subject, cites: [cite(row.p), cite(record)],
    timeline: [{ file: "docs/example.md", key: "recorded" }] };
  const data = corpus([row], {
    requirements: [requirement], timeline: [{ id: "T-1", source: requirement.timeline[0] }], recordLines: [recordLine],
  });
  data.points.push(record);
  const matches = review([["R-1", "support"]]);
  assert.deepEqual(deliberate(proposal(), matches, data).claims[0].support, ["R-1"]);

  const drifted = deliberate(proposal(), matches, { ...data, requirements: [
    { ...requirement, cites: [{ ...requirement.cites[0], fp: "deadbeef" }, requirement.cites[1]] },
  ] });
  assert.equal(drifted.claims[0].status, "review");
  assert.deepEqual(drifted.claims[0].support, []);
  assert.deepEqual(drifted.issues.map(({ code }) => code), ["citation-fingerprint-mismatch"]);
  assert.deepEqual(drifted.claims[0].classification.unresolved, ["P-1", "P-record"]);

  const ambiguous = deliberate(proposal(), matches, { ...data, timeline: [...data.timeline, { id: "T-2", source: requirement.timeline[0] }] });
  assert.equal(ambiguous.claims[0].status, "review");
  assert.deepEqual(ambiguous.issues.map(({ code }) => code), ["ambiguous-timeline-source"]);

  const changed = deliberate(proposal(), matches, { ...data, recordLines: [recordLine + "変更"] });
  assert.equal(changed.claims[0].status, "review");
  assert.deepEqual(changed.issues.map(({ code }) => code), ["missing-record-line"]);
  assert.deepEqual(changed.claims[0].support, []);
});

void test("transfers only live and binding duplicate evidence to its original record", () => {
  const original = statement(1);
  for (const [point, state] of [
    [{ private: true }, "unresolved"],
    [{ kind: "案" }, "context"],
    [{ kind: "理由" }, "context"],
  ]) {
    const repeat = statement(2, { point: { ...point, dupOf: original.p.id } });
    const result = deliberate(proposal(), review([["P-2", "support"]]), corpus([original, repeat])).claims[0];
    assert.deepEqual(result.classification[state].filter((ref) => ref === "P-2"), ["P-2"]);
    assert.deepEqual(result.support, []);
    assert.equal(result.status, "review");
  }

  const repeat = statement(2, { point: { dupOf: original.p.id } });
  const correction = statement(3, { date: later });
  const dataset = corpus([original, repeat, correction], { links: [{ from: "P-3", to: "P-2", type: "置き換える" }] });
  const q = proposal("2028-02-05T12:00:00+09:00");
  const updated = deliberate(q, review([["P-1", "support"], ["P-2", "opposition"], ["P-3", "context"]]), dataset).claims[0];
  assert.deepEqual(updated.classification.superseded, ["P-2"]);
  assert.deepEqual(updated.support, ["P-1"]);
  assert.deepEqual(updated.opposition, []);

  const unresolved = deliberate(q, review([["P-1", "support"], ["P-2", "opposition"], ["P-2", "unresolved"]]),
    corpus([original, repeat])).claims[0];
  assert.deepEqual(unresolved.classification.unresolved, ["P-2"]);
  assert.deepEqual(unresolved.support, ["P-1"]);
  assert.deepEqual(unresolved.opposition, []);

  const chained = deliberate(q, review([["P-3", "support"]]), corpus([
    original, statement(2, { point: { dupOf: "P-1", private: true } }),
    statement(3, { point: { dupOf: "P-2" } }),
  ])).claims[0];
  assert.deepEqual(chained.support, []);
  assert.equal(chained.status, "review");

  const valid = deliberate(q, review([["P-2", "support"]]), corpus([original, repeat])).claims[0];
  assert.deepEqual(valid.support, ["P-1"]);
  assert.deepEqual(valid.classification.context, ["P-2"]);
});

void test("checks cross-subject corrections and conflicts before using linked repeats", () => {
  const q = proposal("2028-02-05T12:00:00+09:00");
  for (const form of ["dupOf", "くり返す"]) {
    const point = { subject: "shared" };
    const duplicate = (original) => form === "dupOf" ? { ...point, dupOf: original } : point;
    const repeatLinks = form === "くり返す" ? [
      { from: "P-4", to: "P-2", type: form },
      { from: "P-2", to: "P-1", type: form },
    ] : [];
    const rows = [
      statement(1, { point }),
      statement(2, { point: duplicate("P-1") }),
      statement(3, { date: later, point }),
      statement(4, { point: duplicate("P-2") }),
    ];
    for (const [ref, original] of [["P-2", "P-1"], ["P-4", "P-2"]]) {
      const matches = review([[ref, "support"]]);
      for (const type of ["置き換える", "ぶつかる"]) {
        const data = corpus(rows, { links: [...repeatLinks, { from: "P-3", to: original, type }] });
        const earlier = deliberate(proposal(), matches, data);
        assert.equal(earlier.claims[0].status, "supported");
        assert.deepEqual(earlier.claims[0].support, ["P-1"]);
        const report = deliberate(q, matches, data);
        assert.equal(report.claims[0].status, "review");
        assert.equal(report.fullyChecked, false);
        assert.deepEqual(report.claims[0].support, []);
        assert.ok(report.claims[0].classification.unresolved.includes("P-3"));
        const group = type === "置き換える" ? "superseded" : "unresolved";
        assert.ok(report.claims[0].classification[group].includes(original));
      }
    }
  }
});

void test("an inapplicable reading cannot cancel applicable evidence for the same point", () => {
  const rows = [statement(1), statement(2)];
  const requirement = { id: "R-1", origin: "本人", subject, cites: [cite(rows[1].p)] };
  const data = corpus(rows, { requirements: [requirement] });
  for (const ref of ["P-2", "R-1"]) {
    const entries = [["P-1", "support"], [ref, "opposition", { scope }]];
    const excluded = ["P-2", "support", { scope: "museum production" }];
    const expected = deliberate(proposal(), review(entries), data).claims[0];
    assert.equal(expected.status, "conflict");
    assert.deepEqual(expected.classification.opposition, ["P-2"]);
    assert.deepEqual(deliberate(proposal(), review([excluded, ...entries]), data).claims[0], expected);
    assert.deepEqual(deliberate(proposal(), review([...entries, excluded]), data).claims[0], expected);
    assert.deepEqual(deliberate(proposal(), review([...entries, [ref, "out-of-scope"]]), data).claims[0], expected);
  }
});

void test("takes facts from matching observation, revision, environment, expectation and time", () => {
  const observation = { id: "F-1", revision: "r1", environment: "preview", observedAt: "2028-02-03T02:00:00+09:00",
    expected: 5, actual: 5, evidence: "架空の計測根拠", procedure: "架空の計測手順" };
  const q = proposal(asOf, [{ requiresFacts: [{ id: "F-1", revision: "r1", environment: "preview", expected: 5 }] }]);
  const row = statement(1, { point: { kind: "案" } });
  const call = (facts) => deliberate(q, review([["P-1", "support"]], facts), corpus([row])).claims[0];
  assert.deepEqual(call([]).missingFacts, ["F-1"]);
  assert.deepEqual(call([{ ...observation, environment: "elsewhere" }]).missingFacts, ["F-1"]);
  assert.deepEqual(call([{ ...observation, observedAt: "2028-02-05T00:00:00+09:00" }]).missingFacts, ["F-1"]);
  assert.deepEqual(call([{ ...observation, validUntil: "2028-02-03T05:00:00+09:00" }]).missingFacts, ["F-1"]);
  assert.deepEqual(call([{ ...observation, actual: 6 }]).falseFacts, ["F-1"]);
  assert.equal(call([{ ...observation, actual: 6 }]).status, "conflict");
  assert.deepEqual(call([observation]).verifiedFacts, ["F-1"]);
  assert.equal(call([observation]).status, "uncovered");
  assert.equal(call([observation]).classification.context[0], "P-1");
});

void test("reports duplicate, missing and split UTF-16 source ranges without replaying private material", () => {
  const row = statement(1, { text: "🪴終", span: [1, 3], point: { private: true } });
  const unimported = statement(2);
  const broken = corpus([row, unimported]);
  broken.utterances.push({ ...row.u });
  broken.points.pop();
  const report = deliberate(proposal(), review([["P-1", "support"]]), broken);
  const codes = report.issues.map(({ code }) => code);
  assert.ok(codes.includes("duplicate-utterance"));
  assert.ok(codes.includes("utterance-point-count"));
  assert.ok(codes.includes("invalid-source-span"));
  assert.ok(codes.includes("unassigned-utterance-span"));
  assert.equal(report.fullyChecked, false);
  assert.equal(report.claims[0].status, "review");
  assert.deepEqual(report.claims[0].support, []);
  assert.equal(report.authorized, false);
  assert.doesNotMatch(JSON.stringify(report), /架空|🪴|終|sample-chat/);
});

void test("dates and unknown speakers must become review instead of permission", () => {
  const row = statement(1, { point: { speaker: "unknown" } });
  assert.throws(() => deliberate(proposal("2028-02-30T01:00:00+09:00"), review(), corpus([row])), /invalid-input/);
  assert.throws(() => deliberate(proposal("2028-02-02T01:00:00"), review(), corpus([row])), /invalid-input/);
  const report = deliberate(proposal(), review([["P-1", "support"]]), corpus([row]));
  assert.deepEqual(report.claims[0].classification.unresolved, ["P-1"]);
  assert.equal(report.claims[0].status, "review");
});

void test("honors held, rejected, excluded and record-only dispositions and keeps empty corpora partial", () => {
  const row = statement(1);
  const dispositions = {
    "保留": "unresolved",
    "採らない": "context",
    "対象外": "out-of-scope",
    "記録だけ": "context",
  };
  for (const [state, classification] of Object.entries(dispositions)) {
    const requirement = { id: "R-1", origin: "本人", subject, cites: [cite(row.p)] };
    const data = corpus([row], { requirements: [requirement], replacements: [{ point: "P-1", state }] });
    for (const ref of ["P-1", "R-1"]) {
      const report = deliberate(proposal(), review([[ref, "support"]]), data);
      assert.deepEqual(report.claims[0].classification[classification], ["P-1"]);
      assert.deepEqual(report.claims[0].support, []);
      assert.equal(report.claims[0].status, "review");
      assert.equal(report.fullyChecked, false);
    }
  }
  const empty = deliberate(proposal(), review(), corpus([]));
  assert.equal(empty.claims[0].status, "review");
  assert.equal(empty.fullyChecked, false);
  assert.deepEqual(empty.issues, [{ code: "empty-corpus", count: 1, refs: [] }]);
});

void test("follows explicit answer references and keeps unstructured answer context private", () => {
  const known = statement(1, { point: { answersTo: "P-2" } });
  const unstructured = statement(2, { point: { answersTo: privateText } });
  const missing = statement(3, { point: { answersTo: "P-missing" } });
  const report = deliberate(proposal(), review(), corpus([known, unstructured, missing]));
  assert.deepEqual(report.relations, [{ from: "P-1", to: "P-2", type: "answer" }]);
  assert.deepEqual(report.issues, [{ code: "missing-answer-point", count: 1, refs: ["P-3"] }]);
  assert.doesNotMatch(JSON.stringify(report), /架空/);
});

function workerBatch(inputs) {
  const source = `
    import { parentPort, workerData } from "node:worker_threads";
    import { performance } from "node:perf_hooks";
    import { pathToFileURL } from "node:url";
    const { deliberate } = await import(pathToFileURL(workerData.script).href);
    const results = workerData.inputs.map(({ i, queuedAt, q, matches, data }) => {
      const report = deliberate(q, matches, data);
      return { i, duration: performance.timeOrigin + performance.now() - queuedAt,
        claim: report.claims[0], manifest: report.manifest, authorized: report.authorized };
    });
    parentPort.postMessage({ results, maxRss: process.resourceUsage().maxRSS });
  `;
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("data:text/javascript," + encodeURIComponent(source)), { workerData: { inputs, script } });
    worker.once("message", resolve);
    worker.once("error", reject);
  });
}

void test("separates 1,000 people with the same IDs and yields the same results under parallel submission", async (t) => {
  const queuedAt = performance.timeOrigin + performance.now();
  const inputs = Array.from({ length: 1000 }, (_, i) => {
    const rows = [
      statement(1, { text: privateText + i }),
      statement(2, { date: later, point: { kind: i % 2 ? "却下" : "決定" }, text: privateText + i }),
    ];
    const q = proposal("2028-02-05T00:00:00+09:00");
    return { i, queuedAt, q, matches: review([["P-1", "support"], ["P-2", i % 2 ? "opposition" : "support"]]),
      data: corpus(rows, { links: [{ from: "P-2", to: "P-1", type: "置き換える" }] }) };
  });
  const limit = 4;
  const groups = inputs.reduce((sets, input) => {
    sets[input.i % limit].push(input);
    return sets;
  }, Array.from({ length: limit }, () => []));
  const pending = Promise.all(groups.map(workerBatch));
  const serial = inputs.map(({ q, matches, data }) => deliberate(q, matches, data));
  const parallels = await pending;
  const results = parallels.flatMap(({ results }) => results);
  assert.equal(results.length, 1000);
  for (const { i, claim, manifest, authorized } of results) {
    assert.equal(claim.status, i % 2 ? "conflict" : "supported");
    assert.deepEqual(claim.classification.superseded, ["P-1"]);
    assert.deepEqual(claim, serial[i].claims[0]);
    assert.deepEqual(manifest, serial[i].manifest);
    assert.equal(authorized, false);
  }
  const revoked = inputs[999];
  const revised = deliberate(revoked.q, review([["P-1", "support"], ["P-2", "support"]]), revoked.data);
  assert.equal(revised.claims[0].status, "supported");
  assert.deepEqual(deliberate(inputs[998].q, inputs[998].matches, inputs[998].data), serial[998]);
  const durations = results.map(({ duration }) => duration).sort((a, b) => a - b);
  t.diagnostic(JSON.stringify({ people: inputs.length, rowsPerPerson: 2, queueIncluded: true,
    workers: limit, medianMs: durations[499].toFixed(1), p95Ms: durations[949].toFixed(1),
    maxMs: durations.at(-1).toFixed(1), maxRssKiB: Math.max(...parallels.map(({ maxRss }) => maxRss)),
    machine: os.arch(), platform: os.platform(), node: process.version }));
});

void test("CLI uses external JSONL, writes only the local 0600 report and sanitizes failures", (t) => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "statement-precedents-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, "external");
  const data = corpus([statement(1)]);
  const write = (file, value) => fs.writeFileSync(file, value, { mode: 0o600 });
  fs.mkdirSync(path.join(source, "data/precedents"), { recursive: true });
  fs.mkdirSync(path.join(source, "docs/structure"), { recursive: true });
  for (const name of ["utterances", "points", "links", "dispositions", "requirements"]) {
    write(path.join(source, "data/precedents", name + ".jsonl"), data[name].map((row) => JSON.stringify(row)).join("\n"));
  }
  write(path.join(source, "data/spec-timeline.json"), JSON.stringify({ points: [] }));
  write(path.join(source, "docs/structure/07-decisions-from-minutes.md"), "");
  const q = path.join(root, "proposal.json");
  const r = path.join(root, "review.json");
  const u = path.join(root, "original.jsonl");
  const out = path.join(root, "report.json");
  write(q, JSON.stringify(proposal()));
  write(r, JSON.stringify(review([["P-1", "support"]])));
  write(u, data.utteranceText.map((row) => JSON.stringify(row)).join("\n"));
  const invoke = (output = out, originals = ["--utterance-text", u]) => spawnSync(process.execPath,
    [script, "--source", source, "--proposal", q, "--review", r, "--output", output, ...originals], { encoding: "utf8" });
  const success = invoke();
  assert.equal(success.status, 0, success.stderr);
  assert.equal(success.stdout, "");
  assert.equal(success.stderr, "");
  assert.equal(fs.statSync(out).mode & 0o777, 0o600);
  const written = fs.readFileSync(out, "utf8");
  assert.equal(JSON.parse(written).claims[0].status, "supported");
  assert.doesNotMatch(written, /架空|🪴|sample-chat|external/);
  assert.equal(invoke().status, 0);
  assert.equal(invoke(q).stderr.trim(), "statement-precedents: unsafe-output");
  const caseAlias = path.join(root, "PROPOSAL.JSON");
  if (fs.existsSync(caseAlias)) {
    assert.equal(fs.statSync(caseAlias).ino, fs.statSync(q).ino);
    assert.equal(invoke(caseAlias).stderr.trim(), "statement-precedents: unsafe-output");
    assert.deepEqual(JSON.parse(fs.readFileSync(q, "utf8")), proposal());
  } else {
    t.diagnostic("Case-distinct paths on this filesystem name different entries.");
  }
  const linked = path.join(root, "alias");
  fs.symlinkSync(root, linked);
  assert.equal(invoke(path.join(linked, "symlinked.json")).stderr.trim(), "statement-precedents: unsafe-output");
  const linkedFile = path.join(root, "linked.json");
  fs.symlinkSync(out, linkedFile);
  assert.equal(invoke(linkedFile).stderr.trim(), "statement-precedents: unsafe-output");
  const hardLink = path.join(root, "hard-link.json");
  fs.linkSync(out, hardLink);
  assert.equal(invoke(hardLink).stderr.trim(), "statement-precedents: unsafe-output");
  fs.unlinkSync(hardLink);
  fs.mkdirSync(path.join(source, ".git"));
  fs.chmodSync(source, 0o700);
  assert.equal(invoke(path.join(source, "git-output.json")).stderr.trim(), "statement-precedents: unsafe-output");

  const worktree = path.join(root, "test-worktree");
  fs.mkdirSync(worktree);
  const git = (...args) => spawnSync("git", ["-C", worktree, ...args], { encoding: "utf8" });
  assert.equal(git("init", "--quiet").status, 0);
  const local = path.join(worktree, "data", "precedents", "local");
  fs.mkdirSync(local, { recursive: true });
  write(path.join(worktree, ".gitignore"), "/data/precedents/local/\n/private.jsonl\n");
  const properUtterance = path.join(local, "utterances.jsonl");
  const properPoints = path.join(local, "points.jsonl");
  const ignoredElsewhere = path.join(worktree, "private.jsonl");
  const fullPoint = { ...data.points[0], quote: privateText };
  write(properUtterance, fs.readFileSync(u, "utf8"));
  write(properPoints, JSON.stringify(fullPoint));
  write(ignoredElsewhere, fs.readFileSync(u, "utf8"));
  const originals = ["--utterance-text", properUtterance, "--local-points", properPoints];
  assert.equal(invoke(out, originals).status, 0);
  for (const option of ["--utterance-text", "--local-points"]) {
    assert.equal(invoke(out, [option, ignoredElsewhere]).stderr.trim(), "statement-precedents: unsafe-original-input");
  }
  assert.equal(git("add", "-f", "--", path.relative(worktree, properPoints)).status, 0);
  assert.equal(invoke(out, originals).stderr.trim(), "statement-precedents: unsafe-original-input");
  assert.equal(invoke().status, 0);
  write(r, 'broken ' + privateText);
  const failure = invoke();
  assert.equal(failure.status, 1);
  assert.equal(failure.stdout, "");
  assert.equal(failure.stderr.trim(), "statement-precedents: invalid-input");
  assert.equal(fs.readFileSync(out, "utf8"), written);
});
