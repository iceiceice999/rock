"""Windows-only, local RTX 5080 entry point for the 4B JA-136 package."""
import argparse
import csv
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

os.environ.update(
    HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
    TOKENIZERS_PARALLELISM="false", TORCH_FORCE_WEIGHTS_ONLY_LOAD="1",
)

ROOT = Path(__file__).resolve().parent
APP_NAME = "Eve4B-JA136-5080"
CONFIRM_TEXT = "TRAIN ORIGINAL 36-LAYER 136"
MIN_TOTAL_VRAM = 15 * 1024**3


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write_json(path, value):
    path = Path(path)
    temp = path.with_name(path.name + ".tmp")
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
                    encoding="utf-8")
    temp.replace(path)


def paths():
    if os.name != "nt" or sys.version_info[:2] != (3, 12):
        raise RuntimeError("Windows and preinstalled Python 3.12 are required.")
    root = ROOT.resolve()
    if root.drive.upper() != "C:":
        raise RuntimeError("The extracted project must be on C:.")
    local = os.environ.get("LOCALAPPDATA")
    if not local:
        raise RuntimeError("LOCALAPPDATA is missing.")
    parent = Path(local).resolve()
    if parent.drive.upper() != "C:":
        raise RuntimeError("LOCALAPPDATA must be on C:.")
    base = (root / "models" / "base").resolve(strict=True)
    if not base.is_dir() or base.drive.upper() != "C:":
        raise RuntimeError("Local model folder C:\\...\\models\\base is required.")
    try:
        base.relative_to(root)
    except ValueError as exc:
        raise RuntimeError("models\\base must remain inside the extracted project folder.") from exc
    app_parent = parent / APP_NAME
    for item in (app_parent, app_parent / "full36", app_parent / "evaluations",
                 app_parent / ".runner.lock", *(base/n for n in read_json(root/"base-lock.json")["files"])):
        if item.is_symlink() or item.is_junction() or item.resolve().drive.upper() != "C:":
            raise RuntimeError("Only local C: paths are accepted.")
    return root, base, app_parent, app_parent / "full36"


def status():
    print("Status only: no model is loaded and no job is started.")
    if os.name != "nt" or sys.version_info[:2] != (3, 12):
        print("Python 3.12 on Windows is required.")
        return 1
    if ROOT.drive.upper() != "C:":
        print("Project folder must be on C:.")
        return 1
    local = os.environ.get("LOCALAPPDATA")
    if not local or Path(local).resolve().drive.upper() != "C:":
        print("LOCALAPPDATA must be on C:.")
        return 1
    base = ROOT / "models" / "base"
    print("Project:", ROOT)
    print("Local base:", "present" if base.is_dir() else "missing (expected models\\base)")
    print("Training output:", Path(local) / APP_NAME / "full36")
    try:
        result = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,memory.total,memory.free,driver_version",
             "--format=csv,noheader,nounits"], capture_output=True, text=True,
            timeout=15, check=True,
        )
        first = next(csv.reader(result.stdout.splitlines()), [])
        print("GPU 0:", ", ".join(part.strip() for part in first) if first else "not reported")
    except (OSError, subprocess.SubprocessError) as exc:
        print("GPU status unavailable:", exc)
    return 0


@contextmanager
def output_lock(app_parent):
    if sys.platform != "win32":
        raise RuntimeError("The runner lock requires Windows.")
    import msvcrt

    app_parent.mkdir(parents=True, exist_ok=True)
    lock_path = app_parent / ".runner.lock"
    with lock_path.open("a+b") as stream:
        stream.seek(0, os.SEEK_END)
        if stream.tell() == 0:
            stream.write(b"\0")
            stream.flush()
        stream.seek(0)
        try:
            msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as exc:
            raise RuntimeError("Another Eve 4B 5080 evaluation or training run holds the lock.") from exc
        try:
            yield
        finally:
            stream.seek(0)
            msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)


