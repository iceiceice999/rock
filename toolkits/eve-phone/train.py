# 差分（LoRA）の学習。途中で止まっても、同じ命令で続きから始まる。
# python train.py --base <重み> --data <gen.mjs の出力> --out <Gitの外> --steps 1500 --batch 8
import argparse, hashlib, json, os, random, shutil, time
os.environ["USE_HUB_KERNELS"] = "NO"  # GPU の時だけネットから足される部品を使わない。無くても答えは同じ
import torch
from peft import LoraConfig, PeftModel, get_peft_model
from transformers import AutoModelForImageTextToText, AutoTokenizer

p = argparse.ArgumentParser()
for name in ("base", "data", "out"): p.add_argument("--" + name, required=True)
p.add_argument("--steps", type=int, default=1500); p.add_argument("--batch", type=int, default=8)
p.add_argument("--lr", type=float, default=2e-4); p.add_argument("--save", type=int, default=100)
p.add_argument("--require-gpu", action="store_true")
p.add_argument("--expected-gpu", default="")
p.add_argument("--mirror", default="")  # 保存のたびに、別のドライブのここへも写す
p.add_argument("--merge", action="store_true"); a = p.parse_args()
gpu = torch.cuda.is_available()
if a.require_gpu and not gpu:
    raise SystemExit("CUDA GPU is required; refusing to train on CPU.")
if a.expected_gpu:
    if not gpu:
        raise SystemExit("Expected GPU is unavailable; refusing to train on CPU.")
    gpu_name = torch.cuda.get_device_name(0)
    if a.expected_gpu.casefold() not in gpu_name.casefold():
        raise SystemExit(f"Expected {a.expected_gpu}, found {gpu_name}; refusing to start.")
dev = "cuda" if gpu else "cpu"
dtype = torch.bfloat16 if gpu else torch.float32
os.makedirs(a.out, exist_ok=True); last = os.path.join(a.out, "last"); state = os.path.join(a.out, "state.pt")
tok = AutoTokenizer.from_pretrained(a.base)

def file_hash(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""): h.update(chunk)
    return h.hexdigest()

