"""Eve swarm の分野（domain）の定義。

分野ごとに、学習用と評価用の問いを、決まった乱数で同じように取り出す。
評価用は学習用と別の split から取り、同じ問いが両方に入らないようにする。

分野は 3 つ（どれも自動で採点できる、公開の利用条件のデータ）:
- math       … GSM8K（MIT）。答えは最後の数。文章を生成して採点する。
- ja_common  … JCommonsenseQA（CC BY-SA 4.0）。5 択。記号の確率で採点する。
- medical    … MedMCQA（Apache-2.0）。4 択。記号の確率で採点する。
"""
from __future__ import annotations

import random
import re
from dataclasses import dataclass, field

LETTERS = "ABCDE"
SEED = 20261209


@dataclass(frozen=True)
class Item:
    id: str
    domain: str
    question: str          # 振り分け役が見る文（問いの本文だけ）
    prompt: str            # モデルに渡す user の文
    answer: str            # 正解（記号 or 数）
    choices: int = 0       # 選択肢の数（0 = 生成して採点）
    target: str = ""       # 学習の時に assistant が言う文


@dataclass
class Domain:
    name: str
    label_ja: str
    kind: str  # "mcq" or "gen"
    items: dict[str, list[Item]] = field(default_factory=dict)


def _mcq_prompt(question: str, options: list[str], lang: str) -> str:
    lines = [question.strip(), ""]
    for letter, option in zip(LETTERS, options):
        lines.append(f"{letter}. {str(option).strip()}")
    lines.append("")
    lines.append("記号だけで答えてください。" if lang == "ja" else "Reply with only the letter.")
    return "\n".join(lines)


_NUM = re.compile(r"-?\d[\d,]*\.?\d*")


def extract_number(text: str) -> str | None:
    """文章の最後の数を取り出す（カンマと末尾の点を外す）。"""
    if "####" in text:
        text = text.split("####")[-1]
    found = _NUM.findall(text)
    if not found:
        return None
    value = found[-1].replace(",", "").rstrip(".")
    if value.endswith(".0"):
        value = value[:-2]
    return value


def _gsm_target(solution: str) -> str:
    body, _, final = solution.partition("####")
    body = re.sub(r"<<[^>]*>>", "", body).strip()
    return f"{body}\nThe answer is {final.strip()}."


def _math(ds, split: str) -> list[Item]:
    out = []
    for i, row in enumerate(ds[split]):
        prompt = row["question"].strip() + "\n\nSolve step by step, then finish with 'The answer is N.'"
        out.append(Item(f"math-{split}-{i}", "math", row["question"], prompt, extract_number(row["answer"]) or "", 0, _gsm_target(row["answer"])))
    return out


def _jcqa(ds, split: str) -> list[Item]:
    out = []
    for row in ds[split]:
        options = [row[f"choice{k}"] for k in range(5)]
        letter = LETTERS[int(row["label"])]
        out.append(Item(f"ja-{split}-{row['q_id']}", "ja_common", row["question"], _mcq_prompt(row["question"], options, "ja"), letter, 5, letter))
    return out


def _medmcqa(ds, split: str) -> list[Item]:
    out = []
    for row in ds[split]:
        if row["choice_type"] != "single":
            continue
        options = [row["opa"], row["opb"], row["opc"], row["opd"]]
        letter = LETTERS[int(row["cop"])]
        out.append(Item(f"med-{split}-{row['id']}", "medical", row["question"], _mcq_prompt(row["question"], options, "en"), letter, 4, letter))
    return out


SPECS = {
    # name: (dataset id, config, train split, eval split, builder, label, kind)
    "math": ("openai/gsm8k", "main", "train", "test", _math, "数学の文章題", "gen"),
    "ja_common": ("sbintuitions/JCommonsenseQA", None, "train", "validation", _jcqa, "日本語の常識", "mcq"),
    "medical": ("openlifescienceai/medmcqa", None, "train", "validation", _medmcqa, "医療の知識", "mcq"),
}


def sample(items: list[Item], n: int, seed: int = SEED) -> list[Item]:
    rng = random.Random(seed)
    pool = list(items)
    rng.shuffle(pool)
    return pool[:n]


def load_domain(name: str, n_train: int, n_eval: int) -> Domain:
    from datasets import load_dataset

    ds_id, config, train_split, eval_split, build, label, kind = SPECS[name]
    ds = load_dataset(ds_id, config) if config else load_dataset(ds_id)
    domain = Domain(name, label, kind)
    domain.items["train"] = sample(build(ds, train_split), n_train)
    domain.items["eval"] = sample(build(ds, eval_split), n_eval, SEED + 1)
    return domain


def chat_ids(tokenizer, prompt: str, answer: str | None = None):
    """chat の型に入れた token 列。answer があれば assistant の答えまで含める。"""
    messages = [{"role": "user", "content": prompt}]
    prefix = tokenizer.apply_chat_template(messages, add_generation_prompt=True, tokenize=False)
    prefix_ids = tokenizer(prefix, add_special_tokens=False)["input_ids"]
    if answer is None:
        return prefix_ids, []
    answer_ids = tokenizer(answer + "<|im_end|>", add_special_tokens=False)["input_ids"]
    return prefix_ids, answer_ids
