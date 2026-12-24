"""Fetch pinned SD and CLIP files, with no remote Python code."""
from functools import partial
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib
import json
import subprocess

REPO = "stable-diffusion-v1-5/stable-diffusion-v1-5"
REV = "451f4fe16113bff5a5d2269ed5ad43b0592e9a14"
DEST = Path.home() / "Documents/Eve-Cardputer/sd15"


CLIP_REPO = "openai/clip-vit-base-patch32"
CLIP_REV = "3d74acf9a28c67741b2f4f2ea7635f0aaf6f0268"
CLIP_DIR = DEST.parent / "clip-vit-base-patch32"


def fetch(item, *, repo, revision, folder):
    name = item["rfilename"]
    if not (name in ("onnx/model_quantized.onnx", "voices/jm_kumo.bin", "voices/am_fenrir.bin") or name.endswith((".fp16.safetensors", ".json", ".txt")) or (repo == CLIP_REPO and name == "pytorch_model.bin")):
        return
    p = folder / name
    assert folder.resolve() in p.resolve().parents
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(p.suffix + ".part")
    if not p.exists():
        subprocess.run(["curl", "-fsSL", "--retry", "3", "--max-time", "900",
                        f"https://huggingface.co/{repo}/resolve/{revision}/{name}", "-o", str(tmp)], check=True)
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


def install(repo, revision, folder):
    meta = json.loads(subprocess.check_output(["curl", "-fsSL",
        f"https://huggingface.co/api/models/{repo}/revision/{revision}?blobs=true"]))
    if meta["sha"] != revision:
        raise ValueError("Unexpected revision")
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(partial(fetch, repo=repo, revision=revision, folder=folder), meta["siblings"]))
    (folder / ".verified").write_text(revision)


if __name__ == "__main__":
    install(REPO, REV, DEST)
    install(CLIP_REPO, CLIP_REV, CLIP_DIR)
