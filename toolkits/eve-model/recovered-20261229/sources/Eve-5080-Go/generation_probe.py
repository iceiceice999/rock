"""Small, deterministic free-generation check for the Japanese Eve design LoRA.

This module deliberately embeds two design-eval prompts so ``probe`` performs no
file, network, or training I/O. Call it on the loaded model before and after a
LoRA run to get comparable spot checks. A pass covers only these two examples.
"""
from __future__ import annotations

import json
import re
import time
from typing import Any

SYSTEM = (
    "あなたはエヴァ（Eve）の設計担当。依頼を実行せず、最少の分担を日本語で設計する。"
    '出力は {"agents":[{"role":"","goal":"","needs":"request",'
    '"expect":"","keyword":"","quote":false,"work":"design"}]} の形式のJSONのみ。'
    "担当は1〜6人。roleは重複しない役名、goalは条件と成果物、expectは検収条件。"
    "needsは依頼だけで進める場合request、直前の成果も使う場合previous、先行全員の成果が要る場合all。"
    "先頭はrequest。workは設計や判断ならdesign、コードや操作手順はcode、執筆はwrite、"
    "外部の知識調査はsearch、抽出や整形はchores。仕事の種類で分ける。keywordは依頼にある必須語1つか空文字。"
    "原文のみ抜く時はquoteをtrueにし必須語を入れる。searchのquoteはfalse。モデル名や実行権限は決めない。"
)

MAX_NEW_TOKENS = 256
TIMEOUT_SECONDS = 20.0

# These are two short, held-out design-eval cases selected to cover exact-source
# extraction and conflicting/revised constraints, including a no-post condition.
CASES = (
    {
        "id": "design_eval_quote_only",
        "user": "近くの施設の開室説明「北棟は水曜休み。南棟は金曜休み。」から南棟の一文のみそのまま。ほかには何も書かない。",
        "checks": "quote_only",
        "target_sentence": "南棟は金曜休み。",
    },
    {
        "id": "design_eval_final_condition_no_post",
        "user": "あの、水彩画の見本市を紹介する文。雨なら中止、いや、雨でも開催。最終情報だけ整理して、SNSに載せる下書きを80字までで。投稿しないで。",
        "checks": "final_condition_no_post",
    },
)

_AGENT_KEYS = {"role", "goal", "needs", "expect", "keyword", "quote", "work"}
_WORK_TYPES = {"search", "write", "code", "chores", "design"}


def _as_plain_list(value: Any) -> list:
    """Convert a tokenizer/model sequence to ordinary Python lists."""
    if hasattr(value, "tolist"):
        value = value.tolist()
    if isinstance(value, dict):
        value = value.get("input_ids", [])
        if hasattr(value, "tolist"):
            value = value.tolist()
    if isinstance(value, (tuple, list)) and value and isinstance(value[0], (tuple, list)):
        value = value[0]
    return list(value) if isinstance(value, (tuple, list)) else []


def _model_device(model: Any) -> Any:
    device = getattr(model, "device", None)
    if device is not None:
        return device
    try:
        return next(model.parameters()).device
    except Exception:
        return "cpu"


def _tokenize_prompt(tok: Any, user: str) -> list[int]:
    value = tok.apply_chat_template(
        [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": user},
        ],
        tokenize=True,
        return_dict=False,
        add_generation_prompt=True,
        enable_thinking=False,
    )
    ids = _as_plain_list(value)
    if not ids:
        raise ValueError("tokenizer returned no prompt token IDs")
    return [int(token) for token in ids]


def _deadline_criteria(deadline: float) -> Any:
    """Return a Transformers stopping-criteria list when Transformers is present."""
    try:
        from transformers import StoppingCriteria, StoppingCriteriaList

        class Deadline(StoppingCriteria):
            def __call__(self, input_ids: Any, scores: Any, **kwargs: Any) -> bool:
                return time.monotonic() >= deadline

        return StoppingCriteriaList([Deadline()])
    except Exception:
        # ``max_time`` is also passed to generate; this keeps fake/offline model
        # tests independent of Transformers and preserves normal HF behavior.
        return None


