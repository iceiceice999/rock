#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
fail() { printf '%s\n' "$*" >&2; exit 1; }
[ -f Eva.txt ] || fail 'フォルダーごと持ち帰ってください。'
[ "$(uname -m)" = arm64 ] || fail 'Apple Silicon Mac 用です。'
check() {
    local filename="$1" expected="$2" digest="$3" actual
    [ -f "$filename" ] || fail "見つかりません   $filename"
    [ "$(wc -c < "$filename")" -eq "$expected" ] || fail "サイズ不一致   $filename"
    actual=$(shasum -a 256 "$filename" | awk '{print $1}')
    [ "$actual" = "$digest" ] || fail "SHA-256 不一致   $filename"
}
if [ -f "Eva-data/Qwen2.5-Coder-7B-Instruct-abliterated-Q4_K_M.gguf" ]; then
    model="Eva-data/Qwen2.5-Coder-7B-Instruct-abliterated-Q4_K_M.gguf"
    echo '7B 版のファイルを確認しています。'
    check "$model" 4683074400 fdf02c16fb654ff60b2c30f1e91573ebc603a7084df3449df89120dca2b18170
elif [ -f "Eva-data/nexus-coder-q4_k_m.gguf" ]; then
    model="Eva-data/nexus-coder-q4_k_m.gguf"
    echo '軽量版のファイルを確認しています。'
    check "$model" 986045472 dd36d5306a2719cef722abf781cd8418b9cda1d6eef828786f37858e1a99b0cb
else
    fail 'SSDにモデルがありません。Windows で START.cmd または LITE.cmd を先に実行してください。'
fi
cache="$HOME/Library/Caches/Eva-Design"
mkdir -p "$cache"
pkg="$cache/llama-b13759-bin-macos-arm64.tar.gz"
if [ ! -f "$pkg" ]; then
    echo 'Mac 版の llama.cpp を公式配布元から取得します。約18MBです。'
    tmpfile=$(mktemp "$cache/download.XXXXXXXX")
    trap 'rm -f "$tmpfile"' EXIT
    curl -q --proto '=https' --proto-redir '=https' -fL --retry 3 --connect-timeout 20 --speed-limit 256 --speed-time 90 --progress-bar -o "$tmpfile" 'https://github.com/ggml-org/llama.cpp/releases/download/b13759/llama-b13759-bin-macos-arm64.tar.gz'
    check "$tmpfile" 17935166 9cb644957c6151059fa6879d76b39dc96ba8cb5695d1bf3eaa411ce5a2f95f30
    mv "$tmpfile" "$pkg"
    trap - EXIT
else
    check "$pkg" 17935166 9cb644957c6151059fa6879d76b39dc96ba8cb5695d1bf3eaa411ce5a2f95f30
fi
run=$(mktemp -d "$cache/run.XXXXXXXX")
trap 'rm -rf "$run"' EXIT
tar -xzf "$pkg" -C "$run"
cli=$(find "$run" -type f -name llama-cli -print | head -n 1)
[ -n "$cli" ] && [ -x "$cli" ] || fail 'llama-cli が見つかりません。'
echo 'エヴァに設計したいことを入力してください。終了は /exit です。'
LLAMA_CACHE="$run/cache" "$cli" -m "$model" --offline -c 8192 -ngl auto --system-prompt-file Eva.txt --temp 0.3 --no-show-timings --no-display-prompt
