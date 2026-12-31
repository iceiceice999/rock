"""Task 420: verified, two-generation SSD checkpoints. No model files are uploaded."""
import hashlib
import json
import os
import shutil
import time
import uuid
from pathlib import Path

def digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def sync_file(path):
    with open(path, "r+b") as f:
        f.flush()
        os.fsync(f.fileno())

def atomic_json(path, value):
    path = Path(path)
    temp = path.with_name(path.name + "." + uuid.uuid4().hex + ".tmp")
    with temp.open("w", encoding="utf-8") as f:
        json.dump(value, f, indent=2)
        f.flush()
        os.fsync(f.fileno())
    os.replace(temp, path)

def inventory(folder):
    return {p.relative_to(folder).as_posix(): {"bytes": p.stat().st_size, "sha256": digest(p)}
            for p in sorted(folder.rglob("*")) if p.is_file() and p.name != "complete.json"}

def verify(folder, identity=None):
    try:
        meta = json.loads((folder / "complete.json").read_text(encoding="utf-8"))
        if meta["schema"] != "eve420-ssd-v1" or (identity is not None and meta["identity"] != identity):
            return None
        if not isinstance(meta["step"], int) or not 0 <= meta["step"] <= 1500:
            return None
        if inventory(folder) != meta["files"]:
            return None
        if not (folder / "state.pt").is_file() or not (folder / "adapter" / "adapter_config.json").is_file() or not (folder / "best" / "adapter_config.json").is_file():
            return None
        return meta
    except (OSError, ValueError, KeyError, TypeError):
        return None

def candidates(root, identity=None):
    root = Path(root)
    good = []
    for folder in root.glob("step-*"):
        if folder.is_dir():
            meta = verify(folder, identity)
            if meta is not None:
                good.append((meta["step"], meta["saved_unix"], folder, meta))
            else:
                print(f"Preserving unverified generation: {folder}", flush=True)
    return sorted(good, key=lambda x: (x[0], x[1]), reverse=True)

def publish(root, step, identity, write_payload, previous=None):
    root = Path(root)
    root.mkdir(parents=True, exist_ok=True)
    name = f"step-{step:04d}-{time.time_ns()}-{uuid.uuid4().hex[:6]}"
    temp = root / (".pending-" + name)
    temp.mkdir()
    write_payload(temp)
    for p in temp.rglob("*"):
        if p.is_file():
            sync_file(p)
    meta = {"schema": "eve420-ssd-v1", "step": step, "saved_unix": time.time(),
            "identity": identity, "files": inventory(temp)}
    atomic_json(temp / "complete.json", meta)
    if not verify(temp, identity):
        raise OSError("New checkpoint failed checksum verification")
    final = root / name
    os.replace(temp, final)
    if not verify(final, identity):
        raise OSError("Published checkpoint failed checksum verification")
    atomic_json(root / "latest.json", {"step": step, "generation": final.name,
                                      "saved_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                                      "external_library": "not configured; no upload performed"})
    # Only remove verified generations of this exact run; keep newest + previous.
    for _, _, old, _ in candidates(root, identity)[2:]:
        try:
            shutil.rmtree(old)
        except OSError as exc:
            print(f"Old generation retained: {exc}", flush=True)
    return final