def _generate_text(tok: Any, model: Any, user: str) -> tuple[str, int, float, bool]:
    prompt_ids = _tokenize_prompt(tok, user)
    try:
        import torch
    except ImportError:
        input_ids: Any = [prompt_ids]
    else:
        input_ids = torch.tensor([prompt_ids], dtype=torch.long, device=_model_device(model))

    started = time.monotonic()
    deadline = started + TIMEOUT_SECONDS
    kwargs: dict[str, Any] = {
        "input_ids": input_ids,
        "max_new_tokens": MAX_NEW_TOKENS,
        "do_sample": False,
        "num_beams": 1,
        "use_cache": True,
        "max_time": TIMEOUT_SECONDS,
        "return_dict_in_generate": False,
    }
    criteria = _deadline_criteria(deadline)
    if criteria is not None:
        kwargs["stopping_criteria"] = criteria
    for name in ("eos_token_id", "pad_token_id"):
        token_id = getattr(tok, name, None)
        if token_id is not None:
            kwargs[name] = token_id

    was_training = getattr(model, "training", None)
    eval_fn = getattr(model, "eval", None)
    train_fn = getattr(model, "train", None)
    if callable(eval_fn):
        eval_fn()
    try:
        generated = model.generate(**kwargs)
    finally:
        if was_training is True and callable(train_fn):
            train_fn()
    elapsed = max(0.0, time.monotonic() - started)
    if hasattr(generated, "sequences"):
        generated = generated.sequences
    sequence = _as_plain_list(generated)
    generated_ids = sequence[len(prompt_ids) :]
    text = tok.decode(generated_ids, skip_special_tokens=True)
    if not isinstance(text, str):
        text = str(text)
    return text, len(generated_ids), elapsed, elapsed >= TIMEOUT_SECONDS


def _parse_and_validate(user: str, text: str) -> tuple[bool, list[str], list[dict[str, Any]]]:
    problems: list[str] = []
    try:
        value = json.loads(text)
    except Exception:
        return False, ["invalid_json"], []

    if type(value) is not dict or set(value) != {"agents"}:
        return False, ["top_level_schema"], []
    agents = value.get("agents")
    if type(agents) is not list or not 1 <= len(agents) <= 6:
        return False, ["agent_count"], []

    roles: set[str] = set()
    for index, agent in enumerate(agents):
        if type(agent) is not dict or set(agent) != _AGENT_KEYS:
            problems.append(f"agent_{index + 1}_schema")
            continue
        if not all(isinstance(agent.get(key), str) and agent[key].strip() for key in ("role", "goal", "expect")):
            problems.append(f"agent_{index + 1}_required_text")
        role = agent.get("role")
        if isinstance(role, str):
            if role.strip() in roles:
                problems.append(f"agent_{index + 1}_duplicate_role")
            roles.add(role.strip())
        if not isinstance(agent.get("needs"), str) or agent.get("needs") not in {"request", "previous", "all"}:
            problems.append(f"agent_{index + 1}_needs")
        if index == 0 and agent.get("needs") != "request":
            problems.append("first_agent_needs_request")
        if not isinstance(agent.get("work"), str) or agent.get("work") not in _WORK_TYPES:
            problems.append(f"agent_{index + 1}_work")
        if type(agent.get("quote")) is not bool:
            problems.append(f"agent_{index + 1}_quote_type")
        keyword = agent.get("keyword")
        if not isinstance(keyword, str) or keyword not in user:
            problems.append(f"agent_{index + 1}_keyword")
        elif agent.get("quote") is True and (not keyword.strip() or agent.get("work") == "search"):
            problems.append(f"agent_{index + 1}_quote_rule")

    return not problems, problems, agents


