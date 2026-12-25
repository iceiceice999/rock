"""Single-turn, confirmed Cardputer questions. No conversation or audio is forwarded."""
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import tempfile
import time
import unicodedata
import uuid

from speech import outcome

CODEX_MAC = Path("/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex")
INSTRUCTIONS = ("Answer the following question directly in Japanese, briefly. "
                "Return plain text or a code example. Do not use tools, inspect files or run commands.\n")


def confirm(text):
    text = unicodedata.normalize("NFKC", text).strip()
    match = re.fullmatch(r"(コー?デックス|codex|クロード|claude)(?:[ 、,。:]+|(?=[ぁ-龠]))(.+)", text, re.I)
    if not match or not text.isprintable():
        raise ValueError("「コーデックス、質問」または「クロード、質問」と話してください")
    provider = "Claude" if match[1].lower() in ("クロード", "claude") else "Codex"
    prompt = match[2].strip()
    if not prompt or len(prompt) > 28:
        raise ValueError("質問は28文字以内にしてください")
    return f"{provider}送信: {prompt}"


def query(provider, prompt):
    if provider not in ("Codex", "Claude"):
        raise ValueError("Unknown assistant")
    exe = shutil.which(provider.lower())
    if not exe and provider == "Codex" and os.access(CODEX_MAC, os.X_OK):
        exe = str(CODEX_MAC)
    if not exe:
        raise ValueError(provider + " CLI が見つかりません")
    with tempfile.TemporaryDirectory(prefix="cardputer-") as tmp:
        reply = Path(tmp) / "answer.txt"
        if provider == "Codex":
            args = [exe, "exec", "--ephemeral", "--skip-git-repo-check", "--ignore-user-config",
                    "--sandbox", "read-only", "--disable", "shell_tool", "--disable", "unified_exec",
                    "--disable", "apps", "--disable", "plugins", "--disable", "multi_agent",
                    "-c", 'web_search="disabled"', "-o", str(reply), "-"]
        else:
            args = [exe, "-p", "--tools", "", "--strict-mcp-config", "--setting-sources", "",
                    "--disable-slash-commands", "--no-session-persistence", "--output-format", "json"]
        with subprocess.Popen(args, cwd=tmp, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, start_new_session=True) as proc:
            try:
                raw, _ = proc.communicate((INSTRUCTIONS + prompt).encode(), timeout=120)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                proc.communicate()
                raise
            if proc.returncode and provider == "Claude" and b"Credit balance is too low" in raw:
                raise ValueError("Claude の利用残高が不足しています。別のサービスには転送しません。")
            if proc.returncode:
                raise ValueError(provider + " のログイン・接続・利用枠を確認してください")
        if provider == "Codex":
            content = reply.read_text(encoding="utf-8")
        else:
            data = json.loads(raw)
            if not isinstance(data, dict) or data.get("is_error") or data.get("subtype") != "success":
                raise ValueError("Claude failed")
            content = data.get("result")
        if not isinstance(content, str) or not content.strip():
            raise ValueError("Empty answer")
        return content.strip()


def generate(confirmed, previous, folder):
    provider, _, prompt = confirmed.partition("送信: ")
    if confirm(provider + "、" + prompt) != confirmed:
        raise ValueError("Invalid confirmation")
    content = query(provider, prompt)
    name = provider + time.strftime("-%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:6] + ".txt"
    with (folder / name).open("x", encoding="utf-8") as out:
        out.write(content)
        out.flush()
        os.fsync(out.fileno())
    print(provider, "回答を保存しました", name, flush=True)
    return previous, outcome("answer", prompt, content)
