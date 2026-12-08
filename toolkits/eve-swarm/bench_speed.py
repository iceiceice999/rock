"""重さを測る: 読み込んだ時のメモリー、文章を作る速さ、差分の付け替えにかかる時間。

使い方:
  python bench_speed.py --runs work/eve-swarm/runs --out work/eve-swarm/speed.json

各モデルを別のプロセスで測る（前のモデルのメモリーが残らないように）。
"""
from __future__ import annotations

import argparse
import json
import os
import resource
import subprocess
import sys
import time
from pathlib import Path

PROMPT = "Explain in three sentences why regular exercise helps sleep."


def child(model_id: str, adapters_dir: str | None, new_tokens: int) -> dict:
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    torch.set_num_threads(os.cpu_count() or 2)
    rss0 = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    tok = AutoTokenizer.from_pretrained(model_id)
    model = AutoModelForCausalLM.from_pretrained(model_id, dtype=torch.bfloat16)
    params = sum(p.numel() for p in model.parameters())
    switch = []
    if adapters_dir:
        from peft import PeftModel

        names = sorted(p.parent.name for p in Path(adapters_dir).glob("*/adapter"))
        for i, n in enumerate(names):
            path = Path(adapters_dir) / n / "adapter"
            if i == 0:
                model = PeftModel.from_pretrained(model, path, adapter_name=n)
            else:
                model.load_adapter(path, adapter_name=n)  # 返り値はモデルではないので、代入しない
        for _ in range(5):
            for n in names:
                t = time.perf_counter()
                model.set_adapter(n)
                switch.append((time.perf_counter() - t) * 1000)
    model.eval()
    ids = tok.apply_chat_template([{"role": "user", "content": PROMPT}], add_generation_prompt=True, return_tensors="pt")
    ids = ids["input_ids"] if not torch.is_tensor(ids) else ids
    with torch.inference_mode():
        model.generate(input_ids=ids, max_new_tokens=8, do_sample=False)  # 温める
        t = time.perf_counter()
        out = model.generate(input_ids=ids, attention_mask=torch.ones_like(ids), max_new_tokens=new_tokens, min_new_tokens=new_tokens, do_sample=False)
        dt = time.perf_counter() - t
    n = out.shape[1] - ids.shape[1]
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return {"model": model_id, "adapters": adapters_dir is not None, "params": params, "weights_bytes_bf16": params * 2,
            "peak_rss_mb": round(rss / 1024), "load_rss_delta_mb": round((rss - rss0) / 1024),
            "tokens_per_second": round(n / dt, 2), "new_tokens": n,
            "adapter_switch_ms_mean": round(sum(switch) / len(switch), 3) if switch else None}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs")
    ap.add_argument("--out", required=True)
    ap.add_argument("--new-tokens", type=int, default=96)
    ap.add_argument("--child", nargs=2)
    args = ap.parse_args()
    if args.child:
        model_id, adapters = args.child
        print(json.dumps(child(model_id, None if adapters == "-" else adapters, args.new_tokens)))
        return
    results = []
    for model_id, adapters in [("Qwen/Qwen2.5-0.5B-Instruct", "-"), ("Qwen/Qwen2.5-0.5B-Instruct", args.runs or "-"), ("Qwen/Qwen2.5-1.5B-Instruct", "-")]:
        r = subprocess.run([sys.executable, __file__, "--out", args.out, "--new-tokens", str(args.new_tokens), "--child", model_id, adapters],
                           capture_output=True, text=True)
        if r.returncode != 0:  # 子のエラーを隠さない
            sys.exit(f"{model_id} adapters={adapters} で失敗しました:\n{r.stderr[-3000:]}")
        results.append(json.loads(r.stdout.strip().splitlines()[-1]))
        print(results[-1], flush=True)
    adapter_bytes = {p.parent.parent.name: sum(f.stat().st_size for f in p.parent.glob("*.safetensors")) for p in Path(args.runs or ".").glob("*/adapter/adapter_config.json")}
    Path(args.out).write_text(json.dumps({"schema": "eve-swarm-speed/1", "cpu_threads": os.cpu_count(), "results": results, "adapter_bytes": adapter_bytes}, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
