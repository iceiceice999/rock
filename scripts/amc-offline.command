#!/bin/zsh
# Start Eve directly on this Mac. No installation, remote fallback or Git sync.
set -eu
cd -- "${0:A:h}/.."
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
export GIT_NO_LAZY_FETCH=1
export AMC_TERMINAL=1
printf '%s\n' 'AMC ｜ Mac内のEve' '処理はこのMacに保存します。ネット接続やCodexは不要です。'
printf '%s\n' '1   30分ごとに巡回' '2   1件だけ点検' '3   結果と候補を確認' '4   巡回を一時停止' '5   一時停止を解除して巡回' '0   終了'
printf '番号を入力してください  '
read -r choice
case "$choice" in
  1) mode=watch ;;
  2) mode=once ;;
  3) mode=compare ;;
  4) mode=pause ;;
  5) node scripts/amc-offline.mjs resume
     mode=watch ;;
  *) exit 0 ;;
esac
if [[ "$mode" == watch ]]; then
  printf '%s\n' 'Ctrl+C で終了します。実行中なら記録を終えてから止まります。'
fi
exec node scripts/amc-offline.mjs "$mode"
