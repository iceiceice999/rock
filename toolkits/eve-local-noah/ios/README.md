# Eve / Noah iOS offline wrapper

This is a small simulator-buildable UIKit wrapper for the browser app in
`../dist`. It does not bundle `Eve-Noah.html`; instead it copies the normal
PWA assets into the app and serves them from an ephemeral HTTP server bound to
`127.0.0.1:42173`. That preserves ESM, service-worker, IndexedDB,
and WASM behavior while preventing the web view from needing an external host.
The port is intentionally fixed so model/history storage stays visible across
launches; if another process has taken it, the app fails closed rather than
silently switching to a new origin.

The wrapper has two native bridges:

- Web file inputs open `UIDocumentPickerViewController`, so GGUF weights can be
  selected from Files and handed back to the page.
- Blob download links are copied in 1 MiB chunks to a temporary native file and
  presented with `UIActivityViewController` (including Save to Files). A
  `WKDownloadDelegate` path is also kept for non-Blob downloads.

The navigation delegate only allows the loopback origin, `blob:`, and `data:`
URLs. No signing certificate, provisioning profile, or external network access
is required for a simulator build. The simulator target currently has an
iOS 18.4 deployment floor because Xcode 26.3 exposes the native
`WKOpenPanelParameters` file-picker hook at that availability level.

## Build

Run from this directory after `../dist` has been built:

```sh
./build-simulator.sh
```

The app bundle and compiler scratch are written only to
`work/mobile-reunion/ios-test/`. To install on an already-running simulator:

```sh
./build-simulator.sh --install SIMULATOR_UDID
```

For an isolated smoke test, create a temporary simulator, boot it, install the
bundle, and delete it afterward:

```sh
RUNTIME=$(xcrun simctl list runtimes | awk '/iOS 26.3/{print $NF; exit}')
TYPE=$(xcrun simctl list devicetypes | awk -F'[()]' '/iPhone 17 \(/ {print $2; exit}')
UDID=$(xcrun simctl create Eve-Noah-Offline-Temp "$TYPE" "$RUNTIME")
trap 'xcrun simctl shutdown "$UDID" 2>/dev/null || true; xcrun simctl delete "$UDID" 2>/dev/null || true' EXIT
xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b
./build-simulator.sh --install "$UDID"
```
