# 差分（LoRA）の学習。途中で止まっても、同じ命令で続きから始まる。
# python train.py --base <重み> --data <gen.mjs の出力> --out <Gitの外> --steps 1500 --batch 8
import argparse, ctypes, json, os, random, shutil, time
from pathlib import Path
from eve420_checkpoint import digest, candidates, publish, atomic_json
import torch
from peft import LoraConfig, PeftModel, get_peft_model
from transformers import AutoModelForImageTextToText, AutoTokenizer

p = argparse.ArgumentParser()
for name in ("base", "data", "out"): p.add_argument("--" + name, required=True)
p.add_argument("--steps", type=int, default=1500); p.add_argument("--batch", type=int, default=8)
p.add_argument("--lr", type=float, default=2e-4); p.add_argument("--save", type=int, default=100)
p.add_argument("--require-gpu", action="store_true")
p.add_argument("--expected-gpu", default="")
p.add_argument("--merge", action="store_true")
p.add_argument("--legacy", action="append", default=[])
p.add_argument("--micro-batch", type=int, default=1)
p.add_argument("--checkpoint-seconds", type=int, default=240)
a = p.parse_args()

if os.name != "nt" or not torch.cuda.is_available():
    raise SystemExit("Windows RTX 5080 CUDA is required; no CPU training.")
if "RTX 5080" not in torch.cuda.get_device_name(0).upper():
    raise SystemExit("Wrong GPU: " + torch.cuda.get_device_name(0))
if a.batch != 8 or a.steps != 1500 or a.micro_batch != 1:
    raise SystemExit("Task420 safe runner requires effective batch 8, micro-batch 1, 1500 steps.")
dev, dtype = "cuda", torch.bfloat16
out = Path(a.out).resolve()
out.mkdir(parents=True, exist_ok=True)
root = out / "checkpoints"
root.mkdir(exist_ok=True)
import msvcrt
lock = open(out/"safe-training.lock","a+b")
try:
    if lock.tell() == 0: lock.write(b"0"); lock.flush()
    lock.seek(0); msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
except OSError: raise SystemExit("Another Task420 trainer holds SSD lock")
def available_ram():
    class Mem(ctypes.Structure):
        _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [(x, ctypes.c_ulonglong) for x in ("total","avail","page","page_avail","virt","virt_avail","ext")]
    obj = Mem()
    obj.length = ctypes.sizeof(obj)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(obj)):
        raise OSError("RAM query failed")
    return obj.avail
def guard(start=False):
    ram = available_ram()
    free, total = torch.cuda.mem_get_info()
    disk = shutil.disk_usage(out).free
    if ram < (5 if start else 2) * 1024**3 or free < (4 if start else 0.5) * 1024**3 or disk < 3 * 1024**3:
        raise RuntimeError(f"MEMORY/DISK GUARD: RAM={ram/1024**3:.2f} GiB, VRAM={free/1024**3:.2f} GiB, SSD={disk/1024**3:.2f} GiB; stop at last complete checkpoint.")
guard(True)
base_hash = digest(Path(a.base) / "model.safetensors-00001-of-00001.safetensors")
if base_hash != "37b0b6be0bf8e4d4ac025e229872d894d43d2b0cb946cfe237b1e60f154013ea":
    raise SystemExit("Wrong task420 base model")
identity = {"task":420,"base_weights_sha256":base_hash,"data_sha256":{k:digest(Path(a.data)/f"{k}.jsonl") for k in ("train","valid","test")},"batch":8,"steps":1500,"lr":a.lr}
for split, n in (("train",12000),("valid",200),("test",600)):
    with open(Path(a.data)/f"{split}.jsonl", encoding="utf-8") as f:
        if sum(1 for l in f if l.strip()) != n: raise SystemExit(f"Wrong {split} count")
generations = candidates(root, identity)
if not generations and any(root.glob("step-*")):
    raise SystemExit("No verified matching SSD checkpoint; preserve existing generations and check data/base.")
