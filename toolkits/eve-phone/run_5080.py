"""Guarded Windows runner for the task-420 0.8B training job."""
from __future__ import annotations

import hashlib
import os
import re
import subprocess
import sys
import time
from pathlib import Path

BASE_BYTES = 1_746_942_600
BASE_SHA256 = "37b0b6be0bf8e4d4ac025e229872d894d43d2b0cb946cfe237b1e60f154013ea"
BASE_REVISION = "4813135658fe51b2e535b8e77927d2f23909ce42"


def fail(message: str) -> None:
    raise SystemExit(message)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def acquire_lock(path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    handle = path.open("a+b")
    try:
        if os.name == "nt":
            import msvcrt
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except (OSError, BlockingIOError):
        handle.close()
        fail(f"Another runner already holds {path}. No second job was started.")
    handle.seek(0)
    handle.truncate()
    handle.write(f"pid={os.getpid()}\n".encode())
    handle.flush()
    return handle


def run_stream(command: list[str], log_path: Path) -> tuple[int, str]:
    chunks: list[str] = []
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with log_path.open("a", encoding="utf-8") as log:
        log.write("\n$ " + subprocess.list2cmdline(command) + "\n")
        process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                   text=True, encoding="utf-8", errors="replace", bufsize=1)
        assert process.stdout is not None
        for line in process.stdout:
            print(line, end="", flush=True)
            log.write(line)
            log.flush()
            chunks.append(line)
        return process.wait(), "".join(chunks)


def main() -> None:
    if os.name != "nt":
        fail("This runner is for the Windows workstation. It will not run in cloud Linux.")
    root = Path(__file__).resolve().parents[2]
    if root.drive.upper() != "C:":
        fail(f"The 5080 run must use the local C: drive. Current checkout: {root}")

    runs_root = root.parent / "eve-phone-runs"
    python = Path(os.environ.get("EVE_PHONE_PYTHON", str(runs_root / "py" / "Scripts" / "python.exe")))
    base = Path(os.environ.get("EVE_PHONE_BASE", str(runs_root / "base")))
    data = Path(os.environ.get("EVE_PHONE_DATA", str(runs_root / "data")))
    train_script = root / "toolkits" / "eve-phone" / "train.py"
    if not python.is_file():
        fail("Missing external Python environment. Run prepare-5080.ps1 first.")
    if not (base / "config.json").is_file() or not (base / "model.safetensors-00001-of-00001.safetensors").is_file():
        fail(f"Pinned 0.8B base model is missing. Expected revision {BASE_REVISION} under {base}.")
    if not train_script.is_file():
        fail("The task-420 trainer is missing from this checkout.")

    weights = base / "model.safetensors-00001-of-00001.safetensors"
    print("Checking pinned 0.8B weights (about 1.75 GB)...", flush=True)
    if weights.stat().st_size != BASE_BYTES or sha256(weights) != BASE_SHA256:
        fail("Base model size or SHA-256 does not match task 420; refusing to train.")

    expected_rows = {"train": 12_000, "valid": 200, "test": 600}
    for split, expected in expected_rows.items():
        path = data / f"{split}.jsonl"
        if not path.is_file():
            fail(f"Missing {path}. Generate and review the synthetic teacher bank before training.")
        with path.open("r", encoding="utf-8") as stream:
            count = sum(1 for line in stream if line.strip())
        if count != expected:
            fail(f"{path.name} has {count} rows; task 420 requires {expected}.")

    smi = shutil_which("nvidia-smi.exe") or shutil_which("nvidia-smi")
    if not smi:
        fail("nvidia-smi is unavailable. CUDA training was not started.")
    gpu_result = subprocess.run([smi, "--query-gpu=name,memory.free", "--format=csv,noheader,nounits"],
                                capture_output=True, text=True, encoding="utf-8", errors="replace")
    if gpu_result.returncode != 0:
        fail("nvidia-smi could not read the GPU; CUDA training was not started. " + gpu_result.stderr.strip())
    gpu_lines = [line.strip() for line in gpu_result.stdout.splitlines() if line.strip()]
    if not gpu_lines or "RTX 5080" not in gpu_lines[0].upper():
        fail("The first GPU is not an RTX 5080. Refusing to substitute CPU or another GPU. " + gpu_result.stdout.strip())
    print("Detected GPU: " + gpu_lines[0], flush=True)

    apps = subprocess.run([smi, "--query-compute-apps=pid,process_name,used_memory", "--format=csv,noheader,nounits"],
                          capture_output=True, text=True, encoding="utf-8", errors="replace")
    if apps.returncode != 0:
        fail("Could not check whether another GPU compute job is active; refusing to risk a duplicate. " + apps.stderr.strip())
    active = [line.strip() for line in apps.stdout.splitlines() if line.strip() and "no running processes" not in line.lower()]
    if active:
        fail("GPU compute is already active; no process was stopped and this job was not started:\n" + "\n".join(active))

    probe = subprocess.run([str(python), "-c", "import torch; print(torch.cuda.is_available()); print(torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'NO CUDA')"],
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
    lines = probe.stdout.splitlines()
    if probe.returncode != 0 or len(lines) < 2 or lines[0].strip().lower() != "true" or "RTX 5080" not in lines[1].upper():
        fail("PyTorch cannot use the RTX 5080. Refusing CPU training. " + (probe.stdout + probe.stderr).strip())

    default_out = runs_root / "phone-0.8b"
    out = Path(os.environ.get("EVE_PHONE_OUT", str(default_out))).resolve()
    if out.is_relative_to(root.resolve()):
        fail(f"Training output must stay outside Git: {out}")
    out.mkdir(parents=True, exist_ok=True)
    runner_lock = acquire_lock(out / "runner.lock")

    state = out / "state.pt"
    last = out / "last"
    if state.exists() != last.is_dir():
        fail("Checkpoint files are incomplete. Keep the folder for recovery; do not start a fresh run here.")
    common = [str(python), "-B", str(train_script), "--base", str(base), "--data", str(data),
              "--out", str(out), "--batch", "8", "--lr", "0.0002", "--require-gpu", "--expected-gpu", "RTX 5080"]
    log_path = out / "training.log"

    if not state.exists():
        print("No checkpoint found. Running the required 20-step GPU pilot.", flush=True)
        code, pilot = run_stream(common + ["--steps", "20", "--save", "20"], log_path)
        if code != 0:
            fail("20-step pilot failed; full training was not started. Keep the log and output folder.")
        speeds = re.findall(r"([0-9]+(?:\.[0-9]+)?)s/step", pilot)
        if not speeds:
            fail("Pilot completed but no step-rate was recorded; full training was not started.")
        estimate = float(speeds[-1]) * 1500 / 60
        print(f"Task-420 estimate before full run: about {estimate:.1f} minutes for 1,500 steps.", flush=True)
    else:
        print("Checkpoint found; resuming the existing task-420 run without a duplicate pilot.", flush=True)

    code, _ = run_stream(common + ["--steps", "1500", "--save", "100"], log_path)
    if code != 0:
        fail("Training stopped. Checkpoints remain in the external run folder; rerun this command to resume.")
    code, _ = run_stream(common + ["--merge"], log_path)
    if code != 0:
        fail("Training finished, but the best adapter could not be merged. The adapter and checkpoints remain.")
    print(f"EVE_PHONE_0_8B_TRAINING_MERGED {out / 'merged'}", flush=True)


def shutil_which(name: str) -> str | None:
    import shutil
    return shutil.which(name)


if __name__ == "__main__":
    main()
