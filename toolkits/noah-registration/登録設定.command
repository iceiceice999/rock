#!/bin/zsh
set -eu
umask 077
unset NODE_OPTIONS NODE_PATH
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin
cd -P -- "$(dirname "$0")/../.."
node scripts/noah-registration-local.mjs setup
