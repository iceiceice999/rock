#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SOURCE_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
MOBILE_ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"
DIST_DIR="$SOURCE_DIR/dist"
OUT_DIR="${NOAH_IOS_OUT:-$MOBILE_ROOT/ios-test}"
APP_DIR="$OUT_DIR/EveNoahOffline.app"
BIN_DIR="$OUT_DIR/compile"
SDK_PATH="$(xcrun --sdk iphonesimulator --show-sdk-path)"
# Xcode 26.3 exposes WKOpenPanelParameters at iOS 18.4+. The installed
# simulator runtime is newer, so keep the wrapper's deployment floor aligned
# with the native file-picker API used for GGUF imports.
TARGET="${NOAH_IOS_TARGET:-arm64-apple-ios18.4-simulator}"

required=(index.html ui.css manifest.webmanifest icon.svg app.js sw.js engine.js wllama.wasm wllama-compat.wasm)
for file in "${required[@]}"; do
  [[ -f "$DIST_DIR/$file" ]] || { echo "missing dist asset: $DIST_DIR/$file" >&2; exit 1; }
done

rm -rf "$APP_DIR" "$BIN_DIR"
mkdir -p "$APP_DIR/WebAssets" "$BIN_DIR"

# The giant self-contained HTML is intentionally excluded. The local HTTP
# origin keeps ESM, service workers, and WASM behavior identical to the PWA.
for file in "${required[@]}"; do
  cp "$DIST_DIR/$file" "$APP_DIR/WebAssets/$file"
done
cp "$SCRIPT_DIR/Info.plist" "$APP_DIR/Info.plist"

xcrun --sdk iphonesimulator swiftc \
  -target "$TARGET" \
  -sdk "$SDK_PATH" \
  -O \
  -framework UIKit \
  -framework WebKit \
  -framework Network \
  -framework UniformTypeIdentifiers \
  -o "$BIN_DIR/EveNoahOffline" \
  "$SCRIPT_DIR/LocalStaticServer.swift" \
  "$SCRIPT_DIR/NoahOffline.swift"
cp "$BIN_DIR/EveNoahOffline" "$APP_DIR/EveNoahOffline"
chmod 755 "$APP_DIR/EveNoahOffline"

# Simulator binaries may use ad-hoc signing; no development certificate or
# signing key is required for this local build.
xattr -cr "$APP_DIR" 2>/dev/null || true
codesign --force --sign - --timestamp=none "$APP_DIR" >/dev/null
# Finder/File Provider may re-add bundle-directory metadata immediately after
# signing in a synced workspace. It is not part of the app and makes strict
# verification reject an otherwise valid simulator bundle.
for attr in com.apple.FinderInfo com.apple.fileprovider.fpfs#P com.apple.provenance; do
  xattr -d "$attr" "$APP_DIR" 2>/dev/null || true
done
codesign --verify --deep --strict "$APP_DIR"

echo "built $APP_DIR"
du -sh "$APP_DIR"

if [[ "${1:-}" == "--install" ]]; then
  [[ -n "${2:-}" ]] || { echo "usage: $0 [--install SIMULATOR_UDID]" >&2; exit 2; }
  for attr in com.apple.FinderInfo com.apple.fileprovider.fpfs#P com.apple.provenance; do
    xattr -d "$attr" "$APP_DIR" 2>/dev/null || true
  done
  xcrun simctl install "$2" "$APP_DIR"
  xcrun simctl launch "$2" si.avoado.eve.noah.offline
  echo "launched si.avoado.eve.noah.offline on $2"
fi
