#!/bin/zsh -f
set -eu
umask 077
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
cd "$HOME/Library/Application Support/Noah/eve-mac"
check_eve_ollama() {
  /usr/bin/curl --noproxy '*' --silent --fail --max-time 2 http://127.0.0.1:11434/api/tags >/dev/null
}
if ! check_eve_ollama && command -v ollama >/dev/null; then
  OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1 ollama serve >/dev/null 2>&1 &
  eve_ollama_pid=$!
  trap 'kill "$eve_ollama_pid" 2>/dev/null || true' EXIT
  for attempt in {1..12}; do
    if check_eve_ollama; then break; fi
    sleep 0.5
  done
fi
node ./eve.mjs --open
