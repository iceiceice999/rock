#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
xcrun swiftc App/Note.swift Tests/main.swift -o "$out/send"
xcrun clang++ -std=c++17 -Wall -Wextra Tests/receive.cpp -o "$out/receive"
"$out/send" > "$out/fixtures"
"$out/receive" < "$out/fixtures"
