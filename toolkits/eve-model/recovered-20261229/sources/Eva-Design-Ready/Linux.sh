#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
fail() { printf '%s\n' "$*" >&2; exit 1; }
help_text="使い方   bash Linux.sh [main|lite] [chat|check|team]"
model_kind=main
mode=chat
for arg in "$@"; do
    case "$arg" in
        main|lite) model_kind=$arg ;;
        chat|check|team) mode=$arg ;;
        -h|--help) printf '%s\n' "$help_text"; exit 0 ;;
        *) fail "$help_text" ;;
    esac
done
[ "$(uname -s)-$(uname -m)" = "Linux-x86_64" ] || fail 'Linux x86_64 用です。'
checksum() { sha256sum "$1"; }
validate() {
    local path=$1 bytes=$2 expected=$3 got
    [ -f "$path" ] || fail "ファイルがありません。ZIPをすべて展開してください。 $path"
    [ "$(wc -c < "$path")" -eq "$bytes" ] || fail "サイズが一致しないため停止しました。 $path"
    got=$(checksum "$path") || fail "SHA-256を計算できません。 $path"
    [ "${got%% *}" = "$expected" ] || fail "SHA-256が一致しないため停止しました。 $path"
}
ctx=8192
case "$mode" in
    chat) set -- --system-prompt-file Eva.txt --temp 0.2 --no-show-timings ;;
    check)
        ctx=2048
        [ -s Check.txt ] || fail 'Check.txt がありません。'
        set -- --system-prompt-file Eva.txt -f Check.txt --single-turn --temp 0 --seed 42 -n 512 --simple-io --color off ;;
    team)
        [ -s Team.txt ] && [ -s Team.schema.json ] || fail 'Team.txt または Team.schema.json がありません。'
        set -- --system-prompt-file Team.txt --json-schema-file Team.schema.json --temp 0 --no-show-timings ;;
esac
[ -s Eva.txt ] || fail 'Eva.txt がありません。ZIPをすべて展開してください。'
pkg='runtime/llama-b13759-bin-ubuntu-x64.tar.gz'
validate "$pkg" 24869709 4971de8851e40a2cc83d5ef77eac2f8757a36dfe4aea43cddb50bfc48c9b08f9
if [ "$model_kind" = lite ]; then
    printf '軽量版は日本語設計の精度に難があります。試用専用です。\n' >&2
    name='nexus-coder-q4_k_m.gguf'
    bytes=986045472
    expected=dd36d5306a2719cef722abf781cd8418b9cda1d6eef828786f37858e1a99b0cb
    url='https://huggingface.co/King3Djbl/nexus-coder-GGUF/resolve/3f5f2031783879fbb0a895fc6c34281d451e2618/nexus-coder-q4_k_m.gguf'
else
    name='Qwen2.5-Coder-7B-Instruct-abliterated-Q4_K_M.gguf'
    bytes=4683074400
    expected=fdf02c16fb654ff60b2c30f1e91573ebc603a7084df3449df89120dca2b18170
    url='https://huggingface.co/bartowski/Qwen2.5-Coder-7B-Instruct-abliterated-GGUF/resolve/a416f57ecabe9841551055493e6945895e54e135/Qwen2.5-Coder-7B-Instruct-abliterated-Q4_K_M.gguf'
fi
model="Eva-data/$name"
part="$model.part"
lock="$part.lock"
run=''
locked=0
cleanup() {
    if [ "$locked" = 1 ]; then rmdir "$lock" 2>/dev/null || true; fi
    if [ -n "$run" ]; then rm -rf -- "$run"; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
printf 'モデル  %s\n' "$name" >&2
if [ ! -e "$model" ]; then
    [ ! -L "$model" ] && [ ! -L "$part" ] || fail 'リンク先への書き込みを中止しました。'
    mkdir -p Eva-data
    mkdir "$lock" 2>/dev/null || fail "取得用フォルダーを確保できません。別の起動中の処理や書き込み権限を確認してください。 $lock"
    locked=1
    [ ! -e "$model" ] || fail '別の処理で取得が完了しました。もう一度起動してください。'
    have=0
    if [ -e "$part" ]; then
        [ -f "$part" ] || fail "通常のファイルではありません。 $part"
        have=$(wc -c < "$part")
    fi
    [ "$have" -le "$bytes" ] || fail "途中ファイルが想定サイズを超えています。 $part"
    if [ "$have" -lt "$bytes" ]; then
        printf 'Hugging Face からモデルを取得します。取得済み %s / %s バイト\n' "$have" "$bytes" >&2
        curl -q --proto '=https' --proto-redir '=https' -fL -C - --retry 3 \
            --connect-timeout 20 --speed-limit 256 --speed-time 90 --progress-bar \
            --max-filesize "$bytes" -o "$part" "$url" || fail '取得を中断しました。空き容量と通信を確認し、同じコマンドで再開してください。'
    fi
    validate "$part" "$bytes" "$expected"
    mv -n "$part" "$model"
    [ ! -e "$part" ] && [ -f "$model" ] || fail 'モデルを確定できませんでした。既存ファイルを確認してください。'
    rmdir "$lock"
    locked=0
else
    validate "$model" "$bytes" "$expected"
fi
printf 'モデルと実行環境のサイズ・SHA-256が一致しました。\n' >&2
run=$(mktemp -d "${TMPDIR:-/tmp}/Eva-Design.XXXXXXXX")
tar -xzf "$pkg" -C "$run"
bin="$run/llama-b13759"
[ -x "$bin/llama-cli" ] || fail 'llama-cli を実行できません。'
export LD_LIBRARY_PATH="$bin${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
unset LLAMA_ARG_SERVER_BASE
export LLAMA_CACHE="$run/cache"
export XDG_CACHE_HOME="$run/cache"
export XDG_STATE_HOME="$run/state"
export XDG_CONFIG_HOME="$run/config"
if [ "$mode" != check ]; then printf '日本語で入力してください。終了は /exit です。\n' >&2; fi
"$bin/llama-cli" -m "$model" --offline -c "$ctx" -ngl 0 --no-repack --poll 0 --poll-batch 0 -ub 128 --no-display-prompt "$@"
