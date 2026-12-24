"""Install pinned Kokoro Japanese voice weights, without running model code."""
from pathlib import Path
import subprocess
import json
from install_image import fetch

REPO = "onnx-community/Kokoro-82M-v1.0-ONNX"
REV = "1939ad2a8e416c0acfeecc08a694d14ef25f2231"
DEST = Path.home() / "Documents/Eve-Cardputer/kokoro"
if __name__ == "__main__":
    info = json.loads(subprocess.check_output(["curl", "-fsSL",
        f"https://huggingface.co/api/models/{REPO}/revision/{REV}?blobs=true"]))
    for item in info["siblings"]:
        if item["rfilename"] in ("onnx/model_quantized.onnx", "voices/jm_kumo.bin", "voices/am_fenrir.bin", "tokenizer.json"):
            fetch(item, repo=REPO, revision=REV, folder=DEST)
