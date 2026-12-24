#!/bin/zsh
set -eu
umask 077
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
base="$HOME/Documents/Eve-Cardputer"
python="$base/.venv/bin/python"
cd "${0:A:h}"
if [[ -f "Assistants/eve.py" ]]; then cd Assistants; fi
if [[ -z "${CODEX_HOME:-}" && -d "$HOME/.codex-work" ]]; then
  export CODEX_HOME="$HOME/.codex-work"
fi
# Reuse the paired board identifier without running or sourcing the local launcher.
serial=$("$python" -B - "$base/Start-Eve.command" <<'PY'
from pathlib import Path
import shlex
import sys
args = shlex.split(Path(sys.argv[1]).read_text().strip().splitlines()[-1])
if "--serial" not in args or args.index("--serial") != len(args)-2 or not args[-1]:
    raise SystemExit("Start-Eve.command の登録端末を確認してください。")
print(args[-1])
PY
)
echo '通常のEveは終了してください。USB接続待ち。停止はCtrl+C。'
exec "$python" -Bu eve.py --serial "$serial" --assistants
