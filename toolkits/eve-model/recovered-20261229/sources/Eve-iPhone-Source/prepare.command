#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
asset=llama-b13759-xcframework.zip
sha=625531981760ff96f48255fe2d1cddd09fa3e31e7644dd5e45cf78c41cd3d7fd
if [[ "$(uname)" != "Darwin" ]]; then echo 'Mac と Xcode が必要です。'; exit 1; fi
tmp="$(mktemp -d "$PWD/.prepare.XXXXXXXX")"
trap 'rm -rf "$tmp"' EXIT
if [[ ! -f "$asset" ]]; then
  curl --proto '=https' --proto-redir '=https' --fail --location --retry 2 \
       "https://github.com/ggml-org/llama.cpp/releases/download/b13759/$asset" -o "$tmp/$asset"
  mv "$tmp/$asset" "$asset"
fi
printf '%s  %s\n' "$sha" "$asset" | shasum -a 256 -c -
ditto -x -k "$asset" "$tmp"
framework="$(find "$tmp" -type d -name llama.xcframework -print -quit)"
test -f "$framework/Info.plist"
if [[ -e llama.xcframework ]]; then
    diff -qr "$framework" llama.xcframework || { echo '既存の llama.xcframework が異なります。退避して再実行してください。'; exit 1; }
else
    mv "$framework" llama.xcframework
fi
if [[ "$#" -gt 0 && "$1" == "--check" ]]; then
  xcodebuild -project Eve.xcodeproj -scheme Eve -configuration Debug -destination "generic/platform=iOS" CODE_SIGNING_ALLOWED=NO build
else
  open Eve.xcodeproj
fi
