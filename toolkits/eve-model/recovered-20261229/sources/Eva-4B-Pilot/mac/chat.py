"""Local Japanese chat for a completed Eva adapter on Apple Silicon."""
import argparse
import json
import os
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent.parent
LIMIT = 4096
MAX_TURNS = 4
os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1",
                  HF_HUB_DISABLE_TELEMETRY="1", PYTORCH_ENABLE_MPS_FALLBACK="1",
                  TOKENIZERS_PARALLELISM="false", TORCH_FORCE_WEIGHTS_ONLY_LOAD="1")


def read(path):
    return path.read_text(encoding="utf-8-sig").strip()


def inspect_files(root):
    """Refuse stale or incomplete snapshots rather than silently loading the base."""
    run_id = read(root / "runs" / "LATEST.txt")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,95}", run_id):
        raise ValueError("runs/LATEST.txt の実行名が不正です。")
    base = root / "models" / "base"
    adapter = root / "runs" / run_id / "adapter"
    systems = {"chat": read(root / "system.txt"), "design": read(root / "design_system.txt")}
    if not all(systems.values()) or json.loads(read(base / "config.json")).get("model_type") != "qwen3":
        raise ValueError("システム指示か Qwen3 の設定を確認してください。")
    index = base / "model.safetensors.index.json"
    if index.is_file():
        files = set(json.loads(read(index))["weight_map"].values())
    else:
        files = {"model.safetensors"}
    if not files or any(not re.fullmatch(r"[A-Za-z0-9_.-]+\.safetensors", f)
                        or not (base / f).is_file() for f in files):
        raise ValueError("元モデルの safetensors が不足しています。")
    if not (adapter / "adapter_model.safetensors").is_file():
        raise ValueError("学習済みアダプターがありません。")
    if json.loads(read(adapter / "adapter_config.json")).get("peft_type") != "LORA":
        raise ValueError("LoRA アダプターではありません。")
    return run_id, base, adapter, systems


def fit(tokenizer, system, turns, prompt):
    pairs = turns[-MAX_TURNS:]
    while True:
        messages = [{"role": "system", "content": system}]
        for question, answer in pairs:
            messages.extend([{"role": "user", "content": question},
                             {"role": "assistant", "content": answer}])
        messages.append({"role": "user", "content": prompt})
        ids = tokenizer.apply_chat_template(messages, tokenize=True, add_generation_prompt=True,
                                             enable_thinking=False)
        if len(ids) <= LIMIT:
            return ids, pairs
        if not pairs:
            return None, []
        pairs = pairs[1:]


def chat(once, mode):
    run_id, base, adapter, systems = inspect_files(ROOT)
    import torch
    from peft import PeftModel
    from transformers import AutoTokenizer, Qwen3ForCausalLM, GenerationConfig
    if not torch.backends.mps.is_available():
        raise RuntimeError("MPS が使えません。Apple Silicon 向け Python と macOS の対応状況を確認してください。")
    print(f"学習記録 {run_id} を読み込みます。終了まで SSD を接続したままにしてください。")
    tokenizer = AutoTokenizer.from_pretrained(str(base), local_files_only=True, trust_remote_code=False)
    model = Qwen3ForCausalLM.from_pretrained(str(base), local_files_only=True,
                                            use_safetensors=True, dtype=torch.float16,
                                            low_cpu_mem_usage=True, attn_implementation="sdpa")
    model = PeftModel.from_pretrained(model, str(adapter), is_trainable=False,
                                      local_files_only=True, autocast_adapter_dtype=False)
    model = model.to(device="mps", dtype=torch.float16).eval()
    eos = model.generation_config.eos_token_id or tokenizer.eos_token_id
    gen = GenerationConfig(do_sample=False, use_cache=True, eos_token_id=eos,
                           pad_token_id=tokenizer.pad_token_id
                           if tokenizer.pad_token_id is not None else tokenizer.eos_token_id)
    history = []
    if once is None:
        print("エヴァのテキスト対話。/design 設計案、/chat 通常、/clear 履歴消去、/exit 終了。")
    while True:
        prompt = (once if once is not None else input(f"[{mode}] あなた > ")).strip()
        if prompt in {"/exit", "/quit", "終了"}:
            return
        if prompt in {"/clear", "/chat", "/design"}:
            history.clear()
            if prompt != "/clear":
                mode = prompt[1:]
            print("履歴を消去しました。")
            if once is not None:
                return
            continue
        if not prompt:
            if once is not None:
                raise ValueError("質問が空です。")
            continue
        ids, pairs = fit(tokenizer, systems[mode], history, prompt)
        if ids is None:
            if once is not None:
                raise ValueError("入力が長すぎます。")
            print("入力が長すぎます。短くしてください。")
            continue
        with torch.inference_mode():
            x = torch.tensor([ids], dtype=torch.long, device="mps")
            result = model.generate(input_ids=x, attention_mask=torch.ones_like(x),
                                    generation_config=gen, max_new_tokens=1200 if mode == "design" else 192)
            answer = tokenizer.decode(result[0, len(ids):].tolist(), skip_special_tokens=True).strip()
        answer = "".join(c for c in answer if c.isprintable() or c in "\n\t")
        if mode == "design":
            try:
                json.loads(answer)
            except ValueError:
                print("設計案が JSON として不完全です。短い依頼で再度試してください。", file=sys.stderr)
        print("エヴァ >", answer or "（応答が空です）")
        if once is not None:
            return
        if answer:
            history = (pairs + [(prompt, answer)])[-MAX_TURNS:]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", help="質問を一度だけ送って終了")
    parser.add_argument("--mode", choices=["chat", "design"], default="chat")
    try:
        args = parser.parse_args()
        chat(args.once, args.mode)
    except (KeyboardInterrupt, EOFError):
        print()
    except (OSError, ValueError, RuntimeError, ImportError, KeyError) as exc:
        sys.exit(f"起動または生成に失敗しました。{exc}")
