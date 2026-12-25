"""手順 5: 部品の 1 つの段のための差分（共有の土台モデルに足す LoRA）を学習する。

toolkits/eve-swarm/train_specialist.py を写した物。違うのは、問いを --train の JSONL から読む事、
--max-len の既定と長すぎる例を切らずに飛ばす事、card.json の domain の 3 つだけ。

使い方:
  python train_step.py --train work/eve-cooling/train.jsonl --out work/eve-cooling/runs/terms-step --steps 600

- 土台モデルの重みは変えない。保存するのは差分（数十 MB）と、学習の記録（card.json）だけ。
- 損失は assistant の答えの部分だけで取る（問いの部分は覚えさせない）。
- 1 回に 1 問（メモリーが小さい機械でも動く）。勾配は accum 問ぶん溜めてから更新する。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
import time
from pathlib import Path

import torch

BASE = "Qwen/Qwen2.5-0.5B-Instruct"
DOMAIN = "step:eve-part:terms-reader"
SEED = 20261209
TARGETS = ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]


def sha256_dir(path: Path) -> str:
    h = hashlib.sha256()
    for f in sorted(path.glob("*.safetensors")):
        h.update(f.read_bytes())
    return h.hexdigest()


def load_items(path: Path, steps: int) -> list[dict]:
    """学習に使う例を steps 個ならべる（足りなければ、並べ替えて繰り返す）。steps は 600 か例の数の 3 倍の小さい方まで。"""
    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]
    rng, items = random.Random(SEED), []
    while rows and len(items) < min(steps, len(rows) * 3):
        rng.shuffle(rows)
        items += rows
    return items[:min(steps, len(rows) * 3)]


def chat_ids(tokenizer, item: dict) -> tuple[list[int], list[int]]:
    messages = [{"role": "system", "content": item["system"]}, {"role": "user", "content": item["user"]}]
    prefix = tokenizer.apply_chat_template(messages, add_generation_prompt=True, tokenize=False)
    return (tokenizer(prefix, add_special_tokens=False)["input_ids"],
            tokenizer(item["assistant"] + "<|im_end|>", add_special_tokens=False)["input_ids"])


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--train", required=True, help="make_train.mjs が書いた JSONL")
    ap.add_argument("--out", required=True)
    ap.add_argument("--base", default=BASE)
    ap.add_argument("--steps", type=int, default=600, help="学習に使う問いの数（1 問 = 1 歩）")
    ap.add_argument("--accum", type=int, default=4)
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--rank", type=int, default=16)
    ap.add_argument("--max-len", type=int, default=3072)
    ap.add_argument("--threads", type=int, default=os.cpu_count() or 2)
    args = ap.parse_args()

    out = Path(args.out)
    if out.exists() and any(out.iterdir()):
        raise SystemExit(f"{out} はもう中身があります。新しい場所を指定してください（上書きしません）。")
    out.mkdir(parents=True, exist_ok=True)

    from peft import LoraConfig, get_peft_model
    from transformers import AutoModelForCausalLM, AutoTokenizer

    torch.manual_seed(SEED)
    random.seed(SEED)
    torch.set_num_threads(args.threads)
    tok = AutoTokenizer.from_pretrained(args.base)
    model = AutoModelForCausalLM.from_pretrained(args.base, dtype=torch.float32)
    model.gradient_checkpointing_enable()
    model.enable_input_require_grads()
    model = get_peft_model(model, LoraConfig(r=args.rank, lora_alpha=args.rank * 2, lora_dropout=0.05, target_modules=TARGETS, task_type="CAUSAL_LM"))
    trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)

    items = load_items(Path(args.train), args.steps)
    opt = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=args.lr, weight_decay=0.0)
    updates = max(1, len(items) // args.accum)
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda u: min(1.0, (u + 1) / 5) * max(0.0, 1 - u / updates))

    model.train()
    losses, skipped, started = [], 0, time.time()
    log = open(out / "train.log", "w", encoding="utf-8")
    for step, item in enumerate(items, 1):
        p_ids, a_ids = chat_ids(tok, item)
        ids = p_ids + a_ids
        if len(ids) > args.max_len:
            skipped += 1
            continue
        x = torch.tensor([ids])
        labels = torch.tensor([[-100] * len(p_ids) + ids[len(p_ids):]])
        loss = model(input_ids=x, labels=labels).loss / args.accum
        if not torch.isfinite(loss):
            raise SystemExit(f"損失が有限ではありません（{step} 問目）。止めます。")
        loss.backward()
        losses.append(loss.item() * args.accum)
        if step % args.accum == 0:
            torch.nn.utils.clip_grad_norm_([p for p in model.parameters() if p.requires_grad], 1.0)
            opt.step()
            sched.step()
            opt.zero_grad()
        if step % 20 == 0:
            recent = sum(losses[-20:]) / len(losses[-20:])
            line = f"step {step}/{len(items)} loss(20) {recent:.4f} elapsed {time.time() - started:.0f}s"
            print(line, flush=True)
            log.write(line + "\n")
            log.flush()

    model.save_pretrained(out / "adapter")
    first = sum(losses[:40]) / max(1, len(losses[:40]))
    last = sum(losses[-40:]) / max(1, len(losses[-40:]))
    card = {
        "schema": "eve-swarm-specialist/1",
        "domain": DOMAIN,
        "label_ja": "規約を読む段",
        "base": args.base,
        "adapter_sha256": sha256_dir(out / "adapter"),
        "adapter_bytes": sum(f.stat().st_size for f in (out / "adapter").glob("*.safetensors")),
        "trainable_params": trainable,
        "rank": args.rank,
        "questions_seen": len(items) - skipped,
        "skipped": skipped,
        "updates": len(losses) // args.accum,
        "lr": args.lr,
        "loss_first40": round(first, 4),
        "loss_last40": round(last, 4),
        "seconds": round(time.time() - started, 1),
        "train_ids_sha256": hashlib.sha256("\n".join(json.dumps(i, ensure_ascii=False, sort_keys=True) for i in items).encode()).hexdigest(),
        "accepted": None,  # Eve は自分で合格にしない。evaluate の結果で Jev が決める。
    }
    (out / "card.json").write_text(json.dumps(card, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(card, ensure_ascii=False))


if __name__ == "__main__":
    main()
