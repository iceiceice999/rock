#!/bin/zsh
# Invoke with /bin/zsh if the SSD did not preserve the executable bit.
emulate -L zsh
set -eu
umask 077
here="${0:A:h}"
cd "$here"
if [[ "$(uname -s)" != Darwin || "$(uname -m)" != arm64 ]]; then
    print -u2 'Apple Silicon Mac の標準ターミナルから起動してください。'
    exit 1
fi
if [[ ! -f ../runs/LATEST.txt ]]; then
    print -u2 '実験記録が見つかりません。ZIP を丸ごと展開してください。'
    exit 1
fi
export PATH="/opt/homebrew/bin:$HOME/.local/bin:/usr/local/bin:$PATH"
cache="${EVA_MAC_CACHE:-$HOME/Library/Caches/Eva-RTX}"
mkdir -p "$cache"
cache="${cache:A}"
export HF_HOME="$cache/hf"
export TMPDIR="$cache/tmp"
mkdir -p "$TMPDIR"
envdir="$cache/chat-v1"
py="$envdir/bin/python"
if [[ ! -x "$py" ]]; then
    print '初回だけ、Mac の作業領域に Python 環境を作ります。'
    found=''
    for p in python3.12 python3.11 python3; do
        wherepy="$(command -v "$p" 2>/dev/null || true)"
        [[ -n "$wherepy" ]] || continue
        if [[ "$wherepy" = /usr/bin/python3 ]] && ! /usr/bin/xcode-select -p >/dev/null 2>&1; then
            continue
        fi
        if "$wherepy" -I -c 'import platform, sys; sys.exit(0 if platform.machine()=="arm64" and sys.version_info[:2] in [(3,11),(3,12)] else 1)' 2>/dev/null; then
            found="$wherepy"
            break
        fi
    done
    if [[ -n "$found" ]]; then
        "$found" -I -m venv "$envdir"
    elif command -v uv >/dev/null 2>&1; then
        export UV_PYTHON_INSTALL_DIR="$cache/python" UV_CACHE_DIR="$cache/uv"
        uv --no-config venv --seed --python 3.12 "$envdir"
    else
        print -u2 'Apple Silicon 用の Python 3.11 / 3.12 または uv が必要です。mac/README.txt を参照してください。'
        exit 1
    fi
fi
if [[ ! -f "$envdir/.installed" ]] || ! /usr/bin/cmp -s "$here/requirements.txt" "$envdir/.installed"; then
    print '初回のライブラリをインストールします。インターネットに接続してください。'
    "$py" -I -m pip --isolated --disable-pip-version-check install --no-input --no-cache-dir --only-binary=:all: -r "$here/requirements.txt"
    "$py" -I -c 'import torch, transformers, peft, accelerate, safetensors; from transformers import Qwen3ForCausalLM'
    /bin/cp "$here/requirements.txt" "$envdir/.installed"
fi
if [[ ! -f "$here/../models/base/config.json" ]]; then
    print '初回は配布元から約 8.06 GB のベースをこのフォルダへ取得します。'
fi
"$py" -s -B -u "$here/../get_model.py"
"$py" -s -B "$here/../verify.py" --quick
exec "$py" -I -B -u "$here/chat.py" "$@"
