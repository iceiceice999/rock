#!/bin/zsh
set -eu
umask 077
base="$HOME/Documents/Eve-Cardputer"
sp="$HOME/Library/Application Support/NoahCardputer/EveSpeaker"
cd "$sp"
export PYTHONPATH="$sp/deps:$base/.voice/lib/python3.12/site-packages"
exec "$base/.venv/bin/python" -Bu speaker_session.py "$@" > >(tee "$sp/last-session.log") 2>&1
