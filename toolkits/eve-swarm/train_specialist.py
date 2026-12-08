"""1 つの分野の専門家（共有の土台モデルに足す小さな差分 = LoRA）を学習する。

使い方:
  python train_specialist.py --domain medical --out work/eve-swarm/runs/medical --steps 400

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

from domains import SEED, chat_ids, load_domain

BASE = "Qwen/Qwen2.5-0.5B-Instruct"
TARGETS = ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]


def sha256_dir(path: Path) -> str:
    h = hashlib.sha256()
    for f in sorted(path.glob("*.safetensors")):
        h.update(f.read_bytes())
    return h.hexdigest()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--domain", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--base", default=BASE)
    ap.add_argument("--steps", type=int, default=400, help="学習に使う問いの数（1 問 = 1 歩）")
    ap.add_argument("--accum", type=int, default=4)
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--rank", type=int, default=16)
    ap.add_argument("--max-len", type=int, default=384)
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

    domain = load_domain(args.domain, n_train=args.steps, n_eval=0)
    items = domain.items["train"]
    opt = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=args.lr, weight_decay=0.0)
    updates = max(1, len(items) // args.accum)
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda u: min(1.0, (u + 1) / 5) * max(0.0, 1 - u / updates))

    model.train()
    losses, skipped, started = [], 0, time.time()
    log = open(out / "train.log", "w", encoding="utf-8")
    for step, item in enumerate(items, 1):
        p_ids, a_ids = chat_ids(tok, item.prompt, item.target)
        ids = (p_ids + a_ids)[: args.max_len]
        if len(p_ids) >= len(ids):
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
        "domain": args.domain,
        "label_ja": domain.label_ja,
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
        "train_ids_sha256": hashlib.sha256("\n".join(i.id for i in items).encode()).hexdigest(),
        "accepted": None,  # Eve は自分で合格にしない。evaluate の結果で Jev が決める。
    }
    (out / "card.json").write_text(json.dumps(card, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(card, ensure_ascii=False))


if __name__ == "__main__":
    main()
