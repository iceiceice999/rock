"""Offline A/B evaluation only. Requires a desktop RTX 5080 as CUDA device 0."""
import argparse
import json
import math
import statistics
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from eve import verify
from corpus import ROOT, dump, encode, load_data, read, sha
from evaluate_samples import check_design, select

ADAPTER_SHA = "de677e3d284f62be6421ac435786abc5bdbda7f0488297edf8a20e0d6c0c3c23"
CAP = 144


def check_gpu(torch):
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA is unavailable. RTX 5080 required. No CPU fallback.")
    name = torch.cuda.get_device_name(0)
    if name.strip().casefold() not in ("nvidia geforce rtx 5080", "geforce rtx 5080", "rtx 5080"):
        raise RuntimeError(f"Expected desktop RTX 5080 at cuda:0, found {name}.")
    torch.cuda.set_device(0)
    if not torch.cuda.is_bf16_supported(including_emulation=False):
        raise RuntimeError("Native CUDA BF16 is required.")
    torch.cuda.reset_peak_memory_stats(0)
    return dict(name=name, device="cuda:0", torch=str(torch.__version__), cuda=torch.version.cuda,
                compute_capability=list(torch.cuda.get_device_capability(0)),
                vram_bytes=torch.cuda.get_device_properties(0).total_memory)


