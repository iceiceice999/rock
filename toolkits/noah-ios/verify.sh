#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ -d Build/Export ]]; then mv Build/Export "Build/previous-$(date +%s)-$$"; fi
mkdir -p Build/Export
export NSUnbufferedIO=YES
select_device() {
  xcrun simctl list devices available -j | python3 -c '
import json,sys
devices=json.load(sys.stdin)["devices"]
for name in sys.argv[1:]:
 for runtime in sorted(devices,reverse=True):
  if "iOS-26" not in runtime: continue
  for device in devices[runtime]:
   if device["name"] == name:
    print(device["udid"])
    raise SystemExit(0)
raise SystemExit("iOS 26 Simulator runtime unavailable")' "$@"
}
derived="$(mktemp -d "${TMPDIR:-/tmp}/NoahTest.XXXXXXXX")"
trap 'rm -rf "$derived"' EXIT
args=(-project Noah.xcodeproj -scheme Noah -derivedDataPath "$derived" -parallel-testing-enabled NO)
ditto -c -k --keepParent Noah.xcodeproj Build/Export/Project.zip
if [[ -d Build/Source ]]; then mv Build/Source "Build/previous-source-$(date +%s)-$$"; fi
mkdir -p Build/Source/Noah-iPhone
for file in Noah.xcodeproj Noah Shared Control NoahTests NoahUITests Release; do
  if [ -e "$file" ]; then ditto "$file" "Build/Source/Noah-iPhone/$file"; fi
done
ditto -c -k --keepParent Build/Source/Noah-iPhone Build/Export/Noah-Xcode.zip
xcodebuild "${args[@]}" -configuration Release -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build 2>&1 | tee Build/release.log
phone=$(select_device "iPhone 17 Pro" "iPhone 16 Pro" "iPhone 15 Pro" "iPhone 17")
large=$(select_device "iPhone 17 Pro Max" "iPhone 16 Pro Max" "iPhone 15 Pro Max")
xcodebuild "${args[@]}" -configuration Debug -destination "platform=iOS Simulator,id=$phone" build-for-testing 2>&1 | tee Build/debug.log
ditto -c -k --keepParent "$derived/Build/Products/Debug-iphonesimulator/Noah.app" Build/Export/Noah-Simulator.zip
for id in "$phone" "$large"; do
  results="$PWD/Build/$id-$(date +%s).xcresult"
  extra=(-test-timeouts-enabled YES -default-test-execution-time-allowance 240)
  if [[ "$id" == "$large" ]]; then extra+=(-only-testing:NoahUITests); fi
  rc=0
  # Let xcodebuild start the selected simulator, as it does in Xcode. An
  # independent bootstatus -b can hang on first-boot data migration in CI.
  echo "Running tests on $id"
  xcodebuild "${args[@]}" -destination-timeout 180 -configuration Debug -destination "platform=iOS Simulator,id=$id" -testLanguage ja -testRegion JP -resultBundlePath "$results" "${extra[@]}" test-without-building 2>&1 | tee "Build/$id.log" || rc=$?
  if [[ -d "$results" ]]; then
    xcrun xcresulttool get test-results summary --path "$results" >"Build/Export/summary-$id.json" || true
    xcrun xcresulttool get test-results tests --path "$results" >"Build/Export/tests-$id.json" || true
    xcrun xcresulttool export attachments --path "$results" --output-path "Build/Export/screens-$id" || rc=1
  fi
  if [[ "$rc" != 0 ]]; then exit "$rc"; fi
done
