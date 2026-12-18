#!/bin/bash
# Set up this Mac's standalone voice comparison. No firmware updates or recording.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
base="$HOME/Documents/Eve-Cardputer"
dest="$HOME/Library/Application Support/NoahCardputer/EveSpeaker"
py="$base/.venv/bin/python"
hash=7bb2f06e9df17cdf1ef14ee8a15ab08ed28e8d0ef5054ee135741560df2ec068
url=https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34-LM/resolve/main/voxceleb_resnet34_LM.onnx
test -x "$py" && test -f "$base/Start-Eve.command" || { echo '先にMacのEveを準備してください。'; exit 1; }
command -v uv >/dev/null || { echo 'uv が必要です。'; exit 1; }
mkdir -p "$dest"
chmod 700 "$dest"
tmp=$(mktemp -d "$dest/.setup.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
if ! echo "$hash  $dest/model.onnx" | shasum -a 256 --check --status 2>/dev/null; then
  curl -fsSL --proto '=https' --proto-redir '=https' "$url" -o "$tmp/model.onnx"
  echo "$hash  $tmp/model.onnx" | shasum -a 256 --check
  mv "$tmp/model.onnx" "$dest/model.onnx"
fi
export PYTHONPATH="$base/.voice/lib/python3.12/site-packages"
packages=(kaldi-native-fbank==1.24.0)
if ! "$py" -c 'import onnxruntime' 2>/dev/null; then packages+=(onnxruntime); fi
uv pip install --python "$py" --only-binary :all: --target "$tmp/deps" "${packages[@]}"
export PYTHONPATH="$tmp/deps:$PYTHONPATH"
"$py" -B -c 'from eve_speaker import Encoder; Encoder()'
"$py" -B tests/test_speaker.py
"$py" -B tests/test_household.py
mkdir -p "$dest/deps"
cp -R "$tmp/deps/." "$dest/deps/"
install -m600 eve_speaker.py eve_household.py speaker_session.py display.py "$dest/"
install -m700 Start-Eve-Voice.command Forget-Eve-Voice.command "$base/"
echo 'Start-Eve-Voice.command で開始できます。'
