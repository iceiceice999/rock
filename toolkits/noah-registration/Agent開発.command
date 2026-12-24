#!/bin/zsh
set -eu
umask 077
unset NODE_OPTIONS NODE_PATH NODE_USE_ENV_PROXY
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin
cd -P -- "$(dirname "$0")/../.."
node scripts/eve-local-development.mjs
