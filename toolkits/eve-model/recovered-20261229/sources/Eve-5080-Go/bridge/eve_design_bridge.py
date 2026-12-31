"""Convert a local Eve design to a draft accepted by parseEveChatReply."""

import argparse
import json
from pathlib import Path
import sys

AGENT_FIELDS = {"role", "goal", "needs", "expect", "keyword", "quote", "work"}
INPUTS = {
    "request": "依頼文",
    "previous": "依頼文と直前の工程の成果",
    "all": "依頼文とすべての先行工程の成果",
}
WORKS = {"search", "write", "code", "chores", "design"}
# ECMAScript String.prototype.trim whitespace, matching the Web parser.
WEB_WHITESPACE = "\t\n\v\f\r \xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("JSON に同じ項目が複数あります")
        result[key] = value
    return result


def _reject_constant(_value):
    raise ValueError("JSON に無効な数値があります")


def read_json(source):
    return json.loads(
        source, object_pairs_hook=_unique_object, parse_constant=_reject_constant
    )


def _text(value, field, *, empty=False, maximum=None):
    if not isinstance(value, str) or (not empty and not value.strip(WEB_WHITESPACE)):
        raise ValueError(f"{field} は有効な文字列である必要があります")
    try:
        length = len(value.encode("utf-16-le")) // 2
    except UnicodeEncodeError as exc:
        raise ValueError(f"{field} に不正な Unicode が含まれています") from exc
    if maximum is not None and length > maximum:
        raise ValueError(f"{field} は Web の上限（UTF-16 で {maximum}）を超えています")
    return value


def convert_design(request, design):
    """Return an editable Web reply dict from a request and dict or JSON design."""
    _text(request, "依頼文 / plan.input", maximum=300)
    if isinstance(design, str):
        design = read_json(design)
    if not isinstance(design, dict) or set(design) != {"agents"}:
        raise ValueError("設計は agents だけを持つオブジェクトである必要があります")
    agents = design["agents"]
    if not isinstance(agents, list) or not 1 <= len(agents) <= 4:
        raise ValueError("Web の工程数は 1〜4 件です")

    steps, goals, criteria = [], [], []
    roles = set()
    for number, agent in enumerate(agents, 1):
        field = f"agents[{number - 1}]"
        if not isinstance(agent, dict) or set(agent) != AGENT_FIELDS:
            raise ValueError(f"{field} の項目が不足または過剰です")
        role = _text(agent["role"], f"{field}.role", maximum=180)
        role_key = role.strip(WEB_WHITESPACE)
        if role_key in roles:
            raise ValueError(f"{field}.role が重複しています")
        roles.add(role_key)
        goal = _text(agent["goal"], f"{field}.goal")
        expect = _text(agent["expect"], f"{field}.expect")
        keyword = _text(agent["keyword"], f"{field}.keyword", empty=True)
        needs, work, quote = agent["needs"], agent["work"], agent["quote"]
        if not isinstance(needs, str) or needs not in INPUTS or (number == 1 and needs != "request"):
            raise ValueError(f"{field}.needs の依存順に誤りがあります")
        if not isinstance(work, str) or work not in WORKS or type(quote) is not bool:
            raise ValueError(f"{field}.work または quote に誤りがあります")
        if keyword not in request or (quote and (not keyword.strip(WEB_WHITESPACE) or work == "search")):
            raise ValueError(f"{field}.keyword または原文引用の条件に誤りがあります")

        # The Web parser keeps only role, output, and agentId for each step.
        # Keep the local dependency and other metadata as readable draft text.
        keyword_json = json.dumps(keyword, ensure_ascii=False)
        output = (
            f"{goal}\n入力: {INPUTS[needs]}\n"
            f"仕事の種類: {work} / 指定語: {keyword_json} / 原文引用: {'する' if quote else 'しない'}"
        )
        _text(output, f"plan.steps[{number - 1}].output", maximum=180)
        steps.append({"agentId": None, "role": role, "output": output})
        goals.append(f"{number}. {goal}")
        criteria.append(f"{number}. {expect}")

    plan = {
        "name": "Eve の Agent 設計案",
        "summary": "依頼に基づく、編集できる工程案です。",
        "input": request,
        "outcome": _text("\n".join(goals), "plan.outcome", maximum=300),
        "acceptance": _text("\n".join(criteria), "plan.acceptance", maximum=300),
        "steps": steps,
    }
    return {"reply": "依頼に沿って Agent の下書きをまとめました。", "plan": plan}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--request", required=True, type=Path, help="UTF-8 の依頼文ファイル")
    parser.add_argument("design", type=Path, help="UTF-8 の設計 JSON ファイル")
    args = parser.parse_args()
    try:
        result = convert_design(
            args.request.read_bytes().decode("utf-8-sig"),
            args.design.read_bytes().decode("utf-8-sig"),
        )
    except (OSError, ValueError) as exc:
        print(exc, file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
