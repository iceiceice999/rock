"""Install just for the current user. No server or persistent background process."""
import base64
import hashlib
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys

from host import HOST, ORIGIN

ROOT = Path(__file__).resolve().parents[1]
SUPPORT = Path.home() / "Library/Application Support"
APP = SUPPORT / "Avokado MP3"
REGISTRY = SUPPORT / "Google/Chrome/NativeMessagingHosts"


def register(app, registry, python):
    manifest = json.loads((ROOT / "extension/manifest.json").read_text())
    digest = hashlib.sha256(base64.b64decode(manifest["key"])).hexdigest()[:32]
    extension_id = "".join(chr(97 + int(c, 16)) for c in digest)
    if ORIGIN != f"chrome-extension://{extension_id}/":
        sys.exit("拡張機能のIDが一致しません。")
    launcher = app / "launch"
    registry.mkdir(parents=True, exist_ok=True)
    config = registry / (HOST + ".json")
    if config.exists() and json.loads(config.read_text()).get("path") != str(launcher):
        sys.exit("別のプログラムが登録されています。変更を中止しました。")
    shutil.copyfile(ROOT / "mac/host.py", app / "host.py")
    command = shlex.join([str(python), "-I", str(app / "host.py")])
    launcher.write_text('#!/bin/sh\nexport PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin\n'
                        + 'exec ' + command + ' "$@"\n')
    launcher.chmod(0o700)
    config.write_text(json.dumps({"name": HOST, "description": "MP3 ボタン for YouTube",
                                  "path": str(launcher), "type": "stdio",
                                  "allowed_origins": [ORIGIN]}, indent=2) + "\n")
    return config


if __name__ == "__main__":
    os.umask(0o077)
    if sys.version_info < (3, 10) or not shutil.which("ffmpeg") or not (
            shutil.which("node") or shutil.which("deno")):
        sys.exit("Python 3.10以降、FFmpeg、Node.jsまたはDenoが必要です。README.mdをご覧ください。")
    APP.mkdir(parents=True, exist_ok=True)
    python = APP / "venv/bin/python"
    subprocess.run([sys.executable, "-m", "venv", str(APP / "venv")], check=True)
    subprocess.run([str(python), "-I", "-m", "pip", "--disable-pip-version-check", "install",
                    "--only-binary=:all:", "yt-dlp[default]==2026.12.12"], check=True)
    subprocess.run([str(python), "-I", "-c", "import yt_dlp"], check=True)
    print("登録しました", register(APP, REGISTRY, python))
    print("Chromeの「パッケージ化されていない拡張機能を読み込む」で選ぶフォルダ")
    print(ROOT / "extension")