selected = generations[0][2] if generations else None
legacy = None
if selected is None:
    found = []
    for candidate in [out, *map(Path,a.legacy)]:
        if not ((candidate/"state.pt").exists() or (candidate/"last").exists()): continue
        if not ((candidate/"manifest.json").is_file() and (candidate/"state.pt").is_file() and (candidate/"last"/"adapter_config.json").is_file() and (candidate/"best"/"adapter_config.json").is_file()):
            raise SystemExit(f"Incomplete legacy checkpoint {candidate}; preserved. Inspect before starting.")
        old = json.loads((candidate/"manifest.json").read_text(encoding="utf-8"))
        if any(old.get(k) != identity[k] for k in ("base_weights_sha256","data_sha256","batch","lr")):
            raise SystemExit(f"Legacy checkpoint cannot be matched to task420 data/base/effective batch: {candidate}; preserved.")
        # Only read locally owned checkpoint files whose manifest matches.
        info = torch.load(candidate/"state.pt", map_location="cpu", weights_only=True)
        if not isinstance(info.get("done"),int) or not 0 <= info["done"] <= 1500 or "opt" not in info:
            raise SystemExit(f"Invalid legacy state; preserved: {candidate}")
        found.append((info["done"],candidate))
        del info
    if found:
        legacy = max(found,key=lambda x:x[0])[1]
        print(f"Legacy checkpoint found {legacy}. RNG was not saved by old trainer; exact numerical continuation cannot be guaranteed.",flush=True)
tok = AutoTokenizer.from_pretrained(a.base, local_files_only=True)
def load():
    return AutoModelForImageTextToText.from_pretrained(a.base, dtype=dtype, device_map={"":"cuda:0"}, low_cpu_mem_usage=True, local_files_only=True)

if a.merge:
    if selected is None or generations[0][0] != 1500: raise SystemExit("No completed 1500-step SSD checkpoint for merge")
    merge_state = torch.load(selected/"state.pt",map_location="cpu",weights_only=True)
    if merge_state.get("validated") != 1500: raise SystemExit("Final validation is not complete")
    del merge_state
    m = PeftModel.from_pretrained(load(), str(selected/"best")).merge_and_unload()
    target = out/"merged-safe"
    if target.exists(): raise SystemExit("Merged output already exists; verify it or move it aside before merging.")
    pending = out/(".merged-pending-"+str(time.time_ns()))
    m.save_pretrained(pending); tok.save_pretrained(pending)
    os.replace(pending,target)
    print("merged",flush=True); raise SystemExit

def rows(split):
    result=[]
    with open(Path(a.data)/f"{split}.jsonl",encoding="utf-8") as f:
        for line in f:
            r=json.loads(line)
            x=tok(r["prompt"],add_special_tokens=False)["input_ids"]
            y=tok(r["answer"]+"<|im_end|>",add_special_tokens=False)["input_ids"]
            if len(x)+len(y)<=1024: result.append((x,y))
    return result
def batch(item):
    x,y=item
    return {"input_ids":torch.tensor([x+y],device=dev),"labels":torch.tensor([[-100]*len(x)+y],device=dev),"attention_mask":torch.ones((1,len(x)+len(y)),dtype=torch.long,device=dev)}
torch.manual_seed(1); random.seed(1)
train,valid=rows("train"),rows("valid")[:200]
random.shuffle(train)
if not train or not valid: raise SystemExit("No usable rows")
guard(True)
model=load()
if hasattr(model.model,"visual"): model.model.visual=None
cfg=LoraConfig(r=16,lora_alpha=16,lora_dropout=0.0,target_modules=r".*language_model.*\.(q_proj|k_proj|v_proj|o_proj|in_proj|out_proj|gate_proj|up_proj|down_proj)")
saved=None
if selected:
    model=PeftModel.from_pretrained(model,str(selected/"adapter"),is_trainable=True)
    saved=torch.load(selected/"state.pt",map_location="cpu",weights_only=True)
    if saved["done"] != generations[0][0]: raise SystemExit("Checkpoint state/manifest step mismatch")
elif legacy:
    model=PeftModel.from_pretrained(model,str(legacy/"last"),is_trainable=True)
    saved=torch.load(legacy/"state.pt",map_location="cpu",weights_only=True)
