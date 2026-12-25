"""手順 3: かたまりごとに、手元のモデルに 1 回だけ答えさせる（温度 0 と同じ。外の API は呼ばない）。

  python generate.py --in work/eve-cooling/chunks.jsonl --split eval --source part --out work/eve-cooling/replies/base-eval.jsonl
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

BASE = "Qwen/Qwen2.5-0.5B-Instruct"


def key(row: dict) -> tuple:
    return row["doc"], row["source"], row["index"]


def finished(out: Path) -> set[tuple]:
    """もう書いてある行。最後の行が途中で切れていれば、その行を捨てる。"""
    if not out.exists():
        return set()
    done, good = set(), []
    for line in out.read_text(encoding="utf-8").splitlines():
        try:
            done.add(key(json.loads(line)))
        except (json.JSONDecodeError, KeyError):
            continue
        good.append(line + "\n")
    out.write_text("".join(good), encoding="utf-8")
    return done


def pending(rows: list[dict], split: str, source: str, done: set[tuple]) -> list[dict]:
    return [r for r in rows if r["split"] == split and source in ("all", r["source"]) and key(r) not in done]


def run(rows: list[dict], split: str, source: str, out: Path, answer) -> int:
    """answer(row) -> (返事, 新しいトークンの数)。1 行ごとに書き出すので、途中から続けられる。"""
    todo = pending(rows, split, source, finished(out))
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "a", encoding="utf-8") as f:
        for n, row in enumerate(todo, 1):
            started = time.time()
            reply, new_tokens = answer(row)
            seconds = round(time.time() - started, 2)
            f.write(json.dumps({**{k: row[k] for k in ("doc", "split", "source", "index")}, "reply": reply, "seconds": seconds, "newTokens": new_tokens}, ensure_ascii=False) + "\n")
            f.flush()
            print(f"{n}/{len(todo)} {seconds}s {new_tokens} tokens", flush=True)
    return len(todo)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=BASE)
    ap.add_argument("--adapter")
    ap.add_argument("--in", dest="input", required=True)
    ap.add_argument("--split", choices=["train", "eval"], required=True)
    ap.add_argument("--source", choices=["part", "slice", "all"], default="all")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    device, dtype = ("mps", torch.float16) if torch.backends.mps.is_available() else ("cpu", torch.bfloat16)
    tok = AutoTokenizer.from_pretrained(args.model)
    model = AutoModelForCausalLM.from_pretrained(args.model, dtype=dtype)
    if args.adapter:
        from peft import PeftModel

        model = PeftModel.from_pretrained(model, args.adapter)
    model = model.to(device).eval()

    def answer(row: dict) -> tuple[str, int]:
        messages = [{"role": "system", "content": row["system"]}, {"role": "user", "content": row["user"]}]
        prompt = tok.apply_chat_template(messages, add_generation_prompt=True, tokenize=False)
        x = tok(prompt, add_special_tokens=False, return_tensors="pt").to(device)
        with torch.inference_mode():
            y = model.generate(**x, do_sample=False, temperature=None, top_p=None, top_k=None, max_new_tokens=row["maxTokens"])
        new = y[0][x["input_ids"].shape[1]:]
        return tok.decode(new, skip_special_tokens=True), len(new)

    rows = [json.loads(line) for line in Path(args.input).read_text(encoding="utf-8").splitlines() if line]
    run(rows, args.split, args.source, Path(args.out), answer)


if __name__ == "__main__":
    main()
