"""Download one pinned SD 1.5 snapshot without executable model code."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib
import json
import subprocess

REPO = "stable-diffusion-v1-5/stable-diffusion-v1-5"
REV = "451f4fe16113bff5a5d2269ed5ad43b0592e9a14"
DEST = Path.home() / "Documents/Eve-Cardputer/sd15"


def fetch(item):
    name = item["rfilename"]
    if not name.endswith((".fp16.safetensors", ".json", ".txt")):
        return
    p = DEST / name
    assert DEST.resolve() in p.resolve().parents
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(p.suffix + ".part")
    if not p.exists():
        subprocess.run(["curl", "-fsSL", "--retry", "3", "--max-time", "900",
                        f"https://huggingface.co/{REPO}/resolve/{REV}/{name}", "-o", str(tmp)], check=True)
    src = p if p.exists() else tmp
    if src.stat().st_size != item["size"]:
        raise ValueError(name)
    if "lfs" in item:
        with src.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != item["lfs"]["sha256"]:
                raise ValueError(name)
    elif hashlib.sha1(f'blob {item["size"]}\0'.encode() + src.read_bytes()).hexdigest() != item["blobId"]:
        raise ValueError(name)
    if src != p:
        tmp.replace(p)
    print(name, "verified", flush=True)


if __name__ == "__main__":
    meta = json.loads(subprocess.check_output(["curl", "-fsSL",
        f"https://huggingface.co/api/models/{REPO}/revision/{REV}?blobs=true"]))
    if meta["sha"] != REV:
        raise ValueError("Unexpected revision")
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(fetch, meta["siblings"]))
    (DEST / ".verified").write_text(REV)
