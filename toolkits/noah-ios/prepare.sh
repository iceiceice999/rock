#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
test -f ../../public/brand/noah-icon-v2.png || { echo "Run inside the rock checkout with public/brand present"; exit 1; }
command -v xcodegen >/dev/null || { echo "Install XcodeGen first (brew install xcodegen)"; exit 1; }
xcrun swift Scripts/Media.swift
plutil -lint Noah/PrivacyInfo.xcprivacy
xcodegen generate --spec project.yml