def assert_idle():
    try:
        result = subprocess.run(
            ["nvidia-smi", "--query-compute-apps=pid,process_name", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=15, check=True,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        raise RuntimeError("Could not check current GPU compute processes; stopping safely.") from exc
    busy = [line.strip() for line in result.stdout.splitlines()
            if line.strip() and "no running processes" not in line.casefold()]
    if busy:
        raise RuntimeError("Another GPU compute process is present. No process was changed.")

    self_pid = os.getpid()
    ps = rf"""
$ErrorActionPreference = 'Stop'
$self = {self_pid}
$all = @(Get-CimInstance Win32_Process)
$exclude = New-Object 'System.Collections.Generic.HashSet[int]'
$cur = $self
for ($i = 0; $i -lt 6 -and $cur -gt 0; $i++) {{
  [void]$exclude.Add([int]$cur)
  $parent = $all | Where-Object {{ [int]$_.ProcessId -eq [int]$cur }} | Select-Object -First 1
  if ($null -eq $parent) {{ break }}
  $cur = [int]$parent.ParentProcessId
}}
$hits = @($all | Where-Object {{
  $_.Name -match '^(python|pythonw|py|torchrun)(\.exe)?$' -and
  -not $exclude.Contains([int]$_.ProcessId) -and
  $_.CommandLine -match '(?i)(qlora\.py|train(?:ing)?|trainer|fine.?tun|torchrun|accelerate|deepspeed|unsloth)'
}} | Select-Object ProcessId, Name)
if ($hits.Count -eq 0) {{ '[]' }} else {{ ConvertTo-Json -InputObject $hits -Compress -Depth 3 }}
"""
    try:
        result = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", ps],
            capture_output=True, text=True, timeout=20, check=True,
        )
        hits = json.loads(result.stdout.strip() or "[]")
    except (OSError, subprocess.SubprocessError, json.JSONDecodeError) as exc:
        raise RuntimeError("Could not check other Python training processes; stopping safely.") from exc
    if hits:
        if isinstance(hits, dict):
            hits = [hits]
        details = [f"{item.get('Name')} pid={item.get('ProcessId')}" for item in hits]
        raise RuntimeError("Possible training process is already active; no process was changed: "
                           + "; ".join(details))


def gpu_preflight(mode):
    import torch
    from evaluate_gpu import check_gpu

    gpu = check_gpu(torch)
    free, total = torch.cuda.mem_get_info(0)
    if total < MIN_TOTAL_VRAM:
        raise RuntimeError(f"Insufficient total VRAM for this 5080 workflow: {total} bytes.")
    minimum = (7 if mode == "train" else 10) * 1024**3
    if free < minimum:
        raise RuntimeError(f"Free VRAM below startup estimate ({minimum // 2**30} GiB). Free: {free // 2**20} MiB.")
    gpu.update(free_vram_bytes=int(free), total_vram_bytes=int(total))
    return torch, gpu


def training_identity(base, root):
    lock = read_json(root / "base-lock.json")
    names = ["qlora.py", "corpus.py", "training.json", "system.txt", "design_system.txt",
             "data/train.jsonl", "data/design_train.jsonl", "data/eval.jsonl", "data/design_eval.jsonl",
             "base-lock.json", "windows-requirements.txt"]
    return {
        "format": "Eve4B-JA136-5080-full36-v1",
        "base_path": str(base),
        "base_revision": lock["revision"],
        "inputs_sha256": {name: sha256(root / name) for name in names},
        "recipe": {"layers": 36, "rank": 8, "rows": 136, "group_size": 4,
                   "learning_rate": 0.0001, "seed": 20261229},
    }


def validate_checkpoint(checkpoint, expected_step):
    expected = {"adapter_model.safetensors", "adapter_config.json", "state.pt", "history.json"}
    hashes = read_json(checkpoint / "hashes.json")
    if set(hashes) != expected:
        raise RuntimeError(f"Checkpoint file list is unexpected: {checkpoint.name}.")
    for name, digest in hashes.items():
        path = checkpoint / name
        if not path.is_file() or sha256(path) != digest:
            raise RuntimeError(f"Checkpoint hash mismatch: {checkpoint.name}/{name}.")
    history = read_json(checkpoint / "history.json")
    if (len(history) != expected_step
            or [entry.get("step") for entry in history] != list(range(1, expected_step + 1))
            or any(len(entry.get("records", [])) != 4 for entry in history)):
        raise RuntimeError(f"Checkpoint history is inconsistent: {checkpoint.name}.")
    return history


def prepare_training_output(output, identity):
    manifest = output / "run.json"
    summary_path = output / "run-summary.json"
    if not output.exists():
        output.mkdir(parents=True, exist_ok=False)
        write_json(manifest, {"identity": identity, "created_utc": datetime.now(timezone.utc).isoformat()})
    elif not manifest.is_file():
        raise RuntimeError("full36 exists without this runner's manifest; preserving it and stopping.")
    elif read_json(manifest).get("identity") != identity:
        raise RuntimeError("full36 belongs to a different base or recipe; preserving it and stopping.")

    if summary_path.exists():
        summary = read_json(summary_path)
        if summary.get("complete") is True and summary.get("identity") == identity:
            adapter = output / "adapter" / "adapter_model.safetensors"
            cfg = adapter.with_name("adapter_config.json")
            if (summary.get("steps") == 34 and adapter.is_file() and cfg.is_file()
                    and sha256(adapter) == summary.get("adapter_sha256")
                    and sha256(cfg) == summary.get("adapter_config_sha256")):
                return True
        raise RuntimeError("A completion summary exists but does not verify; preserving output and stopping.")

    allowed = {"run.json", "baseline-loss.json", "training.json", "adapter-loss.json", "adapter"}
    checkpoint_dirs = []
    for item in output.iterdir():
        if item.is_symlink() or item.is_junction():
            raise RuntimeError("Unexpected link in results folder.")
        if item.name.startswith("step-") and item.is_dir() and re.fullmatch(r"step-\d{3}", item.name):
            checkpoint_dirs.append(item)
        elif item.name not in allowed:
            raise RuntimeError(f"Unexpected file in full36; preserving output: {item.name}.")
    checkpoint_dirs.sort(key=lambda item: int(item.name[5:]))
    steps = [int(item.name[5:]) for item in checkpoint_dirs]
    if steps != list(range(1, len(steps) + 1)) or len(steps) > 34:
        raise RuntimeError("Existing checkpoints are not a contiguous 1..34 run.")
    history = None
    for number, checkpoint in enumerate(checkpoint_dirs, 1):
        history = validate_checkpoint(checkpoint, number)
    if (output / "training.json").exists() and history is not None:
        prior = read_json(output / "training.json")
        if not isinstance(prior, list) or prior != history[:len(prior)]:
            raise RuntimeError("training.json differs from the last verified checkpoint.")
    if (output / "adapter").exists() and len(steps) != 34:
        raise RuntimeError("An adapter exists without all 34 checkpoints; preserving output and stopping.")
    return False


def memory_peaks(torch):
    torch.cuda.synchronize(0)
    return {"allocated_bytes": int(torch.cuda.max_memory_allocated(0)),
            "reserved_bytes": int(torch.cuda.max_memory_reserved(0))}


def train(root, base, output, identity, torch, gpu):
    import peft
    import transformers
    from corpus import sha
    import qlora

    result = qlora.run_training(base, root, output, True)
    adapter_model = output / "adapter" / "adapter_model.safetensors"
    adapter_config = output / "adapter" / "adapter_config.json"
    if not adapter_model.is_file() or not adapter_config.is_file():
        raise RuntimeError("Training returned without both adapter files; no completion summary written.")
    peaks = memory_peaks(torch)
    summary = {
        "complete": True,
        "finished_utc": datetime.now(timezone.utc).isoformat(),
        "identity": identity,
        "gpu": gpu,
        "versions": {"python": sys.version.split()[0], "torch": str(torch.__version__),
                     "cuda": str(torch.version.cuda), "transformers": transformers.__version__,
                     "peft": peft.__version__},
        "peak_vram_bytes": peaks,
        "steps": result["recipe"]["steps"],
        "adapter_sha256": sha(adapter_model),
        "adapter_config_sha256": sha(adapter_config),
        "row_counts": result["rows"],
        "recipe": result["recipe"],
        "base_loss": result["before"],
        "adapter_loss": result["after"],
    }
    write_json(output / "run-summary.json", summary)
    print("TRAINING_COMPLETE", output / "run-summary.json", flush=True)


def evaluate(root, base, app_parent, torch, gpu):
    from corpus import sha

    release = read_json(root / "report.json")
    evaluations = app_parent / "evaluations"
    evaluations.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    output = evaluations / f"existing-adapter-{stamp}"
    if output.exists():
        raise FileExistsError(output)
    command = [sys.executable, "-B", str(root / "evaluate_gpu.py"),
               "--base", str(base), "--out", str(output)]
    subprocess.run(command, cwd=str(root), check=True)
    report = read_json(output / "report.json")
    adapter_result = read_json(output / "adapter.json")
    if report.get("complete") is not True:
        raise RuntimeError("GPU evaluation did not write a complete report.")
    peaks = {"allocated_bytes": report["peak_allocated_bytes"],
             "reserved_bytes": report["peak_reserved_bytes"],
             "total_bytes": report["gpu"]["vram_bytes"]}
    summary = {
        "complete": True,
        "finished_utc": datetime.now(timezone.utc).isoformat(),
        "evaluation": "existing CPU-trained adapter on RTX 5080",
        "gpu": report["gpu"],
        "versions": {"torch": report["gpu"]["torch"], "cuda": report["gpu"]["cuda"],
                     "transformers": report["transformers"], "peft": report["peft"]},
        "peak_vram_bytes": peaks,
        "source_training_steps": release["recipe"]["steps"],
        "adapter_sha256": sha(root / "adapter" / "adapter_model.safetensors"),
        "row_counts": {"training": release["rows"]["train"],
                       "heldout_losses": len(adapter_result["losses"]),
                       "free_generation_samples": len(adapter_result["samples"])},
        "report_sha256": sha(output / "report.json"),
    }
    write_json(output / "runner-summary.json", summary)
    print("EVALUATION_COMPLETE", output / "runner-summary.json", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("status", "eval", "train"))
    parser.add_argument("--confirm")
    args = parser.parse_args()
    if args.mode == "status":
        return status()
    if args.mode == "train" and args.confirm != CONFIRM_TEXT:
        print("Full 36-layer 4B GPU QLoRA. Check that no other 4B GPU run exists.")
        if input(f"Type {CONFIRM_TEXT} to start or resume: ").strip() != CONFIRM_TEXT:
            raise RuntimeError("Training not requested.")
    root, base, app_parent, output = paths()
    with output_lock(app_parent):
        assert_idle()
        from eve import verify
        from verify_release import validate
        validate()
        verify(base)
        if args.mode == "train":
            identity = training_identity(base, root)
            if prepare_training_output(output, identity):
                print("ALREADY_COMPLETE", output / "run-summary.json")
                return 0
        if args.mode == "train" and shutil.disk_usage(output).free < (34-len(list(output.glob("step-???"))))*80*1024**2 + 256*1024**2:
            raise RuntimeError("Not enough free space on C: for remaining checkpoints.")
        torch, gpu = gpu_preflight(args.mode)
        if args.mode == "eval":
            evaluate(root, base, app_parent, torch, gpu)
        else:
            train(root, base, output, identity, torch, gpu)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        raise SystemExit(130)
    except (OSError, RuntimeError, ValueError, ImportError, KeyError, TypeError,
            subprocess.SubprocessError) as exc:
        print(f"GPU runner stopped safely: {exc}", file=sys.stderr)
        raise SystemExit(1)
