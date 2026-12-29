"""Check the converter with a local design corpus and the real Web parser."""

import argparse
from copy import deepcopy
import json
from pathlib import Path
import subprocess

from eve_design_bridge import convert_design, read_json

WEB_CHECK = """
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const { parseEveChatReply, evePlanDraft } = await import(pathToFileURL(process.argv[1]));
const rows = JSON.parse(readFileSync(0, 'utf8'));
const dependencies = {
  request: '依頼文',
  previous: '依頼文と直前の工程の成果',
  all: '依頼文とすべての先行工程の成果',
};
let steps = 0, keywords = 0, quotes = 0;
for (const { label, row, converted } of rows) {
  const parsed = parseEveChatReply(JSON.stringify(converted), []);
  assert.deepEqual(parsed, converted, label);
  const { plan } = parsed;
  const { agents } = JSON.parse(row.assistant);
  assert.equal(plan.input, row.user, label);
  assert.equal(plan.steps.length, agents.length, label);
  assert.equal(plan.outcome, agents.map((agent, i) => `${i + 1}. ${agent.goal}`).join('\\n'), label);
  assert.equal(plan.acceptance, agents.map((agent, i) => `${i + 1}. ${agent.expect}`).join('\\n'), label);
  assert.equal(Object.hasOwn(plan, 'hands'), false, label);
  agents.forEach((agent, i) => {
    assert.deepEqual(plan.steps[i], {
      agentId: null,
      role: agent.role,
      output: [
        agent.goal,
        `入力: ${dependencies[agent.needs]}`,
        `仕事の種類: ${agent.work} / 指定語: ${JSON.stringify(agent.keyword)} / 原文引用: ${agent.quote ? 'する' : 'しない'}`,
      ].join('\\n'),
    }, label);
    steps++;
    keywords += Number(agent.keyword !== '');
    quotes += Number(agent.quote);
  });
  const draft = evePlanDraft(plan, [], 'offline');
  assert.deepEqual(draft.manifest.permissions, [], label);
  assert.equal(draft.manifest.sourceUrl, null, label);
  assert.equal(draft.manifest.endpointUrl, null, label);
  assert.equal(draft.rights, false, label);
  for (const text of [plan.input, plan.outcome, plan.acceptance, ...plan.steps.map(step => step.output)]) {
    assert.ok(draft.manifest.guideMarkdown.includes(text), label);
  }
}
console.log(JSON.stringify({ verified: rows.length, steps, keywords, quotes }));
"""


def check_boundaries():
    agent = {
        "role": "係", "goal": "目的", "needs": "request", "expect": "条件",
        "keyword": "語", "quote": True, "work": "chores",
    }
    request = "語"
    good = {"agents": [agent]}
    four = {"agents": [{**agent, "role": f"係{i}"} for i in range(4)]}
    if len(convert_design(request, four)["plan"]["steps"]) != 4:
        raise AssertionError("4 件の有効な工程が保持されませんでした")

    invalid = [
        ("空", request, {"agents": []}),
        ("5 件", request, {"agents": four["agents"] + [agent]}),
        ("不明な項目", request, {**good, "hands": ["earn.sources.read"]}),
        ("重複 JSON キー", request, '{"agents":[],"agents":[]}'),
        ("UTF-16 の上限", "語" + "😀" * 150, good),
        ("空白の依頼文", "\ufeff ", good),
        ("重複する役割", request, {"agents": [agent, deepcopy(agent)]}),
    ]
    for label, patch in [
        ("先行なしの依存", {"needs": "previous"}),
        ("依存の型", {"needs": []}),
        ("不明な仕事", {"work": "unknown"}),
        ("引用の型", {"quote": 1}),
        ("空の引用語", {"keyword": ""}),
        ("依頼にない語", {"keyword": "別"}),
        ("調査と原文引用の混在", {"work": "search"}),
        ("出力の上限", {"goal": "😀" * 90}),
        ("受入条件の上限", {"expect": "目" * 300}),
        ("不正 Unicode", {"goal": "\ud800"}),
        ("候補 ID の追加", {"agentId": "invented"}),
    ]:
        invalid.append((label, request, {"agents": [{**agent, **patch}]}))
    for label, request, design in invalid:
        try:
            convert_design(request, design)
        except ValueError:
            continue
        raise AssertionError(f"不正な設計が検査を通過しました: {label}")
    return len(invalid)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path, help="design_train.jsonl と design_eval.jsonl のある場所")
    parser.add_argument("web", type=Path, help="Web の lib/eve-chat.ts を含むチェックアウト")
    args = parser.parse_args()
    stats = {}
    rows = []
    for split in ("train", "eval"):
        path = args.data / f"design_{split}.jsonl"
        stats[split] = 0
        with path.open(encoding="utf-8-sig") as file:
            for number, line in enumerate(file, 1):
                label = f"{path.name}:{number}"
                try:
                    row = read_json(line)
                    converted = convert_design(row["user"], row["assistant"])
                except (KeyError, TypeError, ValueError) as exc:
                    raise ValueError(f"{label}: {exc}") from exc
                rows.append({"label": label, "row": row, "converted": converted})
                stats[split] += 1
        if not stats[split]:
            raise ValueError(f"{path.name} に検査例がありません")

    invalid = check_boundaries()
    module = (args.web / "lib" / "eve-chat.ts").resolve(strict=True)
    result = subprocess.run(
        ["node", "--experimental-strip-types", "--input-type=module", "-e", WEB_CHECK, str(module)],
        input=json.dumps(rows, ensure_ascii=False),
        encoding="utf-8",
        stdout=subprocess.PIPE,
        check=True,
    )
    print(json.dumps({**stats, **json.loads(result.stdout), "invalid_rejected": invalid}))


if __name__ == "__main__":
    main()