def run_variant(torch, model, tok, rows, samples, device, label):
    model.eval()
    model.requires_grad_(False)
    if any(p.device != device or p.dtype != torch.bfloat16 for p in model.parameters()):
        raise RuntimeError("All parameters must be BF16 on cuda:0.")
    torch.cuda.synchronize(0)
    start = time.monotonic()
    losses = []
    for e in rows:
        # Target the assistant reply including its EOS. Exclude every prompt token.
        start_reply = len(e["prompt"])
        x = torch.tensor([e["tokens"][:-1]], device=device)
        y = torch.tensor(e["tokens"][start_reply:], device=device)
        logits = model(input_ids=x, use_cache=False, logits_to_keep=y.numel()).logits[0]
        loss = torch.nn.functional.cross_entropy(logits.float(), y).item()
        if not math.isfinite(loss):
            raise ValueError(e["id"])
        losses.append(dict(id=e["id"], mode=e["mode"], target_tokens=y.numel(), loss=loss))
        del logits
    means = {}
    for mode in ("chat", "design", "all"):
        vals = [r["loss"] for r in losses if mode == "all" or r["mode"] == mode]
        means[mode] = dict(n=len(vals), mean_response_loss=statistics.mean(vals))
    print(label, "losses", means, flush=True)

    prompts = [e["prompt"] for e in samples]
    width = max(map(len, prompts))
    pad = tok.pad_token_id
    x = torch.tensor([[pad] * (width-len(p)) + p for p in prompts], device=device)
    mask = torch.tensor([[0] * (width-len(p)) + [1] * len(p) for p in prompts], device=device)
    eos = model.generation_config.eos_token_id or tok.eos_token_id
    ends = set(eos if isinstance(eos, list) else [eos])
    outputs = model.generate(input_ids=x, attention_mask=mask, do_sample=False, num_beams=1,
                             temperature=None, top_k=None, top_p=None, use_cache=True,
                             max_new_tokens=CAP, pad_token_id=pad, eos_token_id=eos)
    predictions = []
    for e, row in zip(samples, outputs[:, width:].tolist(), strict=True):
        n = next((i+1 for i, token in enumerate(row) if token in ends), len(row))
        text = tok.decode(row[:n], skip_special_tokens=True).strip()
        rec = dict(id=e["id"], mode=e["mode"], prompt=e["user"], prediction=text,
                   output_tokens=n, eos_reached=bool(n and row[n-1] in ends))
        if e["mode"] == "design":
            rec.update(check_design(e["user"], text))
        predictions.append(rec)
    torch.cuda.synchronize(0)
    return dict(variant=label, elapsed_seconds=time.monotonic()-start, loss_summary=means,
                losses=losses, samples=predictions,
                design_structure_ok=sum(r.get("structure_ok", False) for r in predictions),
                eos_count=sum(r["eos_reached"] for r in predictions))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--base", required=True, type=Path, help="Existing local base snapshot")
    cli.add_argument("--out", required=True, type=Path, help="New directory for comparison JSON")
    args = cli.parse_args()
    started = time.monotonic()
    if args.out.exists() or args.out.is_symlink():
        raise FileExistsError(args.out)
    import torch
    gpu = check_gpu(torch)
    device = torch.device("cuda:0")
    print("GPU", gpu, flush=True)
    base = args.base.expanduser().resolve()
    adapter = verify(base)
    meta = json.loads(read(ROOT / "report.json"))
    if meta["files"]["adapter_model.safetensors"] != ADAPTER_SHA:
        raise ValueError("The adapter does not match the JA-136 release.")
    for name in ("train.jsonl", "design_train.jsonl", "eval.jsonl", "design_eval.jsonl"):
        if sha(ROOT / "data" / name) != meta["data_sha256"][name]:
            raise ValueError(name)
    heldout = load_data()["eval"]
    selected = select()
    if (len(heldout) != 22 or [e["id"] for e in heldout] != meta["ids"]["eval"]
            or len(selected) != 11 or len({e["id"] for e in selected}) != 11):
        raise ValueError("Evaluation split mismatch.")
    import transformers
    import peft
    tok = transformers.AutoTokenizer.from_pretrained(str(base), local_files_only=True, trust_remote_code=False)
    rows = [encode(tok, e) for e in heldout]
    lookup = {e["id"]: e for e in rows}
    samples = [lookup[e["id"]] for e in selected]
    args.out.mkdir(exist_ok=False, parents=True)
    print("Verified. Loading local BF16 model on cuda:0.", flush=True)
    net = transformers.Qwen3ForCausalLM.from_pretrained(
        str(base), local_files_only=True, use_safetensors=True, low_cpu_mem_usage=True,
        dtype=torch.bfloat16, device_map={"": 0}, attn_implementation="sdpa")
    with torch.inference_mode():
        before = run_variant(torch, net, tok, rows, samples, device, "base")
    dump(args.out / "base.json", before)
    net = peft.PeftModel.from_pretrained(net, str(adapter), local_files_only=True,
                                         is_trainable=False, autocast_adapter_dtype=False)
    # Preserve FP32 rotary frequency buffers while casting only the adapter projections.
    for layer in net.modules():
        if hasattr(layer, "lora_A") and hasattr(layer, "lora_B"):
            layer.lora_A.to(device=device, dtype=torch.bfloat16)
            layer.lora_B.to(device=device, dtype=torch.bfloat16)
    if sum(p.numel() for name, p in net.named_parameters() if "lora_" in name) != 491520:
        raise ValueError("Missing or unexpected adapter layers.")
    with torch.inference_mode():
        after = run_variant(torch, net, tok, rows, samples, device, "adapter")
    dump(args.out / "adapter.json", after)
    if sha(adapter / "adapter_model.safetensors") != ADAPTER_SHA:
        raise ValueError("Adapter changed during evaluation.")
    summary = dict(complete=True, finished_utc=datetime.now(timezone.utc).isoformat(),
                   base=meta["base"], revision=meta["revision"], adapter_sha256=ADAPTER_SHA,
                   gpu=gpu, transformers=transformers.__version__, peft=peft.__version__,
                   dtype="bfloat16", elapsed_seconds=time.monotonic()-started,
                   peak_allocated_bytes=torch.cuda.max_memory_allocated(0),
                   peak_reserved_bytes=torch.cuda.max_memory_reserved(0),
                   loss_scope="22 examples, mean per reply including EOS, prompt ignored",
                   generation=dict(do_sample=False, num_beams=1, max_new_tokens=CAP,
                                   padding="left", batch_size=len(samples)),
                   files={n: sha(args.out / n) for n in ("base.json", "adapter.json")})
    for variant in (before, after):
        summary[variant["variant"] + "_metrics"] = {
            k: variant[k] for k in ("loss_summary", "design_structure_ok", "eos_count", "elapsed_seconds")}
    dump(args.out / "report.json", summary)
    print("EVE_136_GPU_EVAL_OK", args.out / "report.json", flush=True)


if __name__ == "__main__":
    try:
        main()
    except (ImportError, OSError, ValueError, RuntimeError, KeyError, TypeError) as exc:
        sys.exit(f"GPU evaluation stopped. {exc}")
