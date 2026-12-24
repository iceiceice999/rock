#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin
for python in python3.14 python3.13 python3.12 python3; do
  if command -v "$python" >/dev/null; then
    exec "$python" -EBs mac/install.py
  fi
done
echo 'Python 3.10以降をインストールしてください。' >&2
exit 1
