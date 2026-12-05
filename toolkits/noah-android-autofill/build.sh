#!/usr/bin/env bash
set -eu

: "${ANDROID_HOME:?Set ANDROID_HOME to an SDK with Android 35 and build-tools 35.0.0}"
: "${JAVA_HOME:?Set JAVA_HOME to a JDK 17 or newer}"
out="${1:?Pass an absolute APK output path}"
here="$(cd -- "$(dirname -- "$0")" && pwd)"
tools="$ANDROID_HOME/build-tools/35.0.0"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/classes" "$tmp/dex" "$tmp/resources" "$tmp/generated"

manifest="$here/AndroidManifest.xml"
sources=("$here"/src/si/avoado/noah/autofill/*.java)
link_args=(-o "$tmp/base.apk" -I "$platform")
case "${2:-}" in
  --fixture)
    manifest="$here/test/AndroidManifest.xml"
    sources=("$here"/test/src/si/avoado/noah/autofill/test/*.java)
    ;;
  "")
    cp -R "$here/res" "$tmp/res"
    mkdir -p "$tmp/res/drawable-nodpi"
    cp "$here/../../public/brand/noah-icon-v2.png" "$tmp/res/drawable-nodpi/noah_logo.png"
    cp "$here/../noah-ios-autofill/SafariWeb/connection-background.jpg" "$tmp/res/drawable-nodpi/connection_background.jpg"
    "$tools/aapt2" compile --dir "$tmp/res" -o "$tmp/resources/resources.zip"
    link_args+=(--java "$tmp/generated" "$tmp/resources/resources.zip")
    sources+=("$tmp/generated/si/avoado/noah/autofill/R.java")
    ;;
  *) echo "Unknown build target" >&2; exit 2 ;;
esac
"$tools/aapt2" link --manifest "$manifest" "${link_args[@]}"
"$JAVA_HOME/bin/javac" --release 8 -cp "$platform" -d "$tmp/classes" "${sources[@]}"
"$JAVA_HOME/bin/jar" cf "$tmp/classes.jar" -C "$tmp/classes" .
"$tools/d8" --release --min-api 30 --lib "$platform" --output "$tmp/dex" "$tmp/classes.jar"
(cd "$tmp/dex" && zip -q -0 "$tmp/base.apk" classes.dex)
"$tools/zipalign" -f -p 4 "$tmp/base.apk" "$out"
