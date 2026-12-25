#!/bin/sh
# Double-click on a Mac: starts Sky MCP 接続, Ollama and the agent, then opens the page (start.mjs).
cd "$(dirname "$0")" || exit 1
PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export PATH
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js が要ります。https://nodejs.org から入れてください。"
  printf "Enter を押すと閉じます。"
  read -r _
  exit 1
fi
exec node start.mjs