else: model=get_peft_model(model,cfg)
done,best=(saved["done"],saved["best"]) if saved else (0,1e9)
validated = saved.get("validated", 0) if saved else 0
weights=[p for p in model.parameters() if p.requires_grad]
for q in weights: q.data=q.data.float()
model.enable_input_require_grads()
model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant":False})
model.config.use_cache=False
opt=torch.optim.AdamW(weights,lr=a.lr,weight_decay=0.01)
if saved:
    opt.load_state_dict(saved["opt"])
    if selected:
        random.setstate(saved["python_rng"]); torch.set_rng_state(saved["torch_rng"]); torch.cuda.set_rng_state_all(saved["cuda_rng"])
    del saved
# LR is computed from global optimizer step; checkpoint stores the schedule parameters and last LR.
def checkpoint(step, improved=False):
    global selected, last_save
    old_best=selected/"best" if selected else (legacy/"best" if legacy else None)
    def payload(folder):
        model.save_pretrained(folder/"adapter")
        if improved or old_best is None: shutil.copytree(folder/"adapter",folder/"best")
        else: shutil.copytree(old_best,folder/"best")
        torch.save({"done":step,"best":best,"validated":validated,"opt":opt.state_dict(),"python_rng":random.getstate(),"torch_rng":torch.get_rng_state(),"cuda_rng":torch.cuda.get_rng_state_all(),"scheduler":{"total_steps":1500,"warmup":20,"lr":a.lr,"last_step":step,"last_lr":opt.param_groups[0]["lr"]}},folder/"state.pt")
    selected=publish(root,step,identity,payload)
    last_save=time.monotonic()
    print(f"SSD VERIFIED step={step}/1500 {time.strftime('%Y-%m-%d %H:%M:%S')} {selected} | ChatGPT external upload: NOT CONFIGURED",flush=True)

last_save=time.monotonic()
if not selected: checkpoint(done)
model.train()
start=time.monotonic(); first=done
# Validation is chunked; if it takes longer than the interval, publish current complete training state first.
def check(step):
    model.eval(); total=0.0
    try:
        with torch.no_grad():
            for item in valid:
                guard()
                total+=model(**batch(item)).loss.item()
                if time.monotonic()-last_save>=a.checkpoint_seconds: checkpoint(step)
        return total/len(valid)
    finally: model.train()

if done and done%100==0 and validated<done:
    v=check(done); print(f"valid {done} {v:.4f}",flush=True)
    improved=v<best
    if improved: best=v
    validated=done
    checkpoint(done,improved)

for step in range(done+1,1501):
    try:
        guard()
        for g in opt.param_groups: g["lr"]=a.lr*min(1,step/20)*max(0.05,1-step/1500)
        opt.zero_grad(set_to_none=True)
        total=0.0
        for i in range(8):
            guard()
            loss=model(**batch(train[((step-1)*8+i)%len(train)])).loss
            if not torch.isfinite(loss): raise RuntimeError("Nonfinite loss")
            total+=loss.item()
            (loss/8).backward()
            del loss
        torch.nn.utils.clip_grad_norm_(weights,1.0)
        opt.step(); opt.zero_grad(set_to_none=True)
        done=step
        elapsed=(time.monotonic()-start)/(step-first)
        if step%10==0 or step==first+1: print(f"step {step}/1500 loss {total/8:.4f} {elapsed:.2f}s/step",flush=True)
        if step==20: print(f"Estimated 1500 steps: {elapsed*1500/60:.1f} min (without teacher/validation)",flush=True)
        if time.monotonic()-last_save>=a.checkpoint_seconds or step==20 or step==1500 or step%25==0:
            checkpoint(step)
        if step%100==0 or step==1500:
            if time.monotonic()-last_save>30: checkpoint(step)
            v=check(step); print(f"valid {step} {v:.4f}",flush=True)
            improved=v<best
            if improved: best=v
            validated=step
            checkpoint(step,improved)
    except (RuntimeError, OSError, KeyboardInterrupt) as exc:
        print(f"SAFE STOP at completed step {done}; last verified SSD checkpoint retained: {selected}. {exc}",flush=True)
        raise SystemExit(75)
