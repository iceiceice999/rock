#!/bin/bash
# Eve をこの Mac に入れる。何回実行してもよい。前の Eve は 1 つだけ残す。管理者のパスワードは使わない。
set -eu
umask 077
export PATH="/opt/homebrew/bin:/usr/local/bin:/Applications/Ollama.app/Contents/Resources:$PATH"
say() { printf '\n%s\n' "$1"; }
stop() { printf '\n止めました: %s\n' "$1" >&2; exit 1; }

[ "$(uname -s)" = Darwin ] || stop 'Mac で実行してください。'
app="$HOME/Library/Application Support/Noah/eve-mac"
payload=$(mktemp -d)
eve_ollama=''
trap 'rm -rf "$payload"; [ -z "$eve_ollama" ] || kill "$eve_ollama" 2>/dev/null || true' EXIT

say '1/4 Node.js を確かめます。'
node_ok() { command -v node >/dev/null && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 24 ]; }
if ! node_ok; then
  command -v brew >/dev/null || stop 'Node.js 24 以上を https://nodejs.org/ja/download から入れて、もう一度実行してください。'
  brew install node
  node_ok || stop 'Node.js 24 以上が見つかりません。ターミナルを開き直して、もう一度実行してください。'
fi

say '2/4 Ollama を確かめます。'
if ! command -v ollama >/dev/null; then
  command -v brew >/dev/null || stop 'Ollama を https://ollama.com/download から入れて、もう一度実行してください。'
  brew install ollama
fi
alive() { curl --noproxy '*' --silent --fail --max-time 2 http://127.0.0.1:11434/api/tags >/dev/null; }
if ! alive; then
  OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1 ollama serve >/dev/null 2>&1 &
  eve_ollama=$!
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do alive && break; sleep 0.5; done
  alive || stop 'Ollama を起動できません。Ollama のアプリを開いて、もう一度実行してください。'
fi

say '3/4 Eve の頭になるモデルを入れます（初めての時は約 3.5GB）。'
for model in qwen2.5:1.5b qwen3:4b; do
  ollama list | awk '{print $1}' | grep -qx "$model" || ollama pull "$model"
done

say '4/4 Eve を置きます。'
sed '1,/^__EVE__$/d' "$0" | base64 -D | tar -xzf - -C "$payload"
[ -s "$payload/eve.mjs" ] && [ -s "$payload/Eve.command" ] || stop 'ファイルが途中で切れています。もう一度ダウンロードしてください。'
mkdir -p "$app"
[ ! -f "$app/eve.mjs" ] || cp -f "$app/eve.mjs" "$app/eve.before.mjs"
mv -f "$payload/eve.mjs" "$app/eve.mjs"
# デスクトップに同じ名前の別の物があれば、消さずに残す。
if [ -f "$HOME/Desktop/Eve.command" ] && ! cmp -s "$payload/Eve.command" "$HOME/Desktop/Eve.command"; then
  mv "$HOME/Desktop/Eve.command" "$app/Eve.before.command"
fi
cp -f "$payload/Eve.command" "$HOME/Desktop/Eve.command"
chmod 700 "$HOME/Desktop/Eve.command"

codex=/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex
[ -x "$codex" ] || codex=$(command -v codex || true)
if [ -n "$codex" ] && "$codex" login status >/dev/null 2>&1; then
  say '入りました。Codex のログインも確認できました。'
else
  say '入りました。Codex にはまだログインしていません。Agent の設計は使えます。調べ物で Codex を使う時は、ChatGPT のアプリの Codex にログインしてください。'
fi
echo 'デスクトップの Eve.command をダブルクリックすると、いつでも開けます。今、開きます。'
[ -n "${EVE_INSTALL_NO_OPEN:-}" ] || open "$HOME/Desktop/Eve.command"
exit 0
__EVE__
