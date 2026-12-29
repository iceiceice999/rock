"""Verify the bundled reference LoRA and pinned base without loading a model."""
import argparse
import json
import os
from pathlib import Path
import sys

from corpus import ROOT, read, sha

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1",
                  HF_HUB_DISABLE_TELEMETRY="1", TOKENIZERS_PARALLELISM="false",
                  TORCH_FORCE_WEIGHTS_ONLY_LOAD="1", PYTORCH_ENABLE_MPS_FALLBACK="1")

PINNED = {
    "base-lock.json": "94b2dcc250d36432939b0db11bf24037b0cb14fe4afd01002fa50189aca2a674",
    "system.txt": "fbded169663ed0e50c719113941a2e2c1dfc9a1df085a30810eec24cd489f9fc",
    "design_system.txt": "098d4c5b944871920735a3247b6e39b24b729677fe5d744ec532e76386ec363c",
}


def check(path, digest, size=None):
    if not path.is_file() or (size is not None and path.stat().st_size != size) or sha(path) != digest:
        raise ValueError(f"ファイルがないか、内容が一致しません。{path}")


def verify(base=None):
    for name, digest in PINNED.items():
        check(ROOT / name, digest)
    lock = json.loads(read(ROOT / "base-lock.json"))
    report = json.loads(read(ROOT / "report.json"))
    if (report["base"] != lock["repo"] or report["revision"] != lock["revision"]
            or report["rows"]["train"] != 136 or report["rows"]["eval"] != 22):
        raise ValueError("136件版のモデル名、リビジョン、学習・評価件数が一致しません。")
    adapter = ROOT / "adapter"
    for name in ("adapter_config.json", "adapter_model.safetensors"):
        check(adapter / name, report["files"][name])
    cfg = json.loads(read(adapter / "adapter_config.json"))
    if (cfg["base_model_name_or_path"] != lock["repo"] or cfg["revision"] != lock["revision"]
            or cfg["peft_type"] != "LORA" or cfg["r"] != 8 or cfg["layers_to_transform"] != [33, 34, 35]):
        raise ValueError("LoRA 設定を確認してください。")
    if base is not None:
        if any((base / name).exists() for name in ("adapter_config.json", "model.safetensors")):
            raise ValueError("元モデルのフォルダーに別の重みかアダプターが混在しています。")
        for name, spec in lock["files"].items():
            check(base / name, spec["sha256"], spec["bytes"])
    return adapter


