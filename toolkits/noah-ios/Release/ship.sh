#!/bin/bash
# App Store Connect CLI 3.5.1. No passwords, certs or API keys in this checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
bundle=si.avoado.noah
version=1.0
action="${1:-check}"
meta=Release/metadata
asc metadata validate --dir "$meta"
plutil -lint Noah/PrivacyInfo.xcprivacy
[[ "$action" != check ]] || exit 0
exact_id() {
  python3 -c '
import json,sys
r=json.load(sys.stdin)["data"]
if len(r)!=1: raise SystemExit("Expected exactly one matching record. Found "+str(len(r)))
print(r[0]["id"])'
}
lookup() {
  asc apps list --bundle-id "$bundle" --output json | python3 -c '
import json,sys
apps=json.load(sys.stdin)["data"]
if len(apps)>1: raise SystemExit("Ambiguous bundle id")
if apps:
 a=apps[0]
 if a["attributes"]["bundleId"]!="si.avoado.noah": raise SystemExit("Bundle mismatch")
 print(a["id"])'
}
app="$(lookup)"
if [[ "$action" == register ]]; then
  if [[ -z "$app" ]]; then
    asc web apps create --name "Noah - Agentと暮らしの道具" --primary-locale ja --version "$version" \
      --bundle-id "$bundle" --sku NOAH-IPHONE-01 --platform IOS --auto-rename=false
    app="$(lookup)"
  fi
  [[ -n "$app" ]] || { echo "Registration not confirmed by Apple"; exit 1; }
  echo "App ID: $app"
  exit 0
fi
[[ -n "$app" ]] || { echo "No App Store record for $bundle"; exit 1; }
ver="$(asc versions list --app "$app" --platform IOS --version "$version" --output json | exact_id)"
case "$action" in
  status)
    asc status --app "$app" --include builds,submission
    ;;
  metadata)
    asc versions update --version-id "$ver" --release-type MANUAL
    asc metadata push --app "$app" --platform IOS --version "$version" --dir "$meta"
    ;;
  review-notes)
    notes="$(cat Release/ReviewNotes.txt)"
    if [[ "${CREATE_REVIEW_DETAIL:-0}" = 1 ]]; then
      asc review details-create --version-id "$ver" --notes "$notes" --demo-account-required=false \
        --contact-first-name "${REVIEW_FIRST_NAME:?}" --contact-last-name "${REVIEW_LAST_NAME:?}" \
        --contact-phone "${REVIEW_PHONE:?}" --contact-email "${REVIEW_EMAIL:?}" >/dev/null
    else
      detail="$(asc review details-for-version --version-id "$ver" --output json | python3 -c 'import sys,json; print(json.load(sys.stdin)["data"]["id"])')"
      [[ -n "$detail" ]] || exit 1
      asc review details-update --id "$detail" --notes "$notes" --demo-account-required=false >/dev/null
    fi
    echo "Review instructions updated."
    ;;
  upload)
    : "${DEVELOPMENT_TEAM:?Set the verified Apple Developer team}"
    : "${BUILD_NUMBER:?Set an unused numeric build number}"
    [[ "$BUILD_NUMBER" =~ ^[1-9][0-9]*$ ]] || exit 1
    if [[ -f prepare.sh ]]; then bash prepare.sh
    else test -d Noah.xcodeproj && test -f Noah/Media.xcassets/AppIcon.appiconset/Noah.png || exit 1
    fi
    build="$(mktemp -d "${TMPDIR:-/tmp}/NoahRelease.XXXXXXXX")"
    echo "Archive folder: $build"
    asc xcode archive --project Noah.xcodeproj --scheme Noah --configuration Release --archive-path "$build/Noah.xcarchive" \
      --xcodebuild-flag=-destination --xcodebuild-flag=generic/platform=iOS \
      --xcodebuild-flag=-derivedDataPath --xcodebuild-flag="$build/Derived" \
      --xcodebuild-flag=-allowProvisioningUpdates --xcodebuild-flag="DEVELOPMENT_TEAM=$DEVELOPMENT_TEAM" \
      --xcodebuild-flag="CURRENT_PROJECT_VERSION=$BUILD_NUMBER"
    plist="$build/Noah.xcarchive/Products/Applications/Noah.app/Info.plist"
    [[ "$(plutil -extract CFBundleIdentifier raw "$plist")" == "$bundle" ]]
    [[ "$(plutil -extract CFBundleShortVersionString raw "$plist")" == "$version" ]]
    [[ "$(plutil -extract CFBundleVersion raw "$plist")" == "$BUILD_NUMBER" ]]
    asc xcode export --archive-path "$build/Noah.xcarchive" --ipa-path "$build/Noah.ipa" --xcodebuild-flag=-allowProvisioningUpdates
    asc publish appstore --app "$app" --ipa "$build/Noah.ipa" --version "$version" --build-number "$BUILD_NUMBER" --wait --timeout 45m
    ;;
  screenshots)
    : "${SCREENSHOTS:?Supply a verified, locale-organized folder}"
    : "${DISPLAY_TYPE:?Supply the exact display type for those files}"
    asc screenshots upload --app "$app" --version-id "$ver" --path "$SCREENSHOTS" --device-type "$DISPLAY_TYPE" --skip-existing
    ;;
  validate)
    asc validate --app "$app" --version-id "$ver" --platform IOS --strict
    ;;
  submit)
    : "${BUILD_NUMBER:?Select the exact reviewed build number}"
    id="$(asc builds list --app "$app" --platform IOS --version "$version" --build-number "$BUILD_NUMBER" --processing-state VALID --exclude-expired --output json | exact_id)"
    asc versions update --version-id "$ver" --release-type MANUAL
    asc versions attach-build --version-id "$ver" --build-id "$id"
    asc validate --app "$app" --version-id "$ver" --platform IOS --strict
    asc review submit --app "$app" --version-id "$ver" --build "$id" --confirm
    asc status --app "$app" --include builds,submission
    ;;
  *) echo "Usage: bash Release/ship.sh check|register|metadata|review-notes|upload|screenshots|validate|submit|status"; exit 2 ;;
esac