def acquire_lock(path):
    f = open(path, "a+b")
    try:
        if os.name == "nt":
            import msvcrt
            f.seek(0); msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(f.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except (OSError, BlockingIOError):
        f.close()
        raise SystemExit("Another eve-phone training process already holds this run lock.")
    f.seek(0); f.truncate(); f.write(f"pid={os.getpid()}\n".encode()); f.flush()
    return f

lock = acquire_lock(os.path.join(a.out, "training.lock"))

manifest = {
    "base": os.path.realpath(a.base),
    "base_weights_sha256": file_hash(os.path.join(a.base, "model.safetensors-00001-of-00001.safetensors")),
    "data": os.path.realpath(a.data),
    "data_sha256": {split: file_hash(os.path.join(a.data, split + ".jsonl")) for split in ("train", "valid", "test")},
    "batch": a.batch,
    "lr": a.lr,
}
manifest_path = os.path.join(a.out, "manifest.json")
if os.path.exists(manifest_path):
    with open(manifest_path, encoding="utf-8") as f: old_manifest = json.load(f)
    same = lambda m: {k: v for k, v in m.items() if k not in ("base", "data")}  # 置き場所は違ってもよい。中身で比べる
    if same(old_manifest) != same(manifest):
        raise SystemExit("Base model or data changed since this run. Use a new --out folder; refusing unsafe resume.")
else:
    with open(manifest_path, "w", encoding="utf-8") as f: json.dump(manifest, f, indent=2)

def keep(done, best):  # 途中で固まっても、前の保存が残るように、書き終えてから入れ替える
    fresh = last + ".new"; shutil.rmtree(fresh, ignore_errors=True); model.save_pretrained(fresh)
    torch.save(dict(done=done, best=best, opt=opt.state_dict()), state + ".new")
    shutil.rmtree(last, ignore_errors=True); os.replace(fresh, last); os.replace(state + ".new", state)
    if not a.mirror: return
    try:
        copy = a.mirror + ".new"; shutil.rmtree(copy, ignore_errors=True); os.makedirs(copy)
        for name in ("last", "best"): shutil.copytree(os.path.join(a.out, name), os.path.join(copy, name))
        for name in ("state.pt", "manifest.json", "steps.txt"):
            if os.path.exists(os.path.join(a.out, name)): shutil.copy2(os.path.join(a.out, name), copy)
        shutil.rmtree(a.mirror, ignore_errors=True); os.replace(copy, a.mirror); print(f"backup {done} -> {a.mirror}", flush=True)
    except OSError as error: print("別のドライブへ写せませんでした（学習は続けます）:", error, flush=True)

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
if not train or not valid: raise SystemExit("Training or validation data is empty.")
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

# GPU のメモリからあふれると、Windows は遅い PC のメモリへ回し、30 倍遅くなる。あふれる前に止め、束を小分けにして続ける。
# 小分けにしても、足し合わせた結果は同じ。だから、途中から続けられる。
part = a.batch
if gpu:
    room, whole = torch.cuda.mem_get_info(); share = min(0.92, max(0.4, (room + torch.cuda.memory_reserved() - (1 << 30)) / whole))
    torch.cuda.set_per_process_memory_fraction(share); print(f"GPU memory limit {share:.2f} of {whole >> 20} MB", flush=True)
def spread(items, learn):
    """束の損失の平均（答えの文字の数で重みを付ける）。メモリが足りなければ、小分けを半分にして最初から数え直す。"""
    global part
    while True:
        words = sum(len(y) for _, y in items); total = 0.0
        try:
            for i in range(0, len(items), part):
                some = items[i:i + part]; loss = model(**batch(some)).loss * (sum(len(y) for _, y in some) / words)
                if learn: loss.backward()
                total += loss.item()
            return total
        except torch.OutOfMemoryError:
            if part == 1: raise
            loss = None
        opt.zero_grad(); torch.cuda.empty_cache(); part = max(1, part // 2); print(f"GPU memory is tight: {part} at a time", flush=True)

def check():
    model.eval(); total = 0.0
    with torch.no_grad():
        for i in range(0, len(valid), a.batch): total += spread(valid[i:i + a.batch], False) * len(valid[i:i + a.batch])
    model.train(); return total / max(1, len(valid))

# GPU の失敗の後に終われず固まる事がある。失敗したらすぐ終え、5 分動かない時も終える。台本が、最後の保存から続ける。
import math, sys, threading, traceback
beat = [time.time()]
def watch():
    while True:
        time.sleep(10)
        if time.time() - beat[0] > 300: print("GPU が答えません。最後の保存から続けます。", flush=True); os._exit(4)
def crash(kind, error, trace):
    traceback.print_exception(kind, error, trace)
    try: free, whole = torch.cuda.mem_get_info(); print(f"GPU memory free {free >> 20} MB / {whole >> 20} MB, this run peak {torch.cuda.max_memory_reserved() >> 20} MB", flush=True)
    except Exception: pass
    sys.stdout.flush(); sys.stderr.flush(); os._exit(3)
sys.excepthook = crash; threading.Thread(target=watch, daemon=True).start()
model.train(); start = time.time(); first = done
for step in range(done + 1, a.steps + 1):
    for g in opt.param_groups: g["lr"] = a.lr * min(1, step / 20) * max(0.05, 1 - step / a.steps)
    at = (step - 1) * a.batch
    began = time.time(); loss = spread([train[(at + i) % len(train)] for i in range(a.batch)], True)
    if not math.isfinite(loss): raise SystemExit("損失が数でなくなった。--lr を半分にして、新しい --out でやり直す。")
    torch.nn.utils.clip_grad_norm_(weights, 1.0); opt.step(); opt.zero_grad()
    if step % 10 == 0 or step == first + 1: print(f"step {step}/{a.steps} loss {loss:.4f} {(time.time() - start) / (step - first):.2f}s/step (now {time.time() - began:.2f}s)", flush=True)
    beat[0] = time.time()
    if step % a.save == 0 or step == a.steps:
        v = check(); beat[0] = time.time(); print(f"valid {step} {v:.4f}", flush=True)
        if v < best: best = v; model.save_pretrained(os.path.join(a.out, "best"))
        keep(step, best)
