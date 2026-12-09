"""モデル（または専門家の群れ）を、3 分野の評価用の問いで採点する。

1 問ごとに 1 行の JSON を書く: id, domain, route, pred, answer, correct, confidence, new_tokens, seconds。
これを swarm_report.py が組み合わせて、「群れ」と「大きい 1 体」を比べる。

使い方:
  # 1 体だけ（土台そのまま、または大きいモデル）
  python evaluate.py --model Qwen/Qwen2.5-1.5B-Instruct --out work/eve-swarm/eval/general15.jsonl
  # 群れ: 振り分け役が選んだ専門家（差分）を、同じ土台に付け替えながら答える
  python evaluate.py --swarm work/eve-swarm/runs --router work/eve-swarm/router.pkl --out work/eve-swarm/eval/swarm.jsonl
"""
from __future__ import annotations

import argparse
import json
import math
import os
import pickle
import time
from pathlib import Path

import torch

from domains import LETTERS, SPECS, chat_ids, extract_number, load_domain

BASE = "Qwen/Qwen2.5-0.5B-Instruct"
N_EVAL = {"math": 60, "ja_common": 200, "medical": 200}


def same_number(a: str | None, b: str) -> bool:
    if a is None:
        return False
    try:
        return math.isclose(float(a), float(b), rel_tol=0, abs_tol=1e-6)
    except ValueError:
        return a.strip() == b.strip()


@torch.inference_mode()
def answer_mcq(model, tok, item):
    ids, _ = chat_ids(tok, item.prompt)
    logits = model(input_ids=torch.tensor([ids])).logits[0, -1].float()
    letter_ids = [tok.convert_tokens_to_ids(l) for l in LETTERS[: item.choices]]
    probs = torch.softmax(logits[letter_ids], dim=-1)
    k = int(torch.argmax(probs))
    return LETTERS[k], float(probs[k]), 0


@torch.inference_mode()
def answer_gen(model, tok, item, max_new: int):
    ids, _ = chat_ids(tok, item.prompt)
    x = torch.tensor([ids])
    out = model.generate(input_ids=x, attention_mask=torch.ones_like(x), max_new_tokens=max_new, do_sample=False,
                         output_scores=True, return_dict_in_generate=True, pad_token_id=tok.eos_token_id)
    new = out.sequences[0, len(ids):]
    logps = [torch.log_softmax(s[0].float(), -1)[t].item() for s, t in zip(out.scores, new)]
    text = tok.decode(new, skip_special_tokens=True)
    conf = math.exp(sum(logps) / max(1, len(logps)))  # 1 token あたりの平均確率（幾何平均）
    return extract_number(text), conf, len(new)


def eval_items(n_eval: dict[str, int]):
    items = []
    for name in SPECS:
        if n_eval.get(name, 0) > 0:
            items += load_domain(name, n_train=0, n_eval=n_eval[name]).items["eval"]
    return items


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=BASE)
    ap.add_argument("--adapter", help="1 つの差分だけを付けて全部を答える（分野をまたぐ試験用）")
    ap.add_argument("--swarm", help="runs のフォルダ（分野名/adapter を全部読む）")
    ap.add_argument("--router", help="router.pkl（--swarm の時に必要）")
    ap.add_argument("--oracle-route", action="store_true", help="振り分けを正解の分野にする（振り分けの誤りを除いた上限）")
    ap.add_argument("--out", required=True)
    ap.add_argument("--max-new", type=int, default=320)
    ap.add_argument("--threads", type=int, default=os.cpu_count() or 2)
    ap.add_argument("--limit", type=int, default=0, help="各分野の問い数を減らす（試運転用）")
    ap.add_argument("--domains", default=",".join(N_EVAL), help="採点する分野（カンマ区切り）")
    args = ap.parse_args()

    from transformers import AutoModelForCausalLM, AutoTokenizer

    torch.set_num_threads(args.threads)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    done = set()
    if out.exists():  # 途中から続ける（同じ問いを 2 回数えない）
        done = {json.loads(l)["id"] for l in out.read_text(encoding="utf-8").splitlines() if l.strip()}

    tok = AutoTokenizer.from_pretrained(args.model)
    model = AutoModelForCausalLM.from_pretrained(args.model, dtype=torch.bfloat16)
    router = None
    adapters: list[str] = []
    if args.adapter or args.swarm:
        from peft import PeftModel

        if args.adapter:
            model = PeftModel.from_pretrained(model, args.adapter, adapter_name="only")
        else:
            runs = sorted(p.parent.name for p in Path(args.swarm).glob("*/adapter"))
            for i, name in enumerate(runs):
                path = Path(args.swarm) / name / "adapter"
                if i == 0:
                    model = PeftModel.from_pretrained(model, path, adapter_name=name)
                else:
                    model.load_adapter(path, adapter_name=name)
            adapters = runs
            if not args.oracle_route:
                with open(args.router, "rb") as f:
                    router = pickle.load(f)
    model.eval()

    wanted = set(args.domains.split(","))
    n_eval = {k: ((min(v, args.limit) if args.limit else v) if k in wanted else 0) for k, v in N_EVAL.items()}
    items = [i for i in eval_items(n_eval) if i.id not in done]
    print(f"{len(items)} 問を採点します（済み {len(done)}）。adapters={adapters}", flush=True)
    with out.open("a", encoding="utf-8") as f:
        for n, item in enumerate(items, 1):
            route, route_conf, switch_ms = None, None, 0.0
            if adapters:
                if router is not None:
                    probs = router.predict_proba([item.question])[0]
                    k = int(probs.argmax())
                    route, route_conf = str(router.classes_[k]), float(probs[k])
                else:
                    route, route_conf = item.domain, 1.0
                if route not in adapters:
                    route = adapters[0]
                t0 = time.perf_counter()
                model.set_adapter(route)
                switch_ms = (time.perf_counter() - t0) * 1000
            t = time.perf_counter()
            # 選ばれた専門家の分野の答え方で答える（問いの文は同じ）
            if item.choices:
                pred, conf, new = answer_mcq(model, tok, item)
                correct = pred == item.answer
            else:
                pred, conf, new = answer_gen(model, tok, item, args.max_new)
                correct = same_number(pred, item.answer)
            row = {"id": item.id, "domain": item.domain, "route": route, "route_conf": route_conf, "pred": pred, "answer": item.answer,
                   "correct": bool(correct), "confidence": round(conf, 6), "new_tokens": new,
                   "seconds": round(time.perf_counter() - t, 3), "switch_ms": round(switch_ms, 3)}
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
            f.flush()
            if n % 20 == 0:
                print(f"{n}/{len(items)}", flush=True)


if __name__ == "__main__":
    main()
