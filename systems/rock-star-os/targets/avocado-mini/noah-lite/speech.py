"""Local Japanese speech on the Cardputer speaker. No registration data is spoken."""
from pathlib import Path
import re
import subprocess
import tempfile
import time
import wave


def outcome(kind, request, content):
    if re.search(r'銀行|口座|本人確認|パスポート|暗証|住所|メール|電話|カード|認証|パスワード|[0-9０-９@]|kyc|password|https?', request + (content if kind in ("answer", "translate") else ""), re.I):
        return "結果をマックに保存しました。内容は画面で確認してください。"
    if kind == "image":
        subject = re.split(r'画像|写真|絵を|イラスト|描いて|生成して', request)[0].rstrip("をの 、。")
        return (subject[:18] + "の" if subject else "") + "画像ができたよ。画面に出しておいたよ。"
    if kind == "code":
        return "頼まれていたコードが書けたよ。マックに保存したよ。"
    return ("翻訳結果です。" if kind == "translate" else "回答です。") + content.strip()[:38]


def synthesize(text):
    voice = Path.home() / "Documents/Eve-Cardputer/.voice/bin/python"
    try:
        result = subprocess.run([str(voice), str(Path(__file__).with_name("speak_local.py"))],
                                input=text.encode(), capture_output=True, timeout=15, check=True)
        if 500 <= len(result.stdout) <= 160000:
            print("Local Japanese voice", len(result.stdout), flush=True)
            return result.stdout
    except (OSError, subprocess.SubprocessError):
        print("Falling back to system voice", flush=True)

    with tempfile.TemporaryDirectory() as tmp:
        src, dst = Path(tmp)/"out.aiff", Path(tmp)/"out.wav"
        subprocess.run(["say", "-v", "Kyoko", "-r", "195", "-o", str(src), "-f", "-"],
                       input=text, text=True, check=True, timeout=10)
        subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEI16@16000", "-c", "1", str(src), str(dst)],
                       check=True, timeout=10)
        with wave.open(str(dst)) as wav:
            return wav.readframes(160000)[1::2]


def speak(port, text):
    audio = synthesize(text)
    if not audio:
        raise ValueError("Silent speech")
    port.write(f"EVE SAY {len(audio)}\n".encode())
    pos = 0
    deadline = time.monotonic()+15
    while time.monotonic() < deadline:
        line = port.read_until(b"\n", 192).strip()
        if not line.startswith(b"VOICE "):
            continue
        if line == f"VOICE RX {pos}".encode() and pos < len(audio):
            chunk = audio[pos:pos+1024]
            for offset in range(0, len(chunk), 128):
                port.write(chunk[offset:offset+128])
                time.sleep(.002)
            pos += len(chunk)
        elif line == f"VOICE DONE {pos}".encode() and pos == len(audio):
            print("VOICE DONE", pos, flush=True)
            return
        else:
            raise ValueError(f"Playback stopped {line!r} at {pos}")
    raise TimeoutError("No speaker acknowledgement")
