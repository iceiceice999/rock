"""Eve 4B JA-136. Offline inference, no tool calls or conversation logging."""
import argparse
import json
import os
from pathlib import Path
import sys

from corpus import ROOT, MODES, read, sha, validate_plan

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


def load_model(base, adapter, device):
    import torch
    from transformers import AutoTokenizer, Qwen3ForCausalLM
    from peft import PeftModel

    if device == "mps" and not torch.backends.mps.is_available():
        raise RuntimeError("MPS が利用できません。--device cpu で試してください。")
    dtype = torch.float16 if device == "mps" else torch.bfloat16
    tok = AutoTokenizer.from_pretrained(str(base), local_files_only=True, trust_remote_code=False)
    net = Qwen3ForCausalLM.from_pretrained(str(base), local_files_only=True, use_safetensors=True,
                                           dtype=dtype, low_cpu_mem_usage=True, attn_implementation="sdpa")
    model = PeftModel.from_pretrained(net, str(adapter), local_files_only=True, is_trainable=False)
    if device == "mps":
        model = model.to(device=device, dtype=dtype)
    return tok, model.eval()


def make_input(tok, mode, prompt, history):
    if not prompt.strip() or "<|" in prompt:
        raise ValueError("空欄または予約記号を含む入力です。")
    system = read(ROOT / MODES[mode][1])
    pairs = history[-4:] if mode == "chat" else []
    while True:
        messages = [{"role": "system", "content": system}]
        for user, assistant in pairs:
            messages += [{"role": "user", "content": user}, {"role": "assistant", "content": assistant}]
        messages.append({"role": "user", "content": prompt})
        ids = tok.apply_chat_template(messages, tokenize=True, add_generation_prompt=True, enable_thinking=False)
        if len(ids) <= 4096:
            return ids, pairs
        if not pairs:
            raise ValueError("入力が長すぎます。現在の質問を短くしてください。")
        pairs = pairs[1:]


def generate(tok, model, ids, device, limit):
    import torch
    with torch.inference_mode():
        x = torch.tensor([ids], device=device, dtype=torch.long)
        output = model.generate(input_ids=x, attention_mask=torch.ones_like(x), do_sample=False,
                                num_beams=1, temperature=None, top_k=None, top_p=None, use_cache=True,
                                max_new_tokens=limit, pad_token_id=tok.pad_token_id,
                                eos_token_id=model.generation_config.eos_token_id or tok.eos_token_id)
    result = tok.decode(output[0, len(ids):].tolist(), skip_special_tokens=True).strip()
    if not result:
        raise ValueError("応答が空です。")
    return result


def run(args):
    if args.base is not None:
        args.base = args.base.expanduser().resolve()
    adapter = verify(args.base)
    if args.verify_only:
        print("136件版の設定と差分を確認しました。"
              + ("元モデルも全ファイル一致しました。" if args.base is not None else "元モデルは未確認です。"))
        return 0
    tok, model = load_model(args.base, adapter, args.device)
    history = []
    mode = args.mode
    once = args.prompt is not None
    if not once:
        print("/chat 会話、/design 設計案、/clear 履歴をクリア、/exit 終了。設計案の実行機能はありません。")
    while True:
        prompt = (args.prompt if once else input(f"[{mode}] > ")).strip()
        if not once:
            if prompt == "/exit":
                return 0
            if prompt in ("/chat", "/design", "/clear"):
                history.clear()
                if prompt != "/clear":
                    mode = prompt[1:]
                continue
            if not prompt:
                continue
        try:
            ids, pairs = make_input(tok, mode, prompt, history)
            limit = args.max_new_tokens or (512 if mode == "design" else 192)
            text = generate(tok, model, ids, args.device, limit)
            if mode == "design":
                try:
                    plan = validate_plan(prompt, text)
                except (ValueError, KeyError, TypeError) as err:
                    raise ValueError("設計案が指定形式を満たしていません。") from err
                text = json.dumps(plan, ensure_ascii=False)
            else:
                history = (pairs + [(prompt, text)])[-4:]
            # Escape terminal controls without changing JSON string values.
            print("".join(c if c.isprintable() or c in "\n\t\u3000" else
                          json.dumps(c, ensure_ascii=True)[1:-1] for c in text))
            if once:
                return 0
        except ValueError as err:
            print(err, file=sys.stderr)
            if once:
                return 2


def main():
    parser = argparse.ArgumentParser(description="Eve 4B 日本語136件版をオフラインで利用します。")
    parser.add_argument("--base", type=Path, help="元モデルのフォルダー")
    parser.add_argument("--verify-only", action="store_true", help="照合して終了。--base 指定時は元モデルも照合")
    parser.add_argument("--device", choices=("cpu", "mps"), default="cpu")
    parser.add_argument("--mode", choices=tuple(MODES), default="chat")
    parser.add_argument("--prompt", help="1件だけ入力して終了。省略すると対話モード")
    parser.add_argument("--max-new-tokens", type=int, help="応答の上限。1〜2048")
    args = parser.parse_args()
    if args.base is None and not args.verify_only:
        parser.error("推論には --base で元モデルのフォルダーを指定してください。")
    if args.max_new_tokens is not None and not 1 <= args.max_new_tokens <= 2048:
        parser.error("--max-new-tokens の範囲は 1〜2048 です。")
    try:
        return run(args)
    except (KeyboardInterrupt, EOFError):
        return 130
    except (OSError, ValueError, RuntimeError, ImportError, TypeError, KeyError) as exc:
        print(f"照合または推論に失敗しました。{exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
