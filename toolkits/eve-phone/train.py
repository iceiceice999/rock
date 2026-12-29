# 差分（LoRA）の学習。途中で止まっても、同じ命令で続きから始まる。
# python train.py --base <重み> --data <gen.mjs の出力> --out <Gitの外> --steps 1500 --batch 8
import argparse, json, os, random, time
import torch
from peft import LoraConfig, PeftModel, get_peft_model
from transformers import AutoModelForImageTextToText, AutoTokenizer

p = argparse.ArgumentParser()
for name in ("base", "data", "out"): p.add_argument("--" + name, required=True)
p.add_argument("--steps", type=int, default=1500); p.add_argument("--batch", type=int, default=8)
p.add_argument("--lr", type=float, default=2e-4); p.add_argument("--save", type=int, default=100)
p.add_argument("--merge", action="store_true"); a = p.parse_args()
gpu = torch.cuda.is_available(); dev = "cuda" if gpu else "cpu"
dtype = torch.bfloat16 if gpu else torch.float32
os.makedirs(a.out, exist_ok=True); last = os.path.join(a.out, "last"); state = os.path.join(a.out, "state.pt")
tok = AutoTokenizer.from_pretrained(a.base)

def load(): return AutoModelForImageTextToText.from_pretrained(a.base, dtype=dtype).to(dev)

if a.merge:  # 差分を土台へ足して、変換できる形で保存する
    m = PeftModel.from_pretrained(load(), os.path.join(a.out, "best")).merge_and_unload()
    m.save_pretrained(os.path.join(a.out, "merged")); tok.save_pretrained(os.path.join(a.out, "merged")); print("merged"); raise SystemExit

def rows(split):
    out = []
    for line in open(os.path.join(a.data, split + ".jsonl"), encoding="utf-8"):
        r = json.loads(line)
        x = tok(r["prompt"], add_special_tokens=False)["input_ids"]
        y = tok(r["answer"] + "<|im_end|>", add_special_tokens=False)["input_ids"]
        if len(x) + len(y) <= 1024: out.append((x, y))
    return out

def batch(items):
    n = max(len(x) + len(y) for x, y in items); pad = tok.pad_token_id
    ids = [x + y + [pad] * (n - len(x) - len(y)) for x, y in items]
    lab = [[-100] * len(x) + y + [-100] * (n - len(x) - len(y)) for x, y in items]
    att = [[1] * (len(x) + len(y)) + [0] * (n - len(x) - len(y)) for x, y in items]
    return {k: torch.tensor(v, device=dev) for k, v in dict(input_ids=ids, labels=lab, attention_mask=att).items()}

torch.manual_seed(1); random.seed(1)
train, valid = rows("train"), rows("valid")[:200]; random.shuffle(train)
model = load()
if hasattr(model.model, "visual"): model.model.visual = None  # 絵を見る部分は学習に使わない
cfg = LoraConfig(r=16, lora_alpha=16, lora_dropout=0.0, target_modules=r".*language_model.*\.(q_proj|k_proj|v_proj|o_proj|in_proj|out_proj|gate_proj|up_proj|down_proj)")
done, best = 0, 1e9
if os.path.exists(state) and os.path.isdir(last):
    model = PeftModel.from_pretrained(model, last, is_trainable=True); saved = torch.load(state, map_location="cpu"); done, best = saved["done"], saved["best"]
else: model = get_peft_model(model, cfg); saved = None
weights = [q for q in model.parameters() if q.requires_grad]
for q in weights: q.data = q.data.float()
model.print_trainable_parameters()
model.enable_input_require_grads(); model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})  # メモリを大きく減らす
model.config.use_cache = False
opt = torch.optim.AdamW(weights, lr=a.lr, weight_decay=0.01)
if saved: opt.load_state_dict(saved["opt"])

def check():
    model.eval(); total = 0.0
    with torch.no_grad():
        for i in range(0, len(valid), a.batch): total += model(**batch(valid[i:i + a.batch])).loss.item() * len(valid[i:i + a.batch])
    model.train(); return total / max(1, len(valid))

model.train(); start = time.time(); first = done
for step in range(done + 1, a.steps + 1):
    for g in opt.param_groups: g["lr"] = a.lr * min(1, step / 20) * max(0.05, 1 - step / a.steps)
    at = (step - 1) * a.batch
    loss = model(**batch([train[(at + i) % len(train)] for i in range(a.batch)])).loss
    if not torch.isfinite(loss): raise SystemExit("損失が数でなくなった。--lr を半分にして、新しい --out でやり直す。")
    loss.backward(); torch.nn.utils.clip_grad_norm_(weights, 1.0); opt.step(); opt.zero_grad()
    if step % 10 == 0 or step == first + 1: print(f"step {step}/{a.steps} loss {loss.item():.4f} {(time.time() - start) / (step - first):.2f}s/step", flush=True)
    if step % a.save == 0 or step == a.steps:
        v = check(); print(f"valid {step} {v:.4f}", flush=True)
        if v < best: best = v; model.save_pretrained(os.path.join(a.out, "best"))
        model.save_pretrained(last); torch.save(dict(done=step, best=best, opt=opt.state_dict()), state)