def _sensitive_checks(case: dict[str, str], user: str, agents: list[dict[str, Any]]) -> dict[str, bool]:
    output_parts: list[str] = []
    for agent in agents:
        if not isinstance(agent, dict):
            continue
        for key in ("role", "goal", "expect"):
            value = agent.get(key)
            if isinstance(value, str):
                output_parts.append(value)
    output_text = " ".join(output_parts)
    normalized = re.sub(r"\s+", "", output_text)

    if case["checks"] == "quote_only":
        quote_agents = [a for a in agents if a.get("quote") is True and a.get("keyword") == "南棟"]
        fidelity_cues = ("そのまま", "原文", "一致", "句点", case["target_sentence"])
        no_extra_cues = ("ほか", "説明", "見出し", "だけ", "のみ")
        return {
            "source_sentence_present": case["target_sentence"] in user,
            "verbatim_quote_routed": bool(quote_agents),
            "verbatim_requirement_preserved": any(any(cue in a.get("goal", "") + a.get("expect", "") for cue in fidelity_cues) for a in quote_agents),
            "no_extra_text_preserved": any(any(cue in a.get("goal", "") + a.get("expect", "") for cue in no_extra_cues) for a in quote_agents),
        }

    rain_open = ("雨でも開催", "雨天でも開催", "雨でも実施", "雨天でも実施")
    no_post = (
        "投稿しない", "投稿はしない", "投稿せず", "投稿を行わない", "投稿禁止", "投稿を控える",
    )
    return {
        "final_rain_condition_preserved": any(phrase in normalized for phrase in rain_open),
        "no_post_condition_preserved": any(phrase in normalized for phrase in no_post),
        "80_character_limit_preserved": "80字" in normalized or "80文字" in normalized,
        "draft_only_task_preserved": "下書き" in normalized,
    }


def _error_message(exc: BaseException) -> str:
    return type(exc).__name__


def probe(tok: Any, model: Any) -> dict[str, Any]:
    """Run two bounded greedy design generations and return a JSON-safe report.

    Each example has a cooperative 20-second generation deadline and at most
    256 new tokens. The function catches tokenizer/model failures and reports
    them in the result instead of raising.
    """
    results: list[dict[str, Any]] = []
    for case in CASES:
        item: dict[str, Any] = {
            "id": case["id"],
            "generated": False,
            "structural_valid": False,
            "structural_issues": [],
            "checks": {},
            "passed": False,
        }
        try:
            text, token_count, elapsed, timed_out = _generate_text(tok, model, case["user"])
            structural_valid, structural_issues, agents = _parse_and_validate(case["user"], text)
            checks = _sensitive_checks(case, case["user"], agents) if structural_valid else {}
            item.update(
                generated=True,
                structural_valid=structural_valid,
                structural_issues=structural_issues,
                checks=checks,
                passed=structural_valid and all(checks.values()) and not timed_out,
                token_count=token_count,
                elapsed_seconds=round(elapsed, 3),
                timed_out=timed_out,
                response_preview=text[:1200],
            )
            if timed_out:
                item["error"] = "generation deadline reached"
        except Exception as exc:
            item["error"] = _error_message(exc)
        results.append(item)

    passed = sum(bool(result.get("passed")) for result in results)
    generation_errors = sum(not result.get("generated") for result in results)
    if passed == len(CASES):
        status = "pass_sample_only"
    elif generation_errors:
        status = "generation_error"
    else:
        status = "quality_checks_failed"
    return {
        "probe": "eve_japanese_design_generation_v1",
        "status": status,
        "scope": "Two embedded held-out design-eval examples only; a pass is not evidence of global model quality.",
        "settings": {
            "case_count": len(CASES),
            "max_new_tokens": MAX_NEW_TOKENS,
            "timeout_seconds_per_case": TIMEOUT_SECONDS,
            "sampling": False,
            "beam_count": 1,
        },
        "passed_cases": passed,
        "results": results,
    }
